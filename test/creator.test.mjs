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
const headings = (md) => [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]);

test('creator 1, 4, 6, 10: a local-only package without GitHub: page in the official order, creator first, a check record with the check date, selected evidence only, licences, a similar published mod named', () => {
  const q = project('local2');
  addDouble(q);
  const dest = path.join(TMP, 'pkg-transcript');
  // nothing selected: "No evidence has been approved.", never a picture that is not there
  const plain = ok(q.run('export', 'double', path.join(TMP, 'pkg-plain'), '--author', 'Ada'));
  assert.match(plain.out, /evidence on the page: none \("No evidence has been approved\."/);
  const md0 = read(TMP, 'pkg-plain', 'README.md');
  assert.match(md0, /\nNo evidence has been approved\.\n/);
  assert.doesNotMatch(md0, /!\[/);
  // save ran the checks on exactly this code: that run's date is the record's, not the export's
  assert.match(md0, /Checks: double passed, count passed\. Date: \d{4}-\d\d-\d\d\. ModJolt /);
  // with no record of a run on exactly this code (the results cache is gone), the page says so and invents no date
  fs.renameSync(path.join(q.root, '.apex', 'cache.json'), path.join(q.root, '.apex', 'cache.json.away'));
  const nr = ok(q.run('export', 'double', path.join(TMP, 'pkg-norecord'), '--author', 'Ada'));
  assert.match(nr.out, /Not checked on this exact code: the page says so/);
  const mdn = read(TMP, 'pkg-norecord', 'README.md');
  assert.match(mdn, /\*\*Not checked on this exact code\.\*\*/);
  assert.match(mdn, /\| macOS \| Not recorded\. \| Not recorded\. \|\n\| Linux \| Not recorded\. \| Not recorded\. \|\n\nCheck record: Code: commit `[0-9a-f]{12}` \(from tag `v1\.0`\), mod content `[0-9a-f]{12}`\. Environment: not recorded\. Checks: not checked on this exact code\. Date: not recorded\./);
  assert.doesNotMatch(mdn, /passed|proof:|guard:/, 'no saved pass is shown for code that was not checked (F-C014)');
  assert.equal(JSON.parse(read(TMP, 'pkg-norecord', 'mod.json')).evidence.on.date, undefined, 'never the export date');
  assert.match(JSON.parse(read(TMP, 'pkg-norecord', 'mod.json')).listing.description, /Not checked on this exact code\.$/);
  fs.renameSync(path.join(q.root, '.apex', 'cache.json.away'), path.join(q.root, '.apex', 'cache.json'));
  // a real run of the checks, recorded and selected for the page
  assert.match(ok(q.run('check', 'double', '--transcript')).out, /transcript saved and selected/);
  const r = ok(q.run('export', 'double', dest, '--author', 'Ada'));
  assert.ok(!fs.existsSync(GH_RAN), 'export never starts gh');
  const md = read(dest, 'README.md');
  // the review package's page: one generated region, the creator's name first, then what it is
  assert.deepEqual(headings(md), ['Use', 'Share', 'Where it runs, and what was checked', 'What it does and does not do', 'Licence']);
  assert.match(md, /^<!-- modjolt:generated start -->\n\n# counter: A --double flag prints twice the count\n\n\*\*Ada\*\*\n\nA mod on this machine\. Not published\. Not reviewed by ModJolt\.\n/, 'an app with no public address: a mod on this machine');
  assert.equal(md.match(/<!-- modjolt:generated (start|end) -->/g).length, 2);
  assert.doesNotMatch(md.replace('The description would not call it an official ModJolt mod.', ''), /official/i, 'an export never says official');
  assert.doesNotMatch(md, /verified by the author|Verified by the author/, 'no "verified by the author"');
  assert.match(md, /\n\nA --double flag prints twice the count\.\n\nTerminal transcript: the checks of double passing \(mod content `[0-9a-f]{12}`, \d{4}-\d\d-\d\d\):\n\n```text\n\$ modjolt check double\n  ✓ double/);
  const ev = JSON.parse(read(dest, 'evidence.json'));
  assert.equal(ev.approved.length, 1);
  assert.equal(ev.approved[0].file, 'evidence/transcript.txt');
  assert.equal(ev.approved[0].approved, true);
  assert.equal(ev.approved[0].sha256.length, 64);
  assert.equal(ev.approved[0].record.content, JSON.parse(read(dest, 'mod.json')).hash, 'each entry names the record it belongs to');
  assert.match(ev.note, /not an approval/);
  assert.doesNotMatch(read(dest, 'evidence', 'transcript.txt'), new RegExp(TMP.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'no folder of this machine');
  // the check record: four fields, the check's own date (today, it just ran), the runtime apart from the check environment
  const rec = JSON.parse(read(dest, 'mod.json')).evidence.record;
  assert.equal(rec.exact, true);
  assert.match(rec.date, /^\d{4}-\d\d-\d\d$/);
  assert.equal(rec.content, JSON.parse(read(dest, 'mod.json')).hash);
  assert.deepEqual(rec.checks.map((c) => [c.name, c.result]), [['double', 'pass'], ['count', 'pass']]);
  assert.equal(rec.env.where, 'host');
  assert.match(md, /\| \| Application runtime \| Check record \|/);
  assert.match(md, /\| (macOS|Linux) \| Native\. The checks ran the app on the host\. \| Code: commit `[0-9a-f]{12}` \(from tag `v1\.0`\), mod content `[0-9a-f]{12}`\. Environment: [^|]+, on the host\. Checks: double passed, count passed\. Date: \d{4}-\d\d-\d\d\. ModJolt \S+ \|/);
  assert.match(md, /\| (Linux|macOS) \| Not recorded\. \| Not recorded\. \|/);
  assert.match(md, /## Use\n\n\*\*1\.\*\* Once, in Claude Code:\n\n```text\n\/plugin install modjolt --marketplace modjolt\/modjolt\n```/);
  assert.match(md, /ModJolt is tested with Node\.js 20, 22 and 24\./);
  assert.match(md, /\*\*2\.\*\* There is no link to paste\. The request appears when the mod is published\./);
  assert.match(md, /approve it in your own terminal, then `modjolt use`/);
  assert.match(md, /## Share\n\nNothing is sent until you approve a publish plan in your own terminal\./);
  assert.doesNotMatch(md, /```text\nGive me/, 'no request before the pinned link exists');
  assert.doesNotMatch(md, /\/tree\/[0-9a-f]{40}/, 'no invented pin');
  assert.match(md, /## Licence\n\n- Upstream: [^\n]*MIT; its licence file: \[UPSTREAM-LICENSE\]\(UPSTREAM-LICENSE\)/);
  assert.match(md, /This repository's own files \(checks, docs\) are MIT \(\[LICENSE\]\(LICENSE\)\), unless their creator says otherwise/);
  assert.match(read(dest, 'LICENSE'), /^MIT License\n\nCopyright \(c\) \d{4} Ada\n/);
  assert.match(read(dest, 'UPSTREAM-LICENSE'), /^MIT License/);
  assert.match(md, /<!-- modjolt:generated end -->\n\nMade with \[ModJolt\]\(https:\/\/github\.com\/modjolt\/modjolt\)\. This line may be removed\. The licence notice stays\.\n$/, 'the optional credit, outside the region');
  // the listing for publish: required topics only, for an app that is not public; never "a ModJolt mod"
  const meta = JSON.parse(read(dest, 'mod.json'));
  assert.deepEqual(meta.listing.topics, ['vibe-modding', 'modjolt-mod']);
  assert.match(meta.listing.description, /^A --double flag prints twice the count, for an app v1\.0\. Community mod by Ada\. Not reviewed by ModJolt\. Runs on (macOS\. Linux|Linux\. macOS) not recorded\.$/);
  assert.doesNotMatch(meta.listing.description, /a ModJolt mod/i);
  assert.match(r.out, /suggested topics: vibe-modding, modjolt-mod/);
  // 6: information, not a block
  assert.match(r.out, /a published mod may already do this: https:\/\/github\.com\/someone\/counter-twice\/tree\/b{40}\/twice/);
  // the footer can be left out
  const nf = path.join(TMP, 'pkg-nofooter');
  ok(q.run('export', 'double', nf, '--no-footer', '--own-license', 'Apache-2.0'));
  const md2 = read(nf, 'README.md');
  assert.doesNotMatch(md2, /Made with/);
  assert.match(md2, /own files \(checks, docs\) are Apache-2\.0\./);
  assert.ok(!fs.existsSync(path.join(nf, 'LICENSE')), 'no MIT text for files the author licensed otherwise');
  // the mod changed after the transcript: it is left out, never a stale run
  ok(q.run('edit', 'double'));
  ok(q.run('check', 'add', 'hello', 'test "$(sh app)" = "hello"'));
  ok(q.run('save', 'double', '--reason', 'adds a guard only'));
  const st = ok(q.run('export', 'double', path.join(TMP, 'pkg-stale')));
  assert.match(st.out, /the selected evidence transcript\.txt is of an earlier version of the mod, so it is left out/);
  assert.match(read(TMP, 'pkg-stale', 'README.md'), /No evidence has been approved\./);
  assert.ok(!fs.existsSync(path.join(TMP, 'pkg-stale', 'evidence.json')));
});

test('creator 4: only pictures the author selected are evidence, whatever their name (no before/after filter); a picture left in images/ is not', () => {
  const p = project('pictures');
  addDouble(p);
  const imgs = path.join(p.root, '.apex', 'mods', 'double', 'images');
  fs.mkdirSync(imgs, { recursive: true });
  fs.writeFileSync(path.join(imgs, 'after.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
  const shot = path.join(TMP, 'demo.png');
  fs.writeFileSync(shot, Buffer.from('89504e470d0a1a0a00', 'hex'));
  assert.match(p.run('evidence', 'add', 'double', shot).out, /Say what it shows/);
  assert.match(ok(p.run('evidence', 'add', 'double', shot, '--alt', 'The terminal printing 6 for --double')).out, /selected demo\.png/);
  fs.writeFileSync(path.join(TMP, 'empty.png'), '');
  assert.notEqual(p.run('evidence', 'add', 'double', path.join(TMP, 'empty.png'), '--alt', 'x').code, 0, 'an empty file is never evidence');
  const dest = path.join(TMP, 'pkg-pictures');
  const r = ok(p.run('export', 'double', dest));
  const md = read(dest, 'README.md');
  assert.match(md, /\n!\[The terminal printing 6 for --double\]\(evidence\/demo\.png\)/);
  assert.doesNotMatch(md, /after\.png/, 'not selected: not shown');
  for (const m of md.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) assert.ok(fs.existsSync(path.join(dest, m[1])), m[1]);
  assert.match(r.out, /evidence on the page: evidence\/demo\.png \(9 bytes, sha256 [0-9a-f]{16}…\)/);
  assert.match(md, /^\*\*Author not named\*\*$/m, 'no author given: no name invented');
});

test('creator 7: a mod that is not verified says so everywhere, never "verified"', () => {
  const p = project('unverified');
  ok(p.run('new', 'note', 'Prints hello as before (no check detects a change).'));
  ok(p.run('check', 'add', 'hello', 'test "$(sh app)" = "hello"'));
  fs.writeFileSync(path.join(p.root, 'NOTES'), 'a note\n');
  ok(p.run('save'));
  const dest = path.join(TMP, 'pkg-unverified');
  const r = ok(p.run('export', 'note', dest, '--author', 'Bo'));
  assert.match(r.out, /UNVERIFIED/);
  assert.match(r.out, /Not verified: no check detects what it changes/);
  const md = read(dest, 'README.md');
  assert.match(md, /\*\*Bo\*\*\n\nA mod on this machine\. Not published\. Not reviewed by ModJolt\.\n\n\*\*Not verified:\*\* no check detects what it changes\./);
  assert.doesNotMatch(md, /Native\. The checks ran/);
  assert.doesNotMatch(md, /[Vv]erified by the author/);
  assert.match(JSON.parse(read(dest, 'mod.json')).listing.description, /Not verified: no check detects what it changes\.$/);
});

test('creator 9: re-export replaces only ModJolt\'s generated region; the creator\'s text around it is kept; a README without markers is never overwritten', () => {
  const p = project('readme');
  addDouble(p);
  const dest = path.join(TMP, 'pkg-readme');
  ok(p.run('export', 'double', dest, '--author', 'Cy'));
  let md = read(dest, 'README.md');
  // the creator adds their own words around the region, edits inside it and deletes the optional credit line
  md = `My own introduction, kept.\n\n${md}`.replace('## Use', '## Use\n\nEDITED INSIDE THE REGION').replace(/\nMade with \[ModJolt\][^\n]*\n/, '\n') + '\n## Thanks\n\nTo my cat.\n';
  fs.writeFileSync(path.join(dest, 'README.md'), md);
  const again = ok(p.run('export', 'double', dest, '--author', 'Cy'));
  assert.match(again.out, /only ModJolt's marked sections were made again/);
  const now = read(dest, 'README.md');
  assert.match(now, /^My own introduction, kept\.\n\n<!-- modjolt:generated start -->/);
  assert.match(now, /<!-- modjolt:generated end -->\n\n## Thanks\n\nTo my cat\.\n$/);
  assert.doesNotMatch(now, /EDITED INSIDE THE REGION/, 'the region is ModJolt\'s');
  assert.doesNotMatch(now, /Made with/, 'a deleted credit line stays deleted');
  // a README in the older per-section style (0.4.0-rc.5-cand.1 begin/end, cand.2 named regions) is read too:
  // the first region takes the new one, the rest go, the creator's text stays
  for (const [s1, e1] of [['<!-- modjolt:begin title -->', '<!-- modjolt:end title -->'], ['<!-- modjolt:generated start title -->', '<!-- modjolt:generated end title -->']]) {
    const s2 = s1.replace('title', 'licence');
    const e2 = e1.replace('title', 'licence');
    fs.writeFileSync(path.join(dest, 'README.md'), `Intro by Cy.\n\n${s1}\nold title\n${e1}\n\nMiddle by Cy.\n\n${s2}\nold licence\n${e2}\n\nOutro by Cy.\n`);
    ok(p.run('export', 'double', dest, '--author', 'Cy'));
    const t = read(dest, 'README.md');
    assert.match(t, /^Intro by Cy\.\n\n<!-- modjolt:generated start -->\n\n# counter:[\s\S]*<!-- modjolt:generated end -->\n\nMiddle by Cy\.\n\nOutro by Cy\.\n$/, t);
    assert.doesNotMatch(t, /old title|old licence/);
  }
  // a README the creator wrote from scratch (no markers): never overwritten
  fs.writeFileSync(path.join(dest, 'README.md'), '# My double flag\n\nAll mine.\n');
  const own = ok(p.run('export', 'double', dest, '--author', 'Cy'));
  assert.match(own.out, /README\.md is your own \(it has no ModJolt markers\), so it was left as it is; the generated page is README\.modjolt\.md/);
  assert.equal(read(dest, 'README.md'), '# My double flag\n\nAll mine.\n');
  assert.match(read(dest, 'README.modjolt.md'), /^<!-- modjolt:generated start -->/);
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
  assert.match(md, /It needs \[`double`\]\(https:\/\/github\.com\/ada\/counter-double\/tree\/c{40}\) by Ada, at commit `c{40}` \(mod content `d{12}`\)/);
  assert.doesNotMatch(md, /pinned to `d/, 'a content hash is never called a pin');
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
    ['checks/aws.txt', 'AKIA' + 'ABCDEFGHIJKLMNOP\n' /* made up */, /an AWS access key: checks\/aws\.txt:1/],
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

test('creator 7: a re-exported official mod links to the official original and is never official itself; a record without its own check date says "not recorded"', async () => {
  const { packageFromFolder } = await import('../src/share.mjs');
  const src = path.join(TMP, 'arrived');
  fs.mkdirSync(path.join(src, 'checks'), { recursive: true });
  fs.writeFileSync(path.join(src, 'mod.json'), JSON.stringify({ apexMod: 2, madeWith: '0.4.0-rc.2', id: 'pyproject', title: 'Official ModJolt catalog mod', author: 'Sam', app: 'pyenv/pyenv', upstream: 'https://github.com/pyenv/pyenv.git', base: { ref: 'v2.9.0', sha: 'f'.repeat(40) }, hash: 'a'.repeat(64), requires: [], checks: [{ name: 'p', run: 'true' }], files: ['x'], evidence: { state: 'verified', proven: ['p'], on: { os: 'darwin-arm64', date: '2026-12-13' } } }));
  fs.writeFileSync(path.join(src, 'intent.md'), 'Pick the Python version from pyproject.toml.\n');
  fs.writeFileSync(path.join(src, 'patch.diff'), 'diff --git a/x b/x\nnew file mode 100644\n--- /dev/null\n+++ b/x\n@@ -0,0 +1 @@\n+x\n');
  fs.writeFileSync(path.join(src, 'README.md'), '# x\n\n> **Official ModJolt catalog mod.**\n');
  fs.writeFileSync(path.join(src, 'UPSTREAM-LICENSE'), 'MIT License\n\nPermission is hereby granted, free of charge, to any person\n');
  const out = path.join(TMP, 'pkg-arrived');
  const official = `https://github.com/modjolt/pyenv-pyproject/tree/${'e'.repeat(40)}/pyproject`;
  const r = packageFromFolder(src, out, { basedOn: { repo: 'modjolt/pyenv-pyproject', pin: 'e'.repeat(40), url: official } });
  const md = read(out, 'README.md');
  assert.match(md, /\*\*Sam\*\*\n\nA community mod\. Not reviewed by ModJolt\. Not endorsed by pyenv\.\n\nBased on the official ModJolt mod \[modjolt\/pyenv-pyproject\]\(https:\/\/github\.com\/modjolt\/pyenv-pyproject\/tree\/e{40}\/pyproject\) at `e{40}`\. This page and its package are not official\./);
  // an older record kept the export's date, not the check's: the page never presents it as a check date
  assert.match(md, /\*\*Not checked on this exact code \(no check record with its own date\)\.\*\*/);
  assert.match(md, /\| macOS \| Not recorded\. \| Not recorded\. \|[\s\S]*Check record: Code: commit `f{12}` \(from tag `v2\.9\.0`\), mod content `a{12}`\. Environment: not recorded\. Checks: not recorded\. Date: not recorded\./);
  assert.match(md, /\| `p` \| not checked on this exact code \|/, 'the saved proof list of an older record is not a result (F-C014)');
  assert.doesNotMatch(md, /2026-12-13/);
  assert.match(md, /\*\*2\.\*\* There is no link to paste\. The request appears when the mod is published\./, 'unpublished: no request, no pin of its own');
  assert.match(md, /- Upstream: \[pyenv\/pyenv\]\(https:\/\/github\.com\/pyenv\/pyenv\)/, 'no .git in the upstream link');
  assert.doesNotMatch(md, /pyenv\.git/);
  assert.match(md, /No evidence has been approved\./);
  assert.equal(md.replace(/Official ModJolt catalog mod/g, '').replace(/the official ModJolt mod/g, '').replace(/are not official/g, '').replace('would not call it an official ModJolt mod', '').match(/official/gi), null, 'never official otherwise');
  assert.deepEqual(r.findings, []);
  // the folder's picture, selected for the page, is embedded with its alt text and listed with its hash
  fs.mkdirSync(path.join(src, 'images'), { recursive: true });
  fs.writeFileSync(path.join(src, 'images', 'demo.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
  // under a record with no run on exactly this code, a picture is named as earlier evidence and not shown (F-C014)
  packageFromFolder(src, out, { evidence: [{ file: 'images/demo.png', alt: 'pyenv picking 3.12 from pyproject.toml' }] });
  assert.match(read(out, 'README.md'), /Earlier evidence, from a run on other code, not a result for this exact code: `evidence\/demo\.png` \(not shown\)\./);
  assert.doesNotMatch(read(out, 'README.md'), /!\[/);
  // with a record of a run on exactly this code, it is shown
  const m = JSON.parse(read(src, 'mod.json'));
  m.evidence.record = { status: 'verified', ref: 'v2.9.0', commit: 'f'.repeat(40), content: 'a'.repeat(64), env: { os: 'darwin', arch: 'arm64', where: 'host' }, checks: [{ name: 'p', role: 'proof', result: 'pass' }], date: '2026-12-12', exact: true };
  fs.writeFileSync(path.join(src, 'mod.json'), JSON.stringify(m));
  packageFromFolder(src, out, { url: `https://github.com/sam/pyenv-pyproject/tree/${'1'.repeat(40)}`, evidence: [{ file: 'images/demo.png', alt: 'pyenv picking 3.12 from pyproject.toml' }] });
  const md2 = read(out, 'README.md');
  assert.match(md2, /!\[pyenv picking 3\.12 from pyproject\.toml\]\(evidence\/demo\.png\)/);
  assert.match(md2, /this exact mod: https:\/\/github\.com\/sam\/pyenv-pyproject\/tree\/1{40} and nothing else/);
  assert.match(md2, /This link is the mod tree at commit `1{40}`\. This page can change\. That tree does not\./);
  assert.doesNotMatch(md2, /## Share/, 'published: no Share section');
  assert.equal(JSON.parse(read(out, 'evidence.json')).approved[0].sha256.length, 64);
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
