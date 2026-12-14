// The user-level installer: owned files only, idempotent, upgrade with rollback kept,
// clear blockers, and an uninstall that leaves the user's work alone.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'modjolt-install-'));
const NODE_DIR = path.dirname(process.execPath);

// an unpacked release: the repository's own files
function release(version) {
  const d = path.join(TMP, `release-${version}`);
  fs.mkdirSync(d, { recursive: true });
  for (const f of ['bin', 'src', 'skill', 'examples', 'README.md', 'install.sh']) fs.cpSync(path.join(REPO, f), path.join(d, f), { recursive: true });
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ ...pkg, version }, null, 2));
  return d;
}

function install(rel, home, args = [], extraEnv = {}) {
  const env = { HOME: home, PATH: `${path.join(home, '.local/bin')}:${NODE_DIR}:/usr/bin:/bin:/usr/sbin:/sbin`, ...extraEnv };
  const r = spawnSync('/bin/sh', [path.join(rel, 'install.sh'), ...args], { cwd: rel, env, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr, env };
}

test('fresh machine (no agent folder yet), twice, then an upgrade and an uninstall', () => {
  const home = path.join(TMP, 'h1');
  fs.mkdirSync(home);
  const r1 = install(release('9.0.0'), home);
  assert.equal(r1.code, 0, r1.out);
  assert.match(r1.out, /installed/);
  const bin = path.join(home, '.local/bin/modjolt');
  const v = spawnSync(bin, ['--version'], { env: r1.env, encoding: 'utf8' });
  assert.equal(v.stdout.trim(), '9.0.0');
  assert.ok(!fs.existsSync(path.join(home, '.local/bin/apex')), 'a new installation has only the modjolt command');
  // the same again changes nothing and does not fail
  const r2 = install(release('9.0.0'), home);
  assert.equal(r2.code, 0, r2.out);
  assert.match(r2.out, /already installed/);
  // upgrade: the new version runs, the previous one is kept for rollback
  const r3 = install(release('9.1.0'), home);
  assert.equal(r3.code, 0, r3.out);
  assert.match(r3.out, /previous: 9\.0\.0/);
  assert.equal(spawnSync(bin, ['--version'], { env: r1.env, encoding: 'utf8' }).stdout.trim(), '9.1.0');
  assert.ok(fs.existsSync(path.join(home, '.local/share/modjolt/9.0.0')));
  // the user's work, made meanwhile, survives an uninstall
  fs.mkdirSync(path.join(home, 'modjolt', 'exports'), { recursive: true });
  fs.writeFileSync(path.join(home, 'modjolt', 'exports', 'keep.txt'), 'mine');
  const u = install(release('9.1.0'), home, ['--uninstall']);
  assert.equal(u.code, 0, u.out);
  assert.ok(!fs.existsSync(bin));
  assert.ok(!fs.existsSync(path.join(home, '.local/share/modjolt')));
  assert.equal(fs.readFileSync(path.join(home, 'modjolt', 'exports', 'keep.txt'), 'utf8'), 'mine');
  assert.match(u.out, /Kept: your app copies, their mods, exports and approvals/, 'uninstall says what it keeps');
});

test('never replaces a program, a skill or an apps folder it did not make (an unrelated Apex tool included)', () => {
  const home = path.join(TMP, 'h2');
  fs.mkdirSync(path.join(home, '.local/bin'), { recursive: true });
  // an unrelated tool called apex, its skill and its folder: none of it is ModJolt's
  fs.writeFileSync(path.join(home, '.local/bin/apex'), '#!/bin/sh\necho someone elses apex\n', { mode: 0o755 });
  const oldName = path.join(home, '.claude/skills/apex-mods/SKILL.md');
  fs.mkdirSync(path.dirname(oldName), { recursive: true });
  fs.writeFileSync(oldName, '---\nname: apex-mods\n---\nmine\n');
  const skill = path.join(home, '.claude/skills/modjolt/SKILL.md');
  fs.mkdirSync(path.dirname(skill), { recursive: true });
  // the same name, but not made by the installer (no mark): still someone else's
  fs.writeFileSync(skill, '---\nname: modjolt\n---\nmine\n');
  fs.mkdirSync(path.join(home, 'apex', 'notes'), { recursive: true });
  fs.writeFileSync(path.join(home, 'apex', 'notes', 'a.txt'), 'not ModJolt');
  const r = install(release('9.0.0'), home);
  assert.equal(r.code, 0, r.out);
  assert.equal(fs.readFileSync(path.join(home, '.local/bin/apex'), 'utf8'), '#!/bin/sh\necho someone elses apex\n');
  assert.ok(fs.existsSync(path.join(home, '.local/bin/modjolt')));
  assert.doesNotMatch(r.out, /'apex'/, 'an apex command that is not ours is not mentioned as ours');
  assert.match(r.out, /not made by ModJolt; left alone/);
  assert.equal(fs.readFileSync(skill, 'utf8'), '---\nname: modjolt\n---\nmine\n');
  assert.equal(fs.readFileSync(oldName, 'utf8'), '---\nname: apex-mods\n---\nmine\n');
  // a folder called ~/apex without ModJolt's records is not taken as ModJolt's apps folder
  const home2 = spawnSync(process.execPath, ['-e', `import(${JSON.stringify(path.join(home, '.local/share/modjolt/current/src/project.mjs'))}).then((m) => console.log(m.apexHome()))`], { env: { ...r.env }, encoding: 'utf8' });
  assert.equal(home2.stdout.trim(), path.join(home, 'modjolt'));
  install(release('9.0.0'), home, ['--uninstall']);
  assert.ok(fs.existsSync(path.join(home, '.local/bin/apex')), 'uninstall leaves it too');
  assert.ok(fs.existsSync(skill));
  assert.ok(fs.existsSync(oldName));
  assert.equal(fs.readFileSync(path.join(home, 'apex', 'notes', 'a.txt'), 'utf8'), 'not ModJolt');
});

test('a modjolt command that is not ours stops the installation and is left alone', () => {
  const home = path.join(TMP, 'h2b');
  fs.mkdirSync(path.join(home, '.local/bin'), { recursive: true });
  fs.writeFileSync(path.join(home, '.local/bin/modjolt'), '#!/bin/sh\necho other\n', { mode: 0o755 });
  const r = install(release('9.0.0'), home);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /exists and was not made by this installer/);
  assert.match(r.out, /NEXT:/);
  assert.equal(fs.readFileSync(path.join(home, '.local/bin/modjolt'), 'utf8'), '#!/bin/sh\necho other\n');
});

test('upgrade from a version before the rename: its own apex command, skill, notes and apps folder are carried over', () => {
  const home = path.join(TMP, 'h-legacy');
  const bindir = path.join(home, '.local/bin');
  fs.mkdirSync(bindir, { recursive: true });
  // what an earlier installation left: an apex launcher with the installer's mark, the apex-mods skill
  // with its mark, and an app copy in ~/apex with old-named notes and an approvals record
  fs.writeFileSync(path.join(bindir, 'apex'), '#!/bin/sh\n# made by the modjolt installer\nexec node "/nowhere/current/bin/apex.mjs" "$@"\n', { mode: 0o755 });
  const oldSkill = path.join(home, '.claude/skills/apex-mods/SKILL.md');
  fs.mkdirSync(path.dirname(oldSkill), { recursive: true });
  fs.writeFileSync(oldSkill, '---\nname: apex-mods\n---\nold guide\n<!-- apex-mods -->\n');
  const app = path.join(home, 'apex', 'greeter');
  fs.mkdirSync(path.join(app, '.apex'), { recursive: true });
  fs.writeFileSync(path.join(app, '.apex', 'apex.json'), '{}\n');
  fs.writeFileSync(path.join(home, 'apex', '.approvals.json'), '{"format":1,"approvals":{}}\n');
  const oldNote = path.join(app, '.cursor/rules/apex-mods.mdc');
  fs.mkdirSync(path.dirname(oldNote), { recursive: true });
  fs.writeFileSync(oldNote, '<!-- apex-mods -->\nold note\n');
  fs.writeFileSync(path.join(app, 'AGENTS.md'), 'the app\'s own file\n');
  const r = install(release('9.2.0'), home);
  assert.equal(r.code, 0, r.out);
  // both commands run the new version; the new skill replaces the old one
  assert.equal(spawnSync(path.join(bindir, 'modjolt'), ['--version'], { env: r.env, encoding: 'utf8' }).stdout.trim(), '9.2.0');
  assert.equal(spawnSync(path.join(bindir, 'apex'), ['--version'], { env: r.env, encoding: 'utf8' }).stdout.trim(), '9.2.0');
  assert.match(r.out, /kept up to date for your existing scripts/);
  assert.ok(!fs.existsSync(oldSkill), 'the old-named skill (ours by its mark) is gone');
  assert.match(fs.readFileSync(path.join(home, '.claude/skills/modjolt/SKILL.md'), 'utf8'), /^---\nname: modjolt/);
  // the notes ModJolt wrote in the app folder now carry the new names (the app's own AGENTS.md untouched)
  assert.ok(!fs.existsSync(oldNote), 'the old-named note is replaced');
  // no Cursor on this machine: the Cursor rule ModJolt wrote earlier is not renamed but taken away (F-C007)
  assert.ok(!fs.existsSync(path.join(app, '.cursor')), 'no Cursor rule for someone who does not use Cursor');
  assert.ok(!fs.existsSync(path.join(app, '.git')), 'no git folder is made in a folder that is not a repository');
  // the apps folder stays where the existing apps and approvals are
  const h = spawnSync(process.execPath, ['-e', `import(${JSON.stringify(path.join(home, '.local/share/modjolt/current/src/project.mjs'))}).then((m) => console.log(m.apexHome()))`], { env: { ...r.env }, encoding: 'utf8' });
  assert.equal(h.stdout.trim(), path.join(home, 'apex'));
  // uninstall: both commands go, notes with our mark go (old names too), the app and its own files stay
  const u = install(release('9.2.0'), home, ['--uninstall']);
  assert.equal(u.code, 0, u.out);
  assert.ok(!fs.existsSync(path.join(bindir, 'apex')) && !fs.existsSync(path.join(bindir, 'modjolt')));
  assert.ok(!fs.existsSync(oldNote) && !fs.existsSync(path.join(app, '.cursor/rules/modjolt.mdc')), u.out);
  assert.equal(fs.readFileSync(path.join(app, 'AGENTS.md'), 'utf8'), 'the app\'s own file\n');
  assert.ok(fs.existsSync(path.join(app, '.apex', 'apex.json')));
  assert.ok(fs.existsSync(path.join(home, 'apex', '.approvals.json')));
});

test('a Claude Code folder gets the skill, and uninstall takes only that', () => {
  const home = path.join(TMP, 'h3');
  fs.mkdirSync(path.join(home, '.claude', 'skills', 'other'), { recursive: true });
  fs.writeFileSync(path.join(home, '.claude', 'skills', 'other', 'SKILL.md'), 'other skill\n');
  const r = install(release('9.0.0'), home);
  assert.equal(r.code, 0, r.out);
  const skill = path.join(home, '.claude/skills/modjolt/SKILL.md');
  assert.match(fs.readFileSync(skill, 'utf8'), /^---\nname: modjolt/);
  assert.match(fs.readFileSync(skill, 'utf8'), /Run it as: `modjolt`/, 'the guide names the installed command, not a versioned path');
  install(release('9.0.0'), home, ['--uninstall']);
  assert.ok(!fs.existsSync(skill));
  assert.ok(fs.existsSync(path.join(home, '.claude', 'skills', 'other', 'SKILL.md')));
});

test('missing prerequisites and a read-only home stop with the next step, changing nothing', () => {
  const home = path.join(TMP, 'h4');
  fs.mkdirSync(home);
  const rel = release('9.0.0');
  const noNode = spawnSync('/bin/sh', [path.join(rel, 'install.sh')], { cwd: rel, env: { HOME: home, PATH: '/usr/bin:/bin' }, encoding: 'utf8' });
  if (!fs.existsSync('/usr/bin/node') && !fs.existsSync('/bin/node')) {
    assert.notEqual(noNode.status, 0);
    assert.match(noNode.stderr, /Node\.js 20 or newer is needed/);
    assert.match(noNode.stderr, /NEXT:/);
    assert.ok(!fs.existsSync(path.join(home, '.local')));
  }
  const ro = path.join(TMP, 'ro');
  fs.mkdirSync(ro);
  fs.chmodSync(ro, 0o555);
  const r = install(rel, ro);
  fs.chmodSync(ro, 0o755);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /cannot write/);
  assert.match(r.out, /NEXT:/);
});

test('Claude Code installed but never started: its skill is still placed where its first session will find it', () => {
  const home = path.join(TMP, 'h5');
  const fake = path.join(TMP, 'fakebin');
  fs.mkdirSync(fake, { recursive: true });
  fs.writeFileSync(path.join(fake, 'claude'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  fs.mkdirSync(home);
  const r = install(release('9.0.0'), home, [], { PATH: `${path.join(home, '.local/bin')}:${fake}:${NODE_DIR}:/usr/bin:/bin:/usr/sbin:/sbin` });
  assert.equal(r.code, 0, r.out);
  assert.ok(fs.existsSync(path.join(home, '.claude/skills/modjolt/SKILL.md')));
});

test('installing the version in use again keeps the real previous version and never deletes the folder in use', () => {
  const home = path.join(TMP, 'h-again');
  fs.mkdirSync(home);
  const data = path.join(home, '.local/share/modjolt');
  assert.equal(install(release('9.0.0'), home).code, 0);
  assert.equal(install(release('9.1.0'), home).code, 0);
  // the same version again, identical: rollback to 9.0.0 is still there
  const same = install(release('9.1.0'), home);
  assert.equal(same.code, 0, same.out);
  assert.match(same.out, /previous: 9\.0\.0/);
  assert.ok(fs.existsSync(path.join(data, '9.0.0')));
  // the same version number with different files: a folder of its own; the folder that was in
  // use is not deleted under a running command, and becomes the version to roll back to
  const changed = release('9.1.0');
  fs.appendFileSync(path.join(changed, 'src', 'util.mjs'), '\n// rebuilt\n');
  const r = install(changed, home);
  assert.equal(r.code, 0, r.out);
  assert.ok(fs.existsSync(path.join(data, '9.1.0', 'src', 'util.mjs')), 'the folder that was in use survives');
  assert.match(r.out, /previous: 9\.1\.0,/);
  assert.match(fs.readlinkSync(path.join(data, 'current')), /^9\.1\.0-\d+$/);
  assert.equal(spawnSync(path.join(home, '.local/bin/modjolt'), ['--version'], { env: r.env, encoding: 'utf8' }).stdout.trim(), '9.1.0');
});

test('with CLAUDE_CONFIG_DIR set, the skill goes where Claude Code reads it, and settings there are kept', () => {
  const home = path.join(TMP, 'h-ccd');
  const cfg = path.join(TMP, 'h-ccd-claude');
  fs.mkdirSync(path.join(cfg, 'skills', 'mine'), { recursive: true });
  fs.writeFileSync(path.join(cfg, 'skills', 'mine', 'SKILL.md'), 'mine\n');
  fs.writeFileSync(path.join(cfg, 'settings.json'), '{"permissions":{"allow":["Bash(ls:*)"]}}\n');
  const r = install(release('9.0.0'), home, [], { CLAUDE_CONFIG_DIR: cfg });
  assert.equal(r.code, 0, r.out);
  assert.ok(fs.existsSync(path.join(cfg, 'skills/modjolt/SKILL.md')));
  assert.ok(!fs.existsSync(path.join(home, '.claude/skills/modjolt/SKILL.md')));
  install(release('9.1.0'), home, [], { CLAUDE_CONFIG_DIR: cfg });
  install(release('9.1.0'), home, ['--uninstall'], { CLAUDE_CONFIG_DIR: cfg });
  assert.ok(!fs.existsSync(path.join(cfg, 'skills/modjolt/SKILL.md')));
  assert.equal(fs.readFileSync(path.join(cfg, 'skills', 'mine', 'SKILL.md'), 'utf8'), 'mine\n');
  assert.equal(fs.readFileSync(path.join(cfg, 'settings.json'), 'utf8'), '{"permissions":{"allow":["Bash(ls:*)"]}}\n');
});
