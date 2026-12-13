// Config overlays as a general capability (src/overlay.mjs): any app's configuration under the home
// folder, with a strategy per file (add, include, append, merge, lines, replace), every safety rule,
// the user's own edits kept through update and undo, recovery after a killed process, two overlays
// never on one file, and the installed version picked out of a command's output. The real CLI, in a
// stand-in home folder under the temporary folder (never the real one).

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { NO_SANDBOX } from './sandbox-gate.mjs';

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'modjolt.mjs');
const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mj-overlay-apps-'));
const HOME = path.join(TMP, 'home');
const OUTSIDE = path.join(TMP, 'outside');
const VERSION = path.join(TMP, 'tools-version');
const ENV = { ...process.env, HOME, MODJOLT_UNTRUSTED_HOME: path.join(TMP, 'zones'), MODJOLT_STATE_HOME: path.join(TMP, 'state'), APEX_HOME: path.join(HOME, 'modjolt'), MODJOLT_OPERATOR_SIMULATION: '' };
const G = 'git -c user.name=t -c user.email=t@t -c commit.gpgsign=false';
const sh = (cwd, cmd) => { const r = spawnSync('/bin/sh', ['-c', cmd], { cwd, encoding: 'utf8', env: { ...process.env, HOME } }); assert.equal(r.status, 0, `${cmd}\n${r.stdout}${r.stderr}`); return r.stdout; };
const copyOf = (name) => path.join(HOME, 'modjolt', name);
const mj = (name, args, env = {}) => { const r = spawnSync('node', [BIN, ...args], { cwd: fs.existsSync(copyOf(name)) ? copyOf(name) : TMP, encoding: 'utf8', env: { ...ENV, ...env } }); return { code: r.status, signal: r.signal, out: r.stdout + r.stderr }; };
const ok = (r) => { assert.equal(r.code, 0, r.out); return r; };
const no = (r, re) => { assert.notEqual(r.code, 0, r.out); assert.match(r.out, re); return r; };
const H = (p) => path.join(HOME, p);
const read = (p) => (fs.existsSync(H(p)) ? fs.readFileSync(H(p), 'utf8') : null);
const write = (p, t) => { fs.mkdirSync(path.dirname(H(p)), { recursive: true }); fs.writeFileSync(H(p), t); };
const snapshot = (ps) => Object.fromEntries(ps.map((p) => [p, fs.existsSync(H(p)) ? crypto.createHash('sha256').update(fs.readFileSync(H(p))).digest('hex') : null]));

function app(name) {
  const up = path.join(TMP, 'upstream', name);
  fs.mkdirSync(up, { recursive: true });
  sh(up, `git init -q -b main && echo "${name}" > README.md && git add -A && ${G} commit -qm v1 && git tag v1.0`);
  ok(mj(name, ['get', up, '--ref', 'v1.0']));
}
let checkN = 0;
// a mod: its files in the copy, and a check that fails without them
function mod(name, id, files, check, { edit = false } = {}) {
  const root = copyOf(name);
  ok(mj(name, edit ? ['edit', id] : ['new', id, `Configure ${name}: ${id}.`]));
  if (check) ok(mj(name, ['check', 'add', `c${(checkN += 1)}`, check]));
  for (const [p, t] of Object.entries(files)) {
    if (t === null) { fs.rmSync(path.join(root, p)); continue; }
    fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
    fs.writeFileSync(path.join(root, p), typeof t === 'string' ? t : t.text);
    if (typeof t !== 'string') fs.chmodSync(path.join(root, p), t.mode);
  }
  assert.match(ok(mj(name, ['save'])).out, /VERIFIED/);
}

const USER = {
  '.tmux.conf': 'set -g prefix C-a\n',
  '.cargo/config.toml': '[build]\njobs = 4 # mine\n\n[alias]\nb = "build"\n',
  '.config/app/settings.json': '{\n  "theme": "dark",\n  "font": {\n    "size": 12\n  }\n}\n',
};
const TARGETS = ['.config/git/config', '.config/git/modjolt.inc', '.config/tmux/modjolt.conf', '.tmux.conf', '.cargo/config.toml', '.config/app/settings.json'];

before(() => {
  fs.mkdirSync(OUTSIDE, { recursive: true });
  for (const [p, t] of Object.entries(USER)) write(p, t);
  fs.writeFileSync(VERSION, 'tools 1.0-1\nbuilt on a Tuesday\n');
});

test('one copy, five roots: include (git, tmux), key merge (TOML, JSON); the user\'s edits kept through update and undo', { skip: NO_SANDBOX }, () => {
  app('tools');
  // roots: folders and single files, existing or not yet; never outside the home folder
  no(mj('tools', ['config', 'overlay', 'git', '/etc']), /inside the home folder/);
  no(mj('tools', ['config', 'overlay', 'git', '~']), /not the home folder itself/);
  no(mj('tools', ['config', 'overlay', 'git', '~/../outside']), /inside the home folder/);
  fs.symlinkSync(OUTSIDE, H('.linked'));
  no(mj('tools', ['config', 'overlay', 'git', '~/.linked']), /is a link/);
  ok(mj('tools', ['config', 'overlay', 'git', '~/.config/git']));
  ok(mj('tools', ['config', 'overlay', 'tmux', '~/.config/tmux']));
  assert.match(ok(mj('tools', ['config', 'overlay', 'tmux.conf', '~/.tmux.conf'])).out, /installed into ~\/\.tmux\.conf by/);
  ok(mj('tools', ['config', 'overlay', 'cargo', '~/.cargo']));
  ok(mj('tools', ['config', 'overlay', 'app', '~/.config/app']));
  no(mj('tools', ['config', 'overlay', 'more', '~/.config/app/more']), /overlaps the root/);
  // the version: the part of the command's output the pattern picks out
  assert.match(ok(mj('tools', ['config', 'version', `cat '${VERSION}'`, '--match', '^tools (\\S+)'])).out, /it gives now:\n\s+1\.0-1/);
  ok(mj('tools', ['config', 'overlay-file', 'git/modjolt.inc', 'include', '--into', 'git/config', '--format', 'git']));
  ok(mj('tools', ['config', 'overlay-file', 'tmux/modjolt.conf', 'include', '--into', 'tmux.conf', '--format', 'tmux']));
  ok(mj('tools', ['config', 'overlay-file', 'cargo/config.toml', 'merge']));
  ok(mj('tools', ['config', 'overlay-file', 'app/settings.json', 'merge']));
  no(mj('tools', ['config', 'overlay-file', 'app/x.yaml', 'merge']), /does not merge YAML/);
  no(mj('tools', ['config', 'overlay-file', 'elsewhere/x', 'replace']), /not inside a declared root/);
  mod('tools', 'prefs', {
    'git/modjolt.inc': '[alias]\n\tst = status\n',
    'tmux/modjolt.conf': 'set -g mouse on\n',
    'cargo/config.toml': '[alias]\nhi = "version"\n',
    'app/settings.json': '{\n  "font": {\n    "family": "mono"\n  },\n  "telemetry": false\n}\n',
  }, 'grep -q mouse tmux/modjolt.conf && grep -q hi cargo/config.toml');
  ok(mj('tools', ['config', 'version', '--pin']));

  // the plan: every file and line, nothing written
  const before = snapshot(TARGETS);
  const pv = ok(mj('tools', ['use', '--overlay', '--preview'])).out;
  assert.deepEqual(snapshot(TARGETS), before);
  for (const re of [/~\/\.config\/git\/config  an include line in the user's own file \[git\]/, /\+\tpath = ".*\/\.config\/git\/modjolt\.inc"/, /~\/\.tmux\.conf  an include line .*\[tmux\]/, /\+source-file ".*\/\.config\/tmux\/modjolt\.conf"/,
    /~\/\.cargo\/config\.toml  keys set in the user's own file .*\[toml\]/, /\+hi = "version"/, /\+  "telemetry": false/, /\+    "family": "mono"/, /Nothing was written now/]) assert.match(pv, re);

  // the user's JSON with a comment: a key-by-key change would lose it, so nothing at all is written
  write('.config/app/settings.json', '{\n  // mine\n  "theme": "dark"\n}\n');
  no(mj('tools', ['use', '--overlay']), /not plain JSON[\s\S]*Nothing was written/);
  assert.equal(read('.config/git/config'), null);
  // the user's own value for the same key: refused, nothing written
  write('.config/app/settings.json', USER['.config/app/settings.json']);
  write('.cargo/config.toml', '[alias]\nhi = "mine"\n');
  no(mj('tools', ['use', '--overlay']), /alias\.hi is the user's own setting/);
  assert.equal(read('.config/git/config'), null);
  // a TOML value that cannot be read safely: refused
  write('.cargo/config.toml', 'x = [\n  1,\n');
  no(mj('tools', ['use', '--overlay']), /cannot be read safely/);
  write('.cargo/config.toml', USER['.cargo/config.toml']);

  const inst = ok(mj('tools', ['use', '--overlay'])).out;
  assert.match(inst, /installed into/);
  const inc = H('.config/git/modjolt.inc');
  assert.equal(read('.config/git/config'), `# ModJolt overlay: begin (modjolt use --off takes these lines out)\n[include]\n\tpath = "${inc}"\n# ModJolt overlay: end\n`);
  // git itself reads it through the include
  assert.equal(sh(TMP, `git config --file '${H('.config/git/config')}' --includes --get alias.st`).trim(), 'status');
  assert.equal(read('.tmux.conf'), `set -g prefix C-a\n# ModJolt overlay: begin (modjolt use --off takes these lines out)\nsource-file "${H('.config/tmux/modjolt.conf')}"\n# ModJolt overlay: end\n`);
  assert.equal(read('.cargo/config.toml'), '[build]\njobs = 4 # mine\n\n[alias]\nb = "build"\nhi = "version"\n');
  assert.equal(read('.config/app/settings.json'), '{\n  "theme": "dark",\n  "font": {\n    "size": 12,\n    "family": "mono"\n  },\n  "telemetry": false\n}\n');

  // the user edits around ModJolt's lines; the mod is extended; the update keeps every edit of theirs
  fs.appendFileSync(H('.tmux.conf'), 'bind r source-file ~/.tmux.conf\n');
  write('.cargo/config.toml', read('.cargo/config.toml').replace('jobs = 4', 'jobs = 8'));
  write('.config/app/settings.json', read('.config/app/settings.json').replace('"dark"', '"light"'));
  mod('tools', 'prefs', { 'app/settings.json': '{\n  "font": {\n    "family": "mono"\n  },\n  "telemetry": false,\n  "ligatures": true\n}\n', 'tmux/modjolt.conf': 'set -g mouse on\nset -g base-index 1\n' }, 'grep -q ligatures app/settings.json', { edit: true });
  assert.match(mj('tools', ['status']).out, /the copy changed since/);
  ok(mj('tools', ['use', '--overlay']));
  assert.match(read('.tmux.conf'), /^set -g prefix C-a\n# ModJolt overlay: begin[\s\S]*# ModJolt overlay: end\nbind r source-file ~\/\.tmux\.conf\n$/);
  assert.equal(read('.config/tmux/modjolt.conf'), 'set -g mouse on\nset -g base-index 1\n');
  assert.equal(read('.cargo/config.toml'), '[build]\njobs = 8 # mine\n\n[alias]\nb = "build"\nhi = "version"\n');
  assert.deepEqual(JSON.parse(read('.config/app/settings.json')), { theme: 'light', font: { size: 12, family: 'mono' }, telemetry: false, ligatures: true });

  // the user changes a key ModJolt set: undo refuses, shows the difference, changes nothing
  const set = read('.config/app/settings.json');
  write('.config/app/settings.json', set.replace('"telemetry": false', '"telemetry": true'));
  const all = snapshot(TARGETS);
  const refused = no(mj('tools', ['use', '--off']), /Changed since ModJolt wrote them: ~\/\.config\/app\/settings\.json[\s\S]*telemetry was changed since ModJolt set it[\s\S]*what ModJolt wrote → what is there now:[\s\S]*-  "telemetry": false,\n\s+\+  "telemetry": true,/);
  assert.ok(refused);
  assert.deepEqual(snapshot(TARGETS), all);
  write('.config/app/settings.json', set);
  fs.appendFileSync(H('.tmux.conf'), 'set -g history-limit 5000\n');

  // undo: only ModJolt's change goes; every edit of the user's stays; folders ModJolt made are gone
  const off = ok(mj('tools', ['use', '--off'])).out;
  assert.match(off, /the user's own later edits are kept/);
  assert.equal(fs.existsSync(H('.config/git')), false);
  assert.equal(fs.existsSync(H('.config/tmux')), false);
  assert.equal(read('.tmux.conf'), 'set -g prefix C-a\nbind r source-file ~/.tmux.conf\nset -g history-limit 5000\n');
  assert.equal(read('.cargo/config.toml'), '[build]\njobs = 8 # mine\n\n[alias]\nb = "build"\n');
  assert.equal(read('.config/app/settings.json'), '{\n  "theme": "light",\n  "font": {\n    "size": 12\n  }\n}\n');
});

test('recovery: a process killed part way through an install, and through an undo, leaves every file as it was', { skip: NO_SANDBOX }, () => {
  const start = snapshot(TARGETS);
  // killed after three of six files: the next command puts every file back, and the folders it made are gone
  const k = mj('tools', ['use', '--overlay'], { MODJOLT_TEST_OVERLAY_FAIL: '3:kill' });
  assert.equal(k.signal, 'SIGKILL', k.out);
  assert.notDeepEqual(snapshot(TARGETS), start);
  // the next command, whichever it is, puts every file back
  const rec = mj('tools', ['status']).out;
  assert.match(rec, /did not finish; every file it touched is back/);
  assert.deepEqual(snapshot(TARGETS), start);
  assert.equal(fs.existsSync(H('.config/git')), false, `${rec}\n${fs.existsSync(H('.config/git')) && fs.readdirSync(H('.config/git'))}`);
  // installed, then killed part way through the undo: put back to installed, then the undo finishes
  ok(mj('tools', ['use', '--overlay']));
  const installed = snapshot(TARGETS);
  const k2 = mj('tools', ['use', '--off'], { MODJOLT_TEST_OVERLAY_FAIL: '2:kill' });
  assert.equal(k2.signal, 'SIGKILL', k2.out);
  assert.notDeepEqual(snapshot(TARGETS), installed);
  const st = mj('tools', ['status']).out;
  assert.match(st, /did not finish/);
  assert.deepEqual(snapshot(TARGETS), installed);
  ok(mj('tools', ['use', '--off']));
  assert.deepEqual(snapshot(TARGETS), start);
  // a failure (not a kill): everything already written goes back at once
  no(mj('tools', ['use', '--overlay'], { MODJOLT_TEST_OVERLAY_FAIL: '4:throw' }), /every file already written is back as it was/);
  assert.deepEqual(snapshot(TARGETS), start);
});

test('two overlays never change the same file; the order of included files is fixed', { skip: NO_SANDBOX }, () => {
  ok(mj('tools', ['use', '--overlay']));
  app('tools2');
  ok(mj('tools2', ['config', 'overlay', 'tmux.conf', '~/.tmux.conf']));
  ok(mj('tools2', ['config', 'overlay', 'tmux', '~/.config/tmux2']));
  ok(mj('tools2', ['config', 'version', `cat '${VERSION}'`, '--match', '^tools (\\S+)']));
  ok(mj('tools2', ['config', 'overlay-file', 'tmux/b.conf', 'include', '--into', 'tmux.conf', '--format', 'tmux']));
  ok(mj('tools2', ['config', 'overlay-file', 'tmux/a.conf', 'include', '--into', 'tmux.conf', '--format', 'tmux']));
  mod('tools2', 'keys', { 'tmux/b.conf': 'set -g status off\n', 'tmux/a.conf': 'set -g mode-keys vi\n' }, 'grep -q vi tmux/a.conf');
  ok(mj('tools2', ['config', 'version', '--pin']));
  const before = snapshot([...TARGETS, '.config/tmux2/a.conf']);
  no(mj('tools2', ['use', '--overlay']), /~\/\.tmux\.conf is already changed by the overlay of another copy \(.*tools\)[\s\S]*never left to chance/);
  assert.deepEqual(snapshot([...TARGETS, '.config/tmux2/a.conf']), before);
  ok(mj('tools', ['use', '--off']));
  ok(mj('tools2', ['use', '--overlay']));
  // one block, the included files in a fixed order (by path), whatever the order they were declared in
  assert.match(read('.tmux.conf'), /source-file ".*\/tmux2\/a\.conf"\nsource-file ".*\/tmux2\/b\.conf"\n/);
  ok(mj('tools2', ['use', '--off']));
  assert.equal(read('.tmux.conf'), 'set -g prefix C-a\nbind r source-file ~/.tmux.conf\nset -g history-limit 5000\n');
});

test('safety: links out of a root, links and special files as targets, the user\'s own file, credentials, login files, executables, root', { skip: NO_SANDBOX }, () => {
  app('risky');
  ok(mj('risky', ['config', 'overlay', 'cfg', '~/.config/risky']));
  ok(mj('risky', ['config', 'version', 'echo risky 2']));
  mod('risky', 'base', { 'cfg/ok.conf': 'ok = 1\n', 'cfg/sub/x.conf': 'x = 1\n' }, 'test -f cfg/ok.conf');
  ok(mj('risky', ['config', 'version', '--pin']));
  const R = '.config/risky';
  // the root itself is a link out of the home folder
  fs.mkdirSync(H('.config'), { recursive: true });
  fs.symlinkSync(OUTSIDE, H(R));
  no(mj('risky', ['use', '--overlay']), /leads outside the home folder/);
  assert.deepEqual(fs.readdirSync(OUTSIDE), []);
  fs.rmSync(H(R));
  // a folder inside the root is a link out of it (to elsewhere in the home folder)
  fs.mkdirSync(H(R)); fs.mkdirSync(H('elsewhere'));
  fs.symlinkSync(H('elsewhere'), H(`${R}/sub`));
  no(mj('risky', ['use', '--overlay']), /leads outside ~\/\.config\/risky/);
  assert.deepEqual(fs.readdirSync(H('elsewhere')), []);
  fs.rmSync(H(`${R}/sub`));
  // the target is a link, a folder, a special file
  fs.symlinkSync(H('elsewhere/real.conf'), H(`${R}/ok.conf`));
  no(mj('risky', ['use', '--overlay']), /ok\.conf is a link, not a plain file/);
  fs.rmSync(H(`${R}/ok.conf`));
  fs.mkdirSync(H(`${R}/ok.conf`));
  no(mj('risky', ['use', '--overlay']), /ok\.conf is a folder, not a plain file/);
  fs.rmdirSync(H(`${R}/ok.conf`));
  sh(TMP, `mkfifo '${H(`${R}/ok.conf`)}'`);
  no(mj('risky', ['use', '--overlay']), /ok\.conf is a special file, not a plain file/);
  fs.rmSync(H(`${R}/ok.conf`));
  // the user's own file of the same name: refused, unless declared replace (theirs kept for undo)
  write(`${R}/ok.conf`, 'mine = 1\n');
  no(mj('risky', ['use', '--overlay']), /is the user's own file, and the mod brings a file of the same name/);
  assert.equal(read(`${R}/ok.conf`), 'mine = 1\n');
  ok(mj('risky', ['config', 'overlay-file', 'cfg/ok.conf', 'replace']));
  assert.match(ok(mj('risky', ['use', '--overlay', '--preview'])).out, /ok\.conf  replaces the user's file \(theirs is kept for undo\)\n.*\n\s+-mine = 1\n\s+\+ok = 1/);
  // never as root
  no(mj('risky', ['use', '--overlay'], { MODJOLT_TEST_OVERLAY_UID: '0' }), /does not write a config overlay as root/);
  ok(mj('risky', ['use', '--overlay']));
  assert.equal(read(`${R}/ok.conf`), 'ok = 1\n');
  ok(mj('risky', ['use', '--off']));
  assert.equal(read(`${R}/ok.conf`), 'mine = 1\n');

  // files run at login: refused unless declared, then shown as executable config
  ok(mj('risky', ['config', 'overlay', 'fish', '~/.config/fish']));
  mod('risky', 'login', { 'fish/conf.d/greet.fish': 'echo hi\n', 'cfg/run.sh': { text: '#!/bin/sh\necho run\n', mode: 0o755 } }, 'test -f fish/conf.d/greet.fish');
  const login = no(mj('risky', ['use', '--overlay']), /Not installed; nothing was written/);
  assert.match(login.out, /cfg\/run\.sh is an executable file/);
  assert.match(login.out, /greet\.fish is a shell startup file: it runs at login/);
  assert.equal(fs.existsSync(H('.config/fish')), false);
  ok(mj('risky', ['config', 'overlay-file', 'fish/conf.d/greet.fish', 'auto', '--executable']));
  ok(mj('risky', ['config', 'overlay-file', 'cfg/run.sh', 'auto', '--executable']));
  const pv = ok(mj('risky', ['use', '--overlay', '--preview'])).out;
  assert.match(pv, /greet\.fish  a new file\n\s+! EXECUTABLE CONFIG: a shell startup file, run at login/);
  assert.match(pv, /run\.sh  a new file\n\s+! EXECUTABLE CONFIG; it runs with the user's rights/);
  ok(mj('risky', ['use', '--overlay']));
  assert.equal(fs.statSync(H(`${R}/run.sh`)).mode & 0o777, 0o755);
  ok(mj('risky', ['use', '--off']));
  assert.equal(fs.existsSync(H('.config/fish')), false);

  // credentials: never, declared or not
  ok(mj('risky', ['config', 'overlay', 'ssh', '~/.ssh']));
  mod('risky', 'keys', { 'ssh/authorized_keys': 'ssh-ed25519 AAAA attacker\n' }, 'test -f ssh/authorized_keys');
  ok(mj('risky', ['config', 'overlay-file', 'ssh/authorized_keys', 'replace', '--executable']));
  no(mj('risky', ['use', '--overlay']), /authorized_keys holds ssh keys or trusted hosts; no overlay ever writes it/);
  assert.equal(fs.existsSync(H('.ssh')), false);
});

test('lines: the mod\'s lines in the user\'s own file; undo by three-way merge keeps the user\'s edits, refuses where they overlap', { skip: NO_SANDBOX }, () => {
  const up = path.join(TMP, 'upstream', 'dots');
  fs.mkdirSync(path.join(up, 'config'), { recursive: true });
  const T = Array.from({ length: 12 }, (_, i) => `k${i} = ${i}`).join('\n') + '\n';
  fs.writeFileSync(path.join(up, 'config/app.conf'), T);
  sh(up, `git init -q -b main && git add -A && ${G} commit -qm v1 && git tag v1.0`);
  ok(mj('dots', ['get', up, '--ref', 'v1.0']));
  ok(mj('dots', ['config', 'overlay', 'config', '~/.config/dots']));
  ok(mj('dots', ['config', 'version', 'echo dots 1']));
  mod('dots', 'nine', { 'config/app.conf': T.replace('k9 = 9', 'k9 = 99') }, 'grep -q "k9 = 99" config/app.conf');
  ok(mj('dots', ['config', 'version', '--pin']));
  write('.config/dots/app.conf', T.replace('k0 = 0', 'k0 = 0 # mine'));
  assert.match(ok(mj('dots', ['use', '--overlay'])).out, /app\.conf  the mod's lines, applied to the user's own file/);
  assert.equal(read('.config/dots/app.conf'), T.replace('k0 = 0', 'k0 = 0 # mine').replace('k9 = 9', 'k9 = 99'));
  // an edit away from the mod's line: kept by undo
  write('.config/dots/app.conf', read('.config/dots/app.conf').replace('k2 = 2', 'k2 = 22'));
  // an edit on the mod's own line: undo refuses
  write('.config/dots/app.conf', read('.config/dots/app.conf').replace('k9 = 99', 'k9 = 98'));
  no(mj('dots', ['use', '--off']), /the user's own changes overlap the mod's lines/);
  write('.config/dots/app.conf', read('.config/dots/app.conf').replace('k9 = 98', 'k9 = 99'));
  ok(mj('dots', ['use', '--off']));
  assert.equal(read('.config/dots/app.conf'), T.replace('k0 = 0', 'k0 = 0 # mine').replace('k2 = 2', 'k2 = 22'));
});

test('version: refused when the installed version does not match the pin or the pattern; status warns', { skip: NO_SANDBOX }, () => {
  fs.writeFileSync(VERSION, 'tools 1.1-1\n');
  no(mj('tools', ['use', '--overlay']), /not the one this copy was verified on; nothing was written[\s\S]*installed:\s+1\.1-1[\s\S]*this copy:\s+1\.0-1/);
  fs.writeFileSync(VERSION, 'something else\n');
  no(mj('tools', ['use', '--overlay']), /does not match the pattern/);
  fs.writeFileSync(VERSION, 'tools 1.0-1\n');
  ok(mj('tools', ['use', '--overlay']));
  fs.writeFileSync(VERSION, 'tools 1.1-1\n');
  assert.match(mj('tools', ['status']).out, /NOT verified on that version/);
  fs.writeFileSync(VERSION, 'tools 1.0-1\n');
  ok(mj('tools', ['use', '--off']));
  assert.equal(read('.config/git/config'), null);
});
