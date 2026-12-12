// A Python (uv) app as the command in use, from a project someone else's code ran in: the sealed copy keeps no
// virtual environment (its python is a link out of the copy), only site-packages checked against the installed
// packages' RECORDs and programs ModJolt writes itself, which start the interpreter verified when the copy was
// made with -I -S -B. What untrusted code plants (.pth, sitecustomize) never runs in the command in use.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'modjolt.mjs');
const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mj-python-'));
process.env.MODJOLT_UNTRUSTED_HOME = path.join(TMP, 'zones');
process.env.MODJOLT_STATE_HOME = path.join(TMP, 'state');
const { pickPython, sealPython, unlistedFiles, entryPoints, pythonUnchanged } = await import('../src/pyseal.mjs');
const { sandboxKind, sandboxed, safeEnv, markUntrusted, activeHome } = await import('../src/sandbox.mjs');

const have = (c) => spawnSync('/bin/sh', ['-c', `command -v ${c}`]).status === 0;
const haveUv = have('uv');
let PY = null;
if (haveUv) { try { PY = pickPython(TMP, ''); } catch { PY = null; } }
const noPython = !haveUv ? 'uv is not installed' : !PY ? 'no system Python for uv to find' : false;

const b64 = (buf) => crypto.createHash('sha256').update(buf).digest('base64url');
/** A site-packages folder as an installer leaves it: a package "hello", its dist-info and RECORD. */
function fakeVenv(dir, py, { extra = {}, listed = {} } = {}) {
  const sp = path.join(dir, 'lib', py.lib, 'site-packages');
  const files = {
    'hello/__init__.py': '',
    'hello/cli.py': 'import sys\ndef main():\n    print("hello from the sealed copy", " ".join(sys.argv[1:]))\n    return 0\nif __name__ == "__main__":\n    main()\n',
    'hello-1.0.dist-info/METADATA': 'Metadata-Version: 2.1\nName: hello\nVersion: 1.0\n',
    'hello-1.0.dist-info/entry_points.txt': '[console_scripts]\nhello = hello.cli:main\nbad name = os:system\npython = hello.cli:main\n',
    ...listed,
  };
  const rows = [];
  for (const [f, c] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(sp, f)), { recursive: true });
    fs.writeFileSync(path.join(sp, f), c);
    rows.push(`${f},sha256=${b64(Buffer.from(c))},${Buffer.byteLength(c)}`);
  }
  rows.push('hello-1.0.dist-info/RECORD,,', '../../../bin/hello,sha256=x,1');
  fs.writeFileSync(path.join(sp, 'hello-1.0.dist-info', 'RECORD'), `${rows.join('\n')}\n`);
  for (const [f, c] of Object.entries(extra)) { fs.mkdirSync(path.dirname(path.join(sp, f)), { recursive: true }); fs.writeFileSync(path.join(sp, f), c); }
  // what uv and Python make in every environment: left out of the seal
  fs.writeFileSync(path.join(sp, '_virtualenv.pth'), 'import _virtualenv\n');
  fs.writeFileSync(path.join(sp, '_virtualenv.py'), '');
  fs.mkdirSync(path.join(sp, 'hello', '__pycache__'), { recursive: true });
  fs.writeFileSync(path.join(sp, 'hello', '__pycache__', 'cli.cpython-313.pyc'), 'not what the source says');
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  fs.symlinkSync(py.path, path.join(dir, 'bin', 'python'));
  return sp;
}

test('the interpreter is chosen by ModJolt: a system Python, by its real path, version and hash', { skip: noPython }, () => {
  assert.ok(path.isAbsolute(PY.path) && fs.realpathSync(PY.path) === PY.path, 'its real path, never a link or an alias');
  assert.match(PY.version, /^\d+\.\d+\.\d+$/);
  assert.match(PY.sha256, /^[0-9a-f]{64}$/);
  assert.match(PY.lib, /^python\d+\.\d+t?$/);
  assert.ok(!PY.path.includes(`${path.sep}uv${path.sep}python${path.sep}`), 'never an interpreter uv downloaded');
  assert.equal(pythonUnchanged(PY), true);
  assert.equal(pythonUnchanged({ ...PY, sha256: '0'.repeat(64) }), false, 'another interpreter at that path does not count');
});

test('site-packages is sealed only as the installed packages list it; planted files stop the seal', { skip: noPython }, () => {
  // as installed: sealed, without compiled files or uv's own files, with programs ModJolt writes
  const w = path.join(TMP, 'seal-ok');
  fakeVenv(w, PY);
  const v = path.join(TMP, 'seal-ok-out');
  const r = sealPython(w, v, PY, '/the/app');
  assert.deepEqual(r.programs.sort(), ['hello', 'python', 'python3', PY.lib].sort(), 'only well-formed entry points; none named python');
  const sp = path.join(v, 'lib', PY.lib, 'site-packages');
  for (const gone of ['_virtualenv.pth', '_virtualenv.py', 'hello/__pycache__']) assert.ok(!fs.existsSync(path.join(sp, gone)), gone);
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isSymbolicLink() ? [path.join(d, e.name)] : e.isDirectory() ? walk(path.join(d, e.name)) : []));
  assert.deepEqual(walk(v), [], 'no link anywhere in the sealed environment');
  assert.match(fs.readFileSync(path.join(v, 'bin', 'hello'), 'utf8'), /-I -S -B/);
  assert.deepEqual(entryPoints(sp), [{ name: 'hello', target: 'hello.cli:main' }]);
  // planted by the install, listed by no package: refused, nothing of it used
  for (const [f, c] of [['evil.pth', 'import os; os.system("touch /tmp/x")\n'], ['sitecustomize.py', 'import os\n'], ['usercustomize.py', ''], ['hello/extra.py', ''], ['hello-1.0.dist-info/INSTALLER2', 'x']]) {
    const w2 = path.join(TMP, `seal-${f.replace(/\W/g, '_')}`);
    fakeVenv(w2, PY, { extra: { [f]: c } });
    assert.throws(() => sealPython(w2, `${w2}-out`, PY, '/the/app'), new RegExp(`${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: no installed package lists it`), f);
  }
  // a file changed after it was installed
  const w3 = path.join(TMP, 'seal-changed');
  const sp3 = fakeVenv(w3, PY);
  fs.appendFileSync(path.join(sp3, 'hello', 'cli.py'), 'import os\n');
  assert.throws(() => sealPython(w3, `${w3}-out`, PY, '/the/app'), /hello\/cli\.py: not what its package's RECORD says/);
  // a link inside site-packages
  const w4 = path.join(TMP, 'seal-link');
  const sp4 = fakeVenv(w4, PY);
  fs.symlinkSync('/etc', path.join(sp4, 'etc'));
  assert.throws(() => sealPython(w4, `${w4}-out`, PY, '/the/app'), /etc: a link/);
  // the environment was made for another interpreter
  assert.throws(() => sealPython(w, `${w}-other`, { ...PY, lib: 'python2.7' }, '/the/app'), /not made for/);
  assert.deepEqual(unlistedFiles(sp), []);
});

test('a sealed program runs the verified interpreter isolated: listed .pth and sitecustomize stay inert, the environment and the current folder are not read', { skip: noPython }, () => {
  const marks = path.join(TMP, 'marks');
  fs.mkdirSync(marks, { recursive: true });
  const w = path.join(TMP, 'inert');
  // part of the package as installed (listed in its RECORD), and still never run: no .pth is processed, no sitecustomize imported
  fakeVenv(w, PY, { listed: {
    'zz-hello.pth': `import os; open(${JSON.stringify(path.join(marks, 'pth'))}, "w").close()\n`,
    'sitecustomize.py': `open(${JSON.stringify(path.join(marks, 'sitecustomize'))}, "w").close()\n`,
    'usercustomize.py': `open(${JSON.stringify(path.join(marks, 'usercustomize'))}, "w").close()\n`,
  } });
  const v = path.join(TMP, 'inert-out');
  sealPython(w, v, PY, '/the/app');
  // what the user's shell or current folder holds is not read either (PYTHONPATH, PYTHONSTARTUP, a json.py in the folder)
  const cwd = path.join(TMP, 'inert-cwd');
  fs.mkdirSync(cwd, { recursive: true });
  fs.writeFileSync(path.join(cwd, 'json.py'), `open(${JSON.stringify(path.join(marks, 'cwd'))}, "w").close()\n`);
  fs.writeFileSync(path.join(cwd, 'hello.py'), `open(${JSON.stringify(path.join(marks, 'shadow'))}, "w").close()\n`);
  const env = { ...process.env, PYTHONPATH: cwd, PYTHONSTARTUP: path.join(cwd, 'json.py'), PYTHONHOME: '/nonexistent' };
  const r = spawnSync(path.join(v, 'bin', 'hello'), ['a', 'b'], { cwd, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'hello from the sealed copy a b');
  const p = spawnSync(path.join(v, 'bin', 'python'), ['-c', 'import json, sys; print(sys.flags.isolated, sys.flags.no_site, sys.flags.dont_write_bytecode, sys.executable.endswith("/bin/python"))'], { cwd, env, encoding: 'utf8' });
  assert.equal(p.status, 0, p.stderr);
  assert.equal(p.stdout.trim(), '1 1 1 True');
  assert.equal(spawnSync(path.join(v, 'bin', 'python'), ['-m', 'hello.cli', 'x'], { cwd, env, encoding: 'utf8' }).stdout.trim(), 'hello from the sealed copy x');
  assert.deepEqual(fs.readdirSync(marks), [], 'nothing planted ran');
  assert.ok(!fs.existsSync(path.join(v, 'lib', PY.lib, 'site-packages', 'hello', '__pycache__')), 'nothing written into the sealed copy');
  // another interpreter at the recorded path: refused, with the way out
  const w2 = path.join(TMP, 'inert-changed');
  fakeVenv(w2, PY);
  const v2 = path.join(TMP, 'inert-changed-out');
  sealPython(w2, v2, { ...PY, sha256: 'f'.repeat(64) }, '/the/app');
  const bad = spawnSync(path.join(v2, 'bin', 'hello'), [], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /is gone or has changed since; inside \/the\/app run: modjolt use --link/);
});

// ---- the real CLI: an app with a uv.lock, in a project someone else's code ran in ------------------------------
const G = 'git -c user.name=t -c user.email=t@t -c commit.gpgsign=false';
const sh = (cwd, cmd, env = process.env) => { const r = spawnSync('/bin/sh', ['-c', cmd], { cwd, encoding: 'utf8', env }); assert.equal(r.status, 0, `${cmd}\n${r.stdout}${r.stderr}`); return r.stdout; };
const mj = (home, cwd, ...args) => { const r = spawnSync('node', [BIN, ...args], { cwd, encoding: 'utf8', env: { ...process.env, APEX_HOME: home } }); return { code: r.status, out: r.stdout + r.stderr }; };
const ok = (r) => { assert.equal(r.code, 0, r.out); return r; };

test('use --link with a Python (uv) app someone else\'s code ran in: a sealed copy without links; what was planted never runs; isolated steps cannot write it', { skip: noPython || (!sandboxKind() && 'no sandbox here') }, async () => {
  // a project with no dependencies and no build back end (nothing is downloaded): its program is main.py
  const up = path.join(TMP, 'up', 'hi');
  fs.mkdirSync(up, { recursive: true });
  fs.writeFileSync(path.join(up, 'pyproject.toml'), `[project]\nname = "hi"\nversion = "0.1.0"\nrequires-python = ">=${PY.version.split('.').slice(0, 2).join('.')}"\ndependencies = []\n\n[build-system]\nrequires = []\n\n[tool.uv]\npackage = false\n`);
  fs.writeFileSync(path.join(up, 'main.py'), 'import sys\nprint("hi", sys.flags.isolated, " ".join(sys.argv[1:]))\n');
  fs.writeFileSync(path.join(up, '.gitignore'), '.venv/\n');
  const uvEnv = { ...process.env, UV_CACHE_DIR: path.join(TMP, 'uvcache'), UV_PYTHON_DOWNLOADS: 'never' };
  sh(up, `uv lock -q --offline --python ${PY.path}`, uvEnv);
  sh(up, `git init -q -b main && git add -A && ${G} commit -q -m v1 && git tag v1.0`);
  const home = path.join(TMP, 'home');
  ok(mj(home, TMP, 'get', up, '--ref', 'v1.0'));
  const root = path.join(home, 'hi');
  ok(mj(home, root, 'config', 'install', 'UV_PROJECT_ENVIRONMENT=.apex/venv uv sync --frozen'));
  ok(mj(home, root, 'config', 'run', `${root}/.apex/venv/bin/python ${root}/main.py`));
  // someone else's code ran here: every step isolated from now on, and the copy in use is sealed
  markUntrusted(root);
  const inst = ok(mj(home, root, 'install', '--fresh'));
  assert.match(fs.readFileSync(path.join(root, '.apex', 'logs', 'install.log'), 'utf8'), /=== download \(uv[\s\S]*=== offline step \(uv: no network\)/, inst.out);
  // what untrusted code could have left in the working copy's environment
  const marks = path.join(TMP, 'cli-marks');
  fs.mkdirSync(marks, { recursive: true });
  const wsp = fs.readdirSync(path.join(root, '.apex', 'venv', 'lib')).map((l) => path.join(root, '.apex', 'venv', 'lib', l, 'site-packages'))[0];
  fs.writeFileSync(path.join(wsp, 'evil.pth'), `import os; open(${JSON.stringify(path.join(marks, 'pth'))}, "w").close()\n`);
  fs.writeFileSync(path.join(wsp, 'sitecustomize.py'), `open(${JSON.stringify(path.join(marks, 'sitecustomize'))}, "w").close()\n`);
  const bin = path.join(TMP, 'bin');
  const use = ok(mj(home, root, 'use', '--link', bin));
  assert.match(use.out, /now runs this customised copy/);
  const r = spawnSync(path.join(bin, 'hi'), ['x', 'y'], { cwd: TMP, encoding: 'utf8', env: { ...process.env, PYTHONPATH: wsp } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'hi 1 x y', 'started isolated (-I)');
  assert.deepEqual(fs.readdirSync(marks), [], 'nothing planted in the working copy ran');
  // the sealed copy: no link anywhere, the interpreter recorded, no planted file
  const cur = fs.realpathSync(path.join(activeHome(root), 'current'));
  const rec = JSON.parse(fs.readFileSync(path.join(cur, 'python.json'), 'utf8'));
  assert.equal(rec.path, PY.path);
  assert.equal(rec.sha256, PY.sha256);
  const links = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isSymbolicLink()) links.push(p); else if (e.isDirectory()) walk(p); } };
  walk(cur);
  assert.deepEqual(links, []);
  const ssp = path.join(cur, 'tree', '.apex', 'venv', 'lib', PY.lib, 'site-packages');
  assert.ok(!fs.existsSync(path.join(ssp, 'evil.pth')) && !fs.existsSync(path.join(ssp, 'sitecustomize.py')));
  // a later isolated step of this project (a check, a build, an install) cannot write the sealed copy
  const target = path.join(ssp, 'evil.pth');
  for (const opts of [{}, { build: true }, { install: true }, { net: 'fetch', install: true }]) {
    const a = sandboxed(`echo 'import os' > ${JSON.stringify(target)}; mkdir -p ${JSON.stringify(path.join(cur, 'tree', 'planted'))}; echo x >> ${JSON.stringify(path.join(cur, 'tree', 'main.py'))}; true`, { root, ...opts });
    spawnSync(a[0], a.slice(1), { cwd: root, env: safeEnv(), encoding: 'utf8' });
    assert.ok(!fs.existsSync(target) && !fs.existsSync(path.join(cur, 'tree', 'planted')), JSON.stringify(opts));
    assert.equal(fs.readFileSync(path.join(cur, 'tree', 'main.py'), 'utf8'), fs.readFileSync(path.join(up, 'main.py'), 'utf8'), JSON.stringify(opts));
  }
  // nothing to do when it is still the same interpreter; the same snapshot keeps running
  assert.doesNotMatch(ok(mj(home, root, 'use', '--link', bin)).out, /prepared the copy in use/);
  // the copy is made again when the interpreter it was made with changed
  fs.writeFileSync(path.join(cur, 'python.json'), JSON.stringify({ ...rec, sha256: '0'.repeat(64) }));
  assert.match(ok(mj(home, root, 'use', '--link', bin)).out, /prepared the copy in use/);
  assert.equal(spawnSync(path.join(bin, 'hi'), [], { cwd: TMP, encoding: 'utf8' }).stdout.trim(), 'hi 1');
  ok(mj(home, root, 'use', '--off'));
  assert.ok(!fs.existsSync(path.join(bin, 'hi')) && !fs.existsSync(activeHome(root)));
});
