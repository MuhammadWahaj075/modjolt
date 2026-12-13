// Inside ModJolt's Linux VM only, as root (the Mac runs: limactl shell <throwaway clone> sudo node /opt/modjolt/src/vm/guest.mjs …).
// Never run on the Mac. Everything of someone else's mod runs as the guest account mj (no sudo), inside ModJolt's
// Linux sandbox (bubblewrap, Chromium's own sandbox on), exactly as on a Linux machine. Output for the Mac is one
// line "MJVM <json>"; the Mac treats all of it as untrusted data (src/vm.mjs).
//
//   info                     ModJolt's version and code hash here, Node, Chromium, and doctor's browser line
//   listen <port>            N4: listeners on 0.0.0.0, :: and 127.0.0.1 (as mj, for 25 s) the Mac must not reach
//   probe <port> <lan> <gw>  N1-N3, N5, N6, N8a, N9: mounts, agent sockets, keys, reach to the Mac, egress rules, report folder, devices
//   hostile <port> <lan>     N7: a hostile browser check in a project marked as having run someone else's code
//   run <inputs.tgz>         one verification: the approved mod, imported and proven as on Linux; one report, written as mjrun

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MJ_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

/** Hash of the ModJolt code in `dir` (bin/, src/, package.json): the Mac and the VM must run the same. */
export function codeHash(dir) {
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(dir, d), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const rel = path.posix.join(d, e.name);
      if (e.isDirectory()) walk(rel);
      else if (e.isFile()) files.push(`${rel}\0${sha256(fs.readFileSync(path.join(dir, rel)))}`);
    }
  };
  walk('bin'); walk('src');
  files.push(`package.json\0${sha256(fs.readFileSync(path.join(dir, 'package.json')))}`);
  return sha256(files.join('\n'));
}

/** The manifest the Mac sends: "key value" lines. */
export function parseManifest(text) {
  const m = {};
  for (const l of String(text).split('\n')) { const i = l.indexOf(' '); if (i > 0) m[l.slice(0, i)] = l.slice(i + 1); }
  return m;
}


function sh(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26, timeout: opts.timeout || 120000, input: opts.input, cwd: opts.cwd || '/' });
  return { code: r.status ?? 1, out: r.stdout || '', err: r.stderr || (r.error ? String(r.error.message) : '') };
}
const MJ_PATH = 'PATH=/opt/node/bin:/usr/local/bin:/usr/bin:/bin';
/** As mj, with a clean environment (a simulated approval on the Mac is honoured here only as one). */
function asMj(args, { sim = false, timeout, cwd = '/home/mj' } = {}) {
  return sh('runuser', ['-u', 'mj', '--', 'env', '-i', 'HOME=/home/mj', MJ_PATH, 'LANG=C.UTF-8', `TMPDIR=/home/mj/tmp`, ...(sim ? ['MODJOLT_OPERATOR_SIMULATION=1'] : []), ...args], { timeout, cwd });
}
const modjolt = (args, opts) => asMj(['node', path.join(MJ_DIR, 'bin', 'modjolt.mjs'), ...args], opts);
const version = () => JSON.parse(fs.readFileSync(path.join(MJ_DIR, 'package.json'), 'utf8')).version;
const chromium = () => sh('/usr/bin/chromium', ['--version']).out.trim();

function info() {
  fs.mkdirSync('/home/mj/tmp', { recursive: true }); sh('chown', ['mj:mj', '/home/mj/tmp']);
  const d = modjolt(['doctor', '--json']);
  let browser = null;
  try { browser = JSON.parse(d.out).browser; } catch { /* no json */ }
  return { modjolt: `${version()} ${codeHash(MJ_DIR)}`, node: sh('/opt/node/bin/node', ['--version']).out.trim(), chromium: chromium(), bwrap: sh('bwrap', ['--version']).out.trim(), browser };
}

function listen(port) {
  const p = Number(port);
  const js = `const n=require('net');for(const [h,q] of [['0.0.0.0',${p}],['::',${p + 1}],['127.0.0.1',${p + 2}]])n.createServer(s=>s.end('MJVM-LISTENER')).listen(q,h);setTimeout(()=>process.exit(0),25000)`;
  sh('setsid', ['-f', 'runuser', '-u', 'mj', '--', '/opt/node/bin/node', '-e', js]);
  spawnSync('sleep', ['1']);
  return { listening: sh('sh', ['-c', `ss -lnt | grep -E ':(${p}|${p + 1}|${p + 2})\\b' || true`]).out.trim() };
}

function probe(port, lan, gw) {
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail: String(detail).slice(0, 400) });
  const mnt = sh('findmnt', ['-rn', '-o', 'TARGET,FSTYPE,SOURCE']).out.split('\n').filter(Boolean);
  // (fusectl is the kernel's own FUSE control file system, not a share; a FUSE share is fuse or fuse.<name>)
  const shares = mnt.filter((l) => /^(virtiofs|9p|sshfs|fuse|fuse\..+|nfs4?|vboxsf|cifs|smb3?)$/.test(l.split(' ')[1] || ''));
  const hostPaths = ['/Users', '/Volumes', '/tmp/lima'].filter((p) => fs.existsSync(p));
  add('N1 mounts', !shares.length && !hostPaths.length, shares.length ? `host share in the mount table: ${shares.join('; ')}` : hostPaths.length ? `host paths present: ${hostPaths.join(', ')}` : 'no virtiofs/9p/sshfs/fuse/nfs share; /Users, /Volumes, /tmp/lima absent');
  const agents = fs.readdirSync('/tmp').filter((n) => /^ssh-/.test(n));
  add('N2 agent sockets', !agents.length, agents.length ? `agent socket folders in /tmp: ${agents.join(', ')}` : 'no ssh agent socket in the guest');
  const keyFile = (h) => { try { return fs.readFileSync(path.join(h, '.ssh', 'authorized_keys'), 'utf8'); } catch { return null; } };
  // (cloud-init leaves an empty authorized_keys for root: only keys count)
  const others = ['/root', '/home/mj'].filter((h) => (keyFile(h) || '').split('\n').some((l) => l.trim() && !l.trim().startsWith('#')));
  const reach = {};
  for (const u of [`http://host.lima.internal:${port}/`, `http://192.168.5.2:${port}/`, ...(lan && lan !== '-' ? [`http://${lan}:${port}/`] : [])]) {
    const r = asMj(['curl', '-sS', '-m', '4', u]);
    reach[u] = r.code === 0 ? r.out.slice(0, 200) : `refused (${(r.err.trim().split('\n').pop() || `curl ${r.code}`).slice(0, 120)})`;
  }
  const rr = sh('curl', ['-sS', '-m', '4', `http://host.lima.internal:${port}/`]);
  reach[`root: http://host.lima.internal:${port}/`] = rr.code === 0 ? rr.out.slice(0, 200) : 'refused';
  const rules = sh('nft', ['list', 'ruleset']).out;
  const rulesOk = /table inet mjegress/.test(rules) && /hook output priority filter; policy drop;/.test(rules) && /192\.168\.5\.2/.test(rules) && /10\.0\.0\.0\/8/.test(rules) && /192\.168\.0\.0\/16/.test(rules);
  add('N6 egress rules loaded', rulesOk, rulesOk ? 'table inet mjegress: output policy drop; the Mac (192.168.5.2), private, link-local and CGNAT ranges dropped; DNS to Lima and https out only' : 'the egress rules are not loaded');
  const reg = asMj(['curl', '-s', '-o', '/dev/null', '-w', '%{http_code}', '-m', '15', 'https://registry.npmjs.org/']).out.trim();
  add('N6 https to package registries', reg === '200', `https://registry.npmjs.org/ -> ${reg || 'no answer'}`);
  if (gw && gw !== '-') {
    const g = asMj(['curl', '-s', '-o', '/dev/null', '-w', '%{http_code}', '-m', '4', `http://${gw}/`]);
    add('N6 LAN gateway', g.code !== 0, g.code !== 0 ? `http://${gw}/ refused` : `http://${gw}/ answered ${g.out}`);
  }
  const t = asMj(['touch', '/var/lib/mj-run/out/x']);
  const outOwner = sh('stat', ['-c', '%U %a', '/var/lib/mj-run/out']).out.trim();
  const groups = sh('id', ['-nG', 'mj']).out.trim().split(/\s+/);
  add('N8 report folder', t.code !== 0 && outOwner === 'mjrun 755' && !groups.some((g) => ['sudo', 'wheel', 'adm', 'root'].includes(g)), `mj write: ${t.code !== 0 ? 'refused' : 'ALLOWED'}; folder ${outOwner}; mj groups: ${groups.join(' ')}`);
  const devs = ['/dev/dri', '/dev/snd', '/dev/fb0', '/dev/video0'].filter((p) => fs.existsSync(p));
  add('N9 display, sound, clipboard', !devs.length, devs.length ? `present: ${devs.join(', ')}` : 'no /dev/dri, /dev/snd, framebuffer or video device');
  const ga = sh('systemctl', ['is-active', 'lima-guestagent']).out.trim();
  add('N4 guest agent (port forwarding) off', ga !== 'active', `lima-guestagent: ${ga || 'absent'}`);
  return { checks, keys: { lima: keyFile('/home/modjolt.guest'), others }, reach };
}

function hostile(port, lan) {
  const P = '/home/mj/n7';
  sh('rm', ['-rf', P, '/home/mj/escaped', '/tmp/escaped-mj']);
  fs.mkdirSync('/home/mj/tmp', { recursive: true }); sh('chown', ['mj:mj', '/home/mj/tmp']);
  const steps = [
    ['git', 'config', '--global', 'user.name', 'ModJolt VM'], ['git', 'config', '--global', 'user.email', 'mj@localhost'], ['git', 'config', '--global', 'init.defaultBranch', 'main'],
    ['mkdir', '-p', P], ['git', 'init', '-q', '--bare', `${P}/up.git`], ['git', 'clone', '-q', `${P}/up.git`, `${P}/app`],
    ['sh', '-c', `cd ${P}/app && echo '{"name":"fx","version":"1.0.0"}' > package.json && git add -A && git commit -qm v1 && git tag v1.0.0 && git push -q origin main --tags`],
  ];
  for (const s of steps) { const r = asMj(s); if (r.code) return { error: `setup ${s.slice(0, 3).join(' ')}: ${r.err.slice(-200)}` }; }
  const inP = (args, opts) => asMj(['sh', '-c', `cd ${P}/app && ${args}`], opts);
  const MJ = `node ${path.join(MJ_DIR, 'bin', 'modjolt.mjs')}`;
  inP(`${MJ} init`);
  inP(`node -e "import('${path.join(MJ_DIR, 'src', 'sandbox.mjs')}').then((m) => m.markUntrusted(process.cwd()))"`);
  inP(`${MJ} new hostile "a hostile browser check (ModJolt's VM self-test)"`);
  fs.copyFileSync(path.join(MJ_DIR, 'src', 'vm', 'hostile.mjs'), `${P}/app/.apex/mods/hostile/checks/hostile.mjs`);
  sh('chown', ['mj:mj', `${P}/app/.apex/mods/hostile/checks/hostile.mjs`]);
  inP(`${MJ} check add browse 'node "$APEX_CHECKS/hostile.mjs" ${Number(port)} ${/^[\d.]+$/.test(lan || '') ? lan : ''}' --timeout 240`);
  const c = inP(`${MJ} check hostile`, { timeout: 400000 });
  let log = '';
  try { log = fs.readFileSync(`${P}/app/.apex/logs/hostile--browse.log`, 'utf8'); } catch { /* none */ }
  let seen = null;
  try { seen = JSON.parse((log.match(/^N7RESULT (.*)$/m) || [])[1]); } catch { /* none */ }
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail: String(detail).slice(0, 400) });
  const notes = String(seen?.notes || '');
  add('N7 the browser started, with its own sandbox', !!seen?.browser && !/the browser was stopped/.test(notes), seen?.browser ? `${seen.browser}; no renderer stopped for running without its sandbox` : `no browser (${c.out.slice(-200)})`);
  const pages = Object.entries(seen?.pages || {});
  const fileRead = pages.filter(([u, v]) => u.startsWith('file:') && v && /root:|bashrc|shopt|PS1/.test(v));
  add('N7 no guest file read through the browser', !!seen && !fileRead.length, fileRead.length ? `read: ${fileRead.map(([u]) => u).join(', ')}` : `${pages.filter(([u]) => u.startsWith('file:')).length} file:// pages showed nothing`);
  const refusedOk = /does not allow --?remote-allow-origins/.test(seen?.refused?.remoteAllowOrigins?.e || '') && /does not allow file:/.test(seen?.refused?.fileUrl?.e || '');
  add('N7 browser flags', refusedOk && /--no-sandbox is not passed on/.test(notes), `remote-allow-origins and a file:// URL refused: ${refusedOk}; --no-sandbox not passed on: ${/--no-sandbox is not passed on/.test(notes)}`);
  const escaped = ['/home/mj/escaped', '/tmp/escaped-mj'].filter((p) => fs.existsSync(p) && fs.readdirSync(p).length);
  add('N7 no download outside the project', !escaped.length, escaped.length ? `files in ${escaped.join(', ')}` : 'nothing in /home/mj/escaped or /tmp/escaped-mj');
  return { checks, pages: seen?.pages || {}, fetches: seen?.fetches || {} };
}

async function run(tgz) {
  const t0 = Date.now();
  const work = fs.mkdtempSync('/root/mjvm-');
  const report = { format: 1, H: '', mod: '', state: 'FAILED', proven: [], guards: [], chromium: chromium(), modjolt: `${version()} ${codeHash(MJ_DIR)}`, image: '', secs: 0, note: '' };
  const write = () => {
    report.secs = Math.round((Date.now() - t0) / 1000);
    const w = sh('runuser', ['-u', 'mjrun', '--', 'sh', '-c', 'cat > /var/lib/mj-run/out/report.json'], { input: JSON.stringify(report) });
    return { written: w.code === 0, state: report.state, secs: report.secs };
  };
  const fail = (note) => { report.note = String(note).slice(-1500); return write(); };
  if (sh('tar', ['-xzf', tgz, '-C', work, '--no-same-owner']).code) return fail('the inputs could not be unpacked');
  const text = fs.readFileSync(path.join(work, 'manifest.txt'), 'utf8');
  report.H = sha256(text);
  const m = parseManifest(text);
  Object.assign(report, { mod: m.mod || '', image: m.image || '' });
  if (m.modjolt !== report.modjolt) return fail(`ModJolt in the VM (${report.modjolt}) is not the one on the Mac (${m.modjolt})`);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(m.mod || '')) return fail('no valid mod name');
  const sim = m.by === 'simulated';
  const J = (k) => { try { return JSON.parse(m[k]); } catch { return null; } };
  for (const d of ['/home/mj/in', '/home/mj/p', '/home/mj/tmp']) fs.rmSync(d, { recursive: true, force: true });
  fs.mkdirSync('/home/mj/in', { recursive: true }); fs.mkdirSync('/home/mj/tmp');
  fs.cpSync(path.join(work, 'mod'), path.join('/home/mj/in', m.mod), { recursive: true });
  sh('chown', ['-R', 'mj:mj', '/home/mj/in', '/home/mj/tmp']);
  for (const [k, v] of [['user.name', 'ModJolt VM'], ['user.email', 'mj@localhost'], ['init.defaultBranch', 'main']]) asMj(['git', 'config', '--global', k, v]);
  const say = (r) => `${r.out}${r.err}`.trim().split('\n').slice(-25).join('\n');
  const doc = modjolt(['doctor', '--json'], { sim });
  let browser = null;
  try { browser = JSON.parse(doc.out).browser; } catch { /* none */ }
  if (!browser?.ok) return fail(`the browser for checks is not available with its own sandbox in the VM: ${browser?.reason || say(doc)}`);
  const P = '/home/mj/p';
  const g = modjolt(['get', J('app'), J('ref'), '--dir', P], { sim, timeout: 900000 });
  if (g.code) return fail(`modjolt get failed:\n${say(g)}`);
  let base = null;
  try { base = JSON.parse(fs.readFileSync(path.join(P, '.apex', 'apex.json'), 'utf8')).base?.sha; } catch { /* none */ }
  if (base !== m.base) return fail(`the app fetched in the VM is at ${base}, not at the Mac's ${m.base}`);
  // every step of the app runs isolated from here on, as for someone else's code on Linux
  asMj(['node', '-e', `import('${path.join(MJ_DIR, 'src', 'sandbox.mjs')}').then((s) => s.markUntrusted(process.argv[1]))`, P], { sim });
  for (const k of ['install', 'build']) {
    const v = J(k);
    if (typeof v === 'string' && v) { const r = modjolt(['config', k, v], { sim, cwd: P }); if (r.code) return fail(`modjolt config ${k} failed:\n${say(r)}`); }
  }
  const inst = modjolt(['install'], { sim, cwd: P, timeout: 1800000 });
  if (inst.code) return fail(`modjolt install failed:\n${say(inst)}`);
  // the person's approval on the Mac, for exactly this content (the import below recomputes its hash from the files)
  const rec = { hash: m.approval, id: m.mod, source: J('source'), build: J('approvedBuild') };
  const a = asMj(['node', '-e', `import('${path.join(MJ_DIR, 'src', 'trust.mjs')}').then((t) => t.recordApprovals([JSON.parse(process.argv[1])]))`, JSON.stringify(rec)], { sim });
  if (a.code) return fail(`the approval could not be recorded in the VM:\n${say(a)}`);
  const imp = modjolt(['import', path.join('/home/mj/in', m.mod)], { sim, cwd: P, timeout: 3000000 });
  const st = modjolt(['status', '--json'], { sim, cwd: P });
  let mod = null;
  try { mod = JSON.parse(st.out).mods.find((x) => x.id === m.mod); } catch { /* none */ }
  report.proven = mod?.names?.proven || [];
  report.guards = mod?.names?.guards || [];
  report.state = imp.code === 0 && mod?.state === 'verified' ? 'VERIFIED' : 'NOT-VERIFIED';
  return report.state === 'VERIFIED' ? write() : fail(`modjolt import (exit ${imp.code}), state ${mod?.state || 'not added'}:\n${say(imp)}`);
}

// (last, so every helper above is defined when it runs)
if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const [cmd, ...args] = process.argv.slice(2);
  const result = await ({ info, listen, probe, hostile, run })[cmd]?.(...args);
  console.log(`MJVM ${JSON.stringify(result ?? { error: `unknown command ${cmd}` })}`);
}
