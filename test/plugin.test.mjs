// The repository is also the Claude Code plugin: its manifests, the generated skill, the bin/modjolt
// wrapper Claude Code puts on its PATH, and setup that never writes a second skill next to the plugin's.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'modjolt-plugin-'));
const NODE_DIR = path.dirname(process.execPath);
const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));

test('manifests: plugin.json carries the package version; the marketplace serves the repository root', () => {
  const p = JSON.parse(fs.readFileSync(path.join(REPO, '.claude-plugin', 'plugin.json'), 'utf8'));
  assert.equal(p.name, 'modjolt');
  assert.equal(p.version, pkg.version);
  assert.equal(p.license, 'Apache-2.0');
  assert.equal(p.homepage, 'https://github.com/modjolt/modjolt');
  assert.equal(p.repository, 'https://github.com/modjolt/modjolt');
  const m = JSON.parse(fs.readFileSync(path.join(REPO, '.claude-plugin', 'marketplace.json'), 'utf8'));
  assert.equal(m.name, 'modjolt');
  // the repository root while developing; on main after a release, this repository pinned to the release commit
  assert.deepEqual(m.plugins.map((x) => x.name), ['modjolt']);
  const src = m.plugins[0].source;
  assert.ok(src === './' || (src.source === 'github' && src.repo === 'modjolt/modjolt' && /^[0-9a-f]{40}$/.test(src.sha)), JSON.stringify(src));
  assert.ok(fs.existsSync(path.join(REPO, 'commands', 'try-pyenv.md')));
});

test('skills/modjolt/SKILL.md is generated from skill/SKILL.md and is current', () => {
  const want = fs.readFileSync(path.join(REPO, 'skill', 'SKILL.md'), 'utf8').replaceAll('{{APEX}}', 'modjolt');
  assert.equal(fs.readFileSync(path.join(REPO, 'skills', 'modjolt', 'SKILL.md'), 'utf8'), want, 'stale: run sh scripts/gen-plugin.sh');
  const r = spawnSync('/bin/sh', [path.join(REPO, 'scripts', 'gen-plugin.sh'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('claude plugin validate accepts the repository (when claude is on PATH)', (t) => {
  if (spawnSync('/bin/sh', ['-c', 'command -v claude']).status !== 0) return t.skip('claude is not on PATH');
  const r = spawnSync('claude', ['plugin', 'validate', REPO], { encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: path.join(TMP, 'validate-cfg') } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

// a PATH holding only the tools the wrapper uses, and the node given (or none)
function toolPath(name, node) {
  const d = path.join(TMP, name);
  fs.mkdirSync(d);
  for (const t of ['sed', 'head', 'uname', 'readlink', 'dirname']) {
    const w = spawnSync('/bin/sh', ['-c', `command -v ${t}`], { encoding: 'utf8' }).stdout.trim();
    fs.symlinkSync(w, path.join(d, t));
  }
  if (node) { fs.writeFileSync(path.join(d, 'node'), node, { mode: 0o755 }); }
  return d;
}
const wrap = (bin, dir, env = {}) => spawnSync('/bin/sh', [bin, '--version'], { encoding: 'utf8', env: { PATH: dir, ...env } });

test('bin/modjolt: one clear line and exit 2 without Node or with too old a Node; runs bin/modjolt.mjs otherwise', () => {
  const min = pkg.engines.node.match(/(\d+)/)[1];
  const bin = path.join(REPO, 'bin', 'modjolt');
  assert.ok(fs.statSync(bin).mode & 0o111, 'executable');
  let r = wrap(bin, toolPath('none'));
  assert.equal(r.status, 2);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr.trim().split('\n').length, 1);
  assert.match(r.stderr, new RegExp(`needs Node\\.js ${min} or newer \\(node not found on PATH\\)`));
  assert.match(r.stderr, process.platform === 'darwin' ? /brew install node/ : /nodejs\.org/);
  r = wrap(bin, toolPath('old', '#!/bin/sh\necho v18.19.0\n'));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /found v18\.19\.0/);
  // a new enough node gets the engine's entry point, through a symlink too, and MODJOLT_INVOKE names this command
  const fake = toolPath('fake', '#!/bin/sh\nif [ "$1" = --version ]; then echo v99.0.0; else echo "RUN $1 INVOKE=$MODJOLT_INVOKE"; fi\n');
  const link = path.join(TMP, 'linked', 'modjolt');
  fs.mkdirSync(path.dirname(link));
  fs.symlinkSync(bin, link);
  r = spawnSync('/bin/sh', [link, 'status'], { encoding: 'utf8', env: { PATH: fake } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), `RUN ${path.join(fs.realpathSync(REPO), 'bin', 'modjolt.mjs')} INVOKE=${path.join(fs.realpathSync(REPO), 'bin', 'modjolt')}`);
  r = wrap(bin, `${NODE_DIR}:/usr/bin:/bin`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), pkg.version);
});

// the engine as Claude Code installs a plugin: a copy under <config>/plugins/cache/<marketplace>/<plugin>/<version>
function pluginCopy(cfg) {
  const d = path.join(cfg, 'plugins', 'cache', 'modjolt', 'modjolt', pkg.version);
  fs.mkdirSync(d, { recursive: true });
  for (const f of ['.claude-plugin', 'skills', 'bin', 'src', 'skill', 'package.json']) fs.cpSync(path.join(REPO, f), path.join(d, f), { recursive: true });
  return d;
}
const setup = (bin, home, cfg) => spawnSync(process.execPath, [bin, 'setup'], { encoding: 'utf8', cwd: TMP, env: { HOME: home, CLAUDE_CONFIG_DIR: cfg, PATH: `${NODE_DIR}:/usr/bin:/bin`, APEX_HOME: path.join(home, 'modjolt') } });

test('setup from a plugin install writes no skill, removes the copy an earlier setup wrote, and leaves other skills alone', () => {
  const home = path.join(TMP, 'h-plugin');
  const cfg = path.join(home, '.claude');
  const plugin = pluginCopy(cfg);
  // what an earlier `modjolt setup` (install.sh) left: ModJolt's skill, with its mark, and someone else's skill
  const skill = path.join(cfg, 'skills', 'modjolt', 'SKILL.md');
  fs.mkdirSync(path.dirname(skill), { recursive: true });
  fs.writeFileSync(skill, '---\nname: modjolt\n---\nold\n<!-- modjolt -->\n');
  fs.mkdirSync(path.join(cfg, 'skills', 'mine'), { recursive: true });
  fs.writeFileSync(path.join(cfg, 'skills', 'mine', 'SKILL.md'), 'mine\n');
  let r = setup(path.join(plugin, 'bin', 'modjolt.mjs'), home, cfg);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /plugin brings the skill; removed the copy an earlier setup installed/);
  assert.ok(!fs.existsSync(skill));
  assert.ok(!fs.existsSync(path.dirname(skill)), 'its empty folder too');
  assert.equal(fs.readFileSync(path.join(cfg, 'skills', 'mine', 'SKILL.md'), 'utf8'), 'mine\n');
  r = setup(path.join(plugin, 'bin', 'modjolt.mjs'), home, cfg);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /plugin brings the skill \(nothing written/);
  assert.ok(!fs.existsSync(skill));
  // a skill of that name someone else wrote stays
  fs.mkdirSync(path.dirname(skill), { recursive: true });
  fs.writeFileSync(skill, 'theirs\n');
  r = setup(path.join(plugin, 'bin', 'modjolt.mjs'), home, cfg);
  assert.match(r.stdout, /was not made by ModJolt and was left alone/);
  assert.equal(fs.readFileSync(skill, 'utf8'), 'theirs\n');
  // the engine run from anywhere else (a checkout, install.sh) still writes the skill
  const other = path.join(TMP, 'h-cli');
  r = setup(path.join(REPO, 'bin', 'modjolt.mjs'), other, path.join(other, '.claude'));
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(fs.readFileSync(path.join(other, '.claude', 'skills', 'modjolt', 'SKILL.md'), 'utf8'), /^---\nname: modjolt/);
});

test('a CLI install next to the Claude Code plugin writes no second skill', async () => {
  const { claudeHasPlugin } = await import('../src/agents.mjs');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-cfg-'));
  assert.equal(claudeHasPlugin(d), false);
  fs.mkdirSync(path.join(d, 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(d, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'other@x': [] } }));
  assert.equal(claudeHasPlugin(d), false);
  fs.writeFileSync(path.join(d, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'modjolt@modjolt': [{}] } }));
  assert.equal(claudeHasPlugin(d), true);
});

test('F-C011: release onboarding names one install, this version only, and no copied SHA-256', () => {
  const chk = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'check-release-docs.mjs');
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const ok = spawnSync(process.execPath, [chk, root], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  // a copy with the faults F-C011 found is refused, naming each
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-docs-'));
  for (const f of ['package.json', '.claude-plugin/plugin.json', '.claude-plugin/marketplace.json', 'docs/QUICKSTART.md', 'README.md']) {
    fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true });
    fs.copyFileSync(path.join(root, f), path.join(d, f));
  }
  fs.appendFileSync(path.join(d, 'README.md'), '\n/plugin install modjolt --marketplace modjolt/plugin\nverify that the SHA-256 is ' + '0157dd5af28eb511f6777d3ef3fb35b0e6e86d9928a8ddb3c059999b18410053' + '\nThis page installs ModJolt 0.4.0-rc.3.\n');
  const r = spawnSync(process.execPath, [chk, d], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /modjolt\/plugin/);
  assert.match(r.stderr, /SHA-256 in onboarding/);
  assert.match(r.stderr, /names ModJolt 0\.4\.0-rc\.3/);
});
