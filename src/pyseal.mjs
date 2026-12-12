// A Python app (uv.lock, or another lock installed with python-lock: pylock.mjs) in the sealed copy the user runs (activate.mjs).
//
// A virtual environment cannot be sealed as it is: its `python` is a link to an interpreter outside the copy,
// and its scripts name the folder they were installed in. Relaxing the seal for that would let a link from the
// copy lead wherever an isolated step pointed it. So the seal keeps no environment at all:
//   - before anything isolated runs, ModJolt itself picks the interpreter (a system Python, never one uv
//     downloaded or manages, never one named by a file in the app) and records its real path, version and
//     SHA-256; the isolated install builds for exactly that interpreter (`--python <path>`), installs the app
//     itself as a package rather than a link back to its folder (`--no-editable`) and copies files rather than
//     linking them into the cache (`--link-mode=copy`);
//   - the seal copies only `site-packages`, without compiled files, and checks every file in it against the
//     RECORD of the package that installed it (path, SHA-256, size): a file no installed package lists, such as a
//     planted `.pth` or `sitecustomize.py`, stops the seal;
//   - the programs in `bin/` are written by ModJolt, not copied: small shell scripts that check the interpreter's
//     hash and start it with `-I -S -B` (no PYTHON* variables, no user or system site folder, no .pth file
//     processed, no sitecustomize, no current folder on the path, no bytecode written into the copy), add the
//     copy's site-packages after the standard library and call the entry point the package declares.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ApexError, run } from './util.mjs';
import { wantedPython } from './pylock.mjs';

const shq = (p) => `'${String(p).split("'").join(`'\\''`)}'`;
const fileSha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
// the version a recorded install command asks for (`uv sync --frozen --python 3.13`, `python-lock poetry.lock --python 3.13`)
const requested = (cmd) => ((cmd || '').match(/ --python ([0-9][\w.]*)$/) || [])[1] || null;

/**
 * The interpreter the copy in use will run: chosen by ModJolt itself, before anything isolated runs. A system
 * Python only (uv's own downloaded or managed interpreters are excluded, and nothing is downloaded), for the
 * version the install command asks for, else for the app's `requires-python` (read as a plain version
 * specifier; anything else is ignored). No project or configuration file is read by uv for this choice.
 * Returns { path (real, absolute), version, sha256, lib (the site-packages folder name under lib/) }.
 */
export function pickPython(app, cmd, { env = process.env } = {}) {
  let req = requested(cmd);
  if (!req) {
    let text = '';
    try { text = fs.readFileSync(path.join(app, 'pyproject.toml'), 'utf8'); } catch { /* none */ }
    const m = text.match(/^requires-python\s*=\s*["']([^"']*)["']\s*$/m);
    if (m && /^[\d.,<>=!~* ]+$/.test(m[1])) req = m[1].trim();
    // a Poetry app's python = "^3.9" (read as a plain constraint; anything else is ignored)
    else req = wantedPython(app);
  }
  const uvEnv = { ...env, UV_PYTHON_DOWNLOADS: 'never', UV_OFFLINE: '1', UV_NO_CONFIG: '1' };
  for (const k of ['UV_PYTHON', 'UV_MANAGED_PYTHON', 'UV_PYTHON_INSTALL_DIR', 'VIRTUAL_ENV', 'UV_PROJECT_ENVIRONMENT']) delete uvEnv[k];
  const f = run('uv', ['python', 'find', '--no-project', '--no-config', '--no-managed-python', '--offline', ...(req ? [req] : [])], { cwd: '/', env: uvEnv, timeout: 60000 });
  const found = f.code === 0 ? f.out.trim().split('\n').pop() : '';
  if (!found || !path.isAbsolute(found)) {
    throw new ApexError(`the copy in use was not prepared: no Python installed on this machine${req ? ` fits ${req}` : ''} (uv's own downloaded interpreters are not used for it).`, `install one (for example with your system's package manager or Homebrew), or pick an installed version: modjolt config install "UV_PROJECT_ENVIRONMENT=.apex/venv uv sync --frozen --python 3.13"`, 2);
  }
  // the interpreter itself, by its real path (a link, a Homebrew alias or a shim would let it change under the copy)
  const q = run(found, ['-I', '-S', '-c', 'import os,sys;print(os.path.realpath(sys.executable));print("%d.%d.%d"%sys.version_info[:3]);print(sys.abiflags)'], { cwd: '/', env: { PATH: '/usr/bin:/bin' }, timeout: 30000 });
  const [exe, version, abi = ''] = q.out.split('\n');
  if (q.code !== 0 || !exe || !path.isAbsolute(exe) || !/^\d+\.\d+\.\d+$/.test(version || '')) throw new ApexError(`the copy in use was not prepared: the Python at ${found} did not answer as a Python interpreter.`, 'modjolt doctor', 2);
  const real = fs.realpathSync(exe);
  const [maj, min] = version.split('.');
  return { path: real, version, sha256: fileSha(real), lib: `python${maj}.${min}${abi.includes('t') ? 't' : ''}` };
}

/** Whether the interpreter recorded for a sealed copy is still exactly the one it was made with. */
export function pythonUnchanged(rec) {
  try { return !!rec && fs.statSync(rec.path).isFile() && fileSha(rec.path) === rec.sha256; } catch { return false; }
}

// what uv makes in every environment for itself, never part of a package; left out of the seal
const UV_OWN = new Set(['_virtualenv.pth', '_virtualenv.py']);
const compiled = (rel) => rel.split('/').includes('__pycache__') || /\.py[co]$/.test(rel);

/** A RECORD file's rows: [path, "sha256=…" or "", size] (CSV, paths with commas quoted). */
function parseRecord(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    const row = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else cur += c;
    }
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

/**
 * Every file in a site-packages folder must be listed, with its SHA-256 and size, in the RECORD of an installed
 * package (the RECORD itself is listed without a hash). Compiled files and uv's own two files are not part of
 * the seal and are skipped. Returns the problems found ([] when it is exactly what the packages installed).
 */
export function unlistedFiles(sp) {
  const listed = new Map();
  const problems = [];
  let names = [];
  try { names = fs.readdirSync(sp); } catch { return ['site-packages cannot be read']; }
  for (const d of names.filter((n) => n.endsWith('.dist-info'))) {
    let text;
    try { text = fs.readFileSync(path.join(sp, d, 'RECORD'), 'utf8'); } catch { problems.push(`${d} has no RECORD`); continue; }
    for (const [p, h, size] of parseRecord(text)) {
      const rel = path.posix.normalize(p);
      if (rel.startsWith('../') || path.isAbsolute(rel)) continue; // scripts in bin/: not sealed (ModJolt writes its own)
      if (rel === `${d}/RECORD`) { listed.set(rel, null); continue; }
      const m = (h || '').match(/^sha256=([A-Za-z0-9_-]+)$/);
      if (!m) { if (!compiled(rel)) problems.push(`${rel}: listed in ${d}/RECORD without a SHA-256`); continue; }
      listed.set(rel, { hash: Buffer.from(m[1], 'base64url').toString('hex'), size: Number(size) });
    }
  }
  const walk = (rel) => {
    let ents;
    try { ents = fs.readdirSync(path.join(sp, rel), { withFileTypes: true }); } catch { problems.push(`${rel || '.'}: cannot be read`); return; }
    for (const e of ents) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (compiled(r) || (!rel && UV_OWN.has(e.name))) continue;
      if (e.isSymbolicLink()) { problems.push(`${r}: a link`); continue; }
      if (e.isDirectory()) { walk(r); continue; }
      if (!e.isFile()) { problems.push(`${r}: not a plain file`); continue; }
      if (!listed.has(r)) { problems.push(`${r}: no installed package lists it`); continue; }
      const want = listed.get(r);
      if (want === null) continue;
      const f = path.join(sp, r);
      if (fs.statSync(f).size !== want.size || fileSha(f) !== want.hash) problems.push(`${r}: not what its package's RECORD says`);
    }
  };
  walk('');
  return problems;
}

/** Console and GUI scripts the installed packages declare: [{ name, target }] (strictly checked). */
export function entryPoints(sp) {
  const out = [];
  for (const d of fs.readdirSync(sp).filter((n) => n.endsWith('.dist-info')).sort()) {
    let text;
    try { text = fs.readFileSync(path.join(sp, d, 'entry_points.txt'), 'utf8'); } catch { continue; }
    let sec = '';
    for (const raw of text.split(/\r?\n/)) {
      const l = raw.trim();
      if (!l || l.startsWith('#') || l.startsWith(';')) continue;
      const s = l.match(/^\[(.+)\]$/);
      if (s) { sec = s[1].trim(); continue; }
      if (sec !== 'console_scripts' && sec !== 'gui_scripts') continue;
      const m = l.match(/^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=\s*([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)(?:\s*:\s*([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*))?\s*$/);
      // a name that is not a plain file name, or a target that is not module:attribute, is not made into a program
      if (!m || /^python[\d.]*$/.test(m[1]) || out.some((x) => x.name === m[1])) continue;
      out.push({ name: m[1], target: m[3] ? `${m[2]}:${m[3]}` : m[2] });
    }
  }
  return out;
}

// Started as `python -I -S -B modjolt-run.py <site-packages> <kind> <target> <program> <python wrapper> args…`.
// The copy's site-packages goes after the standard library, and no .pth file in it is read (it is added to the
// path, not processed as a site folder).
const BOOT = `# made by modjolt: starts a program of this sealed copy (see the scripts in bin/)
import sys
sp, kind, target, prog, py = sys.argv[1:6]
args = sys.argv[6:]
sys.path.append(sp)
sys.executable = py
def fail(msg):
    sys.stderr.write("modjolt: " + msg + "\\n")
    sys.exit(2)
if kind == "entry":
    import importlib
    mod, _, attr = target.partition(":")
    sys.argv = [prog] + args
    obj = importlib.import_module(mod)
    for a in filter(None, attr.split(".")):
        obj = getattr(obj, a)
    sys.exit(obj())
import runpy
if args[:1] == ["-m"] and len(args) > 1:
    sys.argv = [args[1]] + args[2:]
    runpy.run_module(args[1], run_name="__main__", alter_sys=True)
elif args[:1] == ["-c"] and len(args) > 1:
    sys.argv = ["-c"] + args[2:]
    exec(compile(args[1], "<string>", "exec"), {"__name__": "__main__", "__builtins__": __builtins__})
elif args and not args[0].startswith("-"):
    sys.argv = args
    runpy.run_path(args[0], run_name="__main__")
else:
    fail("this Python runs a module (-m), code (-c) or a script; options and the interactive prompt are not offered in the copy in use")
`;

function wrapper(py, root, kind, target, name) {
  return `#!/bin/sh
# made by modjolt: ${name} in the sealed copy of the app in ${root}
# runs the Python verified when this copy was made (no link, no virtual environment), checked again every time
PY=${shq(py.path)}
SUM=${py.sha256}
here=$(cd "$(dirname "$0")" && pwd -P) || exit 1
got=$( (sha256sum "$PY" 2>/dev/null || shasum -a 256 "$PY" 2>/dev/null) | cut -d' ' -f1)
if [ "$got" != "$SUM" ]; then
  echo "modjolt: the Python this copy was made with ($PY, ${py.version}) is gone or has changed since; inside ${root} run: modjolt use --link" >&2
  exit 1
fi
exec "$PY" -I -S -B "$here/../modjolt-run.py" "$here/../lib/${py.lib}/site-packages" ${kind} ${shq(target)} "$0" "$here/python" "$@"
`;
}

/**
 * Makes the sealed copy's Python folder from what the isolated install made: site-packages only (checked against
 * the packages' RECORDs), and programs ModJolt writes itself. `work` is the install's environment, `venv` the
 * sealed one (replaced). Throws when anything is not exactly what the installed packages list.
 */
export function sealPython(work, venv, py, root) {
  const from = path.join(work, 'lib', py.lib, 'site-packages');
  if (!fs.existsSync(from)) throw new ApexError(`the copy in use was not made: its Python environment was not made for ${py.path} (${py.version}); nothing of it was used.`, 'modjolt status', 2);
  fs.rmSync(venv, { recursive: true, force: true });
  const sp = path.join(venv, 'lib', py.lib, 'site-packages');
  // copied first (as new files), then checked where no isolated step can reach: a process the install left
  // running cannot change what was checked
  const copy = (rel) => {
    for (const e of fs.readdirSync(path.join(from, rel), { withFileTypes: true })) {
      const r = rel ? path.join(rel, e.name) : e.name;
      if (compiled(r.split(path.sep).join('/')) || (!rel && UV_OWN.has(e.name))) continue;
      if (e.isDirectory() && !e.isSymbolicLink()) { fs.mkdirSync(path.join(sp, r), { recursive: true }); copy(r); } else if (e.isFile()) fs.copyFileSync(path.join(from, r), path.join(sp, r), fs.constants.COPYFILE_FICLONE);
      else if (e.isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(path.join(from, r)), path.join(sp, r)); // refused below
      // (anything else, a device or a socket, is not copied; unlistedFiles finds nothing of it to accept)
    }
  };
  fs.mkdirSync(sp, { recursive: true });
  copy('');
  const bad = unlistedFiles(sp);
  if (bad.length) throw new ApexError(`the copy in use was not made: what the isolated install put in site-packages is not exactly what the installed packages list (${bad.slice(0, 3).join('; ')}${bad.length > 3 ? `; ${bad.length - 3} more` : ''}). Nothing of it was used.`, 'modjolt status', 2);
  const bin = path.join(venv, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(venv, 'modjolt-run.py'), BOOT);
  const made = [];
  const pyNames = ['python', 'python3', `python${py.lib.replace(/^python/, '')}`];
  for (const n of [...new Set(pyNames)]) { fs.writeFileSync(path.join(bin, n), wrapper(py, root, 'python', '-', n), { mode: 0o755 }); made.push(n); }
  for (const ep of entryPoints(sp)) { fs.writeFileSync(path.join(bin, ep.name), wrapper(py, root, 'entry', ep.target, ep.name), { mode: 0o755 }); made.push(ep.name); }
  return { programs: made };
}
