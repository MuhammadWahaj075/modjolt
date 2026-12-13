// Binaries that install scripts would download (E61, "prefetch, then offline"; docs/SECURITY.md "Prefetch").
// Between the isolated download step and the offline scripts step, ModJolt itself (this file, nothing from the
// app or its packages is loaded or run) fetches the few artifacts its reviewed table names, checks each against a
// sha256 pinned in this table, and keeps them where the scripts step can only read them. The scripts step keeps
// no network; a package that downloads anything else still fails there.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';

// ---- the reviewed table. Every pin is the sha256 of the exact artifact, established once outside the product.
// Node.js headers: from SHASUMS256.txt of the release, whose OpenPGP signature (SHASUMS256.txt.sig) was verified
// with gpgv in the Debian lab against Node's release keys (github.com/nodejs/release-keys); see PIN_EVIDENCE. Nothing is
// checked against a checksum file at run time: a Node release not pinned here gets no headers (refused).
// canvas: GitHub's own sha256 digest of the release asset, equal to the sha256 of the asset downloaded here.
// A version, platform or Node release that is not pinned here is refused, never fetched on trust.
export const PIN_EVIDENCE = {
  // gpgv 2.4.7, Debian 13 lab VM, 2026-12-13; keyring gpg/pubring.kbx of github.com/nodejs/release-keys at 55afc97b126f
  'node-headers': 'v22.22.1: Good signature, RSA key CC68F5A3106FF448322E48ED27F5E38D5B0A215F (marco-ippolito); v24.24.0: Good signature, EdDSA key 5BE8A3F6C8A5C01D106C0AD820B1A390B168D356 (Antoine du Hamel); each headers tarball\'s sha256 equal to its signed SHASUMS256.txt line',
  canvas: 'GitHub release asset digests (api.github.com, sha256), each equal to the sha256 of the asset downloaded 2026-12-13',
};
const GH = ['release-assets.githubusercontent.com', 'objects.githubusercontent.com'];
export const TABLE = [
  { id: 'node-headers', gyp: true, host: 'nodejs.org', redirects: [], max: 32 << 20, extract: true,
    url: 'https://nodejs.org/download/release/v{node}/node-v{node}-headers.tar.gz', key: '{node}',
    pins: { '22.22.1': '0f76c31ce76a623a6a3a4038cb62eae281b2e33ad189dcf2d514ec32ae74d9b2', '24.24.0': '5e9405ddbc35b4272cea7c6a45065eb446d88793dc0a4ff8756a91af82c472a5' },
    env: { npm_config_nodedir: '{dir}/node-v{node}' }, source: 'pinned (nodejs.org SHASUMS256.txt, signature verified)' },
  { id: 'canvas', pkg: 'canvas', host: 'github.com', redirects: GH, max: 64 << 20,
    url: 'https://github.com/Automattic/node-canvas/releases/download/v{version}/canvas-v{version}-napi-v7-{platform}{libc}-{arch}.tar.gz', key: '{version} {platform}{libc}-{arch}',
    pins: {
      '3.2.3 darwin-arm64': '38c296c9d81c05598db849fb8103543d6649fec7246c35197d9be8199c75116f',
      '3.2.3 darwin-x64': '74a549f88cc570042951a77cb7baec4661d08b2d79ccff08352a5e8d4a7c86d9',
      '3.2.3 linux-arm64': 'ef81f0b1032d52fa5a9c8e4f642cd3f1b6b6b951edaa9c9468b849cb5180f83b',
      '3.2.3 linux-x64': '886d1cc270d4caad1d1698ee97532e79c60e992e16fe5f37f2d3bb058f4292b0',
    },
    env: { npm_config_canvas_local_prebuilds: '{dir}' }, source: 'pinned (GitHub release asset digest)' },
  // chromedriver publishes no hashes: never fetched; ModJolt's checks bring their own browser
  { id: 'chromedriver', pkg: 'chromedriver', skip: { CHROMEDRIVER_SKIP_DOWNLOAD: 'true' }, source: 'none upstream: not downloaded (CHROMEDRIVER_SKIP_DOWNLOAD)' },
];

// values that may enter a URL: strict patterns and enums only
const SEMVER = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const ENUM = { platform: ['linux', 'darwin'], arch: ['x64', 'arm64'], libc: ['', 'musl'] };
export function fill(tpl, vars) {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => {
    const v = vars[k];
    if (k === 'version' || k === 'node') { if (!SEMVER.test(v || '')) throw new Error(`${k} "${String(v).slice(0, 40)}" is not a plain x.y.z version`); } else if (k !== 'dir' && !(ENUM[k] || []).includes(v)) throw new Error(`${k} "${String(v).slice(0, 40)}" is not one ModJolt knows`);
    return v;
  });
}

/** The packages installed in the app (name, version, builds with node-gyp), read as data: nothing is loaded. */
export function installedPackages(app, { limit = 60000 } = {}) {
  const out = [];
  let budget = limit;
  const pkgDir = (d) => {
    let j;
    try { j = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')); } catch { return; }
    if (typeof j.name === 'string') out.push({ name: j.name, version: String(j.version ?? ''), gyp: fs.existsSync(path.join(d, 'binding.gyp')) });
    walk(path.join(d, 'node_modules'));
  };
  const walk = (nm) => {
    let ents;
    try { ents = fs.readdirSync(nm, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (--budget < 0 || !e.isDirectory()) continue; // links (workspaces, pnpm's top level) are not followed
      const d = path.join(nm, e.name);
      if (e.name === '.pnpm') { for (const x of fs.readdirSync(d, { withFileTypes: true })) if (x.isDirectory()) walk(path.join(d, x.name, 'node_modules')); } else if (e.name.startsWith('@')) { for (const x of fs.readdirSync(d, { withFileTypes: true })) if (x.isDirectory()) pkgDir(path.join(d, x.name)); } else if (!e.name.startsWith('.')) pkgDir(d);
    }
  };
  walk(path.join(app, 'node_modules'));
  return out;
}

/** https GET from the entry's host, redirects only to its listed hosts, with a size cap and a timeout. */
export async function fetchPinned(url, entry, { fetchImpl = globalThis.fetch, timeoutMs = 120000 } = {}) {
  let u = new URL(url);
  const signal = AbortSignal.timeout(timeoutMs);
  for (let hop = 0; hop < 5; hop++) {
    const allowed = hop === 0 ? [entry.host] : [entry.host, ...entry.redirects];
    if (u.protocol !== 'https:' || u.username || u.password || u.port || !allowed.includes(u.hostname)) throw new Error(`${hop ? 'redirected to' : 'not fetched from'} ${u.protocol}//${u.host}: not a host this entry allows`);
    const res = await fetchImpl(u.href, { redirect: 'manual', signal });
    if ([301, 302, 303, 307, 308].includes(res.status)) { u = new URL(res.headers.get('location') || '', u); continue; }
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    if (Number(res.headers.get('content-length')) > entry.max) throw new Error(`larger than ${entry.max} bytes`);
    const parts = [];
    let n = 0;
    for await (const c of res.body) { n += c.length; if (n > entry.max) throw new Error(`larger than ${entry.max} bytes`); parts.push(Buffer.from(c)); }
    return Buffer.concat(parts);
  }
  throw new Error('too many redirects');
}

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
// tolerant removal of a read-only tree ModJolt made
function rmTree(p) {
  try { if (fs.lstatSync(p).isDirectory()) for (const e of fs.readdirSync(p)) { fs.chmodSync(p, 0o755); rmTree(path.join(p, e)); } } catch { return; }
  fs.rmSync(p, { force: true, recursive: true });
}
function lockDown(p) {
  const st = fs.lstatSync(p);
  if (st.isDirectory()) { for (const e of fs.readdirSync(p)) lockDown(path.join(p, e)); fs.chmodSync(p, 0o555); } else fs.chmodSync(p, 0o444);
}

/** tar.gz extraction by ModJolt's own code: regular files and folders only, every path inside `dest`,
 *  no links, devices or setuid bits, with file-count and size limits. Throws on anything else. */
export function untar(gz, dest, { maxFiles = 20000, maxBytes = 256 << 20 } = {}) {
  const buf = zlib.gunzipSync(gz, { maxOutputLength: maxBytes });
  let off = 0; let files = 0; let long = null;
  const root = path.resolve(dest);
  fs.mkdirSync(root, { recursive: true });
  while (off + 512 <= buf.length) {
    const h = buf.subarray(off, off + 512);
    if (h.every((b) => b === 0)) return files;
    const str = (a, b) => h.subarray(a, b).toString('utf8').replace(/\0[\s\S]*$/, '');
    const oct = (a, b) => parseInt(str(a, b).trim() || '0', 8);
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
    if (sum !== oct(148, 156)) throw new Error('not a valid tar archive (header checksum)');
    const size = oct(124, 136); const mode = oct(100, 108); const type = h[156] ? String.fromCharCode(h[156]) : '0';
    const body = buf.subarray(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
    if (off > buf.length + 1024 || body.length !== size) throw new Error('truncated archive');
    if (type === 'L') { long = body.toString('utf8').replace(/\0[\s\S]*$/, ''); continue; }
    if (type === 'x') { const m = body.toString('utf8').match(/^\d+ path=(.*)$/m); if (m) long = m[1]; continue; }
    if (type === 'g') continue;
    const prefix = str(257, 263) === 'ustar' ? str(345, 500) : '';
    const name = long ?? (prefix ? `${prefix}/${str(0, 100)}` : str(0, 100));
    long = null;
    if (!['0', '5'].includes(type)) throw new Error(`${name}: links and special files are not extracted`);
    if (mode & 0o7000) throw new Error(`${name}: setuid, setgid or sticky bit`);
    if (!name || name.includes('\0') || path.isAbsolute(name) || name.split(/[\\/]/).includes('..')) throw new Error(`${name}: path outside the folder`);
    const p = path.resolve(root, name);
    if (p !== root && !p.startsWith(root + path.sep)) throw new Error(`${name}: path outside the folder`);
    if (++files > maxFiles) throw new Error(`more than ${maxFiles} files`);
    if (type === '5') { fs.mkdirSync(p, { recursive: true }); continue; }
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, body, { flag: 'wx', mode: 0o644 }); // never through something already there
  }
  return files;
}

/** A stored artifact, re-hashed on every use: a regular file (never a link) whose sha256 is the pin, or null. */
export function cached(store, hash) {
  const f = path.join(store, 'sha256', hash);
  let st;
  try { st = fs.lstatSync(f); } catch { return null; }
  if (!st.isFile() || sha(fs.readFileSync(f)) !== hash) { fs.rmSync(f, { force: true }); return null; }
  return f;
}

/** The node version the scripts step runs (the toolchain's own, from PATH; nothing from the app). */
export function nodeVersion() {
  const r = spawnSync('node', ['-v'], { env: { PATH: process.env.PATH || '/usr/bin:/bin' }, cwd: os.tmpdir(), encoding: 'utf8', timeout: 10000 });
  return (r.status === 0 ? r.stdout : process.version).trim().replace(/^v/, '');
}
function libcOf() {
  if (process.platform !== 'linux') return '';
  return process.report?.getReport?.().header?.glibcVersionRuntime ? '' : 'musl';
}

/**
 * Step 1b: for what is installed in `app`, fetch and verify what the table names. Never throws; returns
 * { env, dirs, report } for the scripts step: env vars pointing at the verified files, the folders to make
 * readable (read-only) to it, and one line per artifact (name, version, hash source, verified or refused).
 */
export async function prefetch(app, { store, table = TABLE, fetchImpl, timeoutMs, node = nodeVersion(), platform = process.platform, arch = process.arch, libc = libcOf() } = {}) {
  const env = {}; const dirs = []; const report = [];
  const pkgs = installedPackages(app);
  for (const e of table) {
    const hits = e.gyp ? (pkgs.some((p) => p.gyp) ? [{ name: 'node', version: node, for: [...new Set(pkgs.filter((p) => p.gyp).map((p) => p.name))] }] : []) : pkgs.filter((p) => p.name === e.pkg);
    for (const hit of [...new Map(hits.map((x) => [x.version, x])).values()]) {
      const line = { id: e.id, name: e.gyp ? 'node-headers' : hit.name, version: hit.version, for: hit.for, source: e.source };
      report.push(line);
      if (e.skip) { Object.assign(env, e.skip); line.status = 'not downloaded (skipped)'; continue; }
      try {
        const vars = { version: hit.version, node, platform, arch, libc };
        const key = fill(e.key, vars); const url = fill(e.url, vars);
        const pin = e.pins[key];
        if (!/^[0-9a-f]{64}$/.test(pin || '')) throw new Error(`no pinned sha256 for ${e.id} ${key} in ModJolt's reviewed list`);
        let file = cached(store, pin);
        if (!file) {
          const body = await fetchPinned(url, e, { fetchImpl, timeoutMs });
          const got = sha(body);
          if (got !== pin) throw new Error(`sha256 mismatch: got ${got}, pinned ${pin}`);
          fs.mkdirSync(path.join(store, 'sha256'), { recursive: true, mode: 0o755 });
          const tmp = path.join(store, 'sha256', `.tmp-${process.pid}-${pin}`);
          fs.writeFileSync(tmp, body, { mode: 0o444 });
          fs.renameSync(tmp, path.join(store, 'sha256', pin));
          file = cached(store, pin);
          if (!file) throw new Error('stored copy did not verify');
        }
        // what the scripts step reads: made again from the verified file on every install, then read-only
        const dir = path.join(store, 'x', `${e.id}-${pin.slice(0, 16)}`);
        const tmp = `${dir}.tmp-${process.pid}`;
        rmTree(tmp);
        if (e.extract) untar(fs.readFileSync(file), tmp); else { fs.mkdirSync(tmp, { recursive: true }); fs.copyFileSync(file, path.join(tmp, path.basename(new URL(url).pathname))); }
        lockDown(tmp);
        rmTree(dir);
        fs.renameSync(tmp, dir);
        for (const [k, v] of Object.entries(e.env)) env[k] = fill(v, { ...vars, dir });
        dirs.push(dir);
        line.sha256 = pin; line.status = 'verified';
      } catch (err) { line.status = `refused: ${err.message}`; }
    }
  }
  return { env, dirs, report };
}

/** The package whose install script failed for want of network, from the scripts step's log; or null. */
export function failedDownloader(log) {
  const lines = log.split('\n').filter((l) => /(npm (error|ERR!) path|ERR_PNPM|error |failed|Command failed)/i.test(l));
  for (const l of lines.reverse()) {
    const m = [...l.matchAll(/node_modules\/((?:@[\w.-]+\/)?[\w.-]+)(?=[/:\s@]|$)/g)].pop();
    if (m && m[1] !== '.pnpm') return m[1];
  }
  return null;
}
