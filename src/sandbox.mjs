// Isolation for everything a mod can make run: its checks, its build, the dependency install of an
// app that carries someone else's code, and the app's tests. Enforced by the operating system
// (macOS sandbox-exec, Linux bubblewrap), not by the agent and not by environment variables.
//
// Policy (SANDBOX_POLICY; approvals are bound to it):
//   - reads: every place that holds people's own files is closed as a whole (every home folder,
//     every mounted volume, the per-user and shared temporary folders); only the project, its own
//     untrusted zone (caches, temporary files, a stand-in home), the Node.js in use and ModJolt's own
//     code are opened again. The operating system and installed applications stay readable
//     (programs cannot start otherwise). Known secret locations are closed again on top.
//   - writes: only the project (minus .git, ModJolt's records and agent instruction files) and the zone
//   - network: none except this machine; a dependency download alone may reach the internet (https)
//   - no clipboard, no scripting of other apps (Apple events), no keychain, no signals to or
//     inspection of other processes
//   - environment: only a short list of ordinary variables; nothing named like a secret
// A HOME variable pointed elsewhere is a convenience for tools, never the boundary.

import os from 'node:os';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { run, ApexError } from './util.mjs';
import { fileURLToPath } from 'node:url';
import { browserBroker, realBrowser, writeShim } from './browser.mjs';

/** Version of the isolation rules above; an approval made under other rules does not count. */
export const SANDBOX_POLICY = 4;

import { apexHome, legacyHomes, profileEnv } from './project.mjs';
// every apps folder ModJolt may use: the current one and the one versions before the rename used
const appHomes = () => [...new Set([apexHome(), ...legacyHomes()])];

const SECRET_PATHS = [
  '.ssh', '.aws', '.gnupg', '.azure', '.kube', '.docker', '.netrc', '.npmrc', '.pypirc',
  '.git-credentials', '.config/gh', '.config/gcloud', '.config/op', '.config/git/credentials',
  '.claude', '.claude.json', '.codex', '.gemini', '.cursor', '.password-store',
  '.bash_history', '.zsh_history', '.mozilla', '.config/google-chrome', '.config/chromium',
  'Library/Keychains', 'Library/Cookies', 'Library/Safari', 'Library/Messages', 'Library/Mail',
  'Library/Application Support/Google/Chrome', 'Library/Application Support/Firefox',
  'Library/Application Support/BraveSoftware', 'Library/Application Support/Microsoft Edge',
  'Library/Application Support/Claude', 'Library/Application Support/Cursor',
];

// Where isolated runs keep package caches and temporary files: one zone per project, outside the
// project and outside the tool's records. Nothing trusted reads it; a zone that someone else's
// code has written is never used by a trusted step (see markUntrusted / freshZone).
function zoneBase() {
  if (process.env.MODJOLT_UNTRUSTED_HOME) return process.env.MODJOLT_UNTRUSTED_HOME;
  const home = os.homedir();
  return process.platform === 'darwin' ? path.join(home, 'Library', 'Caches', 'modjolt-untrusted')
    : path.join(process.env.XDG_CACHE_HOME || path.join(home, '.cache'), 'modjolt-untrusted');
}
/** The project of a path (a snapshot in .apex/active belongs to the project it was made from). */
const projectOf = (root) => { const r = real(root); const i = r.indexOf(`${path.sep}.apex${path.sep}`); return i > 0 ? r.slice(0, i) : r; };
// ---- trust: once untrusted, never automatically trusted ----------------------------------------
// The record that someone else's code ran for a project is kept in ModJolt's own state in the user's
// home folder, which no isolated step can read or write (unlike the project, its zone or its
// snapshots). Nothing clears it: removing the mod, rolling back, changing the set-up, restarting
// ModJolt or the computer all leave it. From then on every step for that project runs isolated, and
// what the user runs is built fresh in folders no earlier isolated step could write (activate.mjs).
const projectId = (root) => crypto.createHash('sha256').update(projectOf(root)).digest('hex').slice(0, 16);
// ModJolt's own state, in the home folder: no isolated step can read or write anything in it
function stateHome() {
  if (process.env.MODJOLT_STATE_HOME) return process.env.MODJOLT_STATE_HOME;
  const home = os.homedir();
  return process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support', 'ModJolt')
    : path.join(process.env.XDG_STATE_HOME || path.join(home, '.local', 'state'), 'modjolt');
}
export const trustHome = () => path.join(stateHome(), 'trust');
/**
 * Where the copies the user runs are made: outside the project, so nothing in or above the project
 * folder (a node_modules there, say) is found by the app, its install or its build.
 */
export const activeHome = (root) => path.join(stateHome(), 'active', projectId(root));
// the same record inside the project's git folder (no isolated step can write .git): it moves with the folder
const gitMarker = (root) => { const g = path.join(projectOf(root), '.git'); try { return fs.statSync(g).isDirectory() ? path.join(g, 'modjolt-untrusted') : null; } catch { return null; } };
const trustFile = (root) => path.join(trustHome(), `${projectId(root)}.json`);
const trustRecord = (root) => { try { return JSON.parse(fs.readFileSync(trustFile(root), 'utf8')); } catch { return {}; } };
function writeTrust(root, rec) {
  fs.mkdirSync(trustHome(), { recursive: true, mode: 0o700 });
  const f = trustFile(root);
  fs.writeFileSync(`${f}.tmp`, JSON.stringify({ project: projectOf(root), ...rec }, null, 2));
  fs.renameSync(`${f}.tmp`, f);
}

export function zoneDir(root) {
  const id = projectId(root);
  const z = path.join(zoneBase(), `${path.basename(projectOf(root)).replace(/[^\w.-]/g, '_').slice(0, 40)}-${id}`);
  for (const d of ['cache', 'tmp']) fs.mkdirSync(path.join(z, d), { recursive: true });
  return real(z);
}
/** Package managers and compilers pointed into the zone (never the user's own caches). */
export function zoneEnv(root) {
  const z = zoneDir(root);
  const c = (n) => path.join(z, 'cache', n);
  return {
    TMPDIR: path.join(z, 'tmp'), TMP: path.join(z, 'tmp'), TEMP: path.join(z, 'tmp'),
    XDG_CACHE_HOME: c('xdg'), XDG_DATA_HOME: c('xdg-data'),
    npm_config_cache: c('npm'), npm_config_store_dir: c('pnpm-store'), npm_config_devdir: c('node-gyp'),
    YARN_CACHE_FOLDER: c('yarn'), YARN_GLOBAL_FOLDER: c('yarn-berry'), COREPACK_HOME: c('corepack'),
    BUN_INSTALL_CACHE_DIR: c('bun'), DENO_DIR: c('deno'),
    PIP_CACHE_DIR: c('pip'), UV_CACHE_DIR: c('uv'), POETRY_CACHE_DIR: c('poetry'), PYTHONPYCACHEPREFIX: c('pycache'),
    CARGO_HOME: c('cargo'), GOCACHE: c('go-build'), GOMODCACHE: c('go-mod'), GOPATH: c('gopath'),
    GRADLE_USER_HOME: c('gradle'), MAVEN_OPTS: `${process.env.MAVEN_OPTS ? process.env.MAVEN_OPTS + ' ' : ''}-Dmaven.repo.local=${c('m2')}`,
    CLANG_MODULE_CACHE_PATH: c('clang-modules'), PUPPETEER_CACHE_DIR: c('puppeteer'), PLAYWRIGHT_BROWSERS_PATH: c('playwright'),
    ELECTRON_CACHE: c('electron'), CYPRESS_CACHE_FOLDER: c('cypress'), NODE_COMPILE_CACHE: c('node-compile'),
    // macOS's compiler driver (cc, clang through xcrun) keeps its lookup cache in the per-user temporary
    // folder, which isolated runs cannot write; its warnings then end up in what Go reads as a tool's path
    // and a cgo build fails. Kept in the zone instead.
    ...(process.platform === 'darwin' ? { xcrun_db: path.join(z, 'tmp', 'xcrun_db') } : {}),
  };
}
/** Someone else's code is about to run for this project: recorded, for good, before it runs. */
export function markUntrusted(root) {
  const rec = trustRecord(root);
  if (!rec.untrustedSince) writeTrust(root, { ...rec, untrustedSince: new Date().toISOString() });
  const m = gitMarker(root);
  if (m && !fs.existsSync(m)) fs.writeFileSync(m, `someone else's code ran for this project (${new Date().toISOString()}); ModJolt never trusts it again by itself\n`);
}
export function taintedProject(root) {
  if (trustRecord(root).untrustedSince || (gitMarker(root) && fs.existsSync(gitMarker(root)))) return true;
  // recorded by ModJolt 0.3.0-rc.16 and earlier, in the project's zone: carried over, never dropped
  const z = path.join(zoneBase(), `${path.basename(projectOf(root)).replace(/[^\w.-]/g, '_').slice(0, 40)}-${projectId(root)}`);
  if (['.project-tainted', '.untrusted'].some((f) => fs.existsSync(path.join(z, f)))) { markUntrusted(root); return true; }
  return false;
}

const SECRET_ENV = /(TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|API_?KEY|PRIVATE_?KEY|SESSION|COOKIE|AUTH)/i;

let probed;
export function sandboxKind() {
  if (probed !== undefined) return probed;
  if (process.env.APEX_TEST_NO_SANDBOX === '1') return (probed = null);
  if (process.platform === 'darwin') {
    const ok = run('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)', '/usr/bin/true']).code === 0;
    probed = ok ? 'seatbelt' : null;
  } else if (process.platform === 'linux') {
    probed = run('bwrap', ['--ro-bind', '/', '/', 'true']).code === 0 ? 'bwrap' : null;
  } else probed = null;
  return probed;
}

const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
const q = (p) => `"${p.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

// What AI agents, editors and git hooks read as instructions or run, at any depth in the project
const AGENT_DIRS = ['.claude', '.cursor', '.codex', '.gemini', '.windsurf', '.clinerules', '.continue', '.vscode', '.junie', '.roo', '.kiro', '.amazonq', '.opencode', '.husky', '.githooks', '.github/instructions', '.github/prompts', '.github/workflows'];
const AGENT_FILES = ['AGENTS.md', 'AGENT.md', 'CLAUDE.md', 'CLAUDE.local.md', 'GEMINI.md', '.cursorrules', '.windsurfrules', '.clinerules', '.github/copilot-instructions.md', '.mcp.json', 'opencode.json', 'mcp.json', '.pre-commit-config.yaml', 'lefthook.yml', '.lefthook.yml'];
const rx = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// either case of each letter: the disk ignores case, the rule must too
const ci = (t) => [...t].map((c) => (/[a-z]/i.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : rx(c))).join('');
/** One seatbelt regex per kind: the names anywhere under the project. */
export function agentPathRegexes(root) {
  const base = `^${rx(root)}/(.*/)?`;
  return [`${base}(${AGENT_DIRS.map(ci).join('|')})(/|$)`, `${base}(${AGENT_FILES.map(ci).join('|')})$`];
}

function protectedInProject(root, { build = false, install = false } = {}) {
  const a = path.join(root, '.apex');
  // nothing in .apex is open to a check (its scratch space is $TMPDIR): the tool reads and runs
  // what is there outside the sandbox (.apex/venv is the Python the install command makes)
  const open = [...(build ? [path.join(a, 'build')] : []), ...(install ? [path.join(a, 'venv')] : [])];
  return {
    // all of .git: its config, hooks, refs, replace refs and objects decide what git checks out
    // and can make git run programs; a check never needs to change the repository itself
    // and what AI agents read as instructions in this project: a check must not plant them (git
    // ignores the ones this tool writes, so a change there would not be seen as a change to the app)
    dirs: [a, path.join(root, '.git'), ...AGENT_DIRS.map((d) => path.join(root, d))],
    files: AGENT_FILES.map((f) => path.join(root, f)),
    open,
  };
}

// Where people's own files live on macOS: closed to reads as a whole (each also under its firmlinked name)
const PRIVATE_ROOTS = ['/Users', '/Volumes', '/private/var/folders', '/private/tmp', '/private/var/tmp', '/private/var/root',
  '/System/Volumes/Data/Users', '/System/Volumes/Data/Volumes', '/System/Volumes/Data/private/var/folders',
  '/System/Volumes/Data/private/tmp', '/System/Volumes/Data/private/var/tmp', '/System/Volumes/Data/home'];
// What untrusted code may still ask the system for: not the clipboard, not other apps (Apple events),
// not the keychain
// System services that start programs outside the sandbox (LaunchServices: `open`, Apple events,
// login items, background tasks), read what the person did (clipboard, screen, accessibility) or hold
// secrets (keychain). The browser started for checks alone gets LaunchServices (see browser.mjs).
const MACH_DENY_RE = '^com\\.apple\\.(coreservices\\.(appleevents|quarantine-resolver|sharedfilelistd)|lsd\\.|launchservices|CoreServices\\.coreservicesd|pasteboard|securityd|SecurityServer|security\\.|ScreenCapture|screencapture|backgroundtaskmanagement|xpc\\.smd|xpc\\.loginitemregisterd|loginitems|sharedfilelistd|ReportCrash|FileCoordination|Terminal|systemevents|accessibility|axserver|universalaccess|remoted)';
// name lookups (a way to send data out without a connection): only for a download step
const DNS_DENY = ['com.apple.dnssd.service', 'com.apple.mDNSResponder', 'com.apple.system.opendirectoryd.libinfo'];
const TOOLS = ['node', 'npm', 'npx', 'corepack', 'yarn', 'pnpm', 'bun', 'git', 'python3', 'python', 'go', 'gofmt', 'uv', 'cargo', 'rustc'];

// Rust installed with rustup: its programs in ~/.cargo/bin are proxies that pick a toolchain from files in
// the project (rust-toolchain.toml, which may name any folder as a toolchain) and may download one. Isolated
// runs use the default toolchain's own programs instead, found once outside any project, opened read-only
// and first on PATH (the rest of ~/.cargo, with its credentials, and ~/.rustup stay closed).
let sysroot;
export function rustSysroot() {
  if (sysroot !== undefined) return sysroot;
  sysroot = null;
  if (run('/bin/sh', ['-c', 'command -v rustc']).code !== 0) return sysroot;
  const r = run('rustc', ['--print', 'sysroot'], { cwd: '/', env: { ...process.env, RUSTUP_AUTO_INSTALL: '0' }, timeout: 20000 });
  const d = r.code === 0 ? r.out.trim() : '';
  if (d && path.isAbsolute(d) && fs.existsSync(path.join(d, 'bin', 'cargo'))) sysroot = real(d);
  return sysroot;
}
const TOOL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Folders reopened for reading: the project, its zone, the Node.js running ModJolt, ModJolt's own code, and Chrome named in CHROME. */
export function readableRoots(root, zone) {
  const nodePrefix = path.dirname(path.dirname(real(process.execPath)));
  // a snapshot in .apex/active is read with its project (its logs, the same app's files)
  const out = [real(root), projectOf(root), real(zone), nodePrefix, real(TOOL_ROOT), ...(rustSysroot() ? [rustSysroot()] : [])];
  // the toolchains the commands themselves start from PATH (Node.js from nvm, fnm, volta …, the package
  // managers, git, Python): each one's own install folder, never the folder of PATH as a whole
  for (const d of (process.env.PATH || '').split(':')) {
    if (!d) continue;
    for (const t of TOOLS) {
      const b = path.join(d, t);
      try { if (fs.statSync(b).isFile()) out.push(path.dirname(path.dirname(real(b)))); } catch { /* not there */ }
    }
  }
  const home = real(os.homedir());
  // never the home folder, anything above it, or a broad folder right inside it (~/Library, ~/.local,
  // ~/miniforge3 …): a toolchain inside the home folder is opened only from two levels down
  // (~/.nvm/versions/…, ~/.local/share/modjolt/…); others are not available to isolated runs
  const broad = (p) => { const rel = path.relative(home, p); if (rel.startsWith('..') || path.isAbsolute(rel)) return false; const segs = rel.split(path.sep).filter(Boolean); return segs.length < 2 || (['Library', '.local'].includes(segs[0]) && segs.length < 3); };
  // the app's own folder, its project and its zone are opened wherever they are (an app kept right inside the home
  // folder, ~/myapp, is two levels shallower than the toolchain rule above allows)
  const own = new Set([real(root), projectOf(root), real(zone)]);
  return [...new Set(out)].filter((p) => p !== '/' && !(home === p || home.startsWith(p + path.sep)) && (own.has(p) || !broad(p)));
}
const ancestors = (p) => { const out = []; let d = path.dirname(p); while (d !== path.dirname(d)) { out.push(d); d = path.dirname(d); } return out; };

function seatbeltProfile(root, net, opts) {
  const home = real(os.homedir());
  const r = real(root);
  const prot = protectedInProject(r, opts);
  const lines = ['(version 1)', '(allow default)'];
  // ---- reads: people's files closed as a whole, then only what the step needs opened again
  lines.push(`(deny file-read* ${PRIVATE_ROOTS.map((p) => `(subpath ${q(p)})`).join(' ')})`);
  const open = readableRoots(r, opts.zone);
  lines.push(`(allow file-read* ${open.map((p) => `(subpath ${q(p)})`).join(' ')})`);
  // finding one's own folder (getcwd, realpath) needs to see the folders above it, not what else is in them
  const above = [...new Set(open.flatMap(ancestors))];
  if (above.length) lines.push(`(allow file-read-metadata ${above.map((p) => `(literal ${q(p)})`).join(' ')})`);
  // the browser started for checks: its own app only (not the per-user temporary folder, where the
  // user's own Chrome keeps the socket that would let it open pages outside any sandbox)
  if (opts.browser) {
    const app = opts.browser.includes('.app/') ? opts.browser.slice(0, opts.browser.indexOf('.app/') + 4) : null;
    lines.push(`(allow file-read* ${app ? `(subpath ${q(app)})` : `(literal ${q(real(opts.browser))})`})`);
    // Chrome makes its single-instance folder in the per-user temporary folder whatever TMPDIR says: it
    // may make and use such folders, but never connect to a socket there (the user's own Chrome keeps
    // the socket that would let it open pages outside any sandbox; local sockets stay closed below)
    const chromeTmp = '(regex #"^/private/var/folders/[^/]+/[^/]+/T/\\.?(com\\.google\\.[Cc]hrome|org\\.chromium\\.Chromium)[^/]*(/|$)")';
    lines.push(`(allow file-read* ${chromeTmp})`);
    opts.chromeTmp = chromeTmp;
    lines.push('(allow file-read-metadata (regex #"^/private/var/folders/[^/]+(/[^/]+(/T)?)?$"))');
  }
  // known secret places closed again, even where something above reopened them
  lines.push(`(deny file-read* ${SECRET_PATHS.map((s) => `(subpath ${q(path.join(home, s))})`).join(' ')})`);
  // Build tools look for files in every folder above the app (Yarn 1: .yarnrc on every command and .npmrc when
  // it installs; vite-plugin-html: .env files; many others: their configuration). In a home folder they find the
  // user's own files, which stay closed: a closed file that exists is refused (EPERM), and most tools stop on
  // that, though they pass a missing one by. So in every closed folder above the app, each entry that exists is
  // not even seen to exist (existence tests are a separate operation), and tools that check first pass it by.
  // Missing names are left alone (they stay simply missing). Kept visible: the way down to the app and to its
  // toolchains. A plain Yarn settings file (no credentials) is readable, since Yarn 1 reads it without checking.
  const hide = [];
  const keep = (p) => above.includes(p) || open.some((o) => p === o || p.startsWith(o + path.sep));
  const closed = (d) => PRIVATE_ROOTS.some((x) => d === x || d.startsWith(x + path.sep));
  for (const d of ancestors(r).filter(closed)) {
    let names = [];
    try { names = fs.readdirSync(d); } catch { continue; }
    // a crowded folder (the shared temporary folder holds thousands): only what such lookups look for
    if (names.length > 400) names = names.filter((n) => n.startsWith('.') || /^package\.json$|config|rc$|rc\.|^\.?env/i.test(n)).slice(0, 2000);
    for (const n of names) {
      const p = path.join(d, n);
      if (keep(p)) continue;
      if (n === '.yarnrc' || n === '.yarnrc.yml') {
        let text = null;
        try { if (fs.lstatSync(p).isFile()) text = fs.readFileSync(p, 'utf8'); } catch { /* unreadable: hidden */ }
        if (text !== null && text.length < 65536 && !/(auth|token|password|ident)/i.test(text)) { lines.push(`(allow file-read* (literal ${q(p)}))`); continue; }
      }
      hide.push(p);
    }
  }
  for (let i = 0; i < hide.length; i += 500) lines.push(`(deny file-read* file-test-existence ${hide.slice(i, i + 500).map((p) => `(literal ${q(p)})`).join(' ')})`);
  // ModJolt's own records: the approvals and every other app copy
  for (const h of appHomes()) lines.push(`(deny file-read* file-test-existence (literal ${q(path.join(real(h), '.approvals.json'))}))`);
  // ---- network: no connection anywhere, local sockets included (ssh-agent, gpg-agent, other apps)
  lines.push('(deny network-outbound)');
  lines.push('(allow network-outbound (remote ip "localhost:*"))');
  // a dependency download reaches package registries over https (and plain http for old mirrors), nothing else
  if (net === 'fetch') lines.push('(allow network-outbound (remote tcp "*:443") (remote tcp "*:80") (literal "/private/var/run/mDNSResponder"))');
  else if (net) lines.push('(allow network-outbound (remote ip "*:*") (literal "/private/var/run/mDNSResponder"))');
  if (opts.brokerSocket) lines.push(`(allow network-outbound (literal ${q(opts.brokerSocket)}))`);
  // the container engine's socket is root on the machine in all but name (closed above; its folders too)
  for (const sock of [path.join(home, '.docker'), path.join(home, '.colima'), path.join(home, '.orbstack'), path.join(home, '.rd')]) lines.push(`(deny file-read* file-write* (subpath ${q(sock)}))`);
  // ---- the rest of the machine
  lines.push(`(deny mach-lookup (global-name-regex #"${MACH_DENY_RE}"))`);
  // LaunchServices starts any program outside the sandbox: only the browser ModJolt starts gets it
  if (!opts.browser) lines.push('(deny mach-lookup (global-name "com.apple.coreservices.launchservicesd"))');
  if (!net) lines.push(`(deny mach-lookup ${DNS_DENY.map((n) => `(global-name ${q(n)})`).join(' ')})`);
  // ("target others" is not enforced for signals on macOS; same-sandbox is: its own children still can)
  lines.push('(deny signal)');
  lines.push('(allow signal (target same-sandbox))');
  lines.push('(deny process-info* (target others))');
  // ---- writes: default deny
  lines.push('(deny file-write*)');
  if (opts.chromeTmp) lines.push(`(allow file-write* ${opts.chromeTmp})`);
  lines.push('(allow file-write* (literal "/dev/null") (literal "/dev/zero") (literal "/dev/dtracehelper") (literal "/dev/ptmx") (regex #"^/dev/tty") (regex #"^/dev/fd/"))');
  lines.push(`(allow file-write* (subpath ${q(opts.zone)}))`);
  lines.push(`(allow file-write* (subpath ${q(r)}))`);
  // the app's dependency files (what the next install fetches) are written by install steps only: a check, a
  // build or anything they leave running cannot change them after ModJolt screened them (in any capitals;
  // dependency folders keep their packages' own files, and the denials below still apply there)
  if (!opts.install) {
    lines.push(`(deny file-write* (regex #"^${rx(r)}/(.*/)?(${['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb', 'go.mod', 'go.sum', 'Cargo.toml', 'Cargo.lock', 'pyproject.toml', 'uv.lock'].map(ci).join('|')})$"))`);
    lines.push(`(allow file-write* (regex #"^${rx(r)}/(.*/)?node_modules/"))`);
  }
  for (const d of prot.dirs) lines.push(`(deny file-write* (subpath ${q(d)}))`);
  for (const f of prot.files) lines.push(`(deny file-write* (literal ${q(f)}))`);
  for (const re of agentPathRegexes(r)) lines.push(`(deny file-write* (regex #"${re.replace(/"/g, '\\"')}"))`);
  // what a later install or tool reads as instructions: package-manager configuration and plugins,
  // compiled Python, and git's own data, at any depth (a snapshot's tree has its own .git file)
  lines.push(`(deny file-write* (regex #"^${rx(r)}/(.*/)?(\\.npmrc|\\.yarnrc|\\.yarnrc\\.yml|\\.pnpmfile\\.[cm]?js|pnpm-workspace\\.yaml|bunfig\\.toml|\\.yarn/(plugins|releases|patches|sdks)|__pycache__|\\.git)(/|$)"))`);
  // the same for Go, Rust and Python (uv): workspace files, Cargo's configuration and toolchain files, uv and pip settings
  lines.push(`(deny file-write* (regex #"^${rx(r)}/(.*/)?(${['go.work', 'go.work.sum', '.cargo/config', '.cargo/config.toml', 'rust-toolchain', 'rust-toolchain.toml', 'uv.toml', 'pip.conf', 'pip.ini', '.python-version'].map(ci).join('|')})$"))`);
  // dependency folders hold other people's packages as published (some ship a .github or a CLAUDE.md);
  // installs must be able to write them, and nothing trusted ever uses a folder untrusted code could write (activate.mjs)
  if (opts.install) lines.push(`(allow file-write* (regex #"^${rx(r)}/(.*/)?(node_modules|site-packages|\\.venv|vendor)/"))`);
  for (const d of prot.dirs) lines.push(`(deny file-write* (subpath ${q(d)}))`); // never reopened by that
  for (const o of prot.open) lines.push(`(allow file-write* (subpath ${q(o)}))`);
  return lines.join('\n');
}

function bwrapArgs(root, net, opts) {
  const home = real(os.homedir());
  const r = real(root);
  const prot = protectedInProject(r, opts);
  const a = ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp'];
  // people's files closed as a whole, then the step's own folders opened again
  for (const p of ['/home', '/root', '/media', '/mnt', '/run/media', '/var/tmp']) if (fs.existsSync(p)) a.push('--tmpfs', p);
  for (const p of readableRoots(r, opts.zone)) if (fs.existsSync(p)) a.push('--ro-bind', p, p);
  for (const h of appHomes()) { const ah = real(h); if (fs.existsSync(ah)) a.push('--ro-bind', ah, ah); } // even when the apps folder is under /tmp
  a.push('--bind', r, r);
  a.push('--bind', opts.zone, opts.zone);
  for (const s of SECRET_PATHS) {
    const p = path.join(home, s);
    if (!fs.existsSync(p)) continue;
    if (fs.statSync(p).isDirectory()) a.push('--tmpfs', p);
    else a.push('--ro-bind', '/dev/null', p);
  }
  for (const p of [...prot.dirs, ...prot.files]) if (fs.existsSync(p)) a.push('--ro-bind', p, p);
  for (const o of prot.open) { fs.mkdirSync(o, { recursive: true }); a.push('--bind', o, o); }
  if (!net) a.push('--unshare-net'); // Linux: a download step keeps the network (no per-port filter there)
  // no view of the machine's other processes (/proc/<pid>/root, /proc/<pid>/environ), its IPC or the
  // session's sockets (D-Bus: systemd-run, the keyring)
  a.push('--unshare-pid', '--unshare-ipc', '--unshare-uts', '--new-session', '--die-with-parent');
  for (const p of ['/run/user', '/run/dbus', '/var/run/dbus']) if (fs.existsSync(p)) a.push('--tmpfs', p);
  return a;
}

// What a check, build or install is given of the environment: ordinary settings and toolchain
// locations only (default deny); anything named like a secret is dropped even if listed.
const ENV_KEEP = /^(PATH|LANG|LANGUAGE|LC_[A-Z]+|TERM|COLORTERM|NO_COLOR|FORCE_COLOR|TZ|USER|LOGNAME|SHELL|CI|CHROME|PUPPETEER_EXECUTABLE_PATH|NODE_ENV|NODE_OPTIONS|JAVA_HOME|GOROOT|GOFLAGS|RUSTUP_HOME|RUSTUP_TOOLCHAIN|VIRTUAL_ENV|PYTHONPATH|PYTHONHOME|SDKROOT|DEVELOPER_DIR|ANDROID_HOME|ANDROID_SDK_ROOT)$/;
const ENV_NEVER = /^(MODJOLT|APEX)_(OPERATOR_SIMULATION|HOME|INVOKE|RELEASE_URL|RELEASE_REPO|UNTRUSTED_HOME|PUBLIC_PREFIX|SEARCH_URL)$/;

/** Environment for builds and checks: a short allow-list, secrets removed. Applied to every check, sandboxed or not. */
export function safeEnv(extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (ENV_KEEP.test(k) && !ENV_NEVER.test(k) && !SECRET_ENV.test(k)) env[k] = v;
  // every variable given to builds and checks under both names: MODJOLT_BUILD, MODJOLT_ROOT, … (documented)
  // and APEX_BUILD, APEX_ROOT, … (what mods made before the rename read; their checks keep working)
  const both = {};
  for (const [k, v] of Object.entries(extra)) { both[k] = v; if (k.startsWith('APEX_')) both[`MODJOLT_${k.slice(5)}`] = v; }
  return { ...env, ...both };
}

// A check gone wrong must not be able to take the machine down with it: cap
// how many files one process may hold open (a leak then fails that process,
// not every other program on the computer).
const LIMITS = 'ulimit -n 4096 2>/dev/null; ';
export const limited = (shellCommand) => LIMITS + shellCommand;
/** The run where no sandbox exists: never for a project someone else's code ran in (fail closed). */
export function unsandboxed(root, shellCommand) {
  if (taintedProject(root)) throw new ApexError("Not run: someone else's code ran in this project, so its steps run only isolated, and this machine has no sandbox to isolate them.", 'use a Mac (macOS isolates every step), or start from a fresh copy of the app: modjolt get', 2);
  return ['/bin/sh', '-c', limited(shellCommand)];
}

/** Returns the argv that runs `shellCommand` isolated, or null when no sandbox exists here. */
/** Profile and environment for the browser ModJolt starts for a check of this project (browser.mjs). */
function browserProfile(root) {
  const chrome = realBrowser();
  if (!chrome || sandboxKind() !== 'seatbelt') return null;
  const opts = { zone: zoneDir(root), browser: chrome };
  return { profile: seatbeltProfile(root, false, opts), tmp: path.join(opts.zone, 'tmp'), env: [`HOME=${path.join(opts.zone, 'home')}`, `TMPDIR=${path.join(opts.zone, 'tmp')}`, 'PATH=/usr/bin:/bin'] };
}

/** Returns the argv that runs `shellCommand` isolated, or null when no sandbox exists here. */
export function sandboxed(shellCommand, { root, net = false, build = false, install = false }) {
  const kind = sandboxKind();
  if (!kind) return null;
  const opts = { build, install, zone: zoneDir(root) };
  // caches and temporary files go to the zone, whatever the caller's environment says
  // git hooks are never installed from an isolated run (hook folders are not writable there): husky 9
  // skips on HUSKY=0; husky 7 and 8 skip when they find no repository, which GIT_DIR ensures for
  // installs (cloning a git dependency still works; git commands inside one would fail, visibly)
  const home = path.join(opts.zone, 'home');
  fs.mkdirSync(home, { recursive: true });
  // HOME is pointed into the zone so tools find no personal configuration (the sandbox, not this, keeps the real home closed)
  const env = ['/usr/bin/env', ...Object.entries(zoneEnv(root)).map(([k, v]) => `${k}=${v}`), `HOME=${home}`, 'HUSKY=0', 'npm_config_userconfig=/dev/null', ...(opts.install ? ['GIT_DIR=/nonexistent/modjolt-isolated-install'] : [])];
  // builds, checks and tests of a Go, Rust or Python (uv) app cannot fetch anything or a toolchain
  // (a snapshot made for the copy in use keeps the app in its tree/ folder)
  if (!install) env.push(...Object.entries(profileEnv(fs.existsSync(path.join(root, 'tree', '.git')) ? path.join(root, 'tree') : root)).map(([k, v]) => `${k}=${v}`));
  if (rustSysroot()) env.push(`PATH=${path.join(rustSysroot(), 'bin')}:${process.env.PATH || '/usr/bin:/bin'}`, 'RUSTUP_AUTO_INSTALL=0');
  // checks and builds that drive a browser get "$CHROME": a stand-in that asks ModJolt to start the real one
  if (kind === 'seatbelt' && !install) {
    const b = browserBroker(real(root), browserProfile);
    if (b) { opts.brokerSocket = b.socket; env.push(`CHROME=${writeShim(opts.zone)}`, `MODJOLT_BROWSER_SOCKET=${b.socket}`, `PUPPETEER_EXECUTABLE_PATH=${path.join(opts.zone, 'bin', 'chrome')}`); }
  }
  shellCommand = limited(shellCommand);
  if (kind === 'seatbelt') return ['/usr/bin/sandbox-exec', '-p', seatbeltProfile(root, net, opts), ...env, '/bin/sh', '-c', shellCommand];
  return ['bwrap', ...bwrapArgs(root, net, opts), ...env, '/bin/sh', '-c', shellCommand];
}
