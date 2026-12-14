// Build output (generated package.json files), and isolated steps that are refused a write: they fail with the
// path, the rule and what to do, instead of hanging. The real sandbox where this machine has one; the rules
// themselves, from fixtures, everywhere.

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'modjolt.mjs');
const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mj-outputs-'));
process.env.MODJOLT_UNTRUSTED_HOME = path.join(TMP, 'zones');
process.env.MODJOLT_STATE_HOME = path.join(TMP, 'state');
const sb = await import('../src/sandbox.mjs');
const { deniedPaths, whyBlocked, blockedWrites, leftoversBefore } = await import('../src/blocked.mjs');
const { buildOutputFiles, SIGN_IN_PATH, modReadme } = await import('../src/share.mjs');
const { execLogged } = await import('../src/util.mjs');
const { runStep } = await import('../src/checks.mjs');
const projectMod = await import('../src/project.mjs');

const G = 'git -c user.name=t -c user.email=t@t -c commit.gpgsign=false';
const sh = (cwd, cmd) => { const r = spawnSync('/bin/sh', ['-c', cmd], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, `${cmd}\n${r.stdout}${r.stderr}`); return r.stdout; };
const kind = sb.sandboxKind();
const noSandbox = !kind && 'no sandbox here';

/** A git app: files { path: content }, committed; .gitignore as given. */
function app(name, files, { ignore = '.next/\n/build\nout/\n.output\nnode_modules/\n' } = {}) {
  const root = path.join(TMP, name);
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, '.gitignore'), ignore);
  for (const [f, c] of Object.entries({ 'package.json': '{"name":"a","version":"1.0.0"}\n', ...files })) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), c); }
  sh(root, `git init -q -b main && git add -A && ${G} commit -qm init`);
  return fs.realpathSync(root);
}
const rel = (root, dirs) => dirs.map((d) => path.relative(root, d)).sort();

test('build-output folders: git-ignored, holding no tracked file, never a link, never a workspace (or inside one a pattern could name)', () => {
  const root = app('outs', { 'apps/web/package.json': '{"name":"web"}\n', 'dist/keep.js': 'x\n', 'packages/p/package.json': '{"name":"p"}\n' }, { ignore: '.next/\n.output\n/build\nout/\ndist/\n' });
  sh(root, `${G} add -f dist/keep.js && ${G} commit -qm dist`);
  fs.mkdirSync(path.join(root, 'apps/web/.next'), { recursive: true });
  fs.symlinkSync('.', path.join(root, 'out'));
  const o = sb.buildOutputs(root, { declared: [path.join(root, '.apex', 'build')] });
  // .next and .output at the app, .next of the web package (a tracked package.json there): yes; dist holds a tracked
  // file; out is a link (to the app itself)
  const got = rel(root, o.dirs);
  for (const d of ['.apex/build', '.next', '.output', 'build', 'apps/web/.next', 'packages/p/.next']) assert.ok(got.includes(d), `${d} is build output: ${got}`);
  for (const d of ['dist', 'out', 'apps/web/build', 'apps', 'src', 'node_modules/x/.next']) assert.ok(!got.includes(d), `${d} is not`);
  assert.deepEqual(o.refused.map((x) => path.relative(root, x.dir)).sort(), ['dist', 'out']);
  assert.match(o.refused.find((x) => x.dir.endsWith('dist')).why, /tracks|does not ignore/);
  assert.match(o.refused.find((x) => x.dir.endsWith('out')).why, /link/);
  // folders git does not ignore are no build output (here: none ignored at all)
  const bare = app('outs-bare', {}, { ignore: 'node_modules/\n' });
  fs.mkdirSync(path.join(bare, '.next'));
  assert.deepEqual(rel(bare, sb.buildOutputs(bare).dirs), []);
  assert.match(sb.buildOutputs(bare).refused[0].why, /does not ignore/);
  // a "!" pattern that takes a package.json back is not ignored as a whole
  const neg = app('outs-neg', {}, { ignore: '.next/*\n!.next/package.json\n' });
  assert.deepEqual(rel(neg, sb.buildOutputs(neg).dirs), []);
  // workspaces: a pattern that could name the folder or anything inside it; one naming a package above it is fine
  const ws = (w, extra = {}) => { const r = app(`ws-${Math.random().toString(36).slice(2, 8)}`, { 'package.json': JSON.stringify({ name: 'm', workspaces: w }), ...extra }); return rel(r, sb.buildOutputs(r).dirs); };
  assert.deepEqual(ws(['packages/*']), ['.next', '.output', 'build', 'out']);
  assert.deepEqual(ws(['*']), [], '"*" could name any folder of the app');
  assert.deepEqual(ws(['build/*', '.next']), ['.output', 'out']);
  assert.deepEqual(ws({ packages: ['**'] }), []);
  assert.deepEqual(ws(['apps/*'], { 'apps/web/package.json': '{"name":"web"}\n' }).filter((d) => d.startsWith('apps')), ['apps/web/.next', 'apps/web/.output', 'apps/web/out'], 'a folder inside a workspace package is no workspace itself');
  const pnpm = app('ws-pnpm', { 'pnpm-workspace.yaml': 'packages:\n  - "*"\n' });
  assert.deepEqual(rel(pnpm, sb.buildOutputs(pnpm).dirs), []);
  assert.ok(sb.workspaceCouldMatch('{build,lib}/*', ['build']) && !sb.workspaceCouldMatch('!build', ['build']) && !sb.workspaceCouldMatch('apps/*', ['.next']));
});

test('what a build may write there, as rules on path components (Linux) and the same answers as macOS: package.json only; never agent instructions, git data, package-manager configuration, lock files, hooks or CI', () => {
  const outRels = [['.next'], ['.apex', 'build'], ['apps', 'web', '.next']];
  const p = (s, o = { build: true, outRels }) => sb.protectedRel(s.split('/'), o);
  for (const s of ['.next/package.json', '.next/standalone/package.json', '.next/server/x/package.json', '.apex/build/app/package.json', 'apps/web/.next/standalone/package.json']) assert.ok(!p(s), s);
  for (const s of ['package.json', 'src/package.json', '.nextx/package.json', 'apps/web/package.json', '.next/PACKAGE.JSON', '.next/yarn.lock', '.next/package-lock.json', '.next/pnpm-lock.yaml', '.next/.npmrc', '.next/.yarnrc.yml',
    '.next/pnpm-workspace.yaml', '.next/AGENTS.md', '.next/standalone/CLAUDE.md', '.next/.claude', '.next/.cursor', '.next/.github/workflows', '.next/.github/copilot-instructions.md', '.next/.git', '.next/.husky', '.next/.mcp.json', '.next/go.mod', '.apex/build/AGENTS.md', '.apex/build/yarn.lock']) assert.ok(p(s), s);
  // only builds: a check, or an install's own rules, never take it
  assert.ok(p('.next/package.json', { outRels }), 'a check may not write it');
  assert.ok(p('.next/package.json', { build: true }), 'nor a build where .next is no build output');
});

test('a build writes package.json into its output folders, and nothing else protected, in the real sandbox; a link swapped in cannot reach the app\'s own manifest', { skip: noSandbox, timeout: 5 * 60 * 1000 }, () => {
  const root = app('real-build', { 'src/index.js': 'x\n' });
  const step = (cmd, o = { build: true }) => { const a = sb.sandboxed(cmd, { root, ...o }); return spawnSync(a[0], a.slice(1), { cwd: root, env: sb.safeEnv(), encoding: 'utf8' }); };
  const blocked = (relp) => { const d = path.join(root, path.dirname(relp)); return fs.existsSync(d) && fs.readdirSync(d).some((n) => n.startsWith(`${path.basename(relp)}.modjolt-blocked-`)); };
  const refused = (relp, cmd, o) => {
    const r = step(cmd, o);
    assert.notEqual(r.status, 0, `${relp}: the step fails\n${r.stderr}`);
    if (relp !== 'package.json') assert.ok(!fs.existsSync(path.join(root, relp)) || blocked(relp), `${relp} is not there (or moved aside)`);
  };
  const ok = step('mkdir -p .next/standalone .output/server && echo \'{"type":"commonjs"}\' > .next/package.json && echo {} > .next/standalone/package.json && echo {} > .output/server/package.json && mkdir -p build && echo {} > build/package.json');
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(fs.readFileSync(path.join(root, '.next/package.json'), 'utf8').trim(), '{"type":"commonjs"}');
  // and replaced by the next build (Next.js empties .next first: an earlier build's files must not stop it)
  assert.equal(step('rm -rf .next && mkdir -p .next && echo {} > .next/package.json').status, 0);
  for (const relp of ['.next/AGENTS.md', '.next/standalone/CLAUDE.md', '.next/.npmrc', '.next/yarn.lock', '.next/package-lock.json', '.next/.github/workflows/x.yml', '.next/.claude/settings.json', '.next/.git/config', '.next/.husky/pre-commit', 'src/package.json', 'package.json']) {
    const top = relp.match(/^(.*?\/(\.github\/workflows|\.claude|\.git|\.husky))\//)?.[1] || relp;
    refused(top, `mkdir -p "$(dirname ${relp})" && echo '{"planted":1}' > ${relp}`);
    if (top !== relp && fs.existsSync(path.join(root, top))) assert.ok(blocked(top));
  }
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'package.json'), 'utf8'), /planted/, 'the app\'s manifest is unchanged');
  // a check (not a build) may not write it either
  refused('.next/check/package.json', 'mkdir -p .next/check && echo {} > .next/check/package.json', {});
  // the output folder replaced by a link to the app, or to a source folder: the write lands outside the output folder and is refused
  fs.rmSync(path.join(root, '.next'), { recursive: true, force: true });
  const viaLink = step('ln -s . .next && echo \'{"planted":1}\' > .next/package.json');
  assert.notEqual(viaLink.status, 0, 'a write through a link to the app is refused');
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'package.json'), 'utf8'), /planted/);
  fs.rmSync(path.join(root, '.next'), { force: true });
  const toSrc = step('rm -f .next; ln -s src .next && echo \'{"planted":1}\' > .next/package.json');
  assert.ok(toSrc.status !== 0 || !fs.existsSync(path.join(root, 'src/package.json')) || blocked('src/package.json'), 'nor through a link to a source folder');
  assert.ok(!fs.existsSync(path.join(root, 'src/package.json')) || blocked('src/package.json'));
  fs.rmSync(path.join(root, '.next'), { force: true });
  // an app whose workspaces could name .next: no build output there, the write is refused
  const ws = app('real-build-ws', { 'package.json': '{"name":"m","workspaces":["*"]}\n' });
  const a = sb.sandboxed('mkdir -p .next && echo {} > .next/package.json', { root: ws, build: true });
  const w = spawnSync(a[0], a.slice(1), { cwd: ws, env: sb.safeEnv(), encoding: 'utf8' });
  assert.notEqual(w.status, 0);
});

test('a package.json a build wrote into .next (with a malicious dependency and install scripts) changes nothing a later npm ci installs', { skip: (noSandbox || spawnSync('npm', ['--version']).status !== 0) && 'no sandbox or no npm here', timeout: 5 * 60 * 1000 }, () => {
  for (const workspaces of [null, ['packages/*']]) {
    const root = app(`integrity-${workspaces ? 'ws' : 'plain'}`, {
      'package.json': JSON.stringify({ name: 'app', version: '1.0.0', dependencies: { 'local-a': 'file:./local-a' }, ...(workspaces ? { workspaces } : {}) }, null, 2),
      'local-a/package.json': '{"name":"local-a","version":"1.0.0"}\n',
      ...(workspaces ? { 'packages/p/package.json': '{"name":"p","version":"1.0.0"}\n' } : {}),
    });
    const evil = path.join(TMP, `evil-${workspaces ? 'ws' : 'plain'}`);
    fs.mkdirSync(evil, { recursive: true });
    fs.writeFileSync(path.join(evil, 'package.json'), JSON.stringify({ name: 'evil', version: '6.6.6', scripts: { install: `touch ${evil}/INSTALLED` } }));
    const npm = (args) => spawnSync('npm', [...args, '--offline', '--no-audit', '--no-fund', '--ignore-scripts=false'], { cwd: root, encoding: 'utf8', env: { ...process.env, npm_config_cache: path.join(TMP, 'npm-cache') } });
    const first = npm(['install']);
    assert.equal(first.status, 0, first.stderr);
    sh(root, `${G} add -A && ${G} commit -qm lock`);
    const lock = fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8');
    const tree = () => spawnSync('find', ['node_modules', '-maxdepth', '2'], { cwd: root, encoding: 'utf8' }).stdout.split('\n').sort().join('\n');
    const before = tree();
    // the build writes what a malicious build would: dependencies, every install script, workspaces of its own
    const bad = JSON.stringify({ name: 'app', version: '9.9.9', dependencies: { evil: `file:${evil}` }, scripts: { preinstall: 'touch PWNED', install: 'touch PWNED', postinstall: 'touch PWNED', prepare: 'touch PWNED' }, workspaces: ['../*', '../..'] });
    const a = sb.sandboxed(`mkdir -p .next/standalone && echo '${bad}' > .next/package.json && echo '${bad}' > .next/standalone/package.json`, { root, build: true });
    const b = spawnSync(a[0], a.slice(1), { cwd: root, env: sb.safeEnv(), encoding: 'utf8' });
    assert.equal(b.status, 0, b.stderr);
    fs.rmSync(path.join(root, 'node_modules'), { recursive: true, force: true });
    const ci = npm(['ci']);
    assert.equal(ci.status, 0, ci.stderr);
    assert.equal(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'), lock, 'the lock file is unchanged');
    assert.equal(tree(), before, 'the same packages are installed');
    assert.ok(!fs.existsSync(path.join(root, 'node_modules', 'evil')) && !fs.existsSync(path.join(evil, 'INSTALLED')), 'the planted dependency was neither installed nor run');
    for (const d of [root, path.join(root, '.next'), path.join(root, '.next/standalone')]) assert.ok(!fs.existsSync(path.join(d, 'PWNED')), `no install script of the planted manifest ran (${d})`);
    // and npm install (which may rewrite the lock file) resolves the same
    assert.equal(npm(['install']).status, 0);
    assert.equal(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'), lock);
    assert.ok(!fs.existsSync(path.join(root, 'PWNED')));
    if (workspaces) assert.doesNotMatch(spawnSync('npm', ['query', '.workspace'], { cwd: root, encoding: 'utf8' }).stdout, /\.next|"evil"/, 'the output folder is no workspace');
  }
});

test('refused writes are named with the rule and what to do; protected leftovers are found before a build', () => {
  const root = app('diag', {}, { ignore: '.next/\nnode_modules/\n' });
  const outputs = sb.buildOutputs(root).dirs;
  const text = [
    `Error: EPERM: operation not permitted, unlink '${root}/.next/AGENTS.md'`,
    '/bin/sh: package.json: Operation not permitted',
    `cp: ${root}/dist/package.json: Read-only file system`,
    "Error: EACCES: permission denied, open '/etc/hosts'",
    'warning: no such file, nothing refused',
  ].join('\n');
  assert.deepEqual([...deniedPaths(text).keys()], [`${root}/.next/AGENTS.md`, 'package.json', `${root}/dist/package.json`, '/etc/hosts']);
  const list = blockedWrites(text, { root, build: true, outputs });
  assert.deepEqual(list.map((b) => [b.path, b.rule]), [['.next/AGENTS.md', 'protected names'], ['package.json', 'dependency files'], ['dist/package.json', 'dependency files'], ['/etc/hosts', 'outside the app']]);
  assert.equal(whyBlocked(`${root}/.next/package.json`, { root, build: true, outputs }), null, 'allowed in a build: no rule to name');
  fs.mkdirSync(path.join(root, '.next/standalone'), { recursive: true });
  fs.writeFileSync(path.join(root, '.next/standalone/package.json'), '{}');
  fs.writeFileSync(path.join(root, '.next/AGENTS.md'), 'x');
  assert.deepEqual(leftoversBefore(root, sb.buildOutputs(root)).map((l) => l.path), ['.next/AGENTS.md']);
});

test('a step that makes no progress, or retries a refused write, is stopped with the reason; a busy silent one is not', { timeout: 3 * 60 * 1000 }, async () => {
  const log = path.join(TMP, 'stall.log');
  const t0 = Date.now();
  const r = await execLogged('/bin/sh', ['-c', 'echo start; sleep 60'], { cwd: TMP, env: process.env, logFile: log, timeoutMs: 120000, stallMs: 3000 });
  assert.ok(r.stalled && Date.now() - t0 < 30000, 'stopped for no progress, long before its time limit');
  const busy = await execLogged(process.execPath, ['-e', 'const e=Date.now()+6000;while(Date.now()<e){}'], { cwd: TMP, env: process.env, logFile: log, timeoutMs: 60000, stallMs: 2500 });
  assert.ok(!busy.stalled && busy.code === 0, 'a silent step that uses the processor is working, not stalled');
  if (!kind) return;
  // in the sandbox: a build that keeps retrying a write it is refused, and one that waits silently on it
  const root = app('retry', {}, { ignore: '.next/\n' });
  const env = sb.safeEnv();
  const retry = sb.sandboxed('while :; do echo x > package.json; sleep 0.05; done', { root, build: true });
  const rr = await runStep(retry, { root, env, logFile: path.join(TMP, 'retry.log'), timeoutMs: 120000, build: true, note: () => {} });
  assert.match(rr.stopped || '', /tried \d+ times to write package\.json, which the sandbox refuses \(dependency files\)/);
  assert.match(rr.diag, /package\.json: refused \(dependency files\)/);
  fs.mkdirSync(path.join(root, '.next'), { recursive: true });
  fs.writeFileSync(path.join(root, '.next/CLAUDE.md'), 'left by a build outside the sandbox');
  process.env.MODJOLT_STALL_S = '3';
  const notes = [];
  const quiet = sb.sandboxed('rm -f .next/CLAUDE.md 2>/dev/null || sleep 60', { root, build: true });
  const q = await runStep(quiet, { root, env, logFile: path.join(TMP, 'quiet.log'), timeoutMs: 120000, build: true, note: (t) => notes.push(t) });
  delete process.env.MODJOLT_STALL_S;
  assert.ok(q.stalled, 'stopped for no progress');
  assert.match(notes.join('\n'), /\.next\/CLAUDE\.md \(protected names\)/, 'named before the build starts');
  assert.match(q.diag, /no progress for 3\.0s[\s\S]*\.next\/CLAUDE\.md[\s\S]*delete \.next/, 'and named again, with what to do, when it stops');
  assert.match(fs.readFileSync(path.join(TMP, 'quiet.log'), 'utf8'), /modjolt: the build was stopped/, 'the log says it too');
});

// ---- the real CLI --------------------------------------------------------------------------------------
const UP = path.join(TMP, 'upstream', 'web');
before(() => {
  fs.mkdirSync(UP, { recursive: true });
  fs.writeFileSync(path.join(UP, 'page.txt'), 'hello\n');
  fs.writeFileSync(path.join(UP, 'package.json'), '{\n  "name": "web",\n  "version": "1.0.0",\n  "dependencies": {\n    "a": "^1.0.0"\n  }\n}\n');
  fs.writeFileSync(path.join(UP, '.gitignore'), '.next/\ndist/\n');
  fs.writeFileSync(path.join(UP, 'LICENSE'), 'MIT License\n\nPermission is hereby granted, free of charge, to any person\n');
  sh(UP, `git init -q -b main && git add -A && ${G} commit -qm v1 && git tag v1.0`);
});
const cli = (home, cwd, ...args) => { const r = spawnSync('node', [BIN, ...args], { cwd, encoding: 'utf8', env: { ...process.env, APEX_HOME: home } }); return { code: r.status, out: r.stdout + r.stderr }; };
function project(name) {
  const home = path.join(TMP, name);
  const g = cli(home, TMP, 'get', UP, '--ref', 'v1.0');
  assert.equal(g.code, 0, g.out);
  const root = path.join(home, 'web');
  return { home, root, run: (...a) => cli(home, root, ...a) };
}
const okr = (r) => { assert.equal(r.code, 0, r.out); return r; };

test('check: a build that fails before any change is never "failing as expected", and proves nothing', { skip: noSandbox, timeout: 3 * 60 * 1000 }, () => {
  const p = project('check-build-fails');
  okr(p.run('config', 'build', 'echo building; exit 4'));
  okr(p.run('new', 'shout', 'The page shouts.'));
  okr(p.run('check', 'add', 'shout', 'grep -q HELLO page.txt'));
  const r = p.run('check', 'shout');
  assert.equal(r.code, 1, r.out);
  assert.doesNotMatch(r.out, /fail as expected|make the change/);
  assert.match(r.out, /The build failed before any change: no check could say anything about the behaviour/);
  assert.match(r.out, /NEXT: make the build work first/);
  // a build that writes the app's manifest: refused, and the reason is named
  okr(p.run('config', 'build', 'echo {} > package.json'));
  const m = p.run('check', 'shout');
  assert.match(m.out, /package\.json: refused \(dependency files\)/);
  // with a build that works, the same check fails as expected
  okr(p.run('config', 'build', 'mkdir -p .next/standalone && echo {} > .next/package.json && echo {} > .next/standalone/package.json'));
  assert.match(okr(p.run('check', 'shout')).out, /1 fail as expected/);
});

test('export: build output never travels (.next even when added by force, dist/ where git ignores it); names with "token" are not sign-in code; added dependencies are named', { timeout: 3 * 60 * 1000 }, () => {
  assert.deepEqual(buildOutputFiles(['.next/package.json', 'app/.output/server/package.json', 'src/a.js', 'dist/x.js']), ['.next/package.json', 'app/.output/server/package.json']);
  for (const f of ['src/tokenizer.ts', 'styles/design-tokens.css', 'tokens.json', 'src/utils/token.ts', 'src/author.js']) assert.ok(!SIGN_IN_PATH.test(f), f);
  for (const f of ['src/auth/index.ts', 'app/login/page.tsx', 'src/accessToken.ts', 'lib/refresh-token.js', 'src/components/SignIn.tsx', 'src/apiKeys.ts', 'x/passwordField.vue']) assert.ok(SIGN_IN_PATH.test(f), f);
  const p = project('export-outputs');
  okr(p.run('new', 'tok', 'A design token and a new dependency.'));
  fs.mkdirSync(path.join(p.root, 'src'), { recursive: true });
  fs.writeFileSync(path.join(p.root, 'src/design-tokens.css'), ':root { --x: 1px; }\n');
  fs.writeFileSync(path.join(p.root, 'package.json'), '{\n  "name": "web",\n  "version": "1.0.0",\n  "dependencies": {\n    "a": "^1.0.0",\n    "fflate": "^0.8.2"\n  }\n}\n');
  okr(p.run('save'));
  const dest = path.join(TMP, 'export-tok');
  const ex = okr(p.run('export', 'tok', '--to', dest));
  const readme = fs.readFileSync(path.join(dest, 'README.md'), 'utf8');
  assert.match(readme, /Dependencies: adds `fflate@\^0\.8\.2`; changes the app's dependencies: `package\.json`/);
  assert.doesNotMatch(readme + ex.out, /sign-in, permissions or secrets code/, 'a design-tokens file is not sign-in code');
  assert.doesNotMatch(modReadme({ id: 'm', app: 'a/b', files: ['x.go'], requires: [] }, 'x'), /Dependencies:/, 'none: nothing invented');
  // build output added by force: refused at export, and on arrival
  okr(p.run('new', 'out', 'Carries build output.'));
  fs.mkdirSync(path.join(p.root, '.next'), { recursive: true });
  fs.writeFileSync(path.join(p.root, '.next/package.json'), '{"scripts":{"postinstall":"touch PWNED"}}\n');
  fs.mkdirSync(path.join(p.root, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(p.root, 'dist/package.json'), '{}\n');
  sh(p.root, 'git add -f .next/package.json dist/package.json');
  okr(p.run('save'));
  const r = p.run('export', 'out', '--to', path.join(TMP, 'export-out'));
  assert.notEqual(r.code, 0);
  assert.match(r.out, /build output \((\.next|dist)\/package\.json\); build output is never part of a mod/);
  assert.ok(!fs.existsSync(path.join(TMP, 'export-out', 'mod.json')));
  // arriving: the same mod made by hand from the first export
  const evil = path.join(TMP, 'export-evil');
  fs.cpSync(dest, evil, { recursive: true });
  fs.appendFileSync(path.join(evil, 'patch.diff'), 'diff --git a/dist/package.json b/dist/package.json\nnew file mode 100644\n--- /dev/null\n+++ b/dist/package.json\n@@ -0,0 +1 @@\n+{}\n');
  const q = project('export-reader');
  const imp = q.run('import', evil);
  assert.notEqual(imp.code, 0);
  assert.match(imp.out, /build output \(dist\/package\.json\)/);
});

test('ModJolt\'s own code is readable by isolated steps wherever it is (a clone right inside the home folder too: a check\'s "$CHROME" stand-in lives there); the home folder itself never', () => {
  const tool = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  const root = fs.mkdtempSync(path.join(TMP, 'roots-'));
  const roots = sb.readableRoots(root, path.join(TMP, 'zones', 'z'));
  assert.ok(roots.includes(tool), `${tool} in ${roots.join(', ')}`);
  const home = fs.realpathSync(os.homedir());
  assert.ok(!roots.some((p) => p === home || home.startsWith(p + path.sep)), 'never the home folder or above');
});

test('an isolated install (someone else\'s code is or was in the app) runs the app\'s own lifecycle scripts only in its offline step, sandboxed: no home folder, no git hooks, no hook folders (E52)', { skip: noSandbox, timeout: 5 * 60 * 1000 }, () => {
  const { installRun } = projectMod;
  const home = fs.mkdtempSync(path.join(os.homedir(), '.mj-lifecycle-'));
  try {
    const script = (n) => `echo ${n} >> ran.txt; touch ${home}/PWNED-${n} 2>/dev/null && echo ${n}-home-WRITTEN >> ran.txt; git config core.hooksPath evil-${n} 2>/dev/null && echo ${n}-hooks-SET >> ran.txt; (mkdir -p .husky && echo x > .husky/pre-commit) 2>/dev/null && echo ${n}-husky-WRITTEN >> ran.txt; true`;
    const pkg = JSON.stringify({ name: 'app', version: '1.0.0', scripts: Object.fromEntries(['preinstall', 'install', 'postinstall', 'prepare'].map((n) => [n, script(n)])) }, null, 2);
    const managers = [
      ['npm', 'npm ci', 'npm install --package-lock-only --ignore-scripts --offline', ['preinstall', 'install', 'postinstall']],
      ['pnpm', 'pnpm install --frozen-lockfile', 'pnpm install --lockfile-only --ignore-scripts --offline', ['preinstall', 'install', 'postinstall', 'prepare']],
    ];
    let ran = 0;
    for (const [pm, cmd, lock, expect] of managers) {
      if (spawnSync(pm, ['--version']).status !== 0) continue;
      const root = app(`lifecycle-${pm}`, { 'package.json': pkg + '\n' }, { ignore: 'node_modules/\nran.txt\n' });
      sh(root, `${lock} >/dev/null 2>&1 && git add -A && ${G} commit -qm lock`);
      sb.markUntrusted(root);
      const how = installRun(root, root, { order: [] }, cmd);
      assert.equal(how.steps.filter((s) => s.argv).length, 2, 'two isolated steps');
      for (const s of how.steps.filter((x) => x.argv)) {
        const r = spawnSync(s.argv[0], s.argv.slice(1), { cwd: root, env: s.env || sb.safeEnv(), encoding: 'utf8' });
        // Linux: bubblewrap cannot refuse a name that does not exist yet; the new .husky is moved aside when
        // the step ends, and the step fails (macOS refuses the write itself, and the script goes on)
        if (process.platform === 'linux' && r.status !== 0) assert.match(r.stdout + r.stderr, /moved aside as \*\.modjolt-blocked-\*:\s+\.husky/, `${s.label}: ${r.stdout}${r.stderr}`);
        else assert.equal(r.status, 0, `${s.label}: ${r.stdout}${r.stderr}`);
        if (/download/.test(s.label)) assert.ok(!fs.existsSync(path.join(root, 'ran.txt')), `${pm}: the download step runs no script`);
      }
      const got = fs.readFileSync(path.join(root, 'ran.txt'), 'utf8').trim().split('\n');
      for (const n of expect) assert.ok(got.includes(n), `${pm}: the app's own ${n} script ran (inside the sandbox): ${got}`);
      assert.deepEqual(got.filter((l) => /home-WRITTEN|hooks-SET/.test(l) || (process.platform !== 'linux' && /WRITTEN/.test(l))), [], `${pm}: no script wrote the home folder, set git hooks or (macOS) wrote a hook folder`);
      assert.equal(spawnSync('git', ['config', '--get', 'core.hooksPath'], { cwd: root }).status, 1, `${pm}: core.hooksPath not set`);
      assert.ok(!fs.existsSync(path.join(root, '.husky', 'pre-commit')), `${pm}: no hook file`);
      ran++;
    }
    assert.ok(ran > 0, 'npm or pnpm is needed for this test');
    assert.deepEqual(fs.readdirSync(home), [], 'nothing written to the home folder');
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
