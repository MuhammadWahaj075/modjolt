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
import { browserBroker, realBrowser, writeShim, browserLifetimeS, sweepBrokerDirs } from './browser.mjs';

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
/** Artifacts ModJolt fetched and verified for isolated installs (prefetch.mjs): no isolated step writes here. */
export const prefetchHome = () => path.join(stateHome(), 'prefetch');
// verdicts of ModJolt's Linux VM on a Mac (src/vm.mjs), each bound to the hash of exactly what it verified
export const vmVerdictFile = () => path.join(stateHome(), 'vm-verdicts.json');
/**
 * Where the copies the user runs are made: outside the project, so nothing in or above the project
 * folder (a node_modules there, say) is found by the app, its install or its build.
 */
export const activeHome = (root) => path.join(stateHome(), 'active', projectId(root));
/**
 * Where a config overlay keeps what it replaced in the user's own folders (src/overlay.mjs): in ModJolt's
 * state, which no isolated step can read, so the user's previous files are not handed to any check.
 */
export const overlayHome = (root) => path.join(stateHome(), 'overlay', projectId(root));
/** A project whose mods are installed as files into the user's own folders (modjolt config overlay). */
export const overlayProject = (root) => { try { return !!JSON.parse(fs.readFileSync(path.join(projectOf(root), '.apex', 'apex.json'), 'utf8')).overlay; } catch { return false; } };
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
let status = null;
export function sandboxKind() {
  if (probed !== undefined) return probed;
  if (process.env.APEX_TEST_NO_SANDBOX === '1') { status = { kind: null, reason: 'switched off for this test run' }; return (probed = null); }
  // (tests: what Ubuntu 23.10 and later refuse by default, as the Linux probe words it, on any machine)
  if (process.env.APEX_TEST_NO_SANDBOX === 'apparmor') {
    const sysctl = { 'kernel.apparmor_restrict_unprivileged_userns': '1' };
    status = { kind: null, sysctl, bwrap: { path: '/usr/bin/bwrap', setuid: false, version: '0.9.0' }, reason: bwrapFailureReason({ bwrap: { path: '/usr/bin/bwrap', setuid: false }, sysctl, stderr: 'bwrap: setting up uid map: Permission denied' }) };
    return (probed = null);
  }
  if (process.platform === 'darwin') {
    const ok = run('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)', '/usr/bin/true']).code === 0;
    probed = ok ? 'seatbelt' : null;
    status = { kind: probed, reason: ok ? null : 'sandbox-exec could not start a sandbox' };
  } else if (process.platform === 'linux') {
    status = linuxProbe();
    probed = status.kind;
  } else {
    probed = null;
    status = { kind: null, reason: process.platform === 'win32' ? 'Windows has no sandbox ModJolt can use; use WSL2 (see docs/PLATFORMS.md)' : `no sandbox ModJolt can use on ${process.platform}` };
  }
  return probed;
}
/** What the probe found: { kind, reason (why there is no sandbox), bwrap, version, caps, wsl, sysctl, browser }. */
export function sandboxStatus() { sandboxKind(); return status; }
/** " (why)" for messages that say this machine has no sandbox. */
export const noSandboxWhy = () => { const s = sandboxStatus(); return s && s.reason ? ` (${s.reason})` : ''; };

// ---- Linux: bubblewrap, probed with the flags every step uses and a canary inside ------------------
const SYSCTLS = { 'kernel.apparmor_restrict_unprivileged_userns': '/proc/sys/kernel/apparmor_restrict_unprivileged_userns', 'kernel.unprivileged_userns_clone': '/proc/sys/kernel/unprivileged_userns_clone', 'user.max_user_namespaces': '/proc/sys/user/max_user_namespaces' };
const readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
function readSysctls() {
  const out = {};
  for (const [k, f] of Object.entries(SYSCTLS)) { const t = readText(f); if (t !== null) out[k] = t.trim(); }
  return out;
}

/**
 * WSL (Windows Subsystem for Linux): any file that starts with "MZ" is run by Windows, outside every Linux
 * sandbox, through the WSLInterop binfmt entry. Detected from the entry, WSL_DISTRO_NAME, or "microsoft"
 * in /proc/version (inputs injectable for tests).
 */
export function detectWsl({ procVersion = readText('/proc/version'), env = process.env, binfmt = ['WSLInterop', 'WSLInterop-late'].filter((n) => fs.existsSync(`/proc/sys/fs/binfmt_misc/${n}`)), runWsl = fs.existsSync('/run/WSL') } = {}) {
  const why = [];
  if (binfmt.length) why.push(`binfmt ${binfmt.join(', ')}`);
  if (env.WSL_DISTRO_NAME) why.push('WSL_DISTRO_NAME');
  if (/microsoft/i.test(procVersion || '')) why.push('/proc/version');
  if (runWsl) why.push('/run/WSL');
  return { wsl: why.length > 0, why, interop: binfmt.length > 0 };
}

/** /proc/self/mountinfo as [{ point, fstype, source }] (octal escapes such as \040 decoded). */
export function parseMountinfo(text) {
  const un = (s) => s.replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
  const out = [];
  for (const line of (text || '').split('\n')) {
    const f = line.split(' ');
    const sep = f.indexOf('-');
    if (f.length < 7 || sep < 6) continue;
    out.push({ point: un(f[4]), fstype: f[sep + 1], source: un(f[sep + 2] || '') });
  }
  return out;
}
// file systems that hold people's own files rather than the system: shared folders of a host or of
// Windows (9p, drvfs, virtiofs), network shares, FUSE mounts, removable drives
const USER_FS = /^(9p|drvfs|virtiofs|fuse|fuse\..+|fuseblk|nfs|nfs4|cifs|smb3|smbfs|ceph|glusterfs|davfs|vboxsf|vmhgfs|prl_fs|exfat|vfat|msdos|ntfs|ntfs3|hfsplus|apfs|iso9660|udf)$/;
const SYSTEM_MOUNT = (p) => p === '/' || /^\/(proc|sys|dev|boot|efi|nix\/store)(\/|$)/.test(p);
/** Mount points of user data (see USER_FS), outside the system's own places. */
export const userDataMounts = (mounts) => [...new Set(mounts.filter((m) => USER_FS.test(m.fstype) && !SYSTEM_MOUNT(m.point)).map((m) => m.point))];

// Where people's own files live on Linux: closed to reads as a whole, and read-only (a write there fails as on
// macOS instead of landing in a throwaway folder). All of /run: the session's and the system's sockets (D-Bus,
// the container engine, systemd-resolved's name lookups, ssh, Wayland), /run/user and, on WSL, /run/WSL.
const LINUX_PRIVATE = ['/home', '/root', '/media', '/mnt', '/run', '/var/run', '/var/tmp', '/var/mail', '/var/spool/mail'];
// kept from /run: NixOS's system profile (its programs live there), and for a step with network the file name
// lookups read when /etc/resolv.conf points into /run
const RUN_KEEP = ['/run/current-system', '/run/booted-system', '/run/opengl-driver'];

/** The live system the bubblewrap arguments are made for (injectable for tests). */
export function linuxSystem() {
  let resolv = null;
  try { if (fs.lstatSync('/etc/resolv.conf').isSymbolicLink()) resolv = fs.realpathSync('/etc/resolv.conf'); } catch { /* none */ }
  let accountHome = null;
  try { accountHome = os.userInfo().homedir; } catch { /* no account entry */ }
  return { mounts: parseMountinfo(readText('/proc/self/mountinfo')), wsl: detectWsl(), resolv, accountHome, realpath: real, exists: (p) => fs.existsSync(p), isLink: (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } }, disableUserns: bwrapInfo().disableUserns };
}

let bwrapCache;
/** bubblewrap on this machine: { path, setuid, version, disableUserns } or null. */
export function bwrapInfo() {
  if (bwrapCache !== undefined) return bwrapCache;
  bwrapCache = null;
  const w = run('/bin/sh', ['-c', 'command -v bwrap']);
  const p = w.code === 0 ? w.out.trim() : '';
  if (!p || !path.isAbsolute(p)) return bwrapCache;
  let st;
  try { st = fs.statSync(p); } catch { return bwrapCache; }
  const help = run(p, ['--help']);
  bwrapCache = { path: real(p), setuid: (st.mode & 0o4000) !== 0, version: (run(p, ['--version']).out || '').trim().replace(/^bubblewrap\s*/, ''), disableUserns: /--disable-userns/.test(`${help.out}${help.err || ''}`) };
  return bwrapCache;
}

/** Why bubblewrap cannot isolate here, in words, from what the probe saw (pure: tested with fixtures). */
export function bwrapFailureReason({ bwrap, sysctl = {}, stderr = '', canary = null, wsl = null }) {
  if (!bwrap) return 'bubblewrap is not installed (Debian, Ubuntu: sudo apt install bubblewrap; Fedora: sudo dnf install bubblewrap; Arch: sudo pacman -S bubblewrap)';
  if (bwrap.setuid) return `${bwrap.path} is installed setuid root; ModJolt uses bubblewrap only through unprivileged user namespaces, which this installation does not use`;
  if (canary) {
    if (canary === 'interop') return 'Windows interop is on in this WSL distribution: a Windows program started inside the sandbox would run on Windows, outside it. Turn it off for this distribution ([interop] enabled=false in /etc/wsl.conf, then wsl --shutdown)';
    return `bubblewrap started, but a check of its isolation failed (${canary}); nothing of someone else's code runs here`;
  }
  const s = String(stderr).trim().split('\n').filter(Boolean).at(-1) || '';
  if (sysctl['user.max_user_namespaces'] === '0') return 'user namespaces are switched off (user.max_user_namespaces = 0), and bubblewrap needs them';
  if (sysctl['kernel.unprivileged_userns_clone'] === '0') return 'unprivileged user namespaces are switched off (kernel.unprivileged_userns_clone = 0), and bubblewrap needs them';
  if (sysctl['kernel.apparmor_restrict_unprivileged_userns'] === '1') return `AppArmor restricts unprivileged user namespaces (kernel.apparmor_restrict_unprivileged_userns = 1, the default on Ubuntu 23.10 and later), so bubblewrap cannot isolate (${s || 'refused'}). Allow it for bubblewrap alone with an AppArmor profile (see docs/PLATFORMS.md)`;
  if (/No permissions to creat|Operation not permitted|Permission denied/i.test(s)) return `creating the namespaces of a sandbox is not permitted here (inside a container, or a security policy): ${s}`;
  return `bubblewrap could not start a sandbox${s ? `: ${s}` : ''}${wsl && wsl.wsl ? ' (WSL)' : ''}`;
}

/**
 * What runs inside the probe's sandbox: a sentinel beside the app must stay unseen, the app writable, the session's
 * and system's sockets absent, no network interface but loopback, and on WSL a Windows program ("MZ") must not start.
 */
export function canaryScript({ sentinel, outside, app, mz, wsl, node = process.execPath }) {
  const js = (code) => `"${node}" -e '${code}'`;
  return [
    `if cat "${sentinel}" >/dev/null 2>&1 || [ -e "${sentinel}" ]; then echo "CANARY_FAIL a file in ModJolt's own state (closed like the home folder) was visible"; fi`,
    // (whether it reached the disk is checked outside: inside, the folders above the app may be the step's own
    // throwaway /tmp)
    `echo x > "${outside}" 2>/dev/null`,
    `(echo x > "${app}/w") 2>/dev/null || echo 'CANARY_FAIL the app folder is not writable'`,
    'for p in /run/dbus/system_bus_socket /run/user /run/systemd/resolve/io.systemd.Resolve /tmp/.X11-unix /run/WSL; do [ -e "$p" ] && echo "CANARY_FAIL $p is visible"; done',
    js('const n=Object.keys(require("os").networkInterfaces()).filter(x=>x!=="lo");if(n.length)console.log("CANARY_FAIL network interfaces "+n.join(","))'),
    // the kernel must refuse to start it (no handler): if anything starts it, it could be Windows, outside the sandbox
    ...(wsl ? [js(`const r=require("child_process").spawnSync(${JSON.stringify(mz)},{timeout:10000});if(!r.error||!["ENOEXEC","EACCES"].includes(r.error.code))console.log("CANARY_FAIL interop")`)] : []),
    'echo CANARY_DONE',
  ].join('\n');
}
/** The first failure the canary printed, or null. */
export const canaryVerdict = (out) => ((out || '').match(/CANARY_FAIL (.*)/) || [])[1] || null;

function linuxProbe() {
  const sysctl = readSysctls();
  const wsl = detectWsl();
  const bwrap = bwrapInfo();
  const base = { kind: null, bwrap, sysctl, wsl };
  if (!bwrap || bwrap.setuid) return { ...base, reason: bwrapFailureReason({ bwrap, sysctl }) };
  // a canary project and zone in ModJolt's own state (closed to every isolated step, like the home folder),
  // a sentinel beside them that must stay unreadable, and a place outside them that must stay unwritten
  let dir;
  try { fs.mkdirSync(stateHome(), { recursive: true, mode: 0o700 }); dir = real(fs.mkdtempSync(path.join(stateHome(), 'probe-'))); } catch (e) { return { ...base, reason: `the probe could not prepare its folder: ${e.message}` }; }
  try {
    const app = path.join(dir, 'app'); const zone = path.join(dir, 'zone');
    for (const d of [app, path.join(zone, 'home'), path.join(zone, 'tmp')]) fs.mkdirSync(d, { recursive: true });
    const sentinel = path.join(dir, 'sentinel');
    fs.writeFileSync(sentinel, 'MODJOLT-PROBE-SENTINEL');
    const outside = path.join(dir, 'outside');
    const mz = path.join(app, 'stub.exe');
    fs.writeFileSync(mz, Buffer.concat([Buffer.from('MZ'), Buffer.alloc(62)]), { mode: 0o755 });
    const script = canaryScript({ sentinel, outside, app, mz, wsl: wsl.wsl });
    const args = bwrapArgs(app, false, { zone }, { ...linuxSystem(), wsl });
    const r = run(bwrap.path, [...args, '/usr/bin/env', '-i', 'PATH=/usr/bin:/bin', `HOME=${path.join(zone, 'home')}`, '/bin/sh', '-c', script], { timeout: 60000 });
    const out = r.out || '';
    const fail = canaryVerdict(out);
    if (r.code !== 0 || !/CANARY_DONE/.test(out)) return { ...base, reason: bwrapFailureReason({ bwrap, sysctl, stderr: r.err || out, wsl }) };
    if (fail || fs.existsSync(outside)) return { ...base, reason: bwrapFailureReason({ bwrap, sysctl, canary: fail === 'interop' ? 'interop' : (fail || 'a write outside the app reached the disk'), wsl }) };
    // where checks may drive a browser, they run inside a network namespace made around them and the browser
    // (OUTER_ARGS): the same canary there, or checks get no browser (they still run, as above)
    if (!linuxBrowser()) return { ...base, kind: 'bwrap', reason: null, nest: false, nestWhy: 'no browser' };
    const nargs = bwrapArgs(app, false, { zone, sharedNet: true }, { ...linuxSystem(), wsl });
    const n = run(bwrap.path, [...OUTER_ARGS, bwrap.path, ...nargs, '/usr/bin/env', '-i', 'PATH=/usr/bin:/bin', `HOME=${path.join(zone, 'home')}`, '/bin/sh', '-c', script], { timeout: 60000 });
    const nfail = canaryVerdict(n.out || '');
    const nestWhy = n.code !== 0 || !/CANARY_DONE/.test(n.out || '') ? `bubblewrap inside a network namespace of its own could not start: ${((n.err || '').trim().split('\n').pop() || `exit ${n.code}`).slice(0, 300)}`
      : nfail || fs.existsSync(outside) ? `its canary failed (${nfail || 'a write outside the app reached the disk'})` : null;
    return { ...base, kind: 'bwrap', reason: null, nest: !nestWhy, nestWhy };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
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
let ownCargo;
const cargoIsOwn = () => {
  if (ownCargo !== undefined) return ownCargo;
  const w = run('/bin/sh', ['-c', 'command -v cargo']);
  ownCargo = w.code === 0 && !!rustSysroot() && real(w.out.trim()) === real(path.join(rustSysroot(), 'bin', 'cargo'));
  return ownCargo;
};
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
  // ModJolt's own code too (run from a clone at ~/modjolt, checks need its "$CHROME" stand-in), never the home folder
  // itself or above it (filtered below)
  const own = new Set([real(root), projectOf(root), real(zone), real(TOOL_ROOT)]);
  return [...new Set(out)].filter((p) => p !== '/' && !(home === p || home.startsWith(p + path.sep)) && (own.has(p) || !broad(p)));
}
const ancestors = (p) => { const out = []; let d = path.dirname(p); while (d !== path.dirname(d)) { out.push(d); d = path.dirname(d); } return out; };
/**
 * The commands on PATH that are links into a toolchain opened above, where the link itself lies in a closed folder
 * (npm install -g --prefix ~/.local puts ~/.local/bin/yarn → ../lib/node_modules/yarn/bin/yarn.js): [{ link, to }].
 * The link alone is made readable (macOS) or made again (Linux), never its folder.
 */
export function toolLinks(root, zone) {
  const open = readableRoots(root, zone);
  const out = [];
  for (const d of (process.env.PATH || '').split(':')) {
    if (!d || !path.isAbsolute(d)) continue;
    for (const t of TOOLS) {
      const b = path.join(d, t);
      let to;
      try { if (!fs.lstatSync(b).isSymbolicLink()) continue; to = fs.readlinkSync(b); } catch { continue; }
      const target = real(b);
      if (open.some((o) => target.startsWith(`${o}/`)) && !open.some((o) => b.startsWith(`${o}/`)) && !out.some((x) => x.link === b)) out.push({ link: b, to });
    }
  }
  return out;
}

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
  // (and single files a caller names: the program of an imported version command, src/overlay.mjs)
  const links = [...toolLinks(r, opts.zone).map((x) => x.link), ...(opts.readFiles || [])];
  if (links.length) lines.push(`(allow file-read* ${links.map((p) => `(literal ${q(p)})`).join(' ')})`);
  // artifacts ModJolt fetched and verified for an install's scripts step (prefetch.mjs): readable, never writable (below)
  const ro = (opts.readDirs || []).map(real);
  if (ro.length) lines.push(`(allow file-read* ${ro.map((p) => `(subpath ${q(p)})`).join(' ')})`);
  const above = [...new Set([...open, ...links, ...ro].flatMap(ancestors))];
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
  // the screen: WindowServer and Core Animation's render server hand out what is on the display (CGDisplayCreateImage)
  // to any process the app that started ModJolt is allowed to record the screen for (a terminal or an agent's app
  // often is). Closed to every step; the browser keeps WindowServer alone (Chrome crashes without it, headless too)
  lines.push(`(deny mach-lookup (global-name "com.apple.CARenderServer") (global-name "com.apple.replayd")${opts.browser ? '' : ' (global-name-regex #"^com\\.apple\\.windowserver")'})`);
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
  // (the last rule that matches decides: the guards below come after every folder they apply in)
  const guards = (base) => {
    const g = [];
    // the app's dependency files (what the next install fetches) are written by install steps only: a check, a
    // build or anything they leave running cannot change them after ModJolt screened them (in any capitals;
    // dependency folders keep their packages' own files, and the denials below still apply there)
    if (!opts.install) {
      g.push(`(deny file-write* (regex #"^${rx(base)}/(.*/)?(${DEP_FILES.map(ci).join('|')})$"))`);
      g.push(`(allow file-write* (regex #"^${rx(base)}/(.*/)?node_modules/"))`);
      // a build: a package.json (that name exactly) inside a build-output folder (buildOutputs)
      if (opts.build) for (const o of opts.outputs || []) if (o === base || o.startsWith(`${base}/`) || base.startsWith(`${o}/`)) g.push(`(allow file-write* (regex #"^${rx(o)}/(.*/)?package\\.json$"))`);
    }
    for (const re of agentPathRegexes(base)) g.push(`(deny file-write* (regex #"${re.replace(/"/g, '\\"')}"))`);
    // (each rule here is scoped to `base`: guards(o) for a folder opened again inside .apex must not take back,
    // for the whole project, the dependency folders guards(r) opened to installs)
    // what a later install or tool reads as instructions: package-manager configuration and plugins,
    // compiled Python, and git's own data, at any depth (a snapshot's tree has its own .git file)
    g.push(`(deny file-write* (regex #"^${rx(base)}/(.*/)?(\\.npmrc|\\.yarnrc|\\.yarnrc\\.yml|\\.pnpmfile\\.[cm]?js|pnpm-workspace\\.yaml|bunfig\\.toml|\\.yarn/(plugins|releases|patches|sdks)|__pycache__|\\.git)(/|$)"))`);
    // the same for Go, Rust and Python (uv): workspace files, Cargo's configuration and toolchain files, uv and pip settings
    g.push(`(deny file-write* (regex #"^${rx(base)}/(.*/)?(${['go.work', 'go.work.sum', '.cargo/config', '.cargo/config.toml', 'rust-toolchain', 'rust-toolchain.toml', 'uv.toml', 'pip.conf', 'pip.ini', '.python-version'].map(ci).join('|')})$"))`);
    // dependency folders hold other people's packages as published (some ship a .github or a CLAUDE.md);
    // installs must be able to write them, and nothing trusted ever uses a folder untrusted code could write (activate.mjs)
    if (opts.install) g.push(`(allow file-write* (regex #"^${rx(base)}/(.*/)?(node_modules|site-packages|\\.venv|vendor)/"))`);
    return g;
  };
  lines.push(...guards(r));
  for (const d of prot.dirs) lines.push(`(deny file-write* (subpath ${q(d)}))`);
  for (const f of prot.files) lines.push(`(deny file-write* (literal ${q(f)}))`);
  // the folders inside .apex a step may write (.apex/build for builds, .apex/venv for installs), with the same
  // guards inside them as everywhere else (agent instructions, package-manager configuration, git data, dependency
  // files; as on Linux, where the same rules are checked there)
  for (const o of prot.open) lines.push(`(allow file-write* (subpath ${q(o)}))`, ...guards(o));
  if (ro.length) lines.push(`(deny file-write* ${ro.map((p) => `(subpath ${q(p)})`).join(' ')})`);
  return lines.join('\n');
}

// ---- what isolated steps may not write in the project, at any depth (the seatbelt regexes above, as rules
// on a path's components; bubblewrap has no patterns, so on Linux existing ones are mounted read-only and new
// ones are found after the step and moved aside, see bwrap-run.mjs)
const DEP_FILES = ['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb', 'go.mod', 'go.sum', 'Cargo.toml', 'Cargo.lock', 'pyproject.toml', 'uv.lock'];
const PM_NAMES = ['.npmrc', '.yarnrc', '.yarnrc.yml', '.pnpmfile.js', '.pnpmfile.cjs', '.pnpmfile.mjs', 'pnpm-workspace.yaml', 'bunfig.toml', '.yarn/plugins', '.yarn/releases', '.yarn/patches', '.yarn/sdks', '__pycache__', '.git',
  'go.work', 'go.work.sum', '.cargo/config', '.cargo/config.toml', 'rust-toolchain', 'rust-toolchain.toml', 'uv.toml', 'pip.conf', 'pip.ini', '.python-version'];
const DEP_DIRS = ['node_modules', 'site-packages', '.venv', 'vendor'];
const PROTECTED_SEQS = [...AGENT_DIRS, ...AGENT_FILES, ...PM_NAMES].map((s) => s.toLowerCase().split('/'));
const DEP_LC = DEP_FILES.map((s) => s.toLowerCase());
/** The index of `out` in a Rust build script's output folder (target/…/build/<crate>/out) within `segs`, or -1. */
export function buildOutIndex(segs) {
  for (let i = 3; i < segs.length; i++) if (segs[i] === 'out' && segs[i - 2] === 'build' && segs.slice(0, i - 2).includes('target')) return i;
  return -1;
}
/** Whether an isolated step may not write this path of the project (path components relative to it). */
export function protectedRel(segs, { install = false, build = false, outRels = [] } = {}) {
  const lc = segs.map((s) => s.toLowerCase());
  const parents = segs.slice(0, -1);
  // installs write the packages they unpack as published (some ship a .github or a CLAUDE.md)
  if (install && parents.some((s) => DEP_DIRS.includes(s))) return false;
  // Linux only: a .github folder inside a Rust build script's output folder (target/…/build/<crate>/out/…/.github),
  // where crates copy the C sources they compile as published (jemalloc's has .github/workflows, for fd). Only its
  // CI folder (.github/workflows) is exempt there; everything else in that folder, inside .github too, stays
  // protected (agent instructions, Copilot's among them, .git, package-manager configuration, dependency files). macOS refuses these as
  // well (no app verified there reaches them). Build output never enters an exported mod (share.mjs, validate).
  const out = process.platform === 'darwin' ? -1 : buildOutIndex(parents);
  const at = (seq) => lc.length - seq.length;
  const ends = (seq) => seq.length <= lc.length && seq.every((x, i) => lc[at(seq) + i] === x);
  const exempt = (seq) => out >= 0 && seq.join('/') === '.github/workflows' && at(seq) > out && segs[at(seq)] === '.github';
  if (PROTECTED_SEQS.some((seq) => ends(seq) && !exempt(seq))) return true;
  // a build may write a package.json (only that name, exactly) inside a build-output folder (buildOutputs: git
  // ignores it, it holds no tracked file, no workspace can be there): Next.js, Nitro and others write one
  // into what they build. The same rule as macOS's seatbelt pattern.
  if (build && !install && segs.at(-1) === 'package.json' && outRels.some((o) => o.length < segs.length && o.every((x, i) => segs[i] === x))) return false;
  // the dependency files ModJolt screened: only install steps write them (dependency folders aside)
  return !install && DEP_LC.includes(lc.at(-1)) && !parents.includes('node_modules');
}
/**
 * Every protected path in the project, with what it is now (type, inode, size, change time: a change time
 * cannot be set back). Not followed: links, and the inside of a protected folder (it is protected whole).
 * .git and .apex are mounted read-only as a whole; .apex's folders a step may write are looked through.
 */
export function protectedScan(root, opts = {}) {
  const r = real(root);
  const found = new Map();
  const fp = (st) => `${st.isDirectory() ? 'd' : st.isSymbolicLink() ? 'l' : 'f'}:${st.ino}:${st.size}:${st.ctimeMs}`;
  const open = protectedInProject(r, opts).open.map((o) => path.relative(r, o));
  const ropts = { ...opts, outRels: outputRels(r, opts) };
  const walk = (rel) => {
    let ents;
    try { ents = fs.readdirSync(path.join(r, rel), { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const child = rel ? `${rel}/${e.name}` : e.name;
      if (!rel && (e.name === '.git' || e.name === '.apex')) continue;
      if (protectedRel(child.split('/'), ropts)) {
        try { found.set(child, fp(fs.lstatSync(path.join(r, child)))); } catch { /* gone */ }
        continue;
      }
      if (e.isDirectory()) walk(child);
    }
  };
  walk('');
  // .apex/build, .apex/venv: the same rules inside (a build writing an AGENTS.md there is refused, as on macOS)
  for (const o of open) if (fs.existsSync(path.join(r, o))) walk(o);
  return found;
}
/** opts.outputs (absolute folders) as path components relative to the project, for protectedRel. */
const outputRels = (r, opts) => (opts.build && !opts.install ? (opts.outputs || []).map((o) => path.relative(r, o)).filter((x) => x && !x.startsWith('..') && !path.isAbsolute(x)).map((x) => x.split(path.sep)) : []);

// ---- build output: where a build may write a package.json ---------------------------------------------------
// Frameworks write a package.json into what they build: Next.js (.next/package.json, .next/standalone/package.json),
// Nuxt and every Nitro app (.output/server/package.json), SvelteKit and Remix adapters, Angular SSR (dist/<app>/server),
// Vercel's and Netlify's build output. A package.json there changes nothing a package manager installs (it reads
// only the app's own manifests and those of its workspaces, never a folder git ignores that is no workspace), and
// the build output itself is code that runs with the user's rights once they start the app; so only that one name
// is allowed, only there. Agent instructions, git data, package-manager configuration, lock files and hooks stay
// protected inside these folders as everywhere else.
export const OUTPUT_NAMES = ['.next', '.nuxt', '.output', '.svelte-kit', '.vercel', '.netlify', '.vinxi', '.react-router', '.astro', '.docusaurus', '.angular', '.turbo', 'build', 'dist', 'out', 'storybook-static'];
// one segment of a workspace glob, as a regular expression (generous: "*" also matches names starting with a dot)
const globSeg = (g) => new RegExp(`^${g.replace(/[.+^$()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.').replace(/\{([^}]*)\}/g, (_, x) => `(${x.split(',').join('|')})`)}$`);
/** Whether a workspace pattern could name `dirSegs` itself or a folder inside it (then it is no build output). */
export function workspaceCouldMatch(pattern, dirSegs) {
  if (typeof pattern !== 'string' || pattern.startsWith('!')) return false;
  const p = pattern.replace(/^\.\//, '').replace(/\/+$/, '').split('/').filter((x) => x && x !== '.');
  for (let i = 0; i < dirSegs.length; i++) {
    if (i >= p.length) return false; // the pattern names a folder above it: inside a workspace package, not one
    if (p[i] === '**' || p[i].includes('..')) return true;
    let re;
    try { re = globSeg(p[i]); } catch { return true; }
    if (!re.test(dirSegs[i])) return false;
  }
  return true;
}
/** The workspace patterns of an app: package.json workspaces (npm, Yarn, Bun), pnpm-workspace.yaml, lerna.json. */
export function workspacePatterns(app) {
  const out = [];
  const pkg = (() => { try { return JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')); } catch { return {}; } })();
  const ws = Array.isArray(pkg.workspaces) ? pkg.workspaces : pkg.workspaces?.packages;
  if (Array.isArray(ws)) out.push(...ws);
  try { const l = JSON.parse(fs.readFileSync(path.join(app, 'lerna.json'), 'utf8')); if (Array.isArray(l.packages)) out.push(...l.packages); } catch { /* none */ }
  try {
    let inPk = false;
    for (const line of fs.readFileSync(path.join(app, 'pnpm-workspace.yaml'), 'utf8').split('\n')) {
      if (/^packages\s*:/.test(line)) { inPk = true; continue; }
      if (inPk && /^\S/.test(line)) inPk = false;
      const m = inPk && line.match(/^\s*-\s*['"]?([^'"#]+?)['"]?\s*(#.*)?$/);
      if (m) out.push(m[1].trim());
    }
  } catch { /* none */ }
  return out.filter((x) => typeof x === 'string');
}
/**
 * The folders where a build of this app may write a package.json: { dirs: [absolute], refused: [{ dir, why }] }.
 * A candidate is one of OUTPUT_NAMES right inside the app or inside a folder holding a package.json git tracks (a
 * package of a monorepo), or a folder ModJolt declared ($MODJOLT_BUILD). Each must be: a folder (or not there yet),
 * never a link; git-ignored, with its package.json ignored too; holding no tracked file; outside node_modules; and
 * no workspace pattern of the app may name it or anything inside it (a package manager reads workspaces).
 */
export function buildOutputs(app, { declared = [] } = {}) {
  const a = real(app);
  const dirs = [];
  const refused = [];
  const plain = (p) => { try { return fs.lstatSync(p).isDirectory(); } catch (e) { return e.code === 'ENOENT'; } };
  for (const d of declared) if (d && plain(d)) dirs.push(path.resolve(d));
  const g = (args, input) => run('git', ['-C', a, '-c', 'core.quotepath=false', ...args], { input });
  if (g(['rev-parse', '--is-inside-work-tree']).code !== 0) return { dirs, refused };
  const pkgDirs = new Set(['']);
  for (const f of g(['ls-files', '-z', '--', 'package.json', '*/package.json']).out.split('\0').filter(Boolean)) {
    const d = path.posix.dirname(f);
    if (!d.split('/').includes('node_modules')) pkgDirs.add(d === '.' ? '' : d);
  }
  const ws = workspacePatterns(a);
  const cands = [];
  for (const d of pkgDirs) for (const n of OUTPUT_NAMES) cands.push(d ? `${d}/${n}` : n);
  // ignored: the folder as a folder, and a package.json right inside it (a "!" pattern could take it back)
  // (never past a link: git stops at a path beyond one; a candidate that is no plain folder is refused anyway)
  const probes = cands.filter((c) => plain(path.join(a, c)) && !c.split('/').some((x, i, all) => { try { return fs.lstatSync(path.join(a, ...all.slice(0, i + 1))).isSymbolicLink(); } catch { return false; } })).flatMap((c) => [`${c}/`, `${c}/package.json`]);
  const ign = new Set(g(['check-ignore', '--stdin', '-z'], probes.join('\0') + '\0').out.split('\0').filter(Boolean));
  const tracked = new Set(g(['ls-files', '-z', '--', ...cands]).out.split('\0').filter(Boolean).map((f) => cands.find((c) => f === c || f.startsWith(`${c}/`))));
  for (const c of cands) {
    const abs = path.join(a, c);
    if (!fs.existsSync(abs) && !ign.has(`${c}/`)) continue; // neither there nor ignored: no candidate (not worth a note)
    const why = !plain(abs) ? 'it is a link or a file, not a folder'
      : !(ign.has(`${c}/`) && ign.has(`${c}/package.json`)) ? 'git does not ignore it'
      : tracked.has(c) ? 'it holds files git tracks'
      : ws.some((w) => workspaceCouldMatch(w, c.split('/'))) ? `a workspace pattern of the app (${ws.find((w) => workspaceCouldMatch(w, c.split('/')))}) could name it`
      : null;
    if (why) { if (fs.existsSync(abs)) refused.push({ dir: abs, why }); } else dirs.push(abs);
  }
  return { dirs, refused };
}
/** The build-output folders for an isolated build of `root` (a project, or a snapshot with its app in tree/). */
export function buildOutputsFor(root) {
  const r = real(root);
  const snap = fs.existsSync(path.join(r, 'tree', '.git'));
  return buildOutputs(snap ? path.join(r, 'tree') : r, { declared: [snap ? path.join(r, 'build') : path.join(r, '.apex', 'build')] });
}

const under = (p, d) => p === d || p.startsWith(d.endsWith('/') ? d : `${d}/`);
/** What bubblewrap is given for a step (exported for tests; `sys` is the system it is made for). */
export function bwrapArgs(root, net, opts, sys = linuxSystem()) {
  const home = real(os.homedir());
  const r = real(root);
  const prot = protectedInProject(r, opts);
  const a = ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp'];
  // people's files closed as a whole: the places they live, and every mount of a file system that holds them
  // (a host's or Windows' shared folders, network shares, FUSE, removable drives) wherever it is mounted.
  // Each becomes an empty, read-only folder; the step's own folders are mounted again on top.
  const masks = [];
  const mask = (p) => { if (!masks.some((m) => under(p, m))) { for (let i = masks.length - 1; i >= 0; i--) if (under(masks[i], p)) masks.splice(i, 1); masks.push(p); } };
  // (a link is followed: /home is a link to /var/home on Fedora Silverblue; /var/run to /run almost everywhere)
  const realOf = sys.realpath || real;
  for (const p of LINUX_PRIVATE) if (sys.exists(p)) mask(sys.isLink(p) ? realOf(p) : p);
  // the home folder wherever it is (HOME, and the account's own when HOME points elsewhere)
  for (const h of [home, ...(sys.accountHome ? [sys.accountHome] : [])]) if (h && h !== '/' && sys.exists(h)) mask(realOf(h));
  for (const p of userDataMounts(sys.mounts)) if (sys.exists(p)) mask(p);
  // WSL: /run/WSL holds the socket that runs Windows programs (closed with /run); every Windows drive is masked above
  if (sys.wsl && sys.wsl.wsl && sys.exists('/run/WSL')) mask('/run/WSL');
  for (const m of masks) a.push('--tmpfs', m);
  const hidden = (p) => [...masks, '/tmp'].some((m) => under(p, m));
  // opened again (only where a mask hid them: elsewhere they are readable already)
  for (const p of readableRoots(r, opts.zone)) if (hidden(p) && sys.exists(p)) a.push('--ro-bind', p, p);
  for (const p of RUN_KEEP) if (sys.exists(p)) a.push('--ro-bind', p, p);
  // a command on PATH that is a link into a toolchain opened above, inside a closed folder: the link alone, made again
  for (const { link, to } of toolLinks(r, opts.zone)) if (hidden(link)) a.push('--symlink', to, link);
  for (const f of opts.readFiles || []) if (hidden(f) && sys.exists(f)) a.push('--ro-bind', f, f);
  if (net && sys.resolv && hidden(sys.resolv) && sys.exists(sys.resolv)) a.push('--ro-bind', sys.resolv, sys.resolv);
  a.push('--bind', r, r);
  a.push('--bind', opts.zone, opts.zone);
  // a check that may drive a browser: the folder of the socket it asks ModJolt for one on (its own, read-only)
  if (opts.brokerDir) a.push('--ro-bind', opts.brokerDir, opts.brokerDir);
  // known secret places, where something opened above contains them
  const bound = [r, real(opts.zone), ...readableRoots(r, opts.zone)];
  for (const s of SECRET_PATHS) {
    const p = path.join(home, s);
    if (!bound.some((b) => under(p, b) && p !== b) || !fs.existsSync(p)) continue;
    if (fs.statSync(p).isDirectory()) a.push('--tmpfs', p);
    else a.push('--ro-bind', '/dev/null', p);
  }
  // ModJolt's records: the approvals, if an apps folder is inside something opened above
  for (const h of appHomes()) { const f = path.join(real(h), '.approvals.json'); if (bound.some((b) => under(f, b)) && fs.existsSync(f)) a.push('--ro-bind', '/dev/null', f); }
  // protected paths that exist (.git, .apex, agent instructions, package-manager configuration and, for all
  // but installs, the dependency files, at any depth): read-only. New ones are moved aside afterwards (bwrap-run.mjs)
  // (never a link: bubblewrap would follow it and mount what it points to, perhaps a file outside the project;
  // a link that is replaced is found afterwards instead)
  const isPlain = (p) => { try { return !fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };
  const ro = new Set([...prot.dirs, ...prot.files].filter(isPlain));
  for (const rel of (opts.scan || protectedScan(r, opts)).keys()) if (isPlain(path.join(r, rel))) ro.add(path.join(r, rel));
  for (const p of ro) a.push('--ro-bind', p, p);
  // artifacts ModJolt fetched and verified for an install's scripts step (prefetch.mjs): read-only
  for (const d of opts.readDirs || []) a.push('--ro-bind', real(d), real(d));
  for (const o of prot.open) { fs.mkdirSync(o, { recursive: true }); a.push('--bind', o, o); }
  // masks become read-only only now: their mount points are made
  for (const m of masks) a.push('--remount-ro', m);
  // no network at all (loopback of its own), so no abstract sockets either; a download step keeps the network
  // (Linux has no per-port or per-host filter here: see SECURITY.md). A check that may drive a browser and the
  // browser share one such namespace, made around both (opts.sharedNet: see OUTER_ARGS)
  if (!net && !opts.sharedNet) a.push('--unshare-net');
  // no view of the machine's other processes (/proc/<pid>/root, /proc/<pid>/environ), its IPC, and no user
  // namespaces of its own (the most common way into kernel bugs) where bubblewrap can refuse them. The browser
  // ModJolt starts for a check alone may make them: Chromium's own sandbox is built from them (browser.mjs)
  a.push('--unshare-pid', '--unshare-ipc', '--unshare-uts', '--new-session', '--die-with-parent');
  if (opts.browser) a.push('--unshare-user');
  else if (sys.disableUserns) a.push('--unshare-user', '--disable-userns');
  return a;
}

// What a check, build or install is given of the environment: ordinary settings and toolchain
// locations only (default deny); anything named like a secret is dropped even if listed.
const ENV_KEEP = /^(PATH|LANG|LANGUAGE|LC_[A-Z]+|TERM|COLORTERM|NO_COLOR|FORCE_COLOR|TZ|USER|LOGNAME|SHELL|CI|CHROME|PUPPETEER_EXECUTABLE_PATH|NODE_ENV|NODE_OPTIONS|JAVA_HOME|GOROOT|GOFLAGS|RUSTUP_HOME|RUSTUP_TOOLCHAIN|VIRTUAL_ENV|PYTHONPATH|PYTHONHOME|SDKROOT|DEVELOPER_DIR|ANDROID_HOME|ANDROID_SDK_ROOT)$/;
const ENV_NEVER = /^(MODJOLT|APEX)_(OPERATOR_SIMULATION|HOME|INVOKE|RELEASE_URL|RELEASE_REPO|UNTRUSTED_HOME|PUBLIC_PREFIX|SEARCH_URL)$/;

/** Environment for builds and checks: a short allow-list, secrets removed. Applied to every check, sandboxed or not. */
export function safeEnv(extra = {}) {
  const env = {};
  // (never WSL_INTEROP or any other WSL variable: they lead to the socket that runs Windows programs)
  for (const [k, v] of Object.entries(process.env)) if (ENV_KEEP.test(k) && !ENV_NEVER.test(k) && !SECRET_ENV.test(k) && !/^WSL/.test(k)) env[k] = v;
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
  if (taintedProject(root)) throw new ApexError(`Not run: someone else's code ran in this project, so its steps run only isolated, and this machine has no sandbox to isolate them${noSandboxWhy()}.`, 'modjolt doctor (what is missing), or start from a fresh copy of the app: modjolt get', 2);
  // a config overlay's checks load the configuration the user's own desktop or tools run: never next to the
  // user's real files and session, only isolated (with its own home, runtime folder and no network)
  if (overlayProject(root)) throw new ApexError(`Not run: the checks of a config overlay run only isolated (they load configuration your own session runs, and must not see your real files or session), and this machine has no sandbox${noSandboxWhy()}.`, 'modjolt doctor   (on Linux: install bubblewrap, e.g. sudo pacman -S bubblewrap), then run this again', 2);
  return ['/bin/sh', '-c', limited(shellCommand)];
}

/** Returns the argv that runs `shellCommand` isolated, or null when no sandbox exists here. */
/**
 * macOS: why a check of this project gets no browser, or null. Chrome's own sandbox cannot start inside a seatbelt
 * profile (the kernel refuses a second sandbox_init with EPERM, even under "(allow default)"), so the browser ModJolt
 * starts on macOS runs with --no-sandbox under ModJolt's profile, which must keep WindowServer and LaunchServices open
 * for Chrome to start. Started outside any seatbelt profile instead (Chrome's own sandbox on), the browser process
 * itself has the user's rights, and the check drives it over the debugging protocol (file:// pages, downloads to any
 * folder: measured). Neither is a boundary for someone else's code, so a project where someone else's code is or
 * was (taintedProject, or a step ModJolt marks as such) gets no browser on macOS: it fails closed, with this reason.
 * MODJOLT_TEST_MAC_BROWSER=refuse forces the refusal (tests).
 */
export function macBrowserRefusal(root, { untrusted = false } = {}) {
  if (!(untrusted || taintedProject(root) || process.env.MODJOLT_TEST_MAC_BROWSER === 'refuse')) return null;
  return 'no browser for checks on macOS where someone else\'s code is or was in the project: Chrome\'s own sandbox cannot run inside ModJolt\'s sandbox on macOS, and ModJolt does not start a browser for untrusted code without it (see SECURITY.md, Browsers). Your own mods, in a project no one else\'s code ran in, keep the browser; on Linux, browser checks run with Chromium\'s own sandbox';
}

/** Profile and environment for the browser ModJolt starts for a check of this project (browser.mjs). */
export function browserProfile(root) {
  const chrome = realBrowser();
  // (asked again at each launch: a project someone else's code reached since the check started gets no browser)
  if (!chrome || sandboxKind() !== 'seatbelt' || macBrowserRefusal(root)) return null;
  const opts = { zone: zoneDir(root), browser: chrome };
  return { profile: seatbeltProfile(root, false, opts), tmp: path.join(opts.zone, 'tmp'), env: [`HOME=${path.join(opts.zone, 'home')}`, `TMPDIR=${path.join(opts.zone, 'tmp')}`, 'PATH=/usr/bin:/bin'] };
}

/** Returns the argv that runs `shellCommand` isolated, or null when no sandbox exists here. */
export function sandboxed(shellCommand, { root, net = false, build = false, install = false, untrusted = false, browser = true, read = [], readDirs = [] }) {
  const kind = sandboxKind();
  if (!kind) return null;
  const opts = { build, install, zone: zoneDir(root), readFiles: read, readDirs };
  // a build may write a package.json inside the app's build-output folders only (buildOutputs), decided here,
  // outside the sandbox, before the build runs
  if (build && !install) opts.outputs = buildOutputsFor(root).dirs;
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
  // (only when the cargo found on PATH is not already the toolchain's own: a distribution's Rust has /usr as its
  // root, and putting /usr/bin first would put its other programs, an older Go say, before the user's own)
  if (rustSysroot() && !cargoIsOwn()) env.push(`PATH=${path.join(rustSysroot(), 'bin')}:${process.env.PATH || '/usr/bin:/bin'}`, 'RUSTUP_AUTO_INSTALL=0');
  // checks and builds that drive a browser get "$CHROME": a stand-in that asks ModJolt to start the real one.
  // macOS: only for a project no one else's code is or was in (macBrowserRefusal): Chrome's own sandbox cannot run
  // inside ModJolt's seatbelt profile, so there the browser runs without it, which is kept for the user's own mods only
  if (kind === 'seatbelt' && !install && browser) {
    const no = macBrowserRefusal(root, { untrusted });
    const b = no ? null : browserBroker(real(root), browserProfile);
    if (b) { opts.brokerSocket = b.socket; env.push(`CHROME=${writeShim(opts.zone)}`, `MODJOLT_BROWSER_SOCKET=${b.socket}`, `PUPPETEER_EXECUTABLE_PATH=${path.join(opts.zone, 'bin', 'chrome')}`); }
    else if (no) env.push(`CHROME=${writeRefusingShim(opts.zone, no)}`, `PUPPETEER_EXECUTABLE_PATH=${path.join(opts.zone, 'bin', 'chrome')}`);
  }
  // Linux: the same stand-in, asking a broker beside the check (bwrap-host.mjs) that starts Chromium in a sandbox
  // of its own with Chromium's own sandbox on; where that cannot be, a stand-in that says why (never a browser
  // without its sandbox, never one named by the environment)
  let host = null;
  if (kind === 'bwrap' && !install && browser) {
    const b = net ? { chrome: null, why: 'checks with network access get no browser on Linux (the browser for checks has no network)' } : linuxBrowserStatus();
    if (b.chrome) {
      try { sweepBrokerDirs('/tmp'); } catch { /* nothing to sweep */ }
      const dir = fs.mkdtempSync(path.join('/tmp', `modjolt-b-${process.pid}-`));
      fs.chmodSync(dir, 0o700);
      host = { dir, socket: path.join(dir, 's'), chrome: b.chrome };
      opts.brokerDir = dir;
      opts.sharedNet = true;
      env.push(`CHROME=${writeShim(opts.zone)}`, `MODJOLT_BROWSER_SOCKET=${host.socket}`, `PUPPETEER_EXECUTABLE_PATH=${path.join(opts.zone, 'bin', 'chrome')}`);
    } else env.push(`CHROME=${writeRefusingShim(opts.zone, b.why)}`, `PUPPETEER_EXECUTABLE_PATH=${path.join(opts.zone, 'bin', 'chrome')}`);
  }
  shellCommand = limited(shellCommand);
  if (kind === 'seatbelt') return ['/usr/bin/sandbox-exec', '-p', seatbeltProfile(root, net, opts), ...env, '/bin/sh', '-c', shellCommand];
  // Linux: started by a small runner outside the sandbox that moves aside, afterwards, any protected path the
  // step made (bubblewrap cannot refuse a name that does not exist yet); see bwrap-run.mjs
  recoverSweeps();
  const scan = protectedScan(real(root), opts);
  const spec = JSON.stringify({ root: real(root), install: !!install, build: !!build, outputs: opts.outputs || [], records: sweepRecords() });
  const check = [bwrapInfo().path, ...bwrapArgs(root, net, { ...opts, scan }), ...env, '/bin/sh', '-c', shellCommand];
  if (!host) return [process.execPath, RUNNER, spec, '--', ...check];
  // the check and its browser, each in a sandbox of its own, inside one network namespace with only a loopback
  const hostSpec = { ...host, root: real(root), tmp: path.join(opts.zone, 'tmp'), bwrap: bwrapInfo().path, lifetimeS: browserLifetimeS(), ...browserLaunch(root, opts, scan) };
  return [process.execPath, RUNNER, spec, '--', bwrapInfo().path, ...OUTER_ARGS, process.execPath, HOST, JSON.stringify(hostSpec), '--', ...check];
}

// ---- Linux: the browser for checks (browser.mjs, bwrap-host.mjs) ------------------------------------------
const HOST = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bwrap-host.mjs');
// around a check that may drive a browser, and its browser: a user and network namespace (only a loopback) and
// nothing else; the check's and the browser's own sandboxes inside it set every file system limit
export const OUTER_ARGS = ['--dev-bind', '/', '/', '--unshare-user', '--unshare-net', '--die-with-parent'];
/** The browser's sandbox: the check's reads, writes and masks (its zone's home and temporary folder), its own user namespaces. */
function browserLaunch(root, opts, scan) {
  const z = opts.zone;
  return {
    browserArgs: bwrapArgs(root, false, { ...opts, brokerDir: null, browser: true, sharedNet: true, scan }),
    // (TMPDIR: the sandbox's own /tmp, for Chromium's single-instance socket, whose path must be short)
    env: [`HOME=${path.join(z, 'home')}`, 'TMPDIR=/tmp', 'PATH=/usr/bin:/bin', 'LANG=C.UTF-8'],
  };
}
/** Whether checks here get a browser: { chrome } or { chrome: null, why }. */
export function linuxBrowserStatus() {
  const chrome = linuxBrowser();
  if (!chrome) return { chrome: null, why: 'no browser is available to isolated checks on this Linux machine (install chromium from your distribution, not as a snap)' };
  const s = sandboxStatus() || {};
  if (s.kind !== 'bwrap') return { chrome: null, why: `no sandbox on this machine${noSandboxWhy()}` };
  if (!s.nest) return { chrome: null, why: `the browser for checks cannot be isolated here (${s.nestWhy || 'unknown'}); see modjolt doctor` };
  return { chrome };
}
/**
 * modjolt doctor: start the browser exactly as for a check (in a probe project in ModJolt's own state) and look at
 * its renderers: { ok, chrome, renderers } or { ok: false, chrome, why }.
 */
export function linuxBrowserProbe() {
  const b = linuxBrowserStatus();
  if (!b.chrome) return { ok: false, chrome: linuxBrowser(), why: b.why };
  let dir;
  try { fs.mkdirSync(stateHome(), { recursive: true, mode: 0o700 }); dir = real(fs.mkdtempSync(path.join(stateHome(), 'probe-'))); } catch (e) { return { ok: false, chrome: b.chrome, why: `the probe could not prepare its folder: ${e.message}` }; }
  try {
    const app = path.join(dir, 'app'); const zone = path.join(dir, 'zone');
    for (const d of [app, path.join(zone, 'home'), path.join(zone, 'tmp')]) fs.mkdirSync(d, { recursive: true });
    const opts = { zone };
    const spec = { root: app, tmp: path.join(zone, 'tmp'), chrome: b.chrome, bwrap: bwrapInfo().path, ...browserLaunch(app, opts, protectedScan(app, opts)) };
    const r = run(bwrapInfo().path, [...OUTER_ARGS, process.execPath, HOST, JSON.stringify(spec), '--probe'], { timeout: 90000 });
    let res = null;
    try { res = JSON.parse((r.out || '').trim().split('\n').pop()); } catch { /* none */ }
    return { chrome: b.chrome, ...(res || { ok: false, why: `the probe did not answer: ${(r.err || '').trim().split('\n').slice(-2).join(' | ').slice(0, 400)}` }) };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// ---- Linux: protected paths a step made are moved aside after it (bwrap-run.mjs) ------------------------
const RUNNER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bwrap-run.mjs');
/** Where a runner records what it found before its step (so a runner stopped by force is swept later). */
export const sweepRecords = () => path.join(stateHome(), 'sweeps');
/**
 * After a step: every protected path that is new, or not what it was, is renamed to "<name>.modjolt-blocked-<time>"
 * (nothing is deleted: a moved original keeps its content). Returns the paths moved aside.
 */
export function sweepAfter(root, before, opts) {
  const after = protectedScan(root, opts);
  const bad = [];
  for (const [rel, f] of after) if (before.get(rel) !== f) bad.push(rel);
  const moved = [];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '');
  for (const rel of bad) {
    const p = path.join(root, rel);
    let to = `${p}.modjolt-blocked-${stamp}`;
    for (let i = 1; fs.existsSync(to); i++) to = `${p}.modjolt-blocked-${stamp}-${i}`;
    try { fs.renameSync(p, to); moved.push(rel); } catch { moved.push(`${rel} (could not be moved aside)`); }
  }
  const gone = [...before.keys()].filter((rel) => !after.has(rel) && !fs.existsSync(path.join(root, rel)));
  return { moved, gone };
}
/** Runners that were stopped by force (their process is gone): their sweep is done now. */
export function recoverSweeps() {
  let names = [];
  try { names = fs.readdirSync(sweepRecords()).filter((n) => n.endsWith('.json')); } catch { return; }
  for (const n of names) {
    const f = path.join(sweepRecords(), n);
    let rec;
    try { rec = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { continue; }
    let alive = true;
    try { process.kill(rec.pid, 0); } catch (e) { alive = e.code === 'EPERM'; }
    if (alive) continue;
    try { sweepAfter(rec.root, new Map(rec.before), rec); } finally { fs.rmSync(f, { force: true }); }
  }
}

/**
 * The browser for checks on Linux: Chromium or Chrome from the system, as the program itself (never a launcher
 * script: those read settings from folders a check can write, and add switches of their own; never a snap,
 * which cannot start inside another sandbox). ModJolt starts it in a sandbox of its own (browser.mjs).
 */
export function linuxBrowser() {
  for (const c of ['/usr/lib/chromium/chromium', '/usr/lib64/chromium-browser/chromium-browser', '/usr/lib/chromium-browser/chromium-browser', '/opt/google/chrome/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome-stable', '/usr/bin/google-chrome']) {
    let p;
    try { p = fs.realpathSync(c); } catch { continue; }
    if (p.includes('/snap/')) continue;
    let head = null;
    try { const fd = fs.openSync(p, 'r'); const b = Buffer.alloc(4); fs.readSync(fd, b, 0, 4, 0); fs.closeSync(fd); head = b; } catch { continue; }
    if (head[0] !== 0x7f || head.toString('latin1', 1, 4) !== 'ELF') continue; // a launcher script (Debian's /usr/bin/chromium, Ubuntu's snap launcher)
    return p;
  }
  return null;
}
// "$CHROME" where checks get no browser: it says why, and fails
export function writeRefusingShim(zone, why) {
  const f = path.join(zone, 'bin', 'chrome');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `#!/bin/sh\necho ${JSON.stringify(`modjolt: ${why}`).replace(/[`$]/g, '')} >&2\nexit 2\n`, { mode: 0o755 });
  return f;
}
