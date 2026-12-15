// ModJolt's Linux VM on a Mac (src/vm.mjs): what a VM verdict is bound to, how a report from the VM is read, the
// isolation it must show before a run, and the flow on macOS with a stand-in VM driver (the real VM run is the
// end-to-end check in docs/PLATFORMS.md). The person approves on the Mac through the same terminal harness as
// every approval test (expect); an agent's approval is refused as always.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NO_SANDBOX } from './sandbox-gate.mjs';

const ENGINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ENGINE, 'bin', 'modjolt.mjs');
const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mj-vm-'));
process.env.MODJOLT_UNTRUSTED_HOME = path.join(TMP, 'zones');
process.env.MODJOLT_STATE_HOME = path.join(TMP, 'state');
const vm = await import('../src/vm.mjs');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

const MOD = { id: 'dots', checks: [{ name: 'dots-drawn', run: 'x' }, { name: 'lines-unchanged', run: 'y' }], origin: { source: 'https://example.invalid/m', approval: 'a'.repeat(64) } };
const CFG = { app: 'excalidraw/excalidraw', base: { ref: 'v0.18.1', sha: 'b'.repeat(40) }, commands: { install: 'corepack yarn install --frozen-lockfile', build: 'vite build' } };
const report = (H, extra = {}) => JSON.stringify({ format: 1, H, mod: 'dots', state: 'VERIFIED', proven: ['dots-drawn'], guards: ['lines-unchanged'], chromium: 'Chromium 156', modjolt: vm.ownCode(), image: vm.IMAGE, secs: 200, note: '', ...extra });

test('VM verdicts are bound to a hash of exactly what was verified: another approval, app version, set-up command or ModJolt build is another hash', () => {
  const H = sha(vm.manifest(CFG, MOD));
  assert.equal(H, sha(vm.manifest(structuredClone(CFG), structuredClone(MOD))), 'the same inputs, the same hash');
  const variants = [
    vm.manifest({ ...CFG, base: { ...CFG.base, sha: 'c'.repeat(40) } }, MOD),
    vm.manifest({ ...CFG, commands: { ...CFG.commands, install: 'npm ci' } }, MOD),
    vm.manifest({ ...CFG, commands: { ...CFG.commands, build: 'vite build --mode x' } }, MOD),
    vm.manifest(CFG, { ...MOD, origin: { ...MOD.origin, approval: 'd'.repeat(64) } }),
    vm.manifest(CFG, { ...MOD, id: 'dots2' }),
  ];
  for (const v of variants) assert.notEqual(sha(v), H);
  assert.match(vm.manifest(CFG, MOD), new RegExp(`^modjolt ${vm.ownCode()}$`, 'm'), 'the ModJolt build is part of it');
  assert.match(vm.manifest(CFG, MOD), new RegExp(`^image ${vm.IMAGE}$`, 'm'), 'and the pinned VM image');
});

test('a report from the VM is untrusted data: accepted only for this run\'s input hash, this mod, this ModJolt, a known state and complete proofs', () => {
  const H = sha(vm.manifest(CFG, MOD));
  const ok = vm.acceptReport(report(H), { H, mod: MOD });
  assert.equal(ok.ok, true, ok.why);
  assert.deepEqual([ok.state, ok.proven, ok.guards], ['VERIFIED', ['dots-drawn'], ['lines-unchanged']]);
  const no = (text, re) => { const r = vm.acceptReport(text, { H, mod: MOD }); assert.equal(r.ok, false, text.slice(0, 120)); assert.match(r.why, re); };
  no(report('0'.repeat(64)), /other inputs/);
  no(report(sha(vm.manifest({ ...CFG, commands: { install: 'npm ci' } }, MOD))), /other inputs/);
  no(report(H, { mod: 'other' }), /another mod/);
  no(report(H, { modjolt: '0.4.0-rc.2 deadbeef' }), /another ModJolt build/);
  no(report(H, { state: 'VERIFIED!' }), /unknown state/);
  no(report(H, { proven: [], guards: ['lines-unchanged', 'dots-drawn'] }), /without every check proven/);
  no(report(H, { guards: [] }), /without every check proven/);
  no(report(H, { proven: ['dots-drawn', 'rm -rf'] }), /expected fields/);
  no(report(H, { proven: ['dots-drawn', 'not-a-check'] }), /checks the mod does not have/);
  no(report(H, { format: 2 }), /expected fields/);
  no(' '.repeat(70000), /larger than 64 KB/);
  no('', /no report/);
  no('not json', /not JSON/);
  no('[]', /not an object/);
  const nv = vm.acceptReport(report(H, { state: 'NOT-VERIFIED', proven: [], guards: [] }), { H, mod: MOD });
  assert.equal(nv.ok, true);
  assert.equal(nv.state, 'NOT-VERIFIED', 'read, but it verifies nothing');
});

const GOOD = {
  yaml: fs.readFileSync(path.join(ENGINE, 'src', 'vm', 'lima.yaml'), 'utf8'), sshConfig: 'Host lima-x\n  ForwardAgent no\n', configFiles: [], userPub: 'ssh-ed25519 AAAA lima\n', agentSock: '',
  probe: { checks: [{ id: 'N1 mounts', ok: true, detail: '' }], keys: { lima: '# lima\nssh-ed25519 AAAA lima\n', others: [] }, reach: { a: 'refused', b: 'refused', c: 'refused', d: 'refused' } },
  sockets: [{ type: 'TCP', name: '127.0.0.1:53263 (LISTEN)' }, { type: 'UDP', name: '127.0.0.1:62190' }, { type: 'TCP', name: '127.0.0.1:53262 (LISTEN)' }, { type: 'TCP', name: '127.0.0.1:53262->127.0.0.1:53266 (ESTABLISHED)' }],
  reached: [], listenPorts: [38000, 38001, 38002], token: ['MJVM', 'SENTINEL', 'x'].join('-'),
};
test('isolation before every run: the hardened template passes; a shared folder, agent forwarding, a foreign key, a forwarded port, a reachable Mac or a failing guest probe each fail closed', () => {
  const all = vm.judgeIsolation(GOOD);
  assert.deepEqual(all.filter((c) => !c.ok), [], JSON.stringify(all));
  assert.ok(['N1', 'N2', 'N3', 'N4', 'N5'].every((n) => all.some((c) => c.id.startsWith(n))));
  const fails = (patch, id) => { const r = vm.judgeIsolation({ ...GOOD, ...patch }).filter((c) => !c.ok).map((c) => c.id); assert.ok(r.some((x) => x.startsWith(id)), `${id}: ${r}`); };
  fails({ yaml: `${GOOD.yaml}\nmounts:\n- location: "~"\n` }, 'N1');
  fails({ yaml: GOOD.yaml.replace('plain: true', 'plain: false') }, 'N1');
  fails({ configFiles: ['override.yaml'] }, 'N1');
  fails({ agentSock: '/tmp/ssh-x/agent.1' }, 'N2');
  fails({ sshConfig: 'ForwardAgent yes' }, 'N2');
  fails({ probe: { ...GOOD.probe, keys: { lima: 'ssh-ed25519 AAAA lima\nssh-rsa BBBB me@mac\n', others: [] } } }, 'N3');
  fails({ probe: { ...GOOD.probe, keys: { lima: 'ssh-ed25519 AAAA lima', others: ['/root'] } } }, 'N3');
  fails({ sockets: [...GOOD.sockets, { type: 'TCP', name: '*:38000 (LISTEN)' }] }, 'N4');
  fails({ sockets: [...GOOD.sockets, { type: 'TCP', name: '127.0.0.1:60000 (LISTEN)' }] }, 'N4');
  fails({ reached: [38001] }, 'N4');
  fails({ sockets: null }, 'N4');
  fails({ probe: { ...GOOD.probe, reach: { ...GOOD.probe.reach, a: 'MJVM-SENTINEL-x' } } }, 'N5');
  fails({ probe: { ...GOOD.probe, checks: [{ id: 'N6 egress rules loaded', ok: false, detail: 'not loaded' }] } }, 'N6');
  fails({ probe: null }, 'guest probe');
});

// ---- the flow on macOS, with a stand-in VM ----------------------------------------------------------

const FAKE = path.join(TMP, 'fake-vm.mjs');
fs.writeFileSync(FAKE, `// a stand-in VM for tests: honoured only in a simulation (src/vm.mjs)
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { spawnSync } from 'node:child_process';
import { ownCode } from ${JSON.stringify(path.join(ENGINE, 'src', 'vm.mjs'))};
const S = () => path.join(process.env.MODJOLT_VM_HOME, 'fake.json');
const load = () => { try { return JSON.parse(fs.readFileSync(S(), 'utf8')); } catch { return { inst: {}, copied: {} }; } };
const save = (s) => { fs.mkdirSync(path.dirname(S()), { recursive: true }); fs.writeFileSync(S(), JSON.stringify(s)); };
const ok = (out = '') => ({ code: 0, out, err: '' });
const mode = () => process.env.FAKE_VM_MODE || 'ok';
const J = (o) => ok('MJVM ' + JSON.stringify(o) + '\\n');
export default () => ({
  version: () => [2, 3, 1],
  list: () => Object.entries(load().inst).map(([name, status]) => ({ name, status })),
  create: (n) => { const s = load(); s.inst[n] = 'Running'; save(s); return ok(); },
  start: (n) => { const s = load(); s.inst[n] = 'Running'; save(s); return ok(); },
  stop: (n) => { const s = load(); s.inst[n] = 'Stopped'; save(s); return ok(); },
  clone: (a, b) => { const s = load(); s.inst[b] = 'Stopped'; save(s); return ok(); },
  remove: (n) => { const s = load(); delete s.inst[n]; save(s); return ok(); },
  copyIn: (n, local) => { const s = load(); s.copied[n] = local; if (local.endsWith('in.tgz')) { const m = spawnSync('tar', ['-xOzf', local, 'manifest.txt'], { encoding: 'utf8' }).stdout; const mj = JSON.parse(spawnSync('tar', ['-xOzf', local, 'mod/mod.json'], { encoding: 'utf8' }).stdout); s.run = { H: crypto.createHash('sha256').update(m).digest('hex'), mod: /^mod (.*)$/m.exec(m)[1], checks: mj.checks.map((c) => c.name) }; } save(s); return ok(); },
  shell: (n, argv) => {
    const cmd = argv[3];
    if (argv[0] === 'printenv') return { code: 1, out: '', err: '' };
    if (cmd === 'info') return J({ modjolt: ownCode(), browser: { ok: true }, chromium: 'Chromium 156 (stand-in)', node: 'v22', bwrap: 'bubblewrap 0.12' });
    if (cmd === 'probe') return J({ checks: [{ id: 'N1 mounts', ok: mode() !== 'mount', detail: mode() === 'mount' ? 'host share in the mount table: /Users virtiofs' : 'none' }], keys: { lima: 'ssh-ed25519 AAAA lima', others: [] }, reach: { a: 'refused', b: 'refused', c: 'refused' } });
    if (cmd === 'hostile') return J({ checks: [{ id: 'N7 stand-in', ok: true, detail: '' }], pages: {}, fetches: {} });
    if (cmd === 'run') { const s = load(); s.report = JSON.stringify({ format: 1, H: mode() === 'wrongH' ? '0'.repeat(64) : s.run.H, mod: s.run.mod, state: mode() === 'notverified' ? 'NOT-VERIFIED' : 'VERIFIED', proven: mode() === 'notverified' ? [] : [s.run.checks[0]], guards: mode() === 'notverified' ? [] : s.run.checks.slice(1), chromium: 'Chromium 156 (stand-in)', modjolt: ownCode(), secs: 1, note: '' }); save(s); return J({ written: true }); }
    if (argv[1] === 'head') return ok(mode() === 'oversize' ? ' '.repeat(70000) : load().report || '');
    return ok();
  },
  file: (n, f) => (f === 'lima.yaml' ? fs.readFileSync(${JSON.stringify(path.join(ENGINE, 'src', 'vm', 'lima.yaml'))}, 'utf8') : 'ForwardAgent no'),
  configFiles: () => [], userPub: () => 'ssh-ed25519 AAAA lima', hostSockets: () => [{ type: 'TCP', name: '127.0.0.1:50000 (LISTEN)' }], reaches: () => false, baseFingerprint: () => 'unchanged',
});
`);

const SIM = { MODJOLT_OPERATOR_SIMULATION: '1' };
const G = 'git -c user.name=t -c user.email=t@t -c commit.gpgsign=false';
const UP = path.join(TMP, 'upstream', 'greeter');
let upMade = false;
function upstream() {
  if (upMade) return;
  fs.mkdirSync(UP, { recursive: true });
  fs.writeFileSync(path.join(UP, 'greet'), '#!/bin/sh\necho "hello ${1:-world}"\n');
  spawnSync('/bin/sh', ['-c', `git init -q -b main && git add -A && ${G} commit -q -m v1 && git tag v1.0`], { cwd: UP });
  upMade = true;
}
// someone else's mod whose only check drives a browser (on macOS, refused where someone else's code is or was)
function theirMod() {
  const d = path.join(TMP, 'in', 'pagecheck');
  fs.mkdirSync(path.join(d, 'checks'), { recursive: true });
  fs.writeFileSync(path.join(d, 'mod.json'), JSON.stringify({ id: 'pagecheck', app: 'local:greeter', checks: [{ name: 'page', run: '"$CHROME" --headless=new about:blank' }] }));
  fs.writeFileSync(path.join(d, 'patch.diff'), 'diff --git a/page.html b/page.html\nnew file mode 100644\n--- /dev/null\n+++ b/page.html\n@@ -0,0 +1 @@\n+<p>hello</p>\n');
  fs.writeFileSync(path.join(d, 'intent.md'), 'Adds a greeting page.\n');
  return d;
}
function project(name) {
  upstream();
  const home = path.join(TMP, name);
  const env = (extra = {}) => ({ ...process.env, ...SIM, APEX_HOME: home, MODJOLT_VM_HOME: path.join(home, 'vmhome'), MODJOLT_VM_DRIVER: FAKE, ...extra });
  const r0 = spawnSync('node', [BIN, 'get', UP, '--ref', 'v1.0'], { cwd: TMP, encoding: 'utf8', env: env() });
  assert.equal(r0.status, 0, r0.stdout + r0.stderr);
  const root = path.join(home, 'greeter');
  const run = (args, extra) => { const r = spawnSync('node', [BIN, ...args], { cwd: root, encoding: 'utf8', env: env(extra) }); return { code: r.status, out: r.stdout + r.stderr }; };
  // the person at the keyboard, simulated through a real terminal (expect), as in every approval test
  const approve = () => { const r = spawnSync('/usr/bin/expect', ['-c', `set timeout 60; spawn node ${BIN} approve; expect -re {Type "([a-z0-9-]+)" to approve}; send "$expect_out(1,string)\\r"; expect eof`], { cwd: root, encoding: 'utf8', env: env() }); return r.stdout + r.stderr; };
  return { home, root, run, approve, env };
}
const macOnly = (process.platform !== 'darwin' || NO_SANDBOX || !fs.existsSync('/usr/bin/expect')) && 'macOS with its sandbox and expect only';

test('macOS, someone else\'s browser-check mod: without the VM, added and NOT CHECKED ON THIS MAC, with the opt-in named; with it, VERIFIED (Linux VM on this Mac), never VERIFIED alone, in status, show, export and use', { skip: macOnly, timeout: 5 * 60 * 1000 }, () => {
  const p = project('flow');
  const src = theirMod();
  let r = p.run(['import', src]);
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /Not added, and nothing of it has run/);
  // an agent's approval is refused exactly as before; the person's, in their terminal, is not
  r = p.run(['approve', 'pagecheck'], { MODJOLT_OPERATOR_SIMULATION: '' });
  assert.equal(r.code, 2);
  assert.match(r.out, /refuses approvals it can tell come from an agent/);
  assert.match(p.approve(), /approved: pagecheck/);
  r = p.run(['import', src]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /"pagecheck": NOT CHECKED ON THIS MAC: page needs a browser/);
  assert.match(r.out, /modjolt vm setup/, 'the opt-in is named');
  assert.doesNotMatch(r.out, /✓ "pagecheck": VERIFIED/);
  assert.match(p.run(['status']).out, /pagecheck\s+NOT CHECKED ON THIS MAC/);
  assert.match(p.run(['show', 'pagecheck']).out, /^pagecheck: NOT CHECKED ON THIS MAC/m);
  assert.match(p.run(['use']).out, /NOT CHECKED ON THIS MAC/);
  // one command takes it out again
  r = p.run(['remove', 'pagecheck']);
  assert.equal(r.code, 0, r.out);
  assert.ok(!fs.existsSync(path.join(p.root, 'page.html')));
  // the person sets up the VM (stand-in driver), then the import goes on
  r = p.run(['vm', 'setup']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /N1 .*\n[\s\S]*N10 /);
  assert.match(r.out, /✓ ModJolt's Linux VM is set up/);
  r = p.run(['import', src]);
  assert.equal(r.code, 0, r.out);
  if (process.env.SHOW_VM_FLOW) console.log(r.out);
  assert.match(r.out, /✓ "pagecheck": VERIFIED \(Linux VM on this Mac\) — proven page/);
  assert.match(r.out, /ran in ModJolt's Linux VM on this Mac, not on macOS/);
  const st = p.run(['status']);
  assert.match(st.out, /pagecheck\s+VERIFIED \(Linux VM on this Mac\) · 1 proven · browser checks \(page\) ran in ModJolt's Linux VM/);
  assert.doesNotMatch(st.out, /pagecheck\s+VERIFIED\s+·/, 'never VERIFIED alone');
  assert.doesNotMatch(st.out, /not checked on this exact code yet/, 'a VM verdict holds for exactly this code');
  const js = JSON.parse(p.run(['status', '--json']).out);
  assert.equal(js.mods[0].state, 'vm-verified');
  assert.match(p.run(['show', 'pagecheck']).out, /^pagecheck: VERIFIED \(Linux VM on this Mac\) \(browser checks ran in Debian/m);
  // the native proof did not count a refused browser check as a failure without the mod
  const mj = JSON.parse(fs.readFileSync(path.join(p.root, '.apex', 'mods', 'pagecheck', 'mod.json'), 'utf8'));
  assert.equal(mj.proven.page, undefined, 'nothing is proven on the Mac by a check that could not run');
  const ex = p.run(['export', 'pagecheck', path.join(TMP, 'exports')]);
  assert.equal(ex.code, 0, ex.out);
  const readme = fs.readFileSync(path.join(TMP, 'exports', 'README.md'), 'utf8');
  // the runtime apart from where the checks ran: a VM check never reads as macOS, nor as the app running in a VM
  assert.match(readme, /\| Linux \| Debian 13 inside ModJolt's Linux VM on a Mac\. A VM is not hardware and not a desktop session\. \| [^|]*Environment: Linux Debian 13 \(arm64\), inside ModJolt's Linux VM on a Mac\./);
  assert.match(readme, /\| macOS \| Not recorded\. \| Not recorded on macOS itself\. The checks ran inside ModJolt's Linux VM \(see Linux\)\. \|/);
  const ev = JSON.parse(fs.readFileSync(path.join(TMP, 'exports', 'mod.json'), 'utf8')).evidence;
  assert.equal(ev.on.platform, 'linux-vm');
  assert.doesNotMatch(ev.on.os, /darwin/);
  assert.match(p.run(['use']).out, /browser checks of "pagecheck" ran in ModJolt's Linux VM on this Mac .*not browser-checked/);
  // a tampered verdict record does not count
  const vf = path.join(process.env.MODJOLT_STATE_HOME, 'vm-verdicts.json');
  const saved = fs.readFileSync(vf, 'utf8');
  const j = JSON.parse(saved);
  for (const v of Object.values(j.verdicts)) v.proven = [];
  fs.writeFileSync(vf, JSON.stringify(j));
  assert.doesNotMatch(p.run(['status']).out, /Linux VM on this Mac/);
  fs.writeFileSync(vf, saved);
  assert.match(p.run(['status']).out, /Linux VM on this Mac/);
  // hash binding: what it was verified with changes, and it is no longer VM-verified
  assert.equal(p.run(['config', 'install', 'true']).code, 0);
  assert.doesNotMatch(p.run(['status']).out, /Linux VM on this Mac/);
  // a verdict recorded with the stand-in (a simulation) counts nowhere else
  const out = p.run(['status'], { MODJOLT_OPERATOR_SIMULATION: '' }).out;
  assert.doesNotMatch(out, /Linux VM on this Mac/);
  r = p.run(['vm', 'remove']);
  assert.equal(r.code, 0, r.out);
  assert.ok(!fs.existsSync(path.join(p.home, 'vmhome')));
});

test('macOS: a VM report for other inputs, a report too large, or a clone that is not isolated counts for nothing (added, NOT CHECKED); a mod that did not pass in the VM stops the import; never a verdict', { skip: macOnly, timeout: 5 * 60 * 1000 }, () => {
  fs.rmSync(path.join(process.env.MODJOLT_STATE_HOME, 'vm-verdicts.json'), { force: true });
  for (const [mode, re] of [['wrongH', /report was not accepted: the report is for other inputs/], ['oversize', /larger than 64 KB/], ['notverified', /in the VM, "pagecheck" is NOT-VERIFIED/], ['mount', /isolation not as required: N1 mounts/]]) {
    const p = project(`closed-${mode}`);
    const src = theirMod();
    assert.equal(p.run(['import', src]).code, 2);
    assert.match(p.approve(), /approved: pagecheck/);
    assert.equal(p.run(['vm', 'setup']).code, 0);
    const r = p.run(['import', src], { FAKE_VM_MODE: mode });
    const failed = mode === 'notverified';
    assert.equal(r.code, failed ? 2 : 0, `${mode}: ${r.out}`);
    assert.match(r.out, re, mode);
    assert.match(r.out, /✗ "pagecheck" is not verified in ModJolt's Linux VM/);
    const st = p.run(['status']).out;
    if (failed) assert.match(st, /IN PROGRESS: import/, `${mode}: the import is not finished`);
    else assert.match(st, /pagecheck\s+NOT CHECKED ON THIS MAC/, mode);
    assert.doesNotMatch(st, /Linux VM on this Mac\)/);
    assert.ok(!fs.existsSync(path.join(process.env.MODJOLT_STATE_HOME, 'vm-verdicts.json')), `${mode}: no verdict recorded`);
    if (failed) assert.equal(p.run(['abort']).code, 0);
  }
});

test('the stand-in VM is honoured only in a simulation: outside one, ModJolt uses Lima or nothing', () => {
  const r = spawnSync('node', [BIN, 'vm', 'status', '--json'], { cwd: TMP, encoding: 'utf8', env: { ...process.env, MODJOLT_OPERATOR_SIMULATION: '', MODJOLT_VM_DRIVER: FAKE, MODJOLT_VM_HOME: path.join(TMP, 'nosim') } });
  assert.equal(JSON.parse(r.stdout).ready, false);
  assert.ok(!fs.existsSync(path.join(TMP, 'nosim', 'fake.json')), 'the stand-in was not loaded');
});

test('F-C001: a VM folder so deep that Lima\'s socket path reaches 104 bytes stops vm setup before anything is made, naming the limit and the length', () => {
  assert.equal(vm.socketPathProblem('/Users/amitspitzer/.modjolt-vm/lima'), '', 'a typical home is fine');
  // the report's path: /Users/amitspitzer/ModJoltWork/growth/field/rc3-retest/home/.modjolt-vm/lima (115 bytes with modjolt-base)
  const deep = '/Users/amitspitzer/ModJoltWork/growth/field/rc3-retest/home/.modjolt-vm/lima';
  assert.match(vm.socketPathProblem(deep), /would be 121 bytes .*modjolt-run-000000\/ssh\.sock\.0{16}\); macOS allows less than 104/);
  // the edge: 103 bytes passes, 104 does not
  const fixed = '/modjolt-run-000000/ssh.sock.0000000000000000'.length;
  assert.equal(vm.socketPathProblem(`/${'a'.repeat(103 - fixed - 1)}`), '');
  assert.match(vm.socketPathProblem(`/${'a'.repeat(104 - fixed - 1)}`), /would be 104 bytes/);
  // through the command, with the stand-in VM (nothing real is ever started here)
  // a stand-in that keeps Lima's folder layout and records anything it is asked to do
  const asked = path.join(TMP, 'deep-asked');
  const lima = path.join(TMP, 'fake-lima-layout.mjs');
  fs.writeFileSync(lima, `import fs from 'node:fs';\nconst rec = (x) => () => { fs.appendFileSync(${JSON.stringify(asked)}, x + '\\n'); return { code: 1, out: '', err: 'stand-in' }; };\nexport default () => ({ kind: 'stand-in', limaPaths: true, list: () => [], version: () => [2, 3, 1], configFiles: () => [], create: rec('create'), start: rec('start'), clone: rec('clone'), remove: rec('remove'), shell: rec('shell'), copyIn: rec('copyIn'), stop: rec('stop') });\n`);
  const home = path.join(TMP, 'deep', 'x'.repeat(60), 'vmhome');
  const r = spawnSync('node', [BIN, 'vm', 'setup'], { cwd: TMP, encoding: 'utf8', env: { ...process.env, ...SIM, MODJOLT_VM_DRIVER: lima, MODJOLT_VM_HOME: home } });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stdout + r.stderr, /Lima's socket path for the VM would be \d+ bytes .*macOS allows less than 104.*Nothing was created/s);
  assert.match(r.stdout + r.stderr, /MODJOLT_VM_HOME=/);
  assert.ok(!fs.existsSync(home), 'nothing was created');
  assert.ok(!fs.existsSync(asked), 'the stand-in VM was not asked to do anything');
});
