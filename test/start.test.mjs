import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { guessCommands } from '../src/project.mjs';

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
