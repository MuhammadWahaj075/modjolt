// Config overlays (src/overlay.mjs): mods that are the user's own configuration files. The real CLI
// against a small "dotfiles" app whose user-config template is config/, installed into a stand-in
// home folder: pinned to the installed version, written only when verified, undone exactly, put
// back after a failure part way or a killed process, and checks that refuse to run unisolated.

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
const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mj-overlay-'));
const HOME = path.join(TMP, 'home');
const UP = path.join(TMP, 'upstream', 'dots');
const VERSION = path.join(TMP, 'installed-version');
const ENV = { ...process.env, HOME, MODJOLT_UNTRUSTED_HOME: path.join(TMP, 'zones'), MODJOLT_STATE_HOME: path.join(TMP, 'state'), APEX_HOME: path.join(HOME, 'modjolt'), MODJOLT_OPERATOR_SIMULATION: '' };
const G = 'git -c user.name=t -c user.email=t@t -c commit.gpgsign=false';
const sh = (cwd, cmd) => { const r = spawnSync('/bin/sh', ['-c', cmd], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, `${cmd}\n${r.stdout}${r.stderr}`); return r.stdout; };
const ROOT = path.join(HOME, 'modjolt', 'dots');
const mj = (args, env = {}) => { const r = spawnSync('node', [BIN, ...args], { cwd: fs.existsSync(ROOT) ? ROOT : TMP, encoding: 'utf8', env: { ...ENV, ...env } }); return { code: r.status, signal: r.signal, out: r.stdout + r.stderr }; };
const ok = (r) => { assert.equal(r.code, 0, r.out); return r; };
const hash = (f) => (fs.existsSync(f) ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : null);
const MAIN = path.join(HOME, '.config', 'app', 'main.conf');
const EXTRA = path.join(HOME, '.config', 'app', 'extra.conf');
const TEMPLATE = 'color = blue\nsize = 10\nfont = mono\nspeed = 1\n# add your own below\n';
// the user's own file: their change at the top, the template's end as shipped
const USERS = 'color = green   # mine\nsize = 10\nfont = mono\nspeed = 1\n# add your own below\n';

before(() => {
  fs.mkdirSync(UP, { recursive: true });
  sh(UP, 'git init -q -b main && mkdir -p config/app bin');
  fs.writeFileSync(path.join(UP, 'config/app/main.conf'), TEMPLATE);
  fs.writeFileSync(path.join(UP, 'bin/dots'), '#!/bin/sh\necho dots\n');
  sh(UP, `git add -A && ${G} commit -qm v1 && git tag v1.0`);
  fs.mkdirSync(path.dirname(MAIN), { recursive: true });
  fs.writeFileSync(MAIN, USERS);
  fs.writeFileSync(VERSION, 'dots 1.0-1\n');
});

test('a config overlay: pinned, verified, installed into the user folder, undone exactly, recovered after a failure', { skip: NO_SANDBOX }, () => {
  ok(mj(['get', UP, '--ref', 'v1.0']));
  assert.match(mj(['use', '--overlay']).out, /not a config overlay/);
  assert.match(mj(['config', 'overlay', 'config', '/etc']).out, /inside the home folder/);
  ok(mj(['config', 'overlay', 'config', '~/.config']));
  ok(mj(['config', 'version', `cat '${VERSION}'`]));
  ok(mj(['new', 'extra', 'Load an extra file of my own from the app config.']));
  const checks = path.join(ROOT, '.apex/mods/extra/checks');
  // the check reads the copy's template (never the user's real files)
  fs.writeFileSync(path.join(checks, 'loads.sh'), 'grep -qx "include extra.conf" config/app/main.conf && test "$(cat config/app/extra.conf)" = "speed = 3"\n');
  ok(mj(['check', 'add', 'loads', 'sh "$MODJOLT_CHECKS/loads.sh"']));
  fs.writeFileSync(path.join(ROOT, 'config/app/extra.conf'), 'speed = 3\n');
  fs.appendFileSync(path.join(ROOT, 'config/app/main.conf'), 'include extra.conf\n');
  assert.match(ok(mj(['save', 'extra'])).out, /VERIFIED/);

  // not pinned yet: nothing written
  assert.match(mj(['use', '--overlay']).out, /not recorded which installed version/);
  ok(mj(['config', 'version', '--pin']));
  const mainBefore = hash(MAIN);

  // a failure part way: everything written goes back at once
  const failed = mj(['use', '--overlay'], { MODJOLT_TEST_OVERLAY_FAIL: '1:throw' });
  assert.equal(failed.code, 1, failed.out);
  assert.match(failed.out, /every file already written is back as it was/);
  assert.equal(hash(MAIN), mainBefore);
  assert.equal(fs.existsSync(EXTRA), false);

  // a killed process part way: the next command in the copy puts every file back
  const killed = mj(['use', '--overlay'], { MODJOLT_TEST_OVERLAY_FAIL: '1:kill' });
  assert.equal(killed.signal, 'SIGKILL', killed.out);
  assert.ok(fs.existsSync(EXTRA) && hash(MAIN) === mainBefore, 'killed after the first file: one written, one not');
  // the next command (status, here) puts every file back
  assert.match(mj(['status']).out, /did not finish; every file it touched is back/);
  assert.equal(fs.existsSync(EXTRA), false);
  const again = ok(mj(['use', '--overlay']));
  assert.match(again.out, /installed into ~\/\.config/);
  assert.equal(fs.readFileSync(MAIN, 'utf8'), `${USERS}include extra.conf\n`, "the mod's line, added to the user's own file (their change kept)");
  assert.equal(fs.readFileSync(EXTRA, 'utf8'), 'speed = 3\n');
  assert.match(mj(['status']).out, /overlay: installed in ~\/\.config\/app\/extra\.conf, ~\/\.config\/app\/main\.conf/);

  // the installed app changes version: not verified there, and nothing is written for it
  fs.writeFileSync(VERSION, 'dots 1.1-1\n');
  assert.match(mj(['status']).out, /NOT verified on that version/);
  assert.match(mj(['use', '--overlay']).out, /not the one this copy was verified on; nothing was written/);
  fs.writeFileSync(VERSION, 'dots 1.0-1\n');

  // the user changed a file ModJolt wrote: undo refuses and changes nothing
  fs.appendFileSync(EXTRA, 'mine = 1\n');
  const refused = mj(['use', '--off']);
  assert.equal(refused.code, 1, refused.out);
  assert.match(refused.out, /Changed since ModJolt wrote them/);
  assert.equal(fs.readFileSync(EXTRA, 'utf8'), 'speed = 3\nmine = 1\n');
  fs.writeFileSync(EXTRA, 'speed = 3\n');

  // undo: exactly the files as they were
  assert.match(ok(mj(['use', '--off'])).out, /exactly as before ModJolt wrote them/);
  assert.equal(hash(MAIN), mainBefore);
  assert.equal(fs.existsSync(EXTRA), false);
});

test('a config overlay installs only the user-config template, and its checks never run unisolated', { skip: NO_SANDBOX }, () => {
  // a mod that also changes the app's own files is never written into the user folder
  ok(mj(['new', 'tool', 'The dots command says hi.']));
  fs.writeFileSync(path.join(ROOT, '.apex/mods/tool/checks/hi.sh'), 'grep -q hi bin/dots\n');
  ok(mj(['check', 'add', 'hi', 'sh "$MODJOLT_CHECKS/hi.sh"']));
  // no sandbox: the checks of a config overlay are not run at all (fail closed)
  const n = mj(['check', 'tool'], { APEX_TEST_NO_SANDBOX: '1' });
  assert.notEqual(n.code, 0, n.out);
  assert.match(n.out, /checks of a config overlay run only isolated/);
  fs.writeFileSync(path.join(ROOT, 'bin/dots'), '#!/bin/sh\necho hi\n');
  assert.match(ok(mj(['save', 'tool'])).out, /VERIFIED/);
  const r = mj(['use', '--overlay']);
  assert.match(r.out, /outside the user-config template \(config\/\): bin\/dots/);
  assert.equal(fs.existsSync(EXTRA), false);
});
