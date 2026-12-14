// F-C014: one verification state. status, the README's banner, its runtime cells, check table and record, the
// suggested description and the publish plan all read checks.mjs verification(), so they cannot disagree. A saved
// proof history is never shown as a result on code that was not checked. Offline: local apps, a stand-in `gh` that
// only says who is signed in, a stand-in GitHub API (files). Nothing is approved and nothing is published.

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'modjolt.mjs');
const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'modjolt-verification-'));
process.env.MODJOLT_UNTRUSTED_HOME = path.join(TMP, 'untrusted-zones');
process.env.MODJOLT_STATE_HOME = path.join(TMP, 'state');
const UP = path.join(TMP, 'upstream', 'counter');
const G = 'git -c user.name=t -c user.email=t@t -c commit.gpgsign=false';
const FAKE_BIN = path.join(TMP, 'bin');
const API = path.join(TMP, 'api');
const sh = (cwd, cmd) => { const r = spawnSync('/bin/sh', ['-c', cmd], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, `${cmd}\n${r.stdout}${r.stderr}`); return r.stdout; };
const ENV = (home) => ({ ...process.env, APEX_HOME: home, PATH: `${FAKE_BIN}:${process.env.PATH}`, GH_CONFIG_DIR: path.join(TMP, 'no-gh-login'), MODJOLT_GITHUB_API: `file://${API}`, MODJOLT_NO_NETWORK: '1' });
const ok = (r) => { assert.equal(r.code, 0, r.out); return r; };
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');

before(() => {
  fs.mkdirSync(FAKE_BIN, { recursive: true });
  // signed in as fay; every other GitHub question gets "not found" (so a plan can be made, and nothing sent)
  fs.writeFileSync(path.join(FAKE_BIN, 'gh'), `#!/bin/sh
case "$1 $2" in
  "api user") echo "fay 1001";;
  "auth status") echo "  - Token scopes: 'public_repo'" >&2;;
  *) echo "gh: Not Found (HTTP 404)" >&2; exit 1;;
esac
`, { mode: 0o755 });
  fs.mkdirSync(path.join(API, 'repos'), { recursive: true });
  fs.mkdirSync(UP, { recursive: true });
  sh(UP, 'git init -q -b main');
  fs.writeFileSync(path.join(UP, 'app'), '#!/bin/sh\nif [ "$1" = "--count" ]; then echo 3; exit; fi\necho hello\n');
  sh(UP, `git add -A && ${G} commit -q -m v1 && git tag v1.0`);
});

function project(name) {
  const home = path.join(TMP, name);
  const run = (cwd, ...a) => { const r = spawnSync('node', [BIN, ...a], { cwd, encoding: 'utf8', env: ENV(home) }); return { code: r.status, out: r.stdout + r.stderr }; };
  ok(run(TMP, 'get', UP, '--ref', 'v1.0'));
  const root = path.join(home, 'counter');
  const p = { home, root, run: (...a) => run(root, ...a) };
  ok(p.run('new', 'double', 'A --double flag prints twice the count.'));
  ok(p.run('check', 'add', 'double', 'test "$(sh app --double)" = "6"'));
  ok(p.run('check', 'add', 'count', 'test "$(sh app --count)" = "3"'));
  fs.writeFileSync(path.join(root, 'app'), read(root, 'app').replace('if [ "$1" = "--count" ]', 'if [ "$1" = "--double" ]; then echo 6; exit; fi\nif [ "$1" = "--count" ]'));
  ok(p.run('save'));
  return p;
}
const commitApp = (p, from, to, msg) => { fs.writeFileSync(path.join(p.root, 'app'), read(p.root, 'app').replace(from, to)); sh(p.root, `${G} commit -q -am ${msg}`); };

/** Every place that states the verification, for one moment of one project. */
function views(p, tag) {
  const dest = path.join(TMP, `pkg-${tag}`);
  const exp = ok(p.run('export', 'double', dest, '--author', 'Fay'));
  const meta = JSON.parse(read(dest, 'mod.json'));
  const md = read(dest, 'README.md');
  const plan = p.run('publish', 'double', '--author', 'Fay');
  const saved = JSON.parse(read(p.root, '.apex', 'publish', 'double', 'plan.json')).plan;
  return {
    status: ok(p.run('status')).out.split('\n').find((l) => /^ {2}double\s/.test(l)),
    md, meta, rec: meta.evidence.record, description: meta.listing.description, exp: exp.out, plan: plan.out, planState: saved.state, planDescription: saved.description,
    table: md.split('| Check | What it shows | Command |')[1].split('\n\n')[0],
  };
}

test('verification (a): exactly this code, verified: the positive control: every view says VERIFIED with the check\'s own date', () => {
  const p = project('a');
  // the run on this exact code is dated 2026-12-01 (the check's own date; the export is today)
  const cf = path.join(p.root, '.apex', 'cache.json');
  const c = JSON.parse(read(cf));
  for (const k of Object.keys(c)) if (c[k] && typeof c[k] === 'object' && c[k].at) c[k].at = Date.parse('2026-12-01T10:00:00Z');
  fs.writeFileSync(cf, JSON.stringify(c));
  const v = views(p, 'a');
  assert.match(v.status, /double\s+VERIFIED/);
  assert.doesNotMatch(v.status, /not checked|FAILED/);
  assert.equal(v.rec.status, 'verified');
  assert.equal(v.rec.exact, true);
  assert.equal(v.rec.date, '2026-12-01', 'the check\'s date, not the export\'s');
  assert.deepEqual(v.rec.checks.map((x) => [x.name, x.role, x.result]), [['double', 'proof', 'pass'], ['count', 'guard', 'pass']]);
  assert.deepEqual([v.meta.evidence.proven, v.meta.evidence.guards], [['double'], ['count']]);
  assert.doesNotMatch(v.md, /Not checked on this exact code|Failed on this exact code|Not verified/);
  assert.match(v.table, /\| `double` \| proof: failed without the mod, passed with it \|/);
  assert.match(v.table, /\| `count` \| guard: passed with and without the mod \|/);
  assert.match(v.md, /\| (macOS|Linux) \| Native\. The checks ran the app on the host\. \| Code: commit `[0-9a-f]{12}` \(from tag `v1\.0`\), mod content `[0-9a-f]{12}`\. Environment: [^|]+, on the host\. Checks: double passed, count passed\. Date: 2026-12-01\./);
  assert.match(v.description, /Runs on (macOS|Linux)\. (Linux|macOS) not recorded\.$/);
  assert.equal(v.planState, 'verified');
  assert.equal(v.planDescription, v.description);
  assert.doesNotMatch(v.plan, /! (Not checked|Failed|Not verified)/);
});

test('verification (b, c, e): changed after it was verified, then failing, and evidence of other content: no saved pass is shown as a result', async () => {
  const p = project('bce');
  // (e) a transcript selected for this content, then its record said to be of other content: left out, and said so
  ok(p.run('check', 'double', '--transcript'));
  const sel = path.join(p.root, '.apex', 'evidence', 'double', 'evidence.json');
  const j = JSON.parse(read(sel));
  j.files[0].content = 'f'.repeat(64);
  fs.writeFileSync(sel, JSON.stringify(j));
  const e = views(p, 'e');
  assert.match(e.exp, /the selected evidence transcript\.txt is of an earlier version of the mod, so it is left out/);
  assert.match(e.md, /\nNo evidence has been approved\.\n/);
  assert.equal(e.rec.status, 'verified', 'the run on this code still stands');
  // a package that carries evidence of other content says it is earlier evidence, and shows none of it
  const { packageFromFolder } = await import('../src/share.mjs');
  const src = path.join(TMP, 'pkg-e');
  fs.writeFileSync(path.join(TMP, 'old-transcript.txt'), '$ modjolt check double\n  ✓ double\n');
  fs.copyFileSync(path.join(TMP, 'old-transcript.txt'), path.join(src, 'old-transcript.txt'));
  packageFromFolder(src, path.join(TMP, 'pkg-e2'), { evidence: [{ file: 'old-transcript.txt', alt: 'Old run', content: 'e'.repeat(64) }] });
  const md2 = read(TMP, 'pkg-e2', 'README.md');
  assert.match(md2, /Earlier evidence, from mod content `eeeeeeeeeeee`, not this content: `evidence\/old-transcript\.txt` \(not shown\)\./);
  assert.doesNotMatch(md2, /✓ double/);

  // (b) the app's code changes after verification: the proof history stays, but no view shows it as a result
  ok(p.run('check', 'double', '--transcript'));
  commitApp(p, '\necho hello', '\n# a later change\necho hello', 'drift');
  const b = views(p, 'b');
  assert.match(b.md, /Earlier evidence, from a run on other code \(\d{4}-\d\d-\d\d\), not a result for this exact code: `evidence\/transcript\.txt` \(not shown\)\./, 'a passing transcript of other code is not shown under "not checked"');
  assert.doesNotMatch(b.md, /✓/);
  assert.match(b.exp, /evidence on the page: named as earlier evidence and not shown/);
  assert.match(b.status, /double\s+NOT CHECKED .*not checked on this exact code yet/);
  assert.equal(b.rec.status, 'not-checked');
  assert.equal(b.rec.exact, false);
  assert.equal(b.rec.date, null);
  assert.equal(b.rec.env, null, 'no environment for a run that did not happen');
  assert.deepEqual(b.rec.checks.map((x) => [x.role, x.result]), [[null, null], [null, null]]);
  assert.deepEqual([b.meta.evidence.proven, b.meta.evidence.guards], [[], []]);
  assert.equal(b.meta.evidence.on.date, undefined);
  assert.match(b.md, /\n\*\*Not checked on this exact code\.\*\*\n/);
  assert.match(b.table, /\| `double` \| not checked on this exact code \|/);
  assert.match(b.table, /\| `count` \| not checked on this exact code \|/);
  assert.doesNotMatch(b.md, /proof:|guard:|passed|Native\./, 'no saved pass, no runtime claimed');
  assert.match(b.md, /Check record: Code: commit `[0-9a-f]{12}`[^\n]*Checks: not checked on this exact code\. Date: not recorded\./);
  assert.match(b.description, /Not checked on this exact code\.$/);
  assert.equal(b.planState, 'not-checked');
  assert.equal(b.planDescription, b.description);
  assert.match(b.plan, /! Not checked on this exact code\./);
  assert.match(b.exp, /Not checked on this exact code: the page says so, and shows no check result/);
  assert.match(b.exp, /modjolt get \S+ [0-9a-f]{40}: the commit/, 'the next step names the commit');

  // (c) the code breaks the mod and the checks run: failed, in every view, with the failing check named
  commitApp(p, 'echo 6', 'echo 7', 'broke');
  assert.notEqual(p.run('check').code, 0);
  const c = views(p, 'c');
  assert.match(c.status, /double\s+FAILED .*FAILED on this exact code: double/);
  assert.equal(c.rec.status, 'failed');
  assert.deepEqual(c.rec.checks.map((x) => [x.name, x.result]), [['double', 'fail'], ['count', 'pass']]);
  assert.match(c.rec.date, /^\d{4}-\d\d-\d\d$/);
  assert.deepEqual([c.meta.evidence.proven, c.meta.evidence.guards], [[], []]);
  assert.match(c.md, /\n\*\*Failed on this exact code:\*\* `double` \(\d{4}-\d\d-\d\d\)\.\n/);
  assert.match(c.table, /\| `double` \| failed on this exact code \|/);
  assert.doesNotMatch(c.table, /proof:/);
  assert.match(c.md, /Native host\. Its checks failed on this exact code\. \| Code: [^|]*Checks: double FAILED, count passed\./);
  assert.match(c.description, /Its checks failed on this exact code\.$/);
  assert.equal(c.planState, 'failed');
  assert.match(c.plan, /! Failed on this exact code: `double`/);
});

test('verification (d): no record of any run on this code and no evidence: not checked everywhere, nothing invented', () => {
  const p = project('d');
  fs.rmSync(path.join(p.root, '.apex', 'cache.json'));
  const d = views(p, 'd');
  assert.match(d.status, /double\s+NOT CHECKED .*not checked on this exact code yet/);
  assert.equal(d.rec.status, 'not-checked');
  assert.match(d.md, /\n\*\*Not checked on this exact code\.\*\*\n/);
  assert.match(d.md, /\nNo evidence has been approved\.\n/);
  assert.doesNotMatch(d.md, /proof:|guard:|passed|!\[/);
  assert.match(d.md, /\| macOS \| Not recorded\. \| Not recorded\. \|\n\| Linux \| Not recorded\. \| Not recorded\. \|/);
  assert.match(d.description, /Not checked on this exact code\.$/);
  assert.equal(d.planState, 'not-checked');
});

test('verification (f): verified in ModJolt\'s Linux VM: the same state in the record, the README and the description', async () => {
  const { modReadme } = await import('../src/share.mjs');
  const { listing, recordOf } = await import('../src/package.mjs');
  const meta = { id: 'pagecheck', app: 'a/greeter', base: { ref: 'v1.0', sha: '1'.repeat(40) }, hash: '2'.repeat(64), files: ['index.html'], requires: [], checks: [{ name: 'page', run: 'true' }],
    evidence: { state: 'vm-verified', record: { status: 'vm-verified', state: 'vm-verified', ref: 'v1.0', commit: '1'.repeat(40), content: '2'.repeat(64), env: { os: 'linux', arch: 'arm64', where: 'linux-vm', osVersion: 'Debian 13' }, checks: [{ name: 'page', role: 'proof', result: 'pass' }], date: '2026-12-10', exact: true } } };
  const md = modReadme(meta, 'Adds a page.');
  assert.equal(recordOf(meta).status, 'vm-verified');
  assert.doesNotMatch(md, /Not checked on this exact code|Failed on this exact code/);
  assert.match(md, /\| macOS \| Not recorded\. \| Not recorded on macOS itself\. The checks ran inside ModJolt's Linux VM \(see Linux\)\. \|/);
  assert.match(md, /\| Linux \| Debian 13 inside ModJolt's Linux VM on a Mac\.[^|]*\| Code: commit `1{12}` \(from tag `v1\.0`\), mod content `2{12}`\. Environment: Linux Debian 13 \(arm64\), inside ModJolt's Linux VM on a Mac\. Checks: page passed\. Date: 2026-12-10\./);
  assert.match(md, /\| `page` \| proof: failed without the mod, passed with it \|/);
  assert.match(listing(meta).description, /Checked in ModJolt's Linux VM on a Mac; not a native Mac check\.$/);
  // the same record, not run on this code: no result, no VM claim
  const stale = { ...meta, evidence: { state: 'vm-verified', record: { ...meta.evidence.record, status: 'not-checked', exact: false, env: null, date: null, checks: [{ name: 'page', role: null, result: null }] } } };
  const md2 = modReadme(stale, 'Adds a page.');
  assert.match(md2, /\*\*Not checked on this exact code\.\*\*/);
  assert.match(md2, /\| `page` \| not checked on this exact code \|/);
  assert.doesNotMatch(md2, /Linux VM on a Mac\./);
  assert.match(listing(stale).description, /Not checked on this exact code\.$/);
});
