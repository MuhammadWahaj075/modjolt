// The creator flow's package (modjolt export): one README structure in the official page order, a community mod
// by its author and never "official", honest verification, evidence that never points at a missing picture, the
// author's own README text kept, licences and credits, dependency and duplicate notes, and what must never be
// published. Offline: a local app, a stand-in catalog, a stand-in GitHub API (files), and a `gh` that must never run.

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'modjolt.mjs');
const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'modjolt-creator-'));
process.env.MODJOLT_UNTRUSTED_HOME = path.join(TMP, 'untrusted-zones');
process.env.MODJOLT_STATE_HOME = path.join(TMP, 'state');
const UP = path.join(TMP, 'upstream', 'counter');
const G = 'git -c user.name=t -c user.email=t@t -c commit.gpgsign=false';
const FAKE_BIN = path.join(TMP, 'bin');
const GH_RAN = path.join(TMP, 'gh-ran');
const API = path.join(TMP, 'api'); // what anyone can see on the stand-in GitHub: nothing, unless a test adds it
const CATALOG = path.join(TMP, 'catalog.json');
const sh = (cwd, cmd) => { const r = spawnSync('/bin/sh', ['-c', cmd], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, `${cmd}\n${r.stdout}${r.stderr}`); return r.stdout; };
const ENV = (home) => ({ ...process.env, APEX_HOME: home, PATH: `${FAKE_BIN}:${process.env.PATH}`, GH_CONFIG_DIR: path.join(TMP, 'no-gh-login'), MODJOLT_GITHUB_API: `file://${API}`, MODJOLT_CATALOG: CATALOG });
const ok = (r) => { assert.equal(r.code, 0, r.out); return r; };
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');

const APP = `#!/bin/sh\nif [ "$1" = "--count" ]; then echo 3; exit; fi\necho hello\n`;

before(() => {
  fs.mkdirSync(FAKE_BIN, { recursive: true });
  // export needs no GitHub at all: a gh that is ever started leaves a mark
  fs.writeFileSync(path.join(FAKE_BIN, 'gh'), `#!/bin/sh\necho "$@" >> "${GH_RAN}"\nexit 1\n`, { mode: 0o755 });
  fs.mkdirSync(path.join(API, 'repos'), { recursive: true });
  fs.mkdirSync(UP, { recursive: true });
  sh(UP, 'git init -q -b main');
  fs.writeFileSync(path.join(UP, 'app'), APP);
  fs.writeFileSync(path.join(UP, 'LICENSE'), 'MIT License\n\nPermission is hereby granted, free of charge, to any person\n');
  sh(UP, `git add -A && ${G} commit -q -m v1 && git tag v1.0`);
  // a published mod for the same app already exists in the (stand-in) catalog
  fs.writeFileSync(CATALOG, JSON.stringify({ format: 1, mods: [{ id: 'twice', repo: 'someone/counter-twice', path: 'twice', app: UP, benefit: 'A --double style flag that prints twice the count.', topics: ['counter-mod'], pins: [{ commit: 'b'.repeat(40), supported: true }] }] }));
});

function project(name) {
  const home = path.join(TMP, name);
  const run = (cwd, ...a) => { const r = spawnSync('node', [BIN, ...a], { cwd, encoding: 'utf8', env: ENV(home) }); return { code: r.status, out: r.stdout + r.stderr }; };
  ok(run(TMP, 'get', UP, '--ref', 'v1.0'));
  const root = path.join(home, 'counter');
  return { home, root, run: (...a) => run(root, ...a) };
}
const edit = (p, from, to) => fs.writeFileSync(path.join(p.root, 'app'), read(p.root, 'app').replace(from, to));
function addDouble(p) {
  ok(p.run('new', 'double', 'A --double flag prints twice the count.'));
  ok(p.run('check', 'add', 'double', 'test "$(sh app --double)" = "6"'));
  ok(p.run('check', 'add', 'count', 'test "$(sh app --count)" = "3"'));
  edit(p, 'if [ "$1" = "--count" ]', 'if [ "$1" = "--double" ]; then echo 6; exit; fi\nif [ "$1" = "--count" ]');
  return ok(p.run('save'));
}
const sections = (md) => [...md.matchAll(/<!-- modjolt:begin ([a-z-]+) -->/g)].map((m) => m[1]);

test('creator 1, 4, 6, 10: a local-only package without GitHub: page in the official order, community by its author, transcript evidence, licences, a similar published mod named', () => {
  const q = project('local2');
  addDouble(q);
  const noPicture = path.join(TMP, 'pkg-transcript');
  // no transcript yet: the plain list of checks, never a picture that is not there
  const plain = ok(q.run('export', 'double', path.join(TMP, 'pkg-plain'), '--author', 'Ada'));
  assert.match(plain.out, /evidence on the page: the list of its checks/);
  assert.match(read(TMP, 'pkg-plain', 'README.md'), /No screenshot or terminal transcript was included/);
  assert.doesNotMatch(read(TMP, 'pkg-plain', 'README.md'), /!\[/);
  // a real run of the checks, recorded for the page
  assert.match(ok(q.run('check', 'double', '--transcript')).out, /transcript saved/);
  const r = ok(q.run('export', 'double', noPicture, '--author', 'Ada'));
  assert.ok(!fs.existsSync(GH_RAN), 'export never starts gh');
  const md = read(noPicture, 'README.md');
  assert.deepEqual(sections(md), ['title', 'problem', 'evidence', 'try', 'does', 'checks', 'licence', 'footer']);
  assert.match(md, /^<!-- modjolt:begin title -->\n# counter: A --double flag prints twice the count\n\n> \*\*Community mod by Ada\.\*\* Verified by the author on (macOS|Linux)/m);
  assert.match(md, /Verified by the author on [^\n]+ with ModJolt \S+ \(\d{4}-\d\d-\d\d\)\. Not reviewed or verified by ModJolt\. When you import it, ModJolt runs its checks again on your machine before anything is kept\./);
  assert.doesNotMatch(md, /official/i, 'an export never says official');
  assert.match(md, /## The problem\n\nA --double flag prints twice the count\./);
  assert.match(md, /## Evidence\n\nThe author's checks passing[^\n]*\n\n```text\n\$ modjolt check double\n  ✓ double/);
  assert.doesNotMatch(md, /!\[/, 'no picture, no image link');
  assert.ok(fs.existsSync(path.join(noPicture, 'evidence', 'transcript.txt')));
  assert.doesNotMatch(read(noPicture, 'evidence', 'transcript.txt'), new RegExp(TMP.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'no folder of this machine');
  assert.match(md, /\*\*Where it works\*\*[\s\S]*\| Verified by the author \|[\s\S]*\| Not verified \| The author did not run its checks there/);
  assert.match(md, /\*\*1\. Install ModJolt in Claude Code\*\* \(once\): `\/plugin install modjolt --marketplace modjolt\/modjolt`/);
  assert.match(md, /there is nothing to paste yet/);
  assert.doesNotMatch(md, /```text\nGive me/, 'no request before the pinned link exists');
  assert.match(md, /## Licence and attribution\n\n- Upstream: [^\n]*MIT; its licence file: \[UPSTREAM-LICENSE\]\(UPSTREAM-LICENSE\)/);
  assert.match(md, /This repository's own files \(checks, docs\) are MIT \(\[LICENSE\]\(LICENSE\)\), unless their author says otherwise/);
  assert.match(read(noPicture, 'LICENSE'), /^MIT License\n\nCopyright \(c\) \d{4} Ada\n/);
  assert.match(read(noPicture, 'UPSTREAM-LICENSE'), /^MIT License/);
  assert.match(md, /<!-- modjolt:begin footer -->\n---\n\nBuilt with \[ModJolt\]\(https:\/\/github\.com\/modjolt\/modjolt\)\./);
  // the listing for publish: required topics only, for an app that is not public
  const meta = JSON.parse(read(noPicture, 'mod.json'));
  assert.deepEqual(meta.listing.topics, ['vibe-modding', 'modjolt-mod']);
  assert.match(meta.listing.description, /^A --double flag prints twice the count: a community ModJolt mod for an app v1\.0, verified by its author on /);
  assert.match(r.out, /suggested topics: vibe-modding, modjolt-mod/);
  // 6: information, not a block
  assert.match(r.out, /a published mod may already do this: https:\/\/github\.com\/someone\/counter-twice\/tree\/b{40}\/twice/);
  // the footer can be left out
  const nf = path.join(TMP, 'pkg-nofooter');
  ok(q.run('export', 'double', nf, '--no-footer', '--own-license', 'Apache-2.0'));
  const md2 = read(nf, 'README.md');
  assert.doesNotMatch(md2, /Built with/);
  assert.match(md2, /own files \(checks, docs\) are Apache-2\.0\./);
  assert.ok(!fs.existsSync(path.join(nf, 'LICENSE')), 'no MIT text for files the author licensed otherwise');
  // the mod changed after the transcript: the page goes back to the check list, never a stale run
  ok(q.run('edit', 'double'));
  ok(q.run('check', 'add', 'hello', 'test "$(sh app)" = "hello"'));
  ok(q.run('save', 'double', '--reason', 'adds a guard only'));
  const st = ok(q.run('export', 'double', path.join(TMP, 'pkg-stale')));
  assert.match(st.out, /the saved transcript is of an earlier version of the mod/);
  assert.doesNotMatch(read(TMP, 'pkg-stale', 'README.md'), /```text\n\$ modjolt check/);
});

test('creator 4: real pictures in the mod\'s images/ folder are the evidence; an empty or missing file is never linked', () => {
  const p = project('pictures');
  addDouble(p);
  const imgs = path.join(p.root, '.apex', 'mods', 'double', 'images');
  fs.mkdirSync(imgs, { recursive: true });
  fs.writeFileSync(path.join(imgs, 'after.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
  fs.writeFileSync(path.join(imgs, 'broken.png'), '');
  const dest = path.join(TMP, 'pkg-pictures');
  ok(p.run('export', 'double', dest));
  const md = read(dest, 'README.md');
  assert.match(md, /## Evidence\n\n!\[counter with this mod\]\(images\/after\.png\)/);
  assert.doesNotMatch(md, /broken\.png/);
  for (const m of md.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) assert.ok(fs.existsSync(path.join(dest, m[1])), m[1]);
  assert.match(md, /> \*\*Community mod\.\*\*/, 'no author given: no name invented');
});

test('creator 7: a mod that is not verified says NOT VERIFIED everywhere, never "verified"', () => {
  const p = project('unverified');
  ok(p.run('new', 'note', 'Prints hello as before (no check detects a change).'));
  ok(p.run('check', 'add', 'hello', 'test "$(sh app)" = "hello"'));
  fs.writeFileSync(path.join(p.root, 'NOTES'), 'a note\n');
  ok(p.run('save'));
  const dest = path.join(TMP, 'pkg-unverified');
  const r = ok(p.run('export', 'note', dest, '--author', 'Bo'));
  assert.match(r.out, /UNVERIFIED/);
  assert.match(r.out, /labelled NOT VERIFIED/);
  const md = read(dest, 'README.md');
  assert.match(md, /> \*\*Community mod by Bo\.\*\* \*\*NOT VERIFIED:\*\* no check detects what it changes\./);
  assert.match(md, /\| NOT VERIFIED \(UNVERIFIED\) \|/);
  assert.doesNotMatch(md, /Verified by the author|verified by the author/);
  assert.match(JSON.parse(read(dest, 'mod.json')).listing.description, /NOT VERIFIED by its author\.$/);
});

test('creator 9: re-export regenerates only ModJolt\'s marked sections; the author\'s text is kept; a README without markers is never overwritten', () => {
  const p = project('readme');
  addDouble(p);
  const dest = path.join(TMP, 'pkg-readme');
  ok(p.run('export', 'double', dest, '--author', 'Cy'));
  let md = read(dest, 'README.md');
  // the author adds their own words, edits inside a generated section and removes the footer
  md = md.replace('<!-- modjolt:begin problem -->', 'My own introduction, kept.\n\n<!-- modjolt:begin problem -->')
    .replace('## The problem', '## The problem\n\nEDITED INSIDE A MARKER')
    .replace(/<!-- modjolt:begin footer -->[\s\S]*?<!-- modjolt:end footer -->/, '') + '\n## Thanks\n\nTo my cat.\n';
  fs.writeFileSync(path.join(dest, 'README.md'), md);
  const again = ok(p.run('export', 'double', dest, '--author', 'Cy'));
  assert.match(again.out, /only ModJolt's marked sections were made again/);
  const now = read(dest, 'README.md');
  assert.match(now, /My own introduction, kept\.\n\n<!-- modjolt:begin problem -->/);
  assert.match(now, /## Thanks\n\nTo my cat\./);
  assert.doesNotMatch(now, /EDITED INSIDE A MARKER/, 'a marked section is ModJolt\'s');
  assert.doesNotMatch(now, /Built with/, 'a removed section stays removed');
  // a README the author wrote from scratch (no markers): never overwritten
  fs.writeFileSync(path.join(dest, 'README.md'), '# My double flag\n\nAll mine.\n');
  const own = ok(p.run('export', 'double', dest, '--author', 'Cy'));
  assert.match(own.out, /README\.md is your own \(it has no ModJolt markers\), so it was left as it is; the generated page is README\.modjolt\.md/);
  assert.equal(read(dest, 'README.md'), '# My double flag\n\nAll mine.\n');
  assert.match(read(dest, 'README.modjolt.md'), /<!-- modjolt:begin title -->/);
  // the author's own LICENSE in the folder stays
  fs.writeFileSync(path.join(dest, 'LICENSE'), 'my licence\n');
  ok(p.run('export', 'double', dest, '--author', 'Cy'));
  assert.equal(read(dest, 'LICENSE'), 'my licence\n');
});

test('creator 5, 10: a mod built on others lists them pinned and credited; an unreachable parent warns on export (it still works locally)', () => {
  const p = project('deps');
  addDouble(p);
  ok(p.run('new', 'triple', 'A --triple flag prints nine. It builds on double.', '--on', 'double'));
  ok(p.run('check', 'add', 'triple', 'test "$(sh app --triple)" = "9"'));
  edit(p, 'if [ "$1" = "--double" ]', 'if [ "$1" = "--triple" ]; then echo 9; exit; fi\nif [ "$1" = "--double" ]');
  ok(p.run('save'));
  const local = ok(p.run('export', 'triple', path.join(TMP, 'pkg-deps-local')));
  assert.match(local.out, /! "double" has no public address: this export works here, but modjolt publish refuses until "double" is published/);
  // the parent came from a GitHub repository that is now private, missing or deleted
  const mj = path.join(p.root, '.apex', 'mods', 'double', 'mod.json');
  const m = JSON.parse(read(mj));
  fs.writeFileSync(mj, JSON.stringify({ ...m, author: 'Ada', origin: { source: `https://github.com/ada/counter-double/tree/${'c'.repeat(40)}`, hash: 'd'.repeat(64) } }));
  const dest = path.join(TMP, 'pkg-deps');
  const r = ok(p.run('export', 'triple', dest, '--author', 'Bo'));
  assert.match(r.out, /! "double" comes from github\.com\/ada\/counter-double, which is private, missing or deleted: this export works here, but nobody else could install it, and modjolt publish refuses until it is public/);
  const meta = JSON.parse(read(dest, 'mod.json'));
  assert.deepEqual(meta.requires.map((x) => [x.id, x.source, x.hash, x.author]), [['double', `https://github.com/ada/counter-double/tree/${'c'.repeat(40)}`, 'd'.repeat(64), 'Ada']]);
  const md = read(dest, 'README.md');
  assert.match(md, /It builds on \[`double`\]\(https:\/\/github\.com\/ada\/counter-double\/tree\/c{40}\) by Ada, pinned to `d{12}`/);
  assert.match(md, /- Builds on: \[`double`\]\(https:\/\/github\.com\/ada\/counter-double\/tree\/c{40}\) by Ada/);
  // reachable again: no warning
  fs.mkdirSync(path.join(API, 'repos', 'ada'), { recursive: true });
  fs.writeFileSync(path.join(API, 'repos', 'ada', 'counter-double'), JSON.stringify({ private: false }));
  assert.doesNotMatch(ok(p.run('export', 'triple', dest, '--author', 'Bo')).out, /private, missing or deleted/);
});

test('creator 11: secrets, .env files, npm credentials and paths of this machine stop the export with file and line; unrelated files warn', () => {
  const p = project('leaks');
  addDouble(p);
  const md = path.join(p.root, '.apex', 'mods', 'double');
  const dest = path.join(TMP, 'pkg-leaks');
  fs.writeFileSync(path.join(md, 'notes.txt'), 'my notes\n');
  const warn = ok(p.run('export', 'double', dest));
  assert.match(warn.out, /! notes\.txt is not part of the mod .*modjolt publish refuses it/);
  for (const [file, body, what] of [
    ['.env', 'HELLO=1\n', /an environment file \(\.env\): \.env:1/],
    ['checks/.npmrc', 'registry=https://registry.npmjs.org/\n//registry.npmjs.org/:_authToken=abcdef0123456789\n', /npm registry credentials \(\.npmrc auth\): checks\/\.npmrc:2/],
    ['checks/key.txt', `x\n${'ghp_'}${'A'.repeat(36)}\n`, /a GitHub token: checks\/key\.txt:2/],
    ['checks/aws.txt', 'AKIAABCDEFGHIJKLMNOP\n', /an AWS access key: checks\/aws\.txt:1/],
    ['checks/home.sh', `cat ${os.homedir()}/notes\n`, /a path on this machine \(~\): checks\/home\.sh:1/],
  ]) {
    fs.mkdirSync(path.dirname(path.join(md, file)), { recursive: true });
    fs.writeFileSync(path.join(md, file), body);
    const r = p.run('export', 'double', path.join(TMP, `pkg-leak-${path.basename(file)}`));
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, /Not exported: it contains what should not leave this machine/);
    assert.match(r.out, what);
    assert.ok(!fs.existsSync(path.join(TMP, `pkg-leak-${path.basename(file)}`)), 'nothing was written');
    fs.rmSync(path.join(md, file));
  }
});

test('creator: a published mod\'s folder rendered by export is still a community page by its author, never "official"', async () => {
  const { packageFromFolder } = await import('../src/share.mjs');
  const src = path.join(TMP, 'arrived');
  fs.mkdirSync(path.join(src, 'checks'), { recursive: true });
  fs.writeFileSync(path.join(src, 'mod.json'), JSON.stringify({ apexMod: 2, madeWith: '0.4.0-rc.2', id: 'pyproject', title: 'Official ModJolt catalog mod', author: 'ModJolt', app: 'pyenv/pyenv', base: { ref: 'v2.9.0' }, requires: [], checks: [{ name: 'p', run: 'true' }], files: ['x'], evidence: { state: 'verified', proven: ['p'], on: { os: 'darwin-arm64', date: '2026-12-13' } } }));
  fs.writeFileSync(path.join(src, 'intent.md'), 'Pick the Python version from pyproject.toml.\n');
  fs.writeFileSync(path.join(src, 'patch.diff'), 'diff --git a/x b/x\nnew file mode 100644\n--- /dev/null\n+++ b/x\n@@ -0,0 +1 @@\n+x\n');
  fs.writeFileSync(path.join(src, 'README.md'), '# x\n\n> **Official ModJolt catalog mod.**\n');
  fs.writeFileSync(path.join(src, 'UPSTREAM-LICENSE'), 'MIT License\n\nPermission is hereby granted, free of charge, to any person\n');
  const out = path.join(TMP, 'pkg-arrived');
  const r = packageFromFolder(src, out, { url: `https://github.com/modjolt/pyenv-pyproject/tree/${'e'.repeat(40)}/pyproject` });
  const md = read(out, 'README.md');
  assert.match(md, /> \*\*Community mod by ModJolt\.\*\* Verified by the author on macOS \(Apple silicon\) with ModJolt 0\.4\.0-rc\.2 \(2026-12-13\)\. Not reviewed or verified by ModJolt\./);
  assert.match(md, /this exact mod: https:\/\/github\.com\/modjolt\/pyenv-pyproject\/tree\/e{40}\/pyproject and nothing else/);
  assert.equal(md.replace(/Official ModJolt catalog mod/, '').match(/official/gi), null, 'only the author\'s own title may say it; the page never does');
  assert.deepEqual(r.findings, []);
});

test('catalog: find and import show a mod\'s environment note whole, or cut at a sentence, never mid-word at 120 characters', async () => {
  const { envNote } = await import('../src/catalog.mjs');
  const short = 'not yet verified on macOS: cz-cli v6.1.0 requires Node.js ^22.23.5, ^24.22.3 or ^26.13.1; with an older Node, ModJolt stops before installing and names the range';
  assert.equal(envNote(short), short, 'whole when it fits');
  const long = `${'First sentence is here. '.repeat(10)}${'word '.repeat(80)}`;
  const cut = envNote(long);
  assert.ok(cut.length <= 330, cut);
  assert.match(cut, /\. …$/, 'ends at a sentence');
  assert.match(envNote('x'.repeat(10) + ' ' + 'y'.repeat(400)), /^x{10} …$/, 'never mid-word');
});
