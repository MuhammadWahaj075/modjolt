import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { guessCommands, installIfChanged, nodeAdvice, nodeMismatch, nodeSatisfies, splitInstall } from '../src/project.mjs';

test('a yarn project whose start script needs yarn starts through corepack when yarn is not installed', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-start-'));
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ scripts: { start: 'yarn --cwd ./app start' } }));
  fs.writeFileSync(path.join(d, 'yarn.lock'), '');
  const old = process.env.PATH;
  process.env.PATH = '/usr/bin:/bin';           // no yarn here
  try { assert.equal(guessCommands(d).run, `cd ${d} && corepack yarn start`); } finally { process.env.PATH = old; }
  fs.rmSync(path.join(d, 'yarn.lock'));
  assert.equal(guessCommands(d).run, `cd ${d} && npm start`);
  fs.rmSync(d, { recursive: true, force: true });
});

test('F-E010: packageManager names pnpm, pnpm is not installed and Corepack is: the guessed install goes through Corepack', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-start-'));
  const bin = path.join(d, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'corepack'), '#!/bin/sh\n', { mode: 0o755 });
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ packageManager: 'pnpm@11.9.0' }));
  fs.writeFileSync(path.join(d, 'pnpm-lock.yaml'), '');
  const old = process.env.PATH;
  try {
    process.env.PATH = `${bin}:/usr/bin:/bin`;
    assert.equal(guessCommands(d).install, 'corepack pnpm install --frozen-lockfile');
    // the command the isolated install already splits into its two steps
    assert.deepEqual(splitInstall(d, guessCommands(d).install), { fetch: 'corepack pnpm install --frozen-lockfile --ignore-scripts', scripts: 'corepack pnpm rebuild', pm: 'pnpm' });
    fs.writeFileSync(path.join(bin, 'pnpm'), '#!/bin/sh\n', { mode: 0o755 });
    assert.equal(guessCommands(d).install, 'pnpm install --frozen-lockfile', 'pnpm installed: used directly');
    fs.rmSync(path.join(bin, 'pnpm'));
    fs.rmSync(path.join(bin, 'corepack'));
    assert.equal(guessCommands(d).install, 'pnpm install --frozen-lockfile', 'no Corepack either: as before');
    // Yarn named and not installed: Corepack, as before
    fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ packageManager: 'yarn@1.22.22' }));
    fs.rmSync(path.join(d, 'pnpm-lock.yaml'));
    fs.writeFileSync(path.join(d, 'yarn.lock'), '');
    assert.equal(guessCommands(d).install, 'corepack yarn install --frozen-lockfile');
  } finally { process.env.PATH = old; }
  fs.rmSync(d, { recursive: true, force: true });
});

test('F-E003 (E64): a Node outside the app\'s engines.node or devEngines.runtime range (devEngines, or engines.node under engine-strict) stops the install before it runs, naming both; unclear ranges never block', async () => {
  const yes = [['^22.23.5||^24.22.3||^26.13.1', '24.22.3'], ['>=20', '22.1.0'], ['>= 18 <23', '22.9.0'], ['20.x', '20.5.1'], ['^0.2.3', '0.2.9'], ['*', '1.2.3'], ['^20.19.0 || >=22.12.0', '22.22.1'], ['22', '22.1.1']];
  const no = [['^22.23.5||^24.22.3||^26.13.1', '22.22.1'], ['>=24', '22.1.0'], ['>=18 <22', '22.9.0'], ['^0.2.3', '0.3.0'], ['20.x', '21.0.0'], ['~22.3', '22.4.0'], ['>18', '18.5.0']];
  for (const [r, v] of yes) assert.equal(nodeSatisfies(r, v), true, `${r} ${v}`);
  for (const [r, v] of no) assert.equal(nodeSatisfies(r, v), false, `${r} ${v}`);
  for (const r of ['18 - 20', 'latest', 'lts/*', '>=22.0.0-rc.1', '']) assert.equal(nodeSatisfies(r, '22.0.0'), null, r);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-engines-'));
  const pkg = (p) => fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify(p));
  pkg({ devEngines: { runtime: { name: 'node', version: '^22.23.5 || ^24.22.3', onFail: 'error' } } });
  assert.equal(nodeMismatch(d, '22.22.1'), 'this app\'s package.json (devEngines.runtime) asks for Node ^22.23.5 || ^24.22.3; this machine runs Node 22.22.1');
  assert.equal(nodeMismatch(d, '24.22.3'), '');
  pkg({ devEngines: { runtime: [{ name: 'bun', version: '>=9' }, { name: 'node', version: '>=99', onFail: 'warn' }] } });
  assert.equal(nodeMismatch(d, '22.22.1'), '', 'an entry that only warns, or for another runtime, does not stop it');
  pkg({ engines: { node: '18 - 20' } });
  assert.equal(nodeMismatch(d, '22.22.1'), '', 'a range this check does not read never blocks');
  // the install itself: refused before anything runs
  pkg({ devEngines: { runtime: { name: 'node', version: '>=999' } } });
  fs.mkdirSync(path.join(d, '.apex', 'logs'), { recursive: true });
  const cfg = { order: [], commands: { install: `npm install && touch ${path.join(d, 'RAN')}` } };
  await assert.rejects(installIfChanged(d, cfg, '', { force: true }), (e) => /asks for Node >=999; this machine runs Node \d+\.\d+\.\d+\. Nothing ran\./.test(e.message) && /nvm install/.test(e.next) && e.exitCode === 2);
  assert.ok(!fs.existsSync(path.join(d, 'RAN')));
  fs.rmSync(d, { recursive: true, force: true });
});

test('engines.node alone only warns (as npm); with engine-strict it stops the install', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-eng-'));
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name: 'x', engines: { node: '>=24.0.0' } }));
  assert.equal(nodeMismatch(d, '22.22.1'), '', 'npm only warns about engines.node');
  assert.match(nodeAdvice(d, '22.22.1'), /engines\.node\) asks for Node >=24\.0\.0.*Installing anyway/);
  assert.equal(nodeAdvice(d, '24.1.0'), '');
  fs.writeFileSync(path.join(d, '.npmrc'), 'engine-strict=true\n');
  assert.match(nodeMismatch(d, '22.22.1'), /engines\.node\) asks for Node >=24\.0\.0/);
  assert.equal(nodeAdvice(d, '22.22.1'), '', 'blocking, so no separate warning');
});
