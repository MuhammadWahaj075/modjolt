import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ApexError, run, shell } from '../src/util.mjs';
import { runStep } from '../src/checks.mjs';

function shellFiles(t, files) {
  const found = new Set(files.map((file) => path.win32.normalize(file)));
  t.mock.method(fs, 'statSync', (file) => ({ isFile: () => found.has(file) }));
  return found;
}

test('Mac and Linux always use /bin/sh without looking for Git', (t) => {
  t.mock.method(fs, 'statSync', () => { throw new Error('no lookup needed'); });
  assert.equal(shell('darwin', ''), '/bin/sh');
  assert.equal(shell('linux', 'C:/not/a/git/install'), '/bin/sh');
});

for (const [name, execPath, root] of [
  ['standard Git', 'C:/Program Files/Git/mingw64/libexec/git-core\r\n', 'C:/Program Files/Git'],
  ['Portable Git', 'D:\\PortableGit\\mingw32\\libexec\\git-core', 'D:/PortableGit'],
  ['Scoop', 'C:/Users/test/scoop/apps/git/current/mingw64/libexec/git-core', 'C:/Users/test/scoop/apps/git/current'],
  ['Git without an architecture directory', 'D:/Tools/Git/libexec/git-core', 'D:/Tools/Git'],
]) {
  test(`Windows finds usr/bin/sh.exe in ${name}`, (t) => {
    const expected = path.win32.join(root, 'usr', 'bin', 'sh.exe');
    shellFiles(t, [expected]);
    assert.equal(shell('win32', execPath), expected);
  });
}

test('Windows prefers the Git launcher and falls back to usr/bin/sh.exe', (t) => {
  const execPath = 'C:/Program Files/Git/mingw64/libexec/git-core';
  const real = path.win32.normalize('C:/Program Files/Git/usr/bin/sh.exe');
  const launcher = path.win32.normalize('C:/Program Files/Git/bin/sh.exe');
  const files = shellFiles(t, [real, launcher]);
  assert.equal(shell('win32', execPath), launcher);
  files.delete(launcher);
  assert.equal(shell('win32', execPath), real);
});

test('Windows without Git or its shell asks to install Git for Windows', (t) => {
  shellFiles(t, []);
  for (const execPath of ['', 'relative/git-core', 'C:/Git/mingw64/libexec/git-core']) {
    assert.throws(() => shell('win32', execPath), (e) => e instanceof ApexError && /install Git for Windows/i.test(e.message));
  }
});

test('the default shell runs a command on this machine', () => {
  const result = run(shell(), ['-c', 'sh -c "printf shell-ok"']);
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, 'shell-ok');
});

test('checks recognize the host shell as a direct, unisolated command', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-shell-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const logFile = path.join(root, 'check.log');
  const result = await runStep([shell(), '-c', 'printf check-ok'], {
    root, env: process.env, logFile, timeoutMs: 20000, build: true, note: () => {},
  });
  assert.equal(result.code, 0);
  assert.equal(fs.readFileSync(logFile, 'utf8'), 'check-ok');
});
