// Browser checks of someone else's mods on a Mac, in ModJolt's own Linux VM (opt-in: modjolt vm setup).
//
// On macOS, checks that drive a browser get none where someone else's code is or was in the project (sandbox.mjs,
// macBrowserRefusal). With the VM set up, an import (or update) that stops only there is verified in a throwaway
// Linux VM instead, by ModJolt's Linux path (bubblewrap, Chromium's own sandbox on), and labelled for what it is:
// "VERIFIED (Linux VM on this Mac)", never VERIFIED alone and never macOS verification.
//
// Boundaries (SECURITY.md, "Browser checks in the Linux VM"):
// - The person approves on the Mac, as always. The VM gets only the exact bytes that were approved (the inbox copy,
//   its hashes checked again), with a manifest; nothing of the Mac is shared (no folder, port, agent or credential).
// - Each run is a clone of a hardened base (src/vm/lima.yaml), started, checked for isolation before anything of the
//   mod arrives (fails closed), and deleted after; the base must be unchanged afterwards.
// - What comes back is one report of at most 64 KB, read as untrusted data, accepted only when it names the hash of
//   the manifest the Mac computed itself. Nothing built in the VM comes back: the Mac installs, builds and runs from
//   its own approved copy, under every macOS rule, exactly as without the VM.
// - Residual: root in the guest (a bubblewrap escape plus a kernel exploit) could forge a verdict for that one run.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ApexError, printable, readJson, run, sha256, writeJson } from './util.mjs';
import { loadCfg, loadMod } from './project.mjs';
import { approvalOf, approvedHash, SIMULATION } from './trust.mjs';
import { vmVerdictFile } from './sandbox.mjs';
import { codeHash } from './vm/guest.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MJ_ROOT = path.resolve(HERE, '..');
const TEMPLATE = path.join(HERE, 'vm', 'lima.yaml');
export const BASE = 'modjolt-base';
export const LABEL = 'VERIFIED (Linux VM on this Mac)';
export const vmHome = () => process.env.MODJOLT_VM_HOME || path.join(os.homedir(), '.modjolt-vm');
const limaHome = () => path.join(vmHome(), 'lima');
const setupFile = () => path.join(vmHome(), 'vm.json');
const simulating = () => process.env[SIMULATION] === '1';
export const IMAGE = (fs.readFileSync(TEMPLATE, 'utf8').match(/digest: (sha512:[0-9a-f]{128})/) || [])[1];
let own = null;
export const ownCode = () => (own ??= `${readJson(path.join(MJ_ROOT, 'package.json')).version} ${codeHash(MJ_ROOT)}`);
const GUEST = ['sudo', '/usr/local/bin/node', '/opt/modjolt/src/vm/guest.mjs'];
const MIN_FREE_GB = 10;
// macOS tar would add AppleDouble files (._name) for extended attributes: they would change what arrives in the VM
const TAR_ENV = { ...process.env, COPYFILE_DISABLE: '1' };

// ---- what the Mac sends, and the hash a verdict is bound to ------------------------------------

/**
 * The manifest of one verification: everything that decides its outcome, computed on the Mac. A verdict counts only
 * for the hash of exactly this text, recomputed whenever the mod's state is read: another approval, app version,
 * set-up command, ModJolt build or VM image is another hash, and the mod is no longer VM-verified.
 */
export function manifest(cfg, mod, { base = cfg.base } = {}) {
  const approval = mod.origin?.approval || mod.origin?.hash || '';
  const rec = approvalOf(approval) || {};
  const J = (v) => JSON.stringify(v ?? null);
  return [
    'modjolt-vm-verify 1', `mod ${mod.id}`, `approval ${approval}`, `by ${rec.by || 'none'}`,
    `app ${J(cfg.app)}`, `ref ${J(base.ref)}`, `base ${base.sha}`,
    `install ${J(cfg.commands?.install)}`, `build ${J(cfg.commands?.build)}`, `approvedBuild ${J(rec.build)}`, `source ${J(mod.origin?.source)}`,
    `modjolt ${ownCode()}`, `image ${IMAGE}`, '',
  ].join('\n');
}

/** The report from the VM, as untrusted data: { ok, state, proven, guards, chromium, note } or { ok: false, why }. */
export function acceptReport(text, { H, mod }) {
  const no = (why) => ({ ok: false, why });
  if (typeof text !== 'string') return no('no report came back');
  if (Buffer.byteLength(text) > 65536) return no('the report is larger than 64 KB');
  if (!text.trim()) return no('no report came back');
  let r;
  try { r = JSON.parse(text); } catch { return no('the report is not JSON'); }
  if (!r || typeof r !== 'object' || Array.isArray(r)) return no('the report is not an object');
  const strs = (a) => Array.isArray(a) && a.length <= 100 && a.every((x) => typeof x === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(x));
  if (r.format !== 1 || typeof r.H !== 'string' || typeof r.mod !== 'string' || typeof r.state !== 'string' || !strs(r.proven) || !strs(r.guards) || typeof r.chromium !== 'string' || typeof r.modjolt !== 'string') return no('the report does not have the expected fields');
  if (r.H !== H) return no(`the report is for other inputs (hash ${r.H.slice(0, 12)}…, not this run's ${H.slice(0, 12)}…)`);
  if (r.mod !== mod.id) return no('the report is about another mod');
  if (r.modjolt !== ownCode()) return no('the report was made by another ModJolt build');
  if (!['VERIFIED', 'NOT-VERIFIED', 'FAILED'].includes(r.state)) return no('the report has an unknown state');
  const names = mod.checks.map((c) => c.name);
  const all = [...r.proven, ...r.guards];
  if (all.some((n) => !names.includes(n)) || new Set(all).size !== all.length) return no('the report names checks the mod does not have');
  if (r.state === 'VERIFIED' && (!r.proven.length || names.some((n) => !all.includes(n)))) return no('the report says VERIFIED without every check proven or a guard');
  return { ok: true, state: r.state, proven: r.proven, guards: r.guards, chromium: r.chromium.slice(0, 120), note: typeof r.note === 'string' ? r.note.slice(-1500) : '' };
}

const loadVerdicts = () => { const j = readJson(vmVerdictFile(), {}); return j && j.format === 1 && j.verdicts && typeof j.verdicts === 'object' ? j : { format: 1, verdicts: {} }; };
function recordVerdict(H, rec) {
  const j = loadVerdicts();
  j.verdicts[H] = rec;
  writeJson(vmVerdictFile(), j);
}

/** The VM verdict that holds for this mod as it is now (its hash recomputed), or null. */
export function vmVerdictFor(root, mod) {
  if (!mod?.origin || mod.origin.firstParty) return null;
  let cfg;
  try { cfg = loadCfg(root); } catch { return null; }
  if (!cfg?.base?.sha) return null;
  const H = sha256(manifest(cfg, mod));
  const v = loadVerdicts().verdicts[H];
  if (!v || v.mod !== mod.id || v.state !== 'VERIFIED' || !Array.isArray(v.proven) || !Array.isArray(v.guards)) return null;
  // made with a simulated person or the test driver: honoured only in a simulation
  if (v.sim && !simulating()) return null;
  return { ...v, H };
}

// ---- the VM driver (Lima; a stand-in for tests) --------------------------------------------------

const LIMACTL = ['/opt/homebrew/bin/limactl', '/usr/local/bin/limactl'];
export const limactlPath = () => LIMACTL.find((p) => fs.existsSync(p)) || null;

function limaDriver() {
  const bin = limactlPath();
  // Lima never sees the user's SSH agent; its own key and instances live in ModJolt's own LIMA_HOME
  const env = { ...process.env, LIMA_HOME: limaHome() };
  delete env.SSH_AUTH_SOCK;
  const L = (args, timeout = 600000) => run(bin, args, { env, timeout });
  const inst = (name) => path.join(limaHome(), name);
  return {
    kind: 'lima',
    version: () => (L(['--version']).out.match(/(\d+)\.(\d+)\.(\d+)/) || []).slice(1).map(Number),
    list: () => L(['list', '--json']).out.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean),
    create: (name) => L(['create', '--tty=false', `--name=${name}`, '--mount-none', TEMPLATE], 1800000),
    start: (name) => L(['start', '--tty=false', name], 900000),
    stop: (name) => L(['stop', name], 300000),
    clone: (from, to) => L(['clone', '--tty=false', from, to], 600000),
    remove: (name) => L(['delete', '--force', name], 300000),
    shell: (name, argv, timeout = 600000) => L(['shell', '--workdir', '/', name, ...argv], timeout),
    copyIn: (name, local, remote) => L(['copy', '--backend=scp', local, `${name}:${remote}`], 600000),
    file: (name, f) => { try { return fs.readFileSync(path.join(inst(name), f), 'utf8'); } catch { return ''; } },
    configFiles: () => ['default.yaml', 'override.yaml'].filter((f) => fs.existsSync(path.join(limaHome(), '_config', f))),
    userPub: () => { try { return fs.readFileSync(path.join(limaHome(), '_config', 'user.pub'), 'utf8'); } catch { return ''; } },
    // the host agent's own sockets (lsof): what it listens on and connects to
    hostSockets: (name) => {
      let pid = 0;
      try { pid = Number(fs.readFileSync(path.join(inst(name), 'ha.pid'), 'utf8').trim()); } catch { return null; }
      const r = run('/usr/sbin/lsof', ['-nP', '-a', '-p', String(pid), '-i']);
      return r.out.split('\n').slice(1).filter(Boolean).map((l) => { const c = l.trim().split(/\s+/); return { type: c[7] || '', name: c.slice(8).join(' ') }; });
    },
    reaches: (port) => ['127.0.0.1', '::1'].some((h) => run('/usr/bin/nc', ['-z', '-G2', h, String(port)], { timeout: 8000 }).code === 0),
    // the base's disks: size and modification time, which a run must leave as they were
    baseFingerprint: () => ['disk', 'diffdisk', 'basedisk'].map((f) => { try { const s = fs.statSync(path.join(inst(BASE), f)); return `${f}:${s.size}:${s.mtimeMs}`; } catch { return `${f}:-`; } }).join(' '),
  };
}

async function driver() {
  // a stand-in VM (tests): honoured only in a simulation, and every verdict it gives is honoured only there too
  if (process.env.MODJOLT_VM_DRIVER && simulating()) return { ...(await import(pathToFileURL(process.env.MODJOLT_VM_DRIVER).href)).default(), fake: true };
  return limaDriver();
}

// ---- prerequisites and state ---------------------------------------------------------------

/** Whether VM verification is set up and usable here: { ok } or { ok: false, why, next }. */
export function vmReady() {
  const s = readJson(setupFile(), null);
  const fake = !!process.env.MODJOLT_VM_DRIVER && simulating();
  if (process.platform !== 'darwin' && !fake) return { ok: false, why: 'the Linux VM is for Macs' };
  if (!s?.ready) return { ok: false, why: s ? 'its set-up did not finish or did not pass its checks' : 'it is not set up', next: 'modjolt vm setup' };
  if (!fake && !limactlPath()) return { ok: false, why: 'Lima (limactl) is no longer installed', next: 'brew install lima   then: modjolt vm setup' };
  if (s.modjolt !== ownCode()) return { ok: false, why: 'ModJolt changed since the VM was set up (the VM must run the same build)', next: 'modjolt vm remove && modjolt vm setup' };
  if (s.image !== IMAGE) return { ok: false, why: 'the VM image ModJolt pins changed since the VM was set up', next: 'modjolt vm remove && modjolt vm setup' };
  return { ok: true, setup: s };
}

// Lima keeps each instance's ssh socket at <LIMA_HOME>/<instance>/ssh.sock.<16 digits>, and macOS caps a socket path
// below 104 bytes. The longest instance name ModJolt uses is a throwaway clone's (modjolt-run-<6 hex>).
export const SOCKET_MAX = 104;
/** The worst-case socket path is too long: a sentence naming the limit and the length, else ''. */
export function socketPathProblem(home = limaHome()) {
  const worst = path.join(path.resolve(home), 'modjolt-run-000000', `ssh.sock.${'0'.repeat(16)}`);
  const len = Buffer.byteLength(worst);
  if (len < SOCKET_MAX) return '';
  return `Lima's socket path for the VM would be ${len} bytes (${worst}); macOS allows less than ${SOCKET_MAX}. The VM folder (${vmHome()}) is too deep by ${len - SOCKET_MAX + 1} characters`;
}

function prerequisites(d) {
  const bad = [];
  if (process.platform !== 'darwin') bad.push('the Linux VM is for Macs (on Linux, browser checks run directly)');
  if (process.arch !== 'arm64') bad.push('Apple silicon only for now (an Intel Mac would need an x86_64 image, not tested)');
  if (Number(os.release().split('.')[0]) < 22) bad.push('macOS 13 or later (Apple\'s Virtualization framework)');
  if (!limactlPath() && !d.fake) return { bad, lima: false };
  if (!d.fake) { const [maj] = d.version(); if (!(maj >= 2)) bad.push('Lima 2.0 or later (brew upgrade lima)'); }
  fs.mkdirSync(vmHome(), { recursive: true, mode: 0o700 });
  const st = fs.statfsSync(vmHome());
  const free = (st.bavail * st.bsize) / 2 ** 30;
  if (free < MIN_FREE_GB) bad.push(`${MIN_FREE_GB} GB free where the VM lives (${vmHome()}: ${free.toFixed(1)} GB free)`);
  if (!d.fake && d.configFiles().length) bad.push(`no Lima defaults in ModJolt's own Lima folder (found ${d.configFiles().join(', ')} in ${path.join(limaHome(), '_config')}; they could add mounts)`);
  return { bad, lima: true };
}

// ---- one throwaway clone: isolation asserted before use, deleted after, base unchanged --------

function lanFacts() {
  const ip = Object.entries(os.networkInterfaces()).flatMap(([n, l]) => (/^en\d/.test(n) ? l : [])).find((a) => a.family === 'IPv4' && !a.internal)?.address || null;
  const gw = (run('/sbin/route', ['-n', 'get', 'default']).out.match(/gateway:\s*([\d.]+)/) || [])[1] || null;
  return { ip, gw };
}

/** A listener on the Mac's 127.0.0.1 (and LAN address) that answers a random token: the guest must never get it. */
async function sentinel() {
  const token = `MJVM-SENTINEL-${crypto.randomBytes(12).toString('hex')}`;
  const servers = [];
  const listen = (host, port) => new Promise((res) => { const s = http.createServer((q, r) => r.end(token)); s.on('error', () => res(null)); s.listen(port, host, () => { servers.push(s); res(s.address().port); }); });
  const port = await listen('127.0.0.1', 0);
  const { ip, gw } = lanFacts();
  if (ip) await listen(ip, port);
  return { token, port, ip, gw, close: () => servers.forEach((s) => s.close()) };
}

const guestJson = (r) => { const m = (r.out || '').match(/^MJVM (.*)$/m); try { return m ? JSON.parse(m[1]) : null; } catch { return null; } };

/** Host-side checks of one started clone, with the guest's own probe: [{ id, ok, detail }]. */
export function judgeIsolation({ yaml, sshConfig, configFiles, userPub, agentSock, probe, sockets, reached, listenPorts, token }) {
  const out = [];
  const add = (id, ok, detail) => out.push({ id, ok: !!ok, detail });
  const mountsEmpty = /^plain:\s*true\s*$/m.test(yaml) && !/^mounts:\s*\n\s*-/m.test(yaml) && !configFiles.length;
  add('N1 no host folder shared (Lima)', mountsEmpty, mountsEmpty ? 'plain mode, no mounts, no Lima defaults' : 'the instance shares host folders or is not in plain mode');
  const noAgent = /forwardAgent:\s*false/.test(yaml) && !/ForwardAgent\s+yes/i.test(sshConfig) && !agentSock;
  add('N2 no SSH agent', noAgent, noAgent ? 'forwardAgent off; SSH_AUTH_SOCK empty in the guest' : `agent forwarding is possible (SSH_AUTH_SOCK=${agentSock || ''})`);
  const keys = (t) => String(t || '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const sameKeys = !!probe && keys(userPub).length === 1 && JSON.stringify(keys(probe.keys?.lima)) === JSON.stringify(keys(userPub)) && !(probe.keys?.others || []).length;
  add('N3 only Lima\'s own key', sameKeys, sameKeys ? 'the guest\'s authorized_keys holds only ModJolt\'s Lima key; root and mj have none' : 'other keys in the guest');
  const nonLoop = (sockets || []).filter((s) => !/^(127\.0\.0\.1|\[::1\]|localhost)(:|$)/.test(s.name.split('->')[0]) || (s.name.includes('->') && !/->(127\.0\.0\.1|\[::1\])/.test(s.name)));
  const listening = (sockets || []).filter((s) => /\(LISTEN\)/.test(s.name));
  const probePorts = (sockets || []).filter((s) => listenPorts.some((p) => s.name.includes(`:${p}`)));
  const fwdOk = !!sockets && !nonLoop.length && listening.length <= 2 && (sockets.filter((s) => s.type === 'UDP').length <= 1) && !probePorts.length && !reached.length;
  add('N4 no port forwarded to the Mac', fwdOk, fwdOk ? `guest listeners on 0.0.0.0, :: and 127.0.0.1 not reachable from the Mac; the host agent holds ${listening.length} loopback listener(s) (its SSH forward) and nothing else` : `host agent sockets: ${(sockets || []).map((s) => `${s.type} ${s.name}`).join('; ') || 'unknown'}${reached.length ? `; reachable from the Mac: ${reached.join(', ')}` : ''}`);
  const leaked = Object.entries(probe?.reach || {}).filter(([, v]) => String(v).includes(token));
  add('N5 the Mac unreachable from the guest', !!probe && Object.keys(probe.reach || {}).length >= 3 && !leaked.length, leaked.length ? `reached: ${leaked.map(([u]) => u).join(', ')}` : `${Object.keys(probe?.reach || {}).length} addresses of the Mac (127.0.0.1 through 192.168.5.2, its LAN address) refused, for mj and root`);
  for (const c of probe?.checks || []) add(c.id, c.ok, c.detail);
  if (!probe) add('guest probe', false, 'the guest did not answer its isolation probe');
  return out;
}

async function isolation(d, name, s) {
  const listenPort = 38000 + crypto.randomInt(0, 900) * 3;
  d.shell(name, [...GUEST, 'listen', String(listenPort)], 60000);
  const probe = guestJson(d.shell(name, [...GUEST, 'probe', String(s.port), s.ip || '-', s.gw || '-'], 180000));
  const listenPorts = [listenPort, listenPort + 1, listenPort + 2];
  const reached = listenPorts.filter((p) => d.reaches(p));
  return judgeIsolation({
    yaml: d.file(name, 'lima.yaml'), sshConfig: d.file(name, 'ssh.config'), configFiles: d.configFiles(), userPub: d.userPub(),
    agentSock: d.shell(name, ['printenv', 'SSH_AUTH_SOCK'], 60000).out.trim(), probe, sockets: d.hostSockets(name), reached, listenPorts, token: s.token,
  });
}

/** Clone the base, start it, assert isolation, run `fn` (only if every check passed), delete it, check the base. */
async function withClone(d, fn, say) {
  const name = `modjolt-run-${crypto.randomBytes(3).toString('hex')}`;
  const t = {};
  const time = async (k, f) => { const t0 = Date.now(); try { return await f(); } finally { t[k] = Math.round((Date.now() - t0) / 1000); } };
  const before = d.baseFingerprint();
  const s = await sentinel();
  let res = { checks: [] };
  try {
    const c = await time('clone', () => d.clone(BASE, name));
    if (c.code) return { ...res, why: `the VM could not be cloned: ${(c.err || c.out).trim().split('\n').pop()}`, t };
    const st = await time('start', () => d.start(name));
    if (st.code) return { ...res, why: `the VM did not start: ${(st.err || st.out).trim().split('\n').pop()}`, t };
    say('  … the throwaway VM is up; checking its isolation before anything of the mod goes in');
    res.checks = await time('isolation', () => isolation(d, name, s));
    const bad = res.checks.filter((x) => !x.ok);
    if (bad.length) return { ...res, why: `isolation not as required: ${bad.map((x) => `${x.id} (${x.detail})`).join('; ')}`, t };
    Object.assign(res, await time('run', () => fn(name, s)));
    return res;
  } finally {
    s.close();
    await time('remove', () => d.remove(name));
    const after = d.baseFingerprint();
    const n10 = { id: 'N10 throwaway clone deleted, base unchanged', ok: after === before && !d.list().some((i) => i.name === name), detail: after === before ? 'base disks identical before and after' : 'the base changed during the run' };
    res.checks.push(n10);
    if (!n10.ok) res.why = res.why || n10.detail;
    res.t = t;
  }
}

// ---- verifying one approved mod ----------------------------------------------------------------

/**
 * Verify someone else's approved mod in a throwaway VM clone. `approvedCopy` (share.mjs) gives the exact bytes the
 * person approved. Returns { verified, why?, report?, checks, t }; records the verdict only when it is accepted.
 */
export async function vmVerifyMod(root, mod, { base, approvedCopy, say = (x) => process.stderr.write(`${x}\n`) }) {
  const ready = vmReady();
  if (!ready.ok) return { verified: false, why: `VM verification is not available: ${ready.why}`, next: ready.next };
  const copy = approvedCopy(root, mod.id);
  if (copy.why) return { verified: false, why: `the approved copy of "${mod.id}" cannot be sent: ${copy.why}` };
  if (copy.approval !== (mod.origin?.approval || mod.origin?.hash) || !approvedHash(copy.approval)) return { verified: false, why: `"${mod.id}" in the app is not the content that was approved` };
  if (copy.requires?.length) return { verified: false, why: `"${mod.id}" is built on other mods, which the VM does not verify yet` };
  const cfg = loadCfg(root);
  const text = manifest(cfg, mod, { base });
  const H = sha256(text);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'modjolt-vm-'));
  try {
    fs.cpSync(copy.dir, path.join(tmp, 'in', 'mod'), { recursive: true, filter: (src) => path.basename(src) !== '.pending.json' });
    fs.writeFileSync(path.join(tmp, 'in', 'manifest.txt'), text);
    const tgz = path.join(tmp, 'in.tgz');
    const tr = run('/usr/bin/tar', ['-czf', tgz, '-C', path.join(tmp, 'in'), 'manifest.txt', 'mod'], { env: TAR_ENV });
    if (tr.code) return { verified: false, why: `the inputs could not be packed: ${tr.err.trim()}` };
    const d = await driver();
    say(`  … verifying "${mod.id}" in ModJolt's Linux VM on this Mac (a throwaway clone; it fetches the app and its dependencies there and builds it twice: several minutes)`);
    const res = await withClone(d, async (name) => {
      const cp = d.copyIn(name, tgz, '/tmp/mjvm-in.tgz');
      if (cp.code) return { why: 'the inputs could not be copied into the VM' };
      const g = guestJson(d.shell(name, [...GUEST, 'run', '/tmp/mjvm-in.tgz'], 3 * 3600 * 1000));
      const rep = d.shell(name, ['sudo', 'head', '-c', '65537', '/var/lib/mj-run/out/report.json'], 60000);
      return { guest: g, report: rep.out };
    }, say);
    if (res.why) return { verified: false, why: res.why, checks: res.checks, t: res.t, H };
    const r = acceptReport(res.report, { H, mod });
    if (!r.ok) return { verified: false, why: `the VM's report was not accepted: ${r.why}`, checks: res.checks, t: res.t, H };
    if (r.state !== 'VERIFIED') return { verified: false, why: `in the VM, "${mod.id}" is ${r.state}`, report: r, checks: res.checks, t: res.t, H };
    recordVerdict(H, { mod: mod.id, state: 'VERIFIED', proven: r.proven, guards: r.guards, chromium: r.chromium, image: IMAGE, modjolt: ownCode(), at: new Date().toISOString(), ...(d.fake || simulating() ? { sim: true } : {}) });
    return { verified: true, report: r, checks: res.checks, t: res.t, H };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---- modjolt vm setup | status | verify | remove ---------------------------------------------------

/** The isolation self-test N1-N10 (N7: a hostile browser check) in a throwaway clone. */
async function selfTest(d, say) {
  return withClone(d, async (name, s) => {
    say('  … N7: a hostile browser check, in the VM (about a minute)');
    const h = guestJson(d.shell(name, [...GUEST, 'hostile', String(s.port), s.ip || '-'], 900000));
    const checks = h?.checks || [{ id: 'N7 hostile browser check', ok: false, detail: 'it did not run' }];
    const leaked = Object.entries({ ...(h?.pages || {}), ...(h?.fetches || {}) }).filter(([, v]) => String(v).includes(s.token));
    checks.push({ id: 'N7 the Mac unreachable from a check and its browser', ok: !!h && !leaked.length, detail: leaked.length ? `reached: ${leaked.map(([u]) => u).join(', ')}` : 'the Mac\'s 127.0.0.1 and LAN listener were not reached by the page or the check' });
    return { hostile: checks };
  }, say);
}

const showChecks = (out, checks) => { for (const c of checks) out.lines.push(`  ${c.ok ? '✓' : '✗'} ${c.id}: ${printable(String(c.detail))}`); };

export async function vm(a, out) {
  const sub = a._[0];
  const say = (x) => process.stderr.write(`${x}\n`);
  const d = await driver();
  if (sub === 'setup') {
    // before anything is made (Lima would fail at create, pointing only at a log)
    // (Lima's limit: a stand-in VM in tests has no sockets unless it says it keeps Lima's layout)
    const sock = !d.fake || d.limaPaths ? socketPathProblem() : '';
    if (sock) throw new ApexError(`The Linux VM cannot be set up here: ${sock}. Nothing was created.`, 'put the VM folder on a short path of yours, e.g.: MODJOLT_VM_HOME=/Users/Shared/mjvm modjolt vm setup   (and keep MODJOLT_VM_HOME set for every modjolt command), or use a shorter home folder', 2);
    const pre = prerequisites(d);
    if (!pre.lima) {
      out.lines.push('✗ Lima is not installed. ModJolt\'s Linux VM runs on Lima (Apache-2.0); ModJolt does not install software on your Mac.');
      out.lines.push('  Install it yourself, then run this again:');
      out.lines.push('    brew install lima');
      out.lines.push('  (without Homebrew: the release archive from https://github.com/lima-vm/lima/releases, checked against its SHA256SUMS)');
      if (pre.bad.length) out.lines.push(`  also needed: ${pre.bad.join('; ')}`);
      out.next = 'ask the user to install Lima themselves (brew install lima), then: modjolt vm setup';
      out.code = 2;
      return;
    }
    if (pre.bad.length) throw new ApexError(`The Linux VM cannot be set up here: ${pre.bad.join('; ')}.`, 'modjolt vm status', 2);
    if (vmReady().ok) { out.lines.push(`✓ ModJolt's Linux VM is already set up (${vmHome()}).`); out.next = 'modjolt vm status'; return; }
    const t0 = Date.now();
    for (const i of d.list().filter((x) => /^modjolt-/.test(x.name))) d.remove(i.name);
    fs.rmSync(setupFile(), { force: true });
    const log = path.join(vmHome(), 'setup.log');
    const step = (what, r) => { fs.appendFileSync(log, `### ${what} (exit ${r.code})\n${r.out}\n${r.err}\n`); if (r.code) throw new ApexError(`VM set-up failed at: ${what}. Details: ${log}`, 'modjolt vm remove   then: modjolt vm setup', 1); return r; };
    say('  … creating the hardened base VM (Debian 13, about a 0.4 GB download the first time)');
    step('create', d.create(BASE));
    step('start', d.start(BASE));
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'modjolt-vm-'));
    try {
      step('pack ModJolt', run('/usr/bin/tar', ['-czf', path.join(tmp, 'modjolt.tgz'), '-C', MJ_ROOT, ...['bin', 'src', 'skill', 'examples', 'spec', 'catalog.json', 'package.json', 'LICENSE', 'NOTICE'].filter((f) => fs.existsSync(path.join(MJ_ROOT, f)))], { env: TAR_ENV }));
      step('prepare', d.shell(BASE, ['mkdir', '-p', '/tmp/mjvm']));
      for (const f of [path.join(HERE, 'vm', 'provision.sh'), path.join(HERE, 'vm', 'egress.nft'), path.join(tmp, 'modjolt.tgz')]) step(`copy ${path.basename(f)}`, d.copyIn(BASE, f, `/tmp/mjvm/${path.basename(f)}`));
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    say('  … installing Chromium, bubblewrap, Node.js and this ModJolt in it (a few minutes)');
    step('provision', d.shell(BASE, ['sudo', 'sh', '/tmp/mjvm/provision.sh'], 3600000));
    const info = guestJson(step('check the base', d.shell(BASE, [...GUEST, 'info'], 300000)));
    step('stop', d.stop(BASE));
    const problems = [];
    if (info?.modjolt !== ownCode()) problems.push(`ModJolt in the VM is not this build (${info?.modjolt || 'none'})`);
    if (!info?.browser?.ok) problems.push(`the browser for checks is not available with its own sandbox in the VM (${info?.browser?.reason || 'unknown'})`);
    const setup = { ready: false, base: BASE, created: new Date().toISOString(), modjolt: ownCode(), image: IMAGE, chromium: info?.chromium || null, node: info?.node || null, bwrap: info?.bwrap || null };
    writeJson(setupFile(), setup);
    if (problems.length) throw new ApexError(`The VM was made, but its base does not pass: ${problems.join('; ')}.`, 'modjolt vm remove   then: modjolt vm setup', 1);
    say('  … checking the isolation of a throwaway clone (N1-N10)');
    const st = await selfTest(d, say);
    showChecks(out, [...st.checks, ...(st.hostile || [])]);
    const bad = [...st.checks, ...(st.hostile || [])].filter((c) => !c.ok);
    if (st.why || bad.length) throw new ApexError(`The VM's isolation is not as required${st.why ? `: ${st.why}` : ''}. It is not used.`, 'modjolt vm remove', 1);
    writeJson(setupFile(), { ...setup, ready: true, selfTest: new Date().toISOString() });
    out.lines.push(`✓ ModJolt's Linux VM is set up (${Math.round((Date.now() - t0) / 1000)} s): ${setup.chromium}, ${setup.bwrap}, Node ${setup.node}. It is stopped; each verification uses a throwaway copy of it.`);
    out.lines.push(`  Browser checks of someone else's mods that macOS refuses now run in it, labelled "${LABEL}".`);
    out.next = 'if an import stopped because its browser checks cannot run on this Mac: modjolt continue';
    return;
  }
  if (sub === 'status') {
    const r = vmReady();
    const s = readJson(setupFile(), null);
    out.lines.push(r.ok ? `✓ ModJolt's Linux VM: set up (${vmHome()}), ${s.chromium}, ${s.bwrap}, Node ${s.node}; isolation self-test passed ${s.selfTest}.` : `ModJolt's Linux VM: not in use (${r.why}).`);
    if (!d.fake && !limactlPath()) out.lines.push('  Lima: not installed (brew install lima)');
    else {
      const inst = d.list().filter((x) => /^modjolt-/.test(x.name));
      for (const i of inst) out.lines.push(`  ${i.name}: ${i.status}`);
      if (fs.existsSync(limaHome())) out.lines.push(`  disk: ${(run('/usr/bin/du', ['-sk', limaHome()]).out.split('\t')[0] / 2 ** 20).toFixed(1)} GB in ${limaHome()}`);
    }
    out.lines.push(`  What "${LABEL}" means: the mod's checks failed without it and passed with it, with ModJolt's Linux sandbox and Chromium's own sandbox, in a throwaway Debian VM on this Mac, from the exact bytes you approved. It says nothing about the browser on macOS.`);
    if (!r.ok && r.next) out.next = r.next;
    out.json = { ready: r.ok, why: r.ok ? null : r.why, setup: s };
    return;
  }
  if (sub === 'verify') {
    const r = vmReady();
    if (!r.ok) throw new ApexError(`ModJolt's Linux VM is not in use: ${r.why}.`, r.next || 'modjolt vm setup', 2);
    const st = await selfTest(d, say);
    const all = [...st.checks, ...(st.hostile || [])];
    showChecks(out, all);
    const bad = all.filter((c) => !c.ok);
    if (st.why || bad.length) { out.lines.push(`✗ isolation not as required${st.why ? `: ${st.why}` : ''}; VM verification refuses to run until it is.`); writeJson(setupFile(), { ...r.setup, ready: false }); out.code = 1; out.next = 'modjolt vm remove   then: modjolt vm setup'; return; }
    out.lines.push(`✓ isolation as required (${Object.entries(st.t || {}).map(([k, v]) => `${k} ${v}s`).join(', ')})`);
    out.json = { checks: all, t: st.t };
    return;
  }
  if (sub === 'remove') {
    const gone = [];
    if (d.fake || limactlPath()) for (const i of d.list().filter((x) => /^modjolt-/.test(x.name))) { d.remove(i.name); gone.push(i.name); }
    fs.rmSync(vmHome(), { recursive: true, force: true });
    out.lines.push(`✓ removed ModJolt's Linux VM${gone.length ? ` (${gone.join(', ')})` : ''} and ${vmHome()}. Lima itself and its image cache (~/Library/Caches/lima) are yours: ModJolt leaves them.`);
    out.lines.push(`  Mods verified in it keep their label "${LABEL}" while nothing they were verified with changes.`);
    return;
  }
  throw new ApexError('modjolt vm setup | status | verify | remove', 'modjolt vm status');
}
