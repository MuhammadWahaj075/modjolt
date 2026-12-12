// Python apps locked by something other than uv.lock: Poetry (poetry.lock), PDM (pdm.lock), PEP 751
// (pylock.toml) and pip requirements files with hashes. None of their own tools is run: Poetry and PDM
// load plugins and project code, and pip builds a source package to learn its dependencies while it
// downloads. ModJolt reads the lock itself (a strict TOML reader, below), refuses anything that is not a
// pinned PyPI file with a SHA-256, and writes one hashed requirement per package. uv installs that, in the
// same two isolated steps as every other ecosystem (project.mjs, splitInstall):
//   1. download (network, nothing built or run): every package that has a wheel for this Python, with the
//      lock's hashes checked (`uv pip install --no-build --require-hashes`); the source distributions of the
//      rest, fetched by ModJolt's own script from PyPI and checked against the lock's hashes; the wheels of
//      the build back ends (the project's own and each source package's), so the offline step finds them;
//   2. offline (no network): the source packages built and installed from what was downloaded (hashes
//      checked again), then the app itself.
// The requirement list, the script and its settings are written into <app>/.apex/tmp/pylock, which no
// isolated step can write (sandbox.mjs: .apex is closed to writes, but for .apex/venv and .apex/build).

import fs from 'node:fs';
import path from 'node:path';

// ---- TOML (1.0), strict: anything it does not understand is an error, never a guess --------------------

export function parseToml(src) {
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufeff]/.test(src)) throw new Error('TOML: control characters');
  let i = 0;
  const n = src.length;
  const root = {};
  let cur = root;
  const err = (m) => { throw new Error(`TOML: ${m} (line ${src.slice(0, i).split('\n').length})`); };
  const ws = () => { while (i < n && (src[i] === ' ' || src[i] === '\t')) i++; };
  const comment = () => { if (src[i] === '#') while (i < n && src[i] !== '\n') i++; };
  const nl = () => { if (src[i] === '\r' && src[i + 1] === '\n') { i += 2; return true; } if (src[i] === '\n') { i++; return true; } return false; };
  const wsnl = () => { for (;;) { ws(); comment(); if (!nl()) return; } };
  const guard = (k) => { if (k === '__proto__' || k === 'constructor' || k === 'prototype') err(`key ${k}`); return k; };
  function escape() {
    i++;
    const c = src[i++];
    const map = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', '"': '"', '\\': '\\' };
    if (c in map) return map[c];
    if (c === 'u' || c === 'U') {
      const len = c === 'u' ? 4 : 8;
      const h = src.slice(i, i + len);
      if (!new RegExp(`^[0-9a-fA-F]{${len}}$`).test(h)) err('escape');
      i += len;
      return String.fromCodePoint(parseInt(h, 16));
    }
    return err('escape');
  }
  function basic() {
    if (src.startsWith('"""', i)) {
      i += 3;
      nl();
      let out = '';
      for (;;) {
        if (i >= n) err('unterminated string');
        if (src.startsWith('"""', i)) {
          let j = i;
          while (src[j] === '"') j++;
          if (j - i > 5) err('quotes');
          out += '"'.repeat(j - i - 3);
          i = j;
          return out;
        }
        if (src[i] === '\\') {
          const m = /^\\[ \t]*\r?\n/.exec(src.slice(i, i + 256));
          if (m) { i += m[0].length; while (i < n && /[ \t\r\n]/.test(src[i])) i++; continue; }
          out += escape();
          continue;
        }
        out += src[i++];
      }
    }
    i++;
    let out = '';
    for (;;) {
      if (i >= n || src[i] === '\n') err('unterminated string');
      if (src[i] === '"') { i++; return out; }
      if (src[i] === '\\') { out += escape(); continue; }
      out += src[i++];
    }
  }
  function literal() {
    if (src.startsWith("'''", i)) {
      i += 3;
      nl();
      const e = src.indexOf("'''", i);
      if (e < 0) err('unterminated string');
      let j = e;
      while (src[j + 3] === "'" && j - e < 2) j++;
      const s = src.slice(i, j);
      i = j + 3;
      return s;
    }
    i++;
    const e = src.indexOf("'", i);
    if (e < 0 || src.slice(i, e).includes('\n')) err('unterminated string');
    const s = src.slice(i, e);
    i = e + 1;
    return s;
  }
  function key() {
    const parts = [];
    for (;;) {
      ws();
      let k;
      if (src[i] === '"') k = basic();
      else if (src[i] === "'") k = literal();
      else {
        const s = i;
        while (i < n && /[A-Za-z0-9_-]/.test(src[i])) i++;
        if (s === i) err('key expected');
        k = src.slice(s, i);
      }
      parts.push(guard(k));
      ws();
      if (src[i] === '.') { i++; continue; }
      return parts;
    }
  }
  const isTable = (v) => v && typeof v === 'object' && !Array.isArray(v);
  function setPath(obj, keys, val) {
    let o = obj;
    for (const k of keys.slice(0, -1)) {
      if (!(k in o)) o[k] = {};
      else if (!isTable(o[k])) err(`${k} is not a table`);
      o = o[k];
    }
    const last = keys[keys.length - 1];
    if (Object.prototype.hasOwnProperty.call(o, last)) err(`${last} defined twice`);
    o[last] = val;
  }
  function value() {
    ws();
    const c = src[i];
    if (c === '"') return basic();
    if (c === "'") return literal();
    if (c === '[') {
      i++;
      const arr = [];
      for (;;) {
        wsnl();
        if (src[i] === ']') { i++; return arr; }
        arr.push(value());
        wsnl();
        if (src[i] === ',') { i++; continue; }
        if (src[i] === ']') { i++; return arr; }
        err('array');
      }
    }
    if (c === '{') {
      i++;
      const t = {};
      wsnl();
      if (src[i] === '}') { i++; return t; }
      for (;;) {
        const k = key();
        ws();
        if (src[i] !== '=') err('= expected');
        i++;
        setPath(t, k, value());
        wsnl();
        if (src[i] === ',') { i++; wsnl(); continue; }
        if (src[i] === '}') { i++; return t; }
        err('inline table');
      }
    }
    const m = /^[0-9A-Za-z_:.+-]+/.exec(src.slice(i, i + 80));
    if (!m) err('value expected');
    i += m[0].length;
    const t = m[0];
    if (t === 'true') return true;
    if (t === 'false') return false;
    if (/^[+-]?(0|[1-9](_?\d)*)$/.test(t) || /^[+-]?\d(_?\d)*(\.\d(_?\d)*)?([eE][+-]?\d+)?$/.test(t)) return Number(t.replace(/_/g, ''));
    if (/^\d{4}-\d{2}-\d{2}/.test(t)) {
      // a date and a time separated by a space
      const more = /^ \d{2}:\d{2}:\d{2}[0-9.:Z+-]*/.exec(src.slice(i, i + 40));
      if (more) i += more[0].length;
      return t + (more ? more[0] : '');
    }
    if (/^\d{2}:\d{2}:\d{2}/.test(t) || /^(0x[0-9a-fA-F_]+|0o[0-7_]+|0b[01_]+|[+-]?(inf|nan))$/.test(t)) return t;
    return err(`value ${t}`);
  }
  for (;;) {
    wsnl();
    if (i >= n) return root;
    if (src[i] === '[') {
      const arr = src[i + 1] === '[';
      i += arr ? 2 : 1;
      const keys = key();
      if (src[i] !== ']' || (arr && src[i + 1] !== ']')) err('table header');
      i += arr ? 2 : 1;
      let o = root;
      for (const k of keys.slice(0, -1)) {
        if (!(k in o)) o[k] = {};
        o = Array.isArray(o[k]) ? o[k][o[k].length - 1] : o[k];
        if (!isTable(o)) err(`${k} is not a table`);
      }
      const last = keys[keys.length - 1];
      if (arr) {
        if (!(last in o)) o[last] = [];
        if (!Array.isArray(o[last])) err(`${last} is not an array of tables`);
        o[last].push({});
        cur = o[last][o[last].length - 1];
      } else {
        if (!(last in o)) o[last] = {};
        if (!isTable(o[last])) err(`${last} is not a table`);
        cur = o[last];
      }
    } else {
      const k = key();
      if (src[i] !== '=') err('= expected');
      i++;
      setPath(cur, k, value());
    }
    ws();
    comment();
    if (i < n && !nl()) err('end of line expected');
  }
}

// ---- what a requirement may hold -----------------------------------------------------------------------

export const PYPI_SIMPLE = 'https://pypi.org/simple';
const PYPI_INDEX = /^https:\/\/pypi\.org\/simple\/?$/;
const FILES_HOST = /^https:\/\/files\.pythonhosted\.org\/packages\/[A-Za-z0-9_./+-]+$/;
const NAME = /^[A-Za-z0-9]([A-Za-z0-9._-]*[A-Za-z0-9])?$/;
const VERSION = /^[A-Za-z0-9][A-Za-z0-9.+!_-]*$/;
const EXTRAS = /^[A-Za-z0-9._-]+(\s*,\s*[A-Za-z0-9._-]+)*$/;
const SHA256 = /^[0-9a-f]{64}$/;
// a marker: the variables, operators and quoted versions of PEP 508 only (no option can be slipped in after it)
const MARKER = /^[A-Za-z0-9_ .'"<>=!~(),*+-]+$/;
export const norm = (name) => String(name).toLowerCase().replace(/[-_.]+/g, '-');
const sdistFile = (f) => /\.(tar\.gz|zip|tar\.bz2|tgz)$/i.test(f);

function checkMarker(m, where) {
  const t = String(m).trim();
  if (!t) return '';
  if (t.length > 2000 || !MARKER.test(t) || /(^|\s)-/.test(t)) throw new Refusal(`${where}: a marker ModJolt does not read (${t.slice(0, 80)})`);
  return t;
}

export class Refusal extends Error {}

/** One requirement as written for uv: name==version ; marker --hash=sha256:… */
function req({ name, version, extras = '', marker = '', hashes, files = null, sdist = false }, where) {
  if (!NAME.test(name || '')) throw new Refusal(`${where}: an unusual package name (${String(name).slice(0, 60)})`);
  if (!VERSION.test(version || '')) throw new Refusal(`${where}: ${name} is not pinned to one version`);
  if (extras && !EXTRAS.test(extras)) throw new Refusal(`${where}: unusual extras for ${name}`);
  const hs = [...new Set(hashes)];
  if (!hs.length) throw new Refusal(`${where}: ${name}==${version} has no SHA-256 hash, so what would be downloaded cannot be checked (an unverified package)`);
  for (const h of hs) if (!SHA256.test(h)) throw new Refusal(`${where}: ${name}==${version} has a hash that is not a SHA-256`);
  const mk = checkMarker(marker, where);
  const line = `${name}${extras ? `[${extras.replace(/\s/g, '')}]` : ''}==${version}${mk ? ` ; ${mk}` : ''} ${hs.map((h) => `--hash=sha256:${h}`).join(' ')}`;
  // (files: hash -> file name, when the lock says; a package with no wheel among them is built from source)
  return { name, version, line, hashes: hs, sdist: sdist || (files ? !Object.values(files).some((f) => /\.whl$/i.test(f)) : false) };
}

// ---- Python version constraints of Poetry (^3.9, ~3.9, >=3.8,<4.0, 3.9.*, a || b) ------------------------

function poetryTerms(c) {
  const out = [];
  for (const raw of String(c).trim().split(/\s*,\s*|\s+(?=[<>=!~^])/).filter(Boolean)) {
    const t = raw.replace(/\s+/g, '');
    if (t === '*') continue;
    let m;
    if ((m = t.match(/^\^(\d+)(?:\.(\d+))?(?:\.(\d+))?$/))) {
      const [a, b = '0', d = '0'] = [m[1], m[2], m[3]];
      const up = Number(a) > 0 ? `${Number(a) + 1}.0` : Number(b) > 0 ? `0.${Number(b) + 1}` : `0.0.${Number(d) + 1}`;
      out.push(['>=', [a, m[2], m[3]].filter((x) => x !== undefined).join('.')], ['<', up]);
    } else if ((m = t.match(/^~(\d+)(?:\.(\d+))?(?:\.(\d+))?$/))) {
      out.push(['>=', [m[1], m[2], m[3]].filter((x) => x !== undefined).join('.')], ['<', m[2] !== undefined ? `${m[1]}.${Number(m[2]) + 1}` : `${Number(m[1]) + 1}.0`]);
    } else if ((m = t.match(/^(~=|==|!=|<=|>=|<|>)?(\d+(?:\.\d+)*(?:\.\*)?)$/))) {
      out.push([m[1] || '==', m[2]]);
    } else return null;
  }
  return out;
}
/** A Poetry python constraint as a PEP 508 marker ('' for any Python), or null when it cannot be read. */
export function poetryPythonMarker(c) {
  const alts = String(c || '*').split('||').map(poetryTerms);
  if (alts.some((a) => a === null)) return null;
  if (alts.some((a) => a.length === 0)) return '';
  const one = (a) => a.map(([op, v]) => `python_full_version ${op} "${v}"`).join(' and ');
  return alts.length === 1 ? one(alts[0]) : alts.map((a) => `(${one(a)})`).join(' or ');
}
/** A Poetry python constraint as a version specifier (">=3.9,<4.0"), or null (for `uv python find`). */
export function poetryPythonSpecifier(c) {
  if (String(c || '').includes('||')) return null;
  const t = poetryTerms(c || '*');
  return t && t.length ? t.map(([op, v]) => `${op}${v}`).join(',') : null;
}

const and = (a, b) => (!a ? b : !b ? a : `(${a}) and (${b})`);

// ---- Poetry --------------------------------------------------------------------------------------------

function poetryDep(spec) {
  // "1.2", {version, markers, python, optional, extras}, or a list of those
  const list = Array.isArray(spec) ? spec : [spec];
  return list.map((s) => (typeof s === 'string' ? { marker: '' } : s && typeof s === 'object' ? {
    optional: s.optional === true,
    extras: Array.isArray(s.extras) ? s.extras : [],
    marker: (() => {
      const py = s.python ? poetryPythonMarker(s.python) : '';
      return and(typeof s.markers === 'string' ? s.markers : '', py === null ? '' : py);
    })(),
  } : { marker: '' }));
}
// "name (>=1) ; marker", "name[extra]>=1; marker" (PEP 508 or Poetry's way of writing extras)
function pep508Name(s) {
  const m = String(s).match(/^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[([^\]]*)\])?[^;]*(?:;\s*(.*))?$/);
  return m ? { name: m[1], extras: m[2] ? m[2].split(',').map((x) => x.trim()).filter(Boolean) : [], marker: (m[3] || '').trim() } : null;
}

export function fromPoetry(app, text, pyproject) {
  const where = 'poetry.lock';
  const lock = parseToml(text);
  const pkgs = Array.isArray(lock.package) ? lock.package : [];
  const tp = pyproject?.tool?.poetry || {};
  const optionalGroup = new Set(Object.entries(tp.group || {}).filter(([, g]) => g?.optional === true).map(([k]) => k));
  const byName = new Map(pkgs.map((p) => [norm(p.name), p]));
  const fileList = (p) => (Array.isArray(p.files) && p.files.length ? p.files : lock.metadata?.files?.[p.name] || []);
  for (const p of pkgs) {
    const s = p.source;
    if (s && !(s.type === 'legacy' && PYPI_INDEX.test(s.url || ''))) throw new Refusal(`${where}: ${p.name} comes from ${s.type || 'another source'}${s.url ? ` (${String(s.url).slice(0, 80)})` : ''}, not from PyPI`);
    for (const f of fileList(p)) if (f.url && !FILES_HOST.test(f.url)) throw new Refusal(`${where}: ${p.name} names a file outside PyPI (${String(f.url).slice(0, 80)})`);
  }
  const markers = new Map(); // name -> Set of markers ('' = always)
  const want = (name, marker) => {
    const k = norm(name);
    if (!markers.has(k)) markers.set(k, new Set());
    const s = markers.get(k);
    if (s.has('')) return false;
    if (!marker || s.size >= 8 || marker.length > 600) { s.clear(); s.add(''); return true; }
    if (s.has(marker)) return false;
    s.add(marker);
    return true;
  };
  if (pkgs.some((p) => Array.isArray(p.groups))) {
    // Poetry 2 (lock-version 2.1): each package says its groups and markers
    for (const p of pkgs) {
      if (p.optional === true) continue; // only through extras, which are not installed
      const gs = (p.groups || ['main']).filter((g) => !optionalGroup.has(g));
      if (!gs.length) continue;
      const m = p.markers;
      if (m === undefined) want(p.name, '');
      else if (typeof m === 'string') want(p.name, m);
      else for (const g of gs) want(p.name, typeof m[g] === 'string' ? m[g] : '');
    }
  } else {
    // earlier lock versions: walked from the project's own dependencies (each package under the markers of
    // the dependencies that lead to it)
    const roots = [];
    const add = (deps) => { for (const [k, v] of Object.entries(deps || {})) if (k.toLowerCase() !== 'python') for (const d of poetryDep(v)) if (!d.optional) roots.push({ name: k, ...d }); };
    add(tp.dependencies);
    add(tp['dev-dependencies']);
    for (const [g, sec] of Object.entries(tp.group || {})) if (!optionalGroup.has(g)) add(sec?.dependencies);
    for (const s of pyproject?.project?.dependencies || []) { const r = pep508Name(s); if (r) roots.push(r); }
    const queue = roots.map((r) => ({ name: r.name, extras: r.extras || [], marker: r.marker || '' }));
    const visited = new Set();
    while (queue.length) {
      if (visited.size > 100000) throw new Refusal(`${where}: its dependency graph is too large to read`);
      const { name, extras, marker } = queue.shift();
      const p = byName.get(norm(name));
      const key = `${norm(name)}|${[...extras].sort().join(',')}|${marker}`;
      if (!p || visited.has(key)) continue;
      visited.add(key);
      want(p.name, marker);
      const next = (n, m, ex = []) => queue.push({ name: n, extras: ex, marker: and(marker, m).length > 600 ? m : and(marker, m) });
      for (const [k, v] of Object.entries(p.dependencies || {})) for (const d of poetryDep(v)) if (!d.optional || extras.length) next(k, d.marker, d.extras);
      for (const x of extras) for (const s of p.extras?.[x] || []) { const r = pep508Name(s); if (r) next(r.name, r.marker, r.extras); }
    }
  }
  const out = [];
  for (const p of pkgs) {
    const set = markers.get(norm(p.name));
    if (!set) continue;
    const ms = [...set];
    const marker = ms.includes('') ? '' : ms.length === 1 ? ms[0] : ms.map((m) => `(${m})`).join(' or ');
    const files = {};
    const hashes = [];
    for (const f of fileList(p)) {
      const h = String(f.hash || '').match(/^sha256:([0-9a-f]{64})$/);
      if (!h) throw new Refusal(`${where}: ${p.name}==${p.version} has a file without a SHA-256 hash`);
      hashes.push(h[1]);
      files[h[1]] = f.file || path.posix.basename(f.url || '');
    }
    out.push(req({ name: p.name, version: p.version, marker, hashes, files }, where));
  }
  return out;
}

// ---- PDM -----------------------------------------------------------------------------------------------

export function fromPdm(text) {
  const where = 'pdm.lock';
  const lock = parseToml(text);
  const out = [];
  for (const p of Array.isArray(lock.package) ? lock.package : []) {
    for (const k of ['git', 'path', 'url', 'editable', 'revision', 'ref', 'subdirectory']) if (p[k] !== undefined) throw new Refusal(`${where}: ${p.name} comes from a ${k === 'git' || k === 'revision' || k === 'ref' ? 'git repository' : k === 'url' ? 'URL' : 'local folder'}, not from PyPI`);
    const files = {};
    const hashes = [];
    for (const f of p.files || []) {
      if (f.url && !FILES_HOST.test(f.url)) throw new Refusal(`${where}: ${p.name} names a file outside PyPI (${String(f.url).slice(0, 80)})`);
      const h = String(f.hash || '').match(/^sha256:([0-9a-f]{64})$/);
      if (!h) throw new Refusal(`${where}: ${p.name}==${p.version} has a file without a SHA-256 hash`);
      hashes.push(h[1]);
      files[h[1]] = f.file || path.posix.basename(f.url || '');
    }
    out.push(req({ name: p.name, version: p.version, marker: p.marker || '', hashes, files }, where));
  }
  return out;
}

// ---- PEP 751 (pylock.toml) -----------------------------------------------------------------------------

export function fromPylock(text, file = 'pylock.toml') {
  const lock = parseToml(text);
  if (!/^1(\.\d+)?$/.test(String(lock['lock-version'] || ''))) throw new Refusal(`${file}: a lock version ModJolt does not read (${lock['lock-version']})`);
  // every dependency group the lock offers is installed (tests need the dev ones); no extras
  const groups = new Set([...(lock['dependency-groups'] || []), ...(lock['default-groups'] || [])].map(String));
  const out = [];
  for (const p of Array.isArray(lock.packages) ? lock.packages : []) {
    if (p.directory) { if (p.directory.path === '.' || p.directory.path === './') continue; throw new Refusal(`${file}: ${p.name} comes from a local folder (${String(p.directory.path).slice(0, 60)})`); }
    if (p.vcs) throw new Refusal(`${file}: ${p.name} comes from a git repository, not from PyPI`);
    if (p.archive) throw new Refusal(`${file}: ${p.name} comes from an archive URL, not from PyPI`);
    if (p.index !== undefined && !PYPI_INDEX.test(p.index)) throw new Refusal(`${file}: ${p.name} comes from another index (${String(p.index).slice(0, 80)})`);
    const files = {};
    const hashes = [];
    for (const f of [...(p.wheels || []), ...(p.sdist ? [p.sdist] : [])]) {
      if (f.url && !FILES_HOST.test(f.url)) throw new Refusal(`${file}: ${p.name} names a file outside PyPI (${String(f.url).slice(0, 80)})`);
      if (f.path) throw new Refusal(`${file}: ${p.name} names a local file`);
      const h = f.hashes?.sha256;
      if (!SHA256.test(h || '')) throw new Refusal(`${file}: ${p.name} has a file without a SHA-256 hash`);
      hashes.push(h);
      files[h] = f.name || path.posix.basename(f.url || '');
    }
    // PEP 751's own marker variables, decided here: a group is in, an extra is not
    const marker = String(p.marker || '').replace(/(["'])([A-Za-z0-9._-]+)\1\s+(not\s+)?in\s+(extras|dependency_groups)/g, (_, q, name, not, kind) => {
      const yes = kind === 'dependency_groups' && groups.has(name);
      return (yes !== !!not) ? 'python_version > "0"' : 'python_version < "0"';
    });
    out.push(req({ name: p.name, version: p.version, marker, hashes, files }, file));
  }
  return out;
}

// ---- pip requirements files ----------------------------------------------------------------------------

/**
 * The requirements files a command names, read as pip would, with every requirement pinned to one version
 * and hashed. Refused: editable and local requirements, URLs and git, other indexes (--index-url to another
 * host, --extra-index-url, --find-links: dependency confusion), constraints and per-package build options.
 */
export function fromRequirements(app, files) {
  const out = [];
  const noBinary = new Set();
  const seen = new Set();
  const readFile = (rel, depth) => {
    const abs = path.resolve(app, rel);
    const where = path.relative(app, abs);
    if (depth > 10 || where.startsWith('..') || path.isAbsolute(where)) throw new Refusal(`${rel}: a requirements file outside the app`);
    if (seen.has(abs)) return;
    seen.add(abs);
    let text;
    try { text = fs.readFileSync(abs, 'utf8'); } catch { throw new Refusal(`${where}: no such requirements file`); }
    if (/\r(?!\n)|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u0085\u2028\u2029\ufeff]/.test(text)) throw new Refusal(`${where}: unusual characters`);
    const lines = text.replace(/\\\r?\n/g, ' ').split(/\r?\n/);
    for (const raw of lines) {
      const l = raw.replace(/(^|\s)#.*$/, '').trim();
      if (!l) continue;
      const opt = l.match(/^(-[a-zA-Z]|--[a-z][a-z-]*)(?:[=\s]\s*(.*))?$/);
      if (opt) {
        const [, o, v = ''] = opt;
        if (o === '-r' || o === '--requirement') { readFile(path.join(path.dirname(where), v.trim()), depth + 1); continue; }
        if (o === '-i' || o === '--index-url') { if (!PYPI_INDEX.test(v.trim())) throw new Refusal(`${where}: --index-url ${v.trim().slice(0, 80)} (another index than PyPI: dependency confusion)`); continue; }
        if (o === '--no-binary') { for (const x of v.split(',').map((s) => s.trim()).filter(Boolean)) { if (x === ':all:') throw new Refusal(`${where}: --no-binary :all: (every package built from source)`); if (x !== ':none:') noBinary.add(norm(x)); } continue; }
        if (['--require-hashes', '--prefer-binary', '--pre', '--only-binary'].includes(o)) continue;
        const why = { '-e': 'an editable requirement', '--editable': 'an editable requirement', '--extra-index-url': 'another index besides PyPI (dependency confusion)', '-f': 'a --find-links location', '--find-links': 'a --find-links location', '--trusted-host': 'a host trusted without TLS', '--no-index': '--no-index', '-c': 'a constraints file', '--constraint': 'a constraints file' }[o];
        throw new Refusal(`${where}: ${why || `the option ${o}`} (${l.slice(0, 80)})`);
      }
      const [spec, ...rest] = l.split(/\s+(?=--)/);
      const hashes = [];
      for (const r of rest) {
        const h = r.match(/^--hash[=\s]\s*sha256:([0-9a-f]{64})$/);
        if (!h) throw new Refusal(`${where}: ${r.startsWith('--hash') ? 'a hash that is not a SHA-256' : `the option ${r.split(/[=\s]/)[0]}`} (${l.slice(0, 80)})`);
        hashes.push(h[1]);
      }
      const body = spec.split(';')[0];
      if (/:\/\/|^git\+|@|^[./~]|\.(whl|tar\.gz|zip)$/i.test(body.trim())) throw new Refusal(`${where}: a requirement from a URL, git or a local path (${body.trim().slice(0, 80)})`);
      const m = body.trim().match(/^([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[([^\]]*)\])?\s*(===?)\s*([^\s,;]+)$/);
      if (!m) throw new Refusal(`${where}: ${body.trim().slice(0, 60)} is not pinned to one version (name==version)`);
      if (m[4].includes('*')) throw new Refusal(`${where}: ${body.trim().slice(0, 60)} is not pinned to one version`);
      out.push(req({ name: m[1], extras: m[2] || '', version: m[4], marker: spec.includes(';') ? spec.slice(spec.indexOf(';') + 1) : '', hashes, sdist: false }, where));
    }
  };
  for (const f of files) readFile(f, 0);
  for (const r of out) if (noBinary.has(norm(r.name))) r.sdist = true;
  return out;
}

// ---- the command -------------------------------------------------------------------------------------

/** `python-lock <file>… [--no-project] [--python <version>]`, or null when the command is not one. */
export function parseLockCommand(cmd) {
  const m = String(cmd).trim().match(/^python-lock((?: [A-Za-z0-9_][\w.\/-]*)+?)( --no-project)?( --python [0-9][\w.]*)?$/);
  if (!m) return null;
  const files = m[1].trim().split(' ');
  if (files.some((f) => f.split('/').includes('..'))) return null;
  const kinds = files.map((f) => {
    const b = path.posix.basename(f);
    return b === 'poetry.lock' ? 'poetry' : b === 'pdm.lock' ? 'pdm' : /^pylock(\.[\w-]+)?\.toml$/.test(b) ? 'pylock' : /\.(txt|in)$/.test(b) ? 'requirements' : null;
  });
  if (kinds.includes(null)) return null;
  const kind = kinds[0];
  if (kinds.some((k) => k !== kind) || (kind !== 'requirements' && files.length > 1)) return null;
  return { kind, files, noProject: !!m[2], python: m[3] ? m[3].slice(' --python '.length) : null };
}

const readToml = (f) => { try { return parseToml(fs.readFileSync(f, 'utf8')); } catch { return null; } };

/**
 * Reads the lock a `python-lock` command names, in the app: the hashed requirements and whether (and how)
 * the app itself is installed. Throws a Refusal with the reason when anything cannot be installed that way.
 */
export function readLock(app, cmd, buildRequires) {
  const c = parseLockCommand(cmd);
  if (!c) throw new Refusal('not a python-lock command');
  const pyFile = path.join(app, 'pyproject.toml');
  let pyproject = null;
  if (fs.existsSync(pyFile)) {
    try { pyproject = parseToml(fs.readFileSync(pyFile, 'utf8')); } catch (e) { throw new Refusal(`pyproject.toml cannot be read (${e.message})`); }
  }
  for (const f of c.files) if (!fs.existsSync(path.join(app, f))) throw new Refusal(`this app has no ${f}`);
  let reqs;
  try {
    const text = () => fs.readFileSync(path.join(app, c.files[0]), 'utf8');
    reqs = c.kind === 'poetry' ? fromPoetry(app, text(), pyproject) : c.kind === 'pdm' ? fromPdm(text()) : c.kind === 'pylock' ? fromPylock(text(), c.files[0]) : fromRequirements(app, c.files);
  } catch (e) {
    if (e instanceof Refusal) throw e;
    throw new Refusal(`${c.files[0]} cannot be read (${e.message})`);
  }
  // the app itself: Poetry and PDM say whether it is a package; a requirements file or pylock.toml installs it
  // when it is one (a [build-system], or a setup.py), unless --no-project
  const hasBackend = !!pyproject?.['build-system'] || (c.kind !== 'poetry' && c.kind !== 'pdm' && fs.existsSync(path.join(app, 'setup.py')));
  const install = !c.noProject && hasBackend
    && !(c.kind === 'poetry' && pyproject?.tool?.poetry?.['package-mode'] === false)
    && !(c.kind === 'pdm' && pyproject?.tool?.pdm?.distribution === false);
  let requires = [];
  if (install) {
    requires = buildRequires(app);
    if (!requires) throw new Refusal('the build requirements in pyproject.toml ([build-system] requires) are not plain package names and versions');
  }
  return { ...c, reqs, project: { install, requires } };
}

/** The Python versions the app asks for, as a specifier `uv python find` reads, or null. */
export function wantedPython(app) {
  const pp = readToml(path.join(app, 'pyproject.toml'));
  const rp = pp?.project?.['requires-python'];
  if (typeof rp === 'string' && /^[\d.,<>=!~* ]+$/.test(rp)) return rp.trim();
  const poetry = pp?.tool?.poetry?.dependencies?.python;
  if (typeof poetry === 'string') return poetryPythonSpecifier(poetry);
  return null;
}

// ---- the script both isolated steps run (written by ModJolt next to its settings) ---------------------

export const DRIVER = String.raw`# made by modjolt (src/pylock.mjs): the two isolated steps of a Python install from a lock.
# Run as: <system python> -I -S modjolt-pylock.py fetch|offline <settings.json>, from the app's folder.
import hashlib, io, json, os, pathlib, re, shutil, subprocess, sys, tarfile, urllib.request, zipfile

PYPI = "https://pypi.org/simple"
FILES = "https://files.pythonhosted.org/packages/"
mode, settings = sys.argv[1], sys.argv[2]
cfg = json.load(open(settings))
os.environ["UV_NO_CONFIG"] = "1"
os.environ["UV_PYTHON_DOWNLOADS"] = "never"
for k in ("UV_INDEX_URL", "UV_EXTRA_INDEX_URL", "UV_INDEX", "UV_FIND_LINKS", "UV_DEFAULT_INDEX", "UV_INSECURE_HOST", "PIP_INDEX_URL", "PIP_EXTRA_INDEX_URL"):
    os.environ.pop(k, None)
venv = ".apex/venv"
work = os.path.join(os.environ.get("TMPDIR") or "/tmp", "modjolt-pylock")
sd = os.path.join(work, "sdists")
reqs = cfg["reqs"]
norm = lambda n: re.sub(r"[-_.]+", "-", n).lower()
by = {norm(r["name"]): r for r in reqs}
copy = ["--link-mode=copy"] if cfg.get("copy") else []
base = ["uv", "pip", "install", "-q", "--no-config", "--index-url", PYPI, "-p", venv] + copy

def say(msg):
    sys.stdout.write("modjolt: " + msg + "\n"); sys.stdout.flush()

def die(msg):
    sys.stderr.write("modjolt: " + msg + "\n"); sys.exit(1)

def uv(args):
    r = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True)
    sys.stdout.write(r.stdout)
    return r

def write(name, lines):
    p = os.path.join(work, name)
    with open(p, "w") as f:
        f.write("".join(l + "\n" for l in lines))
    return p

def get(url, accept=None):
    rq = urllib.request.Request(url, headers={"Accept": accept} if accept else {})
    for attempt in (1, 2):
        try:
            with urllib.request.urlopen(rq, timeout=300) as r:
                return r.read()
        except Exception as e:
            if attempt == 2:
                die("could not download %s: %s" % (url, e))

def sdist_of(r):
    files = json.loads(get("%s/%s/" % (PYPI, norm(r["name"])), "application/vnd.pypi.simple.v1+json"))["files"]
    known = set()
    for f in files:
        h = (f.get("hashes") or {}).get("sha256")
        known.add(h)
        fn = f.get("filename", "")
        if h not in r["hashes"] or fn.endswith(".whl"):
            continue
        if not re.match(r"^[A-Za-z0-9][A-Za-z0-9._+-]*\.(tar\.gz|zip|tar\.bz2|tgz)$", fn) or not f.get("url", "").startswith(FILES):
            die("%s==%s: its source distribution %s is not on PyPI's file host" % (r["name"], r["version"], fn))
        data = get(f["url"])
        if hashlib.sha256(data).hexdigest() != h:
            die("%s==%s: %s does not have the hash the lock names" % (r["name"], r["version"], fn))
        with open(os.path.join(sd, fn), "wb") as out:
            out.write(data)
        return fn, data
    if not set(r["hashes"]) & known:
        die("%s==%s: no file on PyPI has a hash the lock names (the lock was changed, or names another index's package); nothing was installed" % (r["name"], r["version"]))
    die("%s==%s: no wheel the lock names fits this Python or machine, and the lock names no source distribution of it" % (r["name"], r["version"]))

PLAIN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*(\[[A-Za-z0-9._,-]+\])?\s*((~=|==|!=|<=|>=|<|>)\s*[\w.*+!-]+\s*,?\s*)*(;[A-Za-z0-9_ .'\x22<>=!~(),*+-]*)?$")

def build_requires(fn, data):
    text = None
    try:
        if fn.endswith(".zip"):
            z = zipfile.ZipFile(io.BytesIO(data))
            names = [n for n in z.namelist() if n.count("/") == 1 and n.endswith("/pyproject.toml")]
            text = z.read(names[0]).decode("utf-8") if names else None
        else:
            t = tarfile.open(fileobj=io.BytesIO(data), mode="r:*")
            for m in t.getmembers():
                if m.isfile() and m.name.count("/") == 1 and m.name.endswith("/pyproject.toml"):
                    text = t.extractfile(m).read().decode("utf-8")
                    break
    except Exception as e:
        die("%s cannot be read: %s" % (fn, e))
    legacy = ["setuptools>=40.8.0"]
    if text is None:
        return legacy
    sec = re.search(r"^\[build-system\][ \t]*$(.*?)(?=^\[|\Z)", text, re.M | re.S)
    if not sec:
        return legacy
    q = re.search(r"^requires\s*=\s*\[(.*?)\]", sec.group(1), re.M | re.S)
    if not q:
        return legacy
    items = [(a or b).strip() for a, b in re.findall(r"\"([^\"]*)\"|'([^']*)'", re.sub(r"#.*$", "", q.group(1), flags=re.M))]
    bad = [x for x in items if not PLAIN.match(x)]
    if bad:
        die("%s: build requirements that are not plain package names and versions (%s)" % (fn, bad[0][:80]))
    return items

def warm(tag, wanted):
    # the wheels of a build back end, into the cache the offline step builds from (nothing is built here)
    if not wanted:
        return
    env = os.path.join(work, "backend-" + tag)
    r = uv(["uv", "venv", "-q", "--allow-existing", env, "--python", sys.executable])
    if r.returncode == 0:
        r = uv(["uv", "pip", "install", "-q", "--no-config", "--no-build", "--index-url", PYPI, "-p", env] + copy + wanted)
    if r.returncode != 0:
        sys.stderr.write(r.stderr)
        die("the build back end %s could not be downloaded as wheels" % " ".join(wanted))

if mode == "fetch":
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(sd)
    # a new environment every time: nothing an earlier step left in it stays, and every package is checked again
    # (its contents removed, not the folder: on Linux the folder itself is where the sandbox lets the step write)
    if os.path.islink(venv):
        os.unlink(venv)
    if os.path.isdir(venv):
        for e in os.listdir(venv):
            p = os.path.join(venv, e)
            if os.path.isdir(p) and not os.path.islink(p):
                shutil.rmtree(p)
            else:
                os.unlink(p)
    r = uv(["uv", "venv", "-q", "--allow-existing", venv, "--python", sys.executable])
    if r.returncode != 0:
        sys.stderr.write(r.stderr); die("the environment could not be made")
    sdist = set(norm(r["name"]) for r in reqs if r.get("sdist"))
    for attempt in range(len(reqs) + 2):
        wheels = [r for r in reqs if norm(r["name"]) not in sdist]
        if not wheels:
            break
        r = uv(base + ["--no-build", "--no-deps", "--require-hashes", "-r", write("wheels.txt", [w["line"] for w in wheels])])
        if r.returncode == 0:
            break
        names = set(norm(n) for n in re.findall(r"Wheels are (?:required|available) for .([A-Za-z0-9._-]+).", r.stderr))
        names |= set(norm(n) for n in re.findall(r"Hash mismatch for .([A-Za-z0-9._-]+)==", r.stderr))
        names = set(n for n in names if n in by) - sdist
        if not names:
            sys.stderr.write(r.stderr); die("the download step failed (above); nothing was built or run")
        sdist |= names
    tags = []
    for n in sorted(sdist):
        fn, data = sdist_of(by[n])
        say("source distribution %s downloaded, hash checked (built in the offline step)" % fn)
        tags.append((n, build_requires(fn, data)))
    if cfg["project"]["install"]:
        warm("project", cfg["project"]["requires"])
    for i, (n, wanted) in enumerate(tags):
        warm("%d" % i, wanted)
    with open(os.path.join(work, "sdists.json"), "w") as f:
        json.dump(sorted(sdist), f)
    say("%d packages from wheels (hashes checked), %d source distributions to build offline; nothing was built or run" % (len(reqs) - len(sdist), len(sdist)))
elif mode == "offline":
    try:
        names = json.load(open(os.path.join(work, "sdists.json")))
    except Exception:
        die("the download step did not finish")
    sel = []
    for n in names:
        if not isinstance(n, str) or n not in by:
            die("the download step's list names a package the lock does not")
        sel.append(by[n])
    present = {}
    for fn in os.listdir(sd):
        with open(os.path.join(sd, fn), "rb") as f:
            present[hashlib.sha256(f.read()).hexdigest()] = fn
    lines = []
    for r in sel:
        got = [h for h in r["hashes"] if h in present]
        if not got:
            die("%s==%s: its source distribution is not what was downloaded" % (r["name"], r["version"]))
        # the downloaded file itself (never the index), its hash checked again by uv
        uri = pathlib.Path(os.path.abspath(os.path.join(sd, present[got[0]]))).as_uri()
        lines.append("%s @ %s --hash=sha256:%s" % (r["name"], uri, got[0]))
    if sel:
        r = uv(base + ["--offline", "--no-deps", "--require-hashes", "-r", write("sdists.txt", lines)])
        if r.returncode != 0:
            sys.stderr.write(r.stderr); die("building the source distributions failed (above)")
    if cfg["project"]["install"]:
        r = uv(base + ["--offline", "--no-deps"] + (["-e", "."] if cfg.get("editable") else ["."]))
        if r.returncode != 0:
            sys.stderr.write(r.stderr); die("building the app itself failed (above)")
    say("installed offline: %d source distributions built, %s" % (len(sel), "the app itself" if cfg["project"]["install"] else "the app itself not installed (not a package)"))
else:
    die("unknown step " + mode)
`;
