// Discover and reuse (F-C006..F-C009): find searches the shipped catalog first and prints the exact
// pinned address import takes; a failed search never leads to "make a new one"; import of a repository
// root finds the mod inside it; import with no argument lists the published mods; get carries the mod
// it was reached for; a Cursor rule only for Cursor users. Offline: fixtures and local repositories.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(REPO, 'bin', 'modjolt.mjs');
const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mj-discover-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const HOME = path.join(TMP, 'home');
fs.mkdirSync(HOME);
const G = 'git -c user.name=t -c user.email=t@t -c commit.gpgsign=false';
const sh = (cwd, cmd) => { const r = spawnSync('/bin/sh', ['-c', cmd], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, `${cmd}\n${r.stdout}${r.stderr}`); return r.stdout; };
// no network: every online search fails, and git may only use local repositories
const DOWN = 'file:///nonexistent-search.json';
function mj(cwd, args, env = {}) {
  const r = spawnSync('node', [BIN, ...args], { cwd, encoding: 'utf8', env: { ...process.env, HOME, APEX_HOME: path.join(HOME, 'modjolt'), MODJOLT_SEARCH_URL: DOWN, GIT_ALLOW_PROTOCOL: 'file', ...env } });
  return { code: r.status, out: r.stdout + r.stderr, next: (r.stdout.match(/^NEXT: (.*)$/m) || [])[1] || '' };
}

const PYENV = 'https://github.com/modjolt/pyenv-pyproject/tree/686e582a12feda02aa734bc4a311f36f35c1ca6c/pyproject';
const FD = 'https://github.com/modjolt/fd-config-file/tree/0d329d16b89a003c6cc9065f20d5a593281bf5ea/config-file';

test('the shipped catalog parses, passes the sync script, and pins pyenv-pyproject and fd-config-file', async () => {
  const cat = JSON.parse(fs.readFileSync(path.join(REPO, 'catalog.json'), 'utf8'));
  assert.equal(cat.format, 1);
  const copy = path.join(TMP, 'catalog-copy.json');
  fs.copyFileSync(path.join(REPO, 'catalog.json'), copy);
  const bad = path.join(TMP, 'bad.json');
  fs.writeFileSync(bad, JSON.stringify({ format: 1, mods: [{ id: 'x', repo: 'a/b', path: 'x', pins: [{ commit: 'main' }] }] }));
  assert.notEqual(spawnSync('/bin/sh', [path.join(REPO, 'scripts/sync-catalog.sh'), bad], { encoding: 'utf8' }).status, 0, 'a pin that is not a commit is refused');
  const { catalogMods, refOf, byName } = await import('../src/catalog.mjs');
  const refs = catalogMods().map(refOf);
  assert.ok(refs.includes(PYENV) && refs.includes(FD), refs.join('\n'));
  assert.equal(refOf(byName('fd-config-file')), FD);
  assert.equal(refOf(byName('config-file')), FD);
  assert.equal(refOf(byName('modjolt/pyenv-pyproject')), PYENV);
});

test('find: catalog hits print the pinned import; a failed online search is named and never suggests new', () => {
  for (const [q, ref, app] of [['pyenv pyproject', PYENV, 'pyenv/pyenv v2.9.0'], ['fd config file', FD, 'sharkdp/fd v10.5.2'], ['pyenv pyproject.toml', PYENV, 'pyenv/pyenv']]) {
    const r = mj(TMP, ['find', q]);
    assert.equal(r.code, 0, r.out);
    assert.ok(r.out.includes(`modjolt import ${ref}`), r.out);
    assert.ok(r.out.includes(app), r.out);
    assert.match(r.out, /(macOS|Linux): (ready, |not ready: )(verified|not yet verified|known issue|not supported)/);
    assert.match(r.out, /online search failed \(.*\); the catalog results above are complete only for the catalog/);
    assert.doesNotMatch(r.next, /modjolt new/);
    assert.match(r.next, /modjolt import <its ref/);
  }
  // nothing in the catalog and the search failed: no "make it"
  const none = mj(TMP, ['find', 'keep my changes when the app updates']);
  assert.match(none.out, /catalog .*: no match/);
  assert.doesNotMatch(none.next, /modjolt new/);
  assert.match(none.next, /not a reason to make a new mod/);
  // nothing anywhere and the search worked: then (only then) new may be offered
  const empty = path.join(TMP, 'empty.json');
  fs.writeFileSync(empty, '{"items":[]}');
  const ok = mj(TMP, ['find', 'zebra unicorn'], { MODJOLT_SEARCH_URL: `file://${empty}` });
  assert.match(ok.next, /modjolt new/);
});

test('import with no argument lists the published mods with pinned refs, not the bundled examples', () => {
  const r = mj(TMP, ['import']);
  assert.equal(r.code, 0, r.out);
  assert.ok(r.out.includes(PYENV) && r.out.includes(FD), r.out);
  assert.doesNotMatch(r.out, /I always want fd/);
  // no bundled example carries the id of a published mod
  const ids = new Set(JSON.parse(fs.readFileSync(path.join(REPO, 'catalog.json'), 'utf8')).mods.map((m) => m.id));
  for (const d of fs.readdirSync(path.join(REPO, 'examples'))) {
    const f = path.join(REPO, 'examples', d, 'mod.json');
    if (!fs.existsSync(f)) continue;
    const id = JSON.parse(fs.readFileSync(f, 'utf8')).id;
    assert.ok(!ids.has(id), `${d} reuses a catalog id`);
    assert.ok(!r.out.includes(`  - ${id} `), `the bundled example ${id} is listed as a published mod`);
  }
});

test('import <catalog name> uses the catalog\'s pinned address', () => {
  const r = mj(TMP, ['import', 'fd-config-file']);
  assert.ok(r.out.includes(`"fd-config-file" is the catalog mod config-file (modjolt/fd-config-file); its pinned address`) || r.out.includes('0d329d16b89a003c6cc9065f20d5a593281bf5ea'), r.out);
  assert.ok(r.out.includes('https://github.com/modjolt/fd-config-file'), r.out);
  assert.doesNotMatch(r.out, /not a copy of sharkdp\/fd/);  // the repository's bare address: the catalog's pinned commit, not whatever its branch holds today
  const bare = mj(TMP, ['import', 'https://github.com/modjolt/fd-config-file']);
  assert.ok(bare.out.includes(`its pinned address: ${FD}`), bare.out);
});

function modRepo(name, folders) {
  const d = path.join(TMP, name);
  fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, 'README.md'), 'a repository of mods\n');
  for (const f of folders) {
    fs.mkdirSync(path.join(d, f), { recursive: true });
    fs.writeFileSync(path.join(d, f, 'mod.json'), JSON.stringify({ apexMod: 1, id: path.basename(f), title: 'Double', app: 'example/counter', base: { ref: 'v1.0' } }));
  }
  sh(d, `git init -q && git add -A && ${G} commit -q -m one`);
  return { url: `file://${d}`, sha: sh(d, 'git rev-parse HEAD').trim() };
}

test('import of a repository root: one mod inside is used and named; several are listed as pinned refs', () => {
  const one = modRepo('one-mod', ['double']);
  const r = mj(TMP, ['import', one.url]);
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /has no mod at its root; it holds one mod, in its folder double\//);
  assert.ok(r.next.includes(`--for ${one.url}@${one.sha}#double`), r.next);
  assert.ok(r.next.includes(`modjolt import ${one.url}@${one.sha}#double`), r.next);
  const deep = modRepo('deep-mod', ['mods/double']);
  assert.match(mj(TMP, ['import', deep.url]).out, /in its folder mods\/double\//);
  const two = modRepo('two-mods', ['a', 'b']);
  const t = mj(TMP, ['import', two.url]);
  assert.equal(t.code, 1, t.out);
  assert.ok(t.out.includes(`modjolt import ${two.url}@${two.sha}#a`) && t.out.includes(`modjolt import ${two.url}@${two.sha}#b`), t.out);
  assert.doesNotMatch(t.out, /not a ModJolt mod/);
  assert.doesNotMatch(t.next, /modjolt new/);
});

function upstream() {
  const d = path.join(TMP, 'upstream', 'counter');
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'app'), 'echo 3\n');
  sh(d, `git init -q && git add -A && ${G} commit -q -m one && git tag v1.0`);
  return d;
}
const UP = upstream();

test('get: reached from import, NEXT imports that mod; plain get offers find before new; no Cursor rule for non-Cursor users', () => {
  const ref = `file://${TMP}/x@${'a'.repeat(40)}#double`;
  const g = mj(TMP, ['get', UP, '--ref', 'v1.0', '--dir', path.join(TMP, 'c1'), '--for', ref]);
  assert.equal(g.code, 0, g.out);
  assert.ok(g.next.includes(`modjolt import ${ref}`), g.next);
  assert.doesNotMatch(g.next, /modjolt new/);
  // the next command, install, still leads to that import (F-C006 after install)
  const i = mj(path.join(TMP, 'c1'), ['install']);
  assert.ok(i.next.includes(`modjolt import ${ref}`), i.out);
  assert.ok(!fs.existsSync(path.join(TMP, 'c1', '.cursor')), 'no Cursor rule without Cursor');
  assert.ok(fs.existsSync(path.join(TMP, 'c1', 'AGENTS.md')));
  assert.doesNotMatch(g.out, /\.cursor\//);
  const p = mj(TMP, ['get', UP, '--ref', 'v1.0', '--dir', path.join(TMP, 'c2')]);
  assert.match(mj(path.join(TMP, 'c2'), ['install']).next, /to use a published mod: modjolt find/);
  assert.match(p.next, /to use a published mod: modjolt find "<what they want>" \(or modjolt import <its ref>\); to make a new change: modjolt new/);
  // a Cursor user (~/.cursor) gets the rule
  const cursorHome = path.join(TMP, 'cursor-home');
  fs.mkdirSync(path.join(cursorHome, '.cursor'), { recursive: true });
  assert.equal(mj(TMP, ['get', UP, '--ref', 'v1.0', '--dir', path.join(TMP, 'c3')], { HOME: cursorHome }).code, 0);
  assert.ok(fs.existsSync(path.join(TMP, 'c3', '.cursor', 'rules', 'modjolt.mdc')));
});

test('Cursor rules: ModJolt\'s own earlier rule is taken away; a user\'s own .cursor keeps the rule and their files', async () => {
  const saved = process.env.HOME;
  process.env.HOME = HOME;
  try {
    const { writeProjectAgentFiles } = await import('../src/agents.mjs');
    const mk = (name) => { const d = path.join(TMP, name); fs.mkdirSync(d); sh(d, `git init -q && ${G} commit -q --allow-empty -m one`); return d; };
    const a = mk('old-rule');
    fs.mkdirSync(path.join(a, '.cursor/rules'), { recursive: true });
    fs.writeFileSync(path.join(a, '.cursor/rules/modjolt.mdc'), '<!-- modjolt -->\nold\n');
    writeProjectAgentFiles(a);
    assert.ok(!fs.existsSync(path.join(a, '.cursor')), 'our earlier rule and its empty folders are gone');
    const b = mk('own-cursor');
    fs.mkdirSync(path.join(b, '.cursor/rules'), { recursive: true });
    fs.writeFileSync(path.join(b, '.cursor/rules/team.mdc'), 'the team\'s rule\n');
    writeProjectAgentFiles(b);
    assert.equal(fs.readFileSync(path.join(b, '.cursor/rules/team.mdc'), 'utf8'), 'the team\'s rule\n');
    assert.ok(fs.existsSync(path.join(b, '.cursor/rules/modjolt.mdc')), 'a Cursor user gets the rule');
  } finally { process.env.HOME = saved; }
});

test('compatibility wording: native macOS, the opt-in Linux VM on a Mac, Linux and unsupported are told apart', async () => {
  const { compatHere, readyHere } = await import('../src/catalog.mjs');
  const mk = (compat, env, ready = true) => ({ readyToUse: ready, compat, environments: env });
  const mac = process.platform === 'darwin';
  if (mac) {
    assert.equal(compatHere(mk(undefined, { macos: "supported in ModJolt's Linux VM on a Mac (opt-in)" })), 'vm');
    assert.equal(compatHere(mk(undefined, { macos: 'supported (no browser)' })), 'native');
    assert.equal(compatHere(mk(undefined, { macos: 'not supported natively on macOS' })), 'unsupported');
    assert.equal(readyHere(mk({ macos: 'vm' }, {})), true);
    assert.equal(readyHere(mk({ macos: 'runs' }, {})), true, 'tried on a Mac, its browser checks do not run there');
    assert.equal(readyHere(mk({ macos: 'runs' }, {}, false)), false);
    assert.equal(readyHere(mk({ macos: 'unsupported', linux: 'verified' }, {})), false, 'Linux-only mods are not ready on a Mac');
  }
  assert.equal(readyHere(mk({ macos: 'native', linux: 'verified' }, {}, false)), false, 'readyToUse false is never ready');
  // the shipped catalog cites no obsolete rc.2 limitation and every mod says how it stands on each system
  const cat = JSON.parse(fs.readFileSync(new URL('../catalog.json', import.meta.url), 'utf8'));
  for (const m of cat.mods) {
    for (const k of ['macos', 'linux']) assert.doesNotMatch(String(m.environments?.[k] || ''), /rc\.2(:|'s)/, `${m.repo} ${k}`);
    assert.ok(['native', 'runs', 'vm', 'unverified', 'unsupported'].includes(m.compat?.macos), `${m.repo} compat.macos`);
    assert.ok(['verified', 'known-issue', 'unverified', 'unsupported'].includes(m.compat?.linux), `${m.repo} compat.linux`);
  }
});
