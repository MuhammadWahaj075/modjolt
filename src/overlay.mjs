// Config overlays: apps the user does not build, but configures. Their own configuration (Omarchy's
// ~/.config/hypr, git's ~/.config/git, tmux's ~/.tmux.conf, cargo's ~/.cargo/config.toml, …) is
// what a mod changes. This is application configuration, never an operating-system modification:
// everything is written with the user's own rights, inside their home folder, never as root.
//
// The ModJolt copy holds the configuration as the app ships it (for Omarchy: its user-config template
// config/, at the commit of the installed version) or, for an app with no template, a folder the mods
// add. Each declared root maps a folder or file of the copy to one under the home folder
// (modjolt config overlay <in the copy> <~/…>). Every check runs isolated against the copy, never
// against the user's real files or session. `modjolt use --overlay` then writes the change into the
// user's own files, with one strategy per file (every file and line is shown first; `--preview`
// only shows):
//   add       a file the mod adds; refused if the user has their own file of that name
//   replace   (declared) the whole file is the mod's; the user's is kept for undo
//   append    the mod only adds lines at the end: they are appended to the user's own file
//   include   (declared) a drop-in file of the mod, hooked into the user's main file with the app's own
//             include line (git [include], tmux source-file, kitty include, Hyprland source,
//             ssh Include, Lua dofile, Alacritty import)
//   merge     (declared) keys set in the user's own JSON, TOML or INI file, only where that changes
//             nothing else in it (else refused; YAML is always refused)
//   lines     the mod's lines, applied to the user's own file (refused if they do not apply)
// Safety: only inside a declared root under the home folder, never through a link that leads out of
// it, never over anything but a plain file, never credentials; files run at login (shell startup
// files, autostart, systemd user units, launch agents, cron) only when declared executable, which the
// plan then says. Never as root. Two overlays never change the same file.
// Preservation: before anything is written, a journal and a copy of every file as it was are kept in
// ModJolt's state (which no isolated step can read). A failure part way puts back every file already
// written; an interrupted run is put back by the next modjolt command in that copy. Undo and update
// compare three states (as it was, as ModJolt wrote it, as it is now): the user's later edits are
// kept; where they overlap ModJolt's change, nothing is changed and the difference is shown.
// Version: written only while the installed version (a command, optionally a pattern that picks the
// version out of its output) is the one the copy is pinned to and every check passes on this code.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ApexError, git, readJson, run, sha256, writeJson } from './util.mjs';
import { overlayHome, safeEnv, sandboxed, sandboxKind, zoneDir } from './sandbox.mjs';

const home = () => os.homedir();
const expand = (p) => (p === '~' ? home() : p.startsWith('~/') ? path.join(home(), p.slice(2)) : p);
const short = (p) => (p === home() || p.startsWith(`${home()}/`) ? `~${p.slice(home().length)}` : p);
const now = () => new Date().toISOString();
const realHome = () => { try { return fs.realpathSync(home()); } catch { return home(); } };
const inside = (p, dir) => p === dir || p.startsWith(`${dir}/`);

/** The overlay settings: { roots: [{ from, to, kind }], version, versionMatch, pins: { [baseSha]: version }, files: { [copy path]: { strategy, into, format, executable } } }. */
export const overlayOf = (cfg) => cfg.overlay || null;
/** Where the copy's files go: the declared roots (a copy set up before roots existed has one: from, to). */
export const rootsOf = (ov) => (ov?.roots?.length ? ov.roots : ov?.from ? [{ from: ov.from, to: ov.to, kind: 'dir' }] : []);
const rootsText = (ov) => rootsOf(ov).map((r) => `${r.from}${r.kind === 'dir' ? '/' : ''}`).join(', ');

/**
 * The installed version: what the recorded command prints, or the part the recorded pattern picks out of it.
 * The user's own command runs with their rights (they typed it). One that came with someone else's mod (versionFrom)
 * never runs through a shell or with the user's rights: it must still be a plain version query (versionQuery), its
 * program is looked up on PATH outside the home folder (never a program an overlay, a mod or a download put there),
 * and it runs in the check sandbox (no network, no writes outside an empty folder of its own, the home folder closed),
 * in that empty folder. Where any of that fails, there is no version, so nothing is written (fails closed).
 */
export function installedVersion(ov) {
  if (!ov?.version) return null;
  let r;
  if (ov.versionFrom) {
    const argv = importedVersionArgv(ov.version);
    if (!argv || !sandboxKind()) return null;
    const cwd = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'modjolt-version-')));
    try {
      // (its program, wherever it is outside the home folder, readable in the sandbox: as found and as it really is)
      const sb = sandboxed(argv.map(shq).join(' '), { root: cwd, net: false, browser: false, read: [...new Set([argv[0], fs.realpathSync(argv[0])])] });
      r = sb ? run(sb[0], sb.slice(1), { timeout: 30000, cwd, env: safeEnv(), input: '' }) : { code: 1, out: '' };
    } finally {
      try { fs.rmSync(zoneDir(cwd), { recursive: true, force: true }); } catch { /* none made */ }
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  } else r = run('/bin/sh', ['-c', ov.version], { timeout: 30000 });
  if (r.code !== 0) return null;
  const text = r.out.trim().replace(/\s+\n/g, '\n');
  if (!ov.versionMatch) return text;
  const m = new RegExp(ov.versionMatch, 'm').exec(text);
  return m ? (m[1] ?? m[0]).trim() : null;
}

// ---- what is never written, and what runs at login --------------------------------------------------

// credentials and the keys to the user's accounts: no overlay ever writes them
const NEVER = [
  [/^\.ssh\/(authorized_keys2?|known_hosts[^/]*|id_[^/]*|[^/]*\.pem)$/, 'ssh keys or trusted hosts'],
  [/^\.gnupg(\/|$)/, 'GnuPG keys'], [/^\.password-store(\/|$)/, 'passwords'], [/^\.(netrc|git-credentials|pgpass)$/, 'credentials'],
  [/^\.aws\/credentials$/, 'credentials'], [/^\.config\/gh\/hosts\.yml$/, 'credentials'], [/^\.docker\/config\.json$/, 'credentials'],
  [/^\.kube\/config$/, 'credentials'], [/^Library\/Keychains(\/|$)/, 'the keychain'], [/^\.local\/share\/keyrings(\/|$)/, 'the keyring'],
];
// run by the login or the session itself, not only by the app: written only when declared executable config
const AT_LOGIN = [
  [/^\.(bashrc|bash_profile|bash_login|bash_logout|profile|zshrc|zshenv|zprofile|zlogin|zlogout|kshrc|mkshrc|cshrc|tcshrc|login|logout)$/, 'a shell startup file'],
  [/^\.(xprofile|xinitrc|xsession|xsessionrc|Xsession|pam_environment)$/, 'a session startup file'],
  [/^\.config\/fish\/(config\.fish|conf\.d\/.*)$/, 'a shell startup file'], [/^\.config\/nushell\/(config|env)\.nu$/, 'a shell startup file'],
  [/^\.config\/autostart\//, 'autostart'], [/(^|\/)autostart(\.[a-z]+)?$/, 'autostart'],
  [/^\.config\/systemd\/user\//, 'a systemd user unit'], [/^\.local\/share\/systemd\/user\//, 'a systemd user unit'],
  [/^\.config\/environment\.d\//, 'the session environment'], [/^\.config\/plasma-workspace\/(env|shutdown)\//, 'a session script'],
  [/^Library\/LaunchAgents\//, 'a launch agent'], [/^\.config\/omarchy\/hooks\//, 'an Omarchy hook'], [/(^|\/)cron(tab)?(\/|$)/, 'cron'],
];
// read as code (or commands) by the app itself: the plan says so
const CODE = [/\.(lua|vim|sh|bash|zsh|fish|py|js|mjs|rb|nu)$/, /^\.ssh\/config$/, /^\.gitconfig$|^\.config\/git\/config$/, /^\.config\/hypr\//];

function classify(target) {
  const rel = path.relative(home(), target).split(path.sep).join('/');
  const never = NEVER.find(([re]) => re.test(rel));
  const login = AT_LOGIN.find(([re]) => re.test(rel));
  return { rel, never: never?.[1] || null, login: login?.[1] || null, code: CODE.some((re) => re.test(rel)) };
}

// the real place of a path: links followed as far as it exists
function realOf(p) {
  let q = p; const rest = [];
  while (!fs.existsSync(q) && path.dirname(q) !== q) { rest.unshift(path.basename(q)); q = path.dirname(q); }
  return path.join(fs.realpathSync(q), ...rest);
}

/** A target is safe to write when it is inside its root, the root is inside the home folder, no link on the way leads out of the root, and it is a plain file (or not there yet). */
function checkTarget(root, r, target, copy = root) {
  const top = expand(r.to);
  if (!path.isAbsolute(top) || !inside(target, top) || !inside(top, home()) || top === home()) throw new ApexError(`${short(target)} is outside the declared root ${r.to}; nothing was written.`, 'tell the user');
  const topReal = realOf(top);
  if (!inside(topReal, realHome()) || topReal === realHome()) throw new ApexError(`${r.to} leads outside the home folder (to ${topReal}); nothing was written.`, 'tell the user; an overlay writes only inside their home folder');
  const fence = r.kind === 'file' ? path.dirname(topReal) : topReal;
  const parentReal = realOf(path.dirname(target));
  if (!inside(parentReal, fence)) throw new ApexError(`${short(path.dirname(target))} leads outside ${r.to} (to ${parentReal}); nothing was written.`, 'tell the user');
  // ModJolt's own state and the copy itself are never targets
  for (const own of [path.dirname(overlayHome(root)), root, copy]) if (inside(parentReal, realOf(own))) throw new ApexError(`${short(target)} is inside ModJolt's own files; nothing was written.`, 'declare a root in the user\'s configuration, not in ModJolt\'s folders');
  let st = null;
  try { st = fs.lstatSync(target); } catch { /* not there yet */ }
  if (st && !st.isFile()) throw new ApexError(`${short(target)} is ${st.isSymbolicLink() ? 'a link' : st.isDirectory() ? 'a folder' : 'a special file'}, not a plain file; ModJolt leaves it alone and installs nothing.`, 'tell the user; the overlay cannot be installed over it');
}

// ---- modjolt config overlay | overlay-file | version ------------------------------------------------

const STRATEGIES = ['auto', 'replace', 'merge', 'include', 'lines'];
// how each app includes another file (the path is absolute; the block is marked so a person sees whose it is)
const INCLUDE = {
  git: { c: '#', line: (p) => `[include]\n\tpath = "${p}"` },
  tmux: { c: '#', line: (p) => `source-file "${p}"` },
  kitty: { c: '#', line: (p) => `include ${p}` },
  hyprland: { c: '#', line: (p) => `source = ${p}` },
  ssh: { c: '#', line: (p) => `Include "${p}"`, start: true }, // ssh takes the first value it finds, and an Include after a Host belongs to that Host
  lua: { c: '--', line: (p) => `dofile(${JSON.stringify(p)})` },
  alacritty: { c: '#', line: (p) => `[general]\nimport = ["${p}"]`, clash: /^\s*(\[general\]|general\.|import\s*=)/m },
};
const MERGE_FORMATS = { '.json': 'json', '.toml': 'toml', '.ini': 'ini', '.cfg': 'ini', '.conf': 'ini' };

function mapCopyPath(ov, p) {
  const r = rootsOf(ov).filter((x) => (x.kind === 'dir' ? p.startsWith(`${x.from}/`) : p === x.from)).sort((a, b) => b.from.length - a.from.length)[0];
  if (!r) return null;
  return { root: r, target: r.kind === 'dir' ? path.join(expand(r.to), p.slice(r.from.length + 1)) : expand(r.to) };
}

const copyPath = (p) => {
  const f = path.posix.normalize(String(p || '').replace(/\/+$/, ''));
  if (!f || f === '.' || path.posix.isAbsolute(f) || f.startsWith('..') || /^(\.git|\.apex)(\/|$)/.test(f)) return null;
  return f;
};

export function configOverlay(root, cfg, key, val, a, out) {
  if (key === 'overlay') {
    const [from, to] = val;
    if (!from || !to) throw new ApexError('Say which folder (or file) of the copy holds the configuration and where it is installed.', 'modjolt config overlay config ~/.config   (a single file: modjolt config overlay tmux.conf ~/.tmux.conf)');
    const f = copyPath(from);
    if (!f) throw new ApexError(`"${from}" is not a path inside this copy.`, 'modjolt config overlay <folder or file of the copy> <user folder or file, e.g. ~/.config/git>');
    const t = path.normalize(expand(to)).replace(/\/+$/, '');
    if (!path.isAbsolute(t) || /(^|\/)\.\.(\/|$)/.test(to) || !inside(t, home()) || t === home()) throw new ApexError(`"${to}" must be a folder or file inside the home folder (for example ~/.config/git or ~/.tmux.conf), not the home folder itself.`, 'modjolt config overlay config ~/.config');
    const fs1 = fs.statSync(path.join(root, f), { throwIfNoEntry: false });
    const ts = fs.lstatSync(t, { throwIfNoEntry: false });
    if (ts && ts.isSymbolicLink()) throw new ApexError(`${to} is a link; ModJolt installs only into the user's own folder or file, never through a link.`, 'declare the place the link leads to, if that is inside the home folder');
    const kind = ts ? (ts.isFile() ? 'file' : ts.isDirectory() ? 'dir' : null) : fs1 ? (fs1.isFile() ? 'file' : 'dir') : a.file ? 'file' : 'dir';
    if (!kind) throw new ApexError(`${to} is not a plain file or folder.`, 'tell the user');
    if (fs1 && (fs1.isFile() ? 'file' : 'dir') !== kind) throw new ApexError(`"${from}" is a ${fs1.isFile() ? 'file' : 'folder'} of the copy, but ${to} is a ${kind === 'file' ? 'file' : 'folder'}.`, 'map a folder to a folder, a file to a file');
    const tilde = short(t);
    const roots = rootsOf(cfg.overlay).filter((r) => r.from !== f);
    const clash = roots.find((r) => inside(expand(r.to), t) || inside(t, expand(r.to)));
    if (clash) throw new ApexError(`${tilde} overlaps the root ${clash.to} (from ${clash.from}); every file must have one place.`, `modjolt config overlay ${clash.from} <another place>`);
    roots.push({ from: f, to: tilde, kind });
    cfg.overlay = { ...(cfg.overlay || {}), roots, from: roots[0].from, to: roots[0].to };
    out.lines.push(`✓ mods of this copy are config overlays: files they change in ${kind === 'dir' ? `${f}/` : f} are installed into ${tilde}${kind === 'dir' ? '/' : ''} by modjolt use --overlay`);
    if (roots.length > 1) out.lines.push(`  roots: ${roots.map((r) => `${r.from}${r.kind === 'dir' ? '/' : ''} → ${r.to}`).join(', ')}`);
    if (!fs1) out.lines.push(`  (${f} is not in the copy yet: a mod adds it)`);
    out.lines.push('  This is the user\'s own app configuration, written with their rights, never a change to the operating system.');
    out.lines.push('  Their checks run only isolated (never next to the real files or the running session); on a machine without a sandbox they do not run.');
    out.next = cfg.overlay.version ? 'modjolt new <mod> "<what the user asked for>"' : 'record how to read the installed version: modjolt config version "<command>" [--match "<pattern>"]   (Omarchy: pacman -Q omarchy hyprland; git: git --version --match "git version (\\S+)")';
    return;
  }
  if (!cfg.overlay) throw new ApexError('This copy is not a config overlay.', 'modjolt config overlay <folder of the copy> <user folder>');
  if (key === 'overlay-file') {
    const p = copyPath(val[0]);
    const strategy = val[1] || (a.executable ? 'auto' : null);
    if (!p || !STRATEGIES.includes(strategy)) throw new ApexError(`Usage: modjolt config overlay-file <path in the copy> <${STRATEGIES.join('|')}> [--into <main file in the copy> --format <${Object.keys(INCLUDE).join('|')}>] [--executable]`);
    const m = mapCopyPath(cfg.overlay, p);
    if (!m) throw new ApexError(`${p} is not inside a declared root (${rootsText(cfg.overlay)}).`, 'modjolt config overlay <folder or file of the copy> <~/…>');
    const decl = { strategy };
    if (strategy === 'include') {
      const into = copyPath(a.into);
      if (!into || !mapCopyPath(cfg.overlay, into)) throw new ApexError('An include names the main file it is hooked into, as a path in the copy inside a declared root.', `modjolt config overlay-file ${p} include --into <main file> --format <${Object.keys(INCLUDE).join('|')}>`);
      if (!INCLUDE[a.format]) throw new ApexError(`Say how the app includes a file: --format ${Object.keys(INCLUDE).join('|')}.`, 'for an app not listed: a pure append (the mod adds lines at the end of its file) or merge');
      if (into === p) throw new ApexError('A file cannot include itself.');
      Object.assign(decl, { into, format: a.format });
    }
    if (strategy === 'merge') {
      const fmt = a.format || MERGE_FORMATS[path.extname(p).toLowerCase()];
      if (/\.ya?ml$/i.test(p) || fmt === 'yaml') throw new ApexError('A YAML file cannot be changed key by key without risk of losing comments, anchors or layout; ModJolt does not merge YAML.', 'use an include (if the app has one), a pure append, or replace');
      if (!['json', 'toml', 'ini'].includes(fmt)) throw new ApexError(`Say the format of ${p}: --format json|toml|ini.`);
      decl.format = fmt;
    }
    if (a.executable) decl.executable = true;
    const files = { ...(cfg.overlay.files || {}) };
    if (strategy === 'auto' && !decl.executable) delete files[p]; else files[p] = decl;
    cfg.overlay.files = files;
    const c = classify(m.target);
    out.lines.push(`✓ ${p} → ${short(m.target)}: ${strategy === 'auto' ? 'strategy chosen from the change (add, append or lines)' : strategy}${decl.into ? `, hooked into ${short(mapCopyPath(cfg.overlay, decl.into).target)} (${decl.format})` : ''}${strategy === 'merge' ? ` (${decl.format})` : ''}`);
    if (decl.executable) out.lines.push(`  declared EXECUTABLE CONFIG${c.login ? ` (${c.login})` : ''}: the plan shown before writing says so`);
    if (c.never) out.lines.push(`  ! ${short(m.target)} holds ${c.never}: no overlay ever writes it`);
    out.next = 'modjolt use --overlay --preview   (shows every file and line before anything is written)';
    return;
  }
  // version
  if (a.pin) {
    const v = installedVersion(cfg.overlay);
    if (!v) throw new ApexError(`The version command did not answer${cfg.overlay.versionMatch ? ', or its output does not match the recorded pattern' : ''}: ${cfg.overlay.version || '(none recorded)'}`, 'modjolt config version "<command that prints the installed version>" [--match "<pattern>"]');
    cfg.overlay.pins = { ...(cfg.overlay.pins || {}), [cfg.base.sha]: v };
    out.lines.push(`✓ the installed version\n    ${v.split('\n').join('\n    ')}\n  is recorded as the one this copy (${cfg.base.ref}, ${cfg.base.sha.slice(0, 12)}) is made for. Only with exactly this version installed does modjolt use --overlay write anything.`);
    out.next = 'modjolt new <mod> "<what the user asked for>"   (or, with a verified mod: modjolt use --overlay --preview)';
    return;
  }
  const cmd = val.join(' ').trim();
  if (!cmd) throw new ApexError('Say how to read the installed version.', 'modjolt config version "pacman -Q omarchy hyprland"   or: modjolt config version "git --version" --match "git version (\\S+)"');
  if (typeof a.match === 'string') {
    try { new RegExp(a.match, 'm'); } catch (e) { throw new ApexError(`The pattern is not a regular expression: ${e.message}`); }
  }
  cfg.overlay.version = cmd;
  delete cfg.overlay.versionFrom; // the user's own command from now on
  if (typeof a.match === 'string') cfg.overlay.versionMatch = a.match || undefined;
  const v = installedVersion(cfg.overlay);
  out.lines.push(`✓ installed version is read with: ${cmd}${cfg.overlay.versionMatch ? `   (the part matching ${cfg.overlay.versionMatch})` : ''}`);
  out.lines.push(v ? `  it gives now:\n    ${v.split('\n').join('\n    ')}` : `  ! it did not answer here${cfg.overlay.versionMatch ? ', or the pattern does not match what it prints' : ''}`);
  out.next = `if that is the version this copy is made for (${cfg.base.ref}, ${cfg.base.sha.slice(0, 12)}), record it: modjolt config version --pin`;
}

// ---- what the mods change --------------------------------------------------------------------------

/** The overlay's files: every file the mods change between the pinned release and now, inside a root. */
export function overlayChanges(root, cfg) {
  const ov = overlayOf(cfg);
  const lines = git(root, ['diff', '--raw', '--no-renames', '--no-abbrev', cfg.base.sha, 'HEAD']).out.split('\n').filter(Boolean);
  const files = [];
  const outside = [];
  for (const l of lines) {
    const [meta, file] = l.split('\t');
    const [, mode, , , st] = meta.slice(1).split(' ');
    const m = mapCopyPath(ov, file);
    if (!m) { outside.push(file); continue; }
    files.push({ status: st[0] === 'T' ? 'M' : st[0], file, mode, ...m });
  }
  return { files, outside };
}

// ---- the journal ---------------------------------------------------------------------------------

const dirOf = (root) => overlayHome(root);
const recordFile = (root) => path.join(dirOf(root), 'installed.json');
const txnFile = (root) => path.join(dirOf(root), 'txn.json');
const blob = (root, h) => path.join(dirOf(root), 'blobs', h);
export const installedRecord = (root) => readJson(recordFile(root), null);

/** Keeps a content in ModJolt's state (what undo and recovery put back). */
function keep(root, data) {
  const h = sha256(data);
  const b = blob(root, h);
  if (!fs.existsSync(b)) { fs.mkdirSync(path.dirname(b), { recursive: true, mode: 0o700 }); fs.writeFileSync(`${b}.tmp`, data, { mode: 0o600 }); fs.renameSync(`${b}.tmp`, b); }
  return h;
}
const kept = (root, st) => (st?.exists ? fs.readFileSync(blob(root, st.sha), 'utf8') : null);

/** A file as it is now: { state, text }; a copy is kept before anything is written. */
function readTarget(root, target) {
  let st;
  try { st = fs.lstatSync(target); } catch { return { state: { exists: false }, text: null }; }
  if (!st.isFile()) throw new ApexError(`${short(target)} is not a plain file (a link, a folder or a special file); ModJolt leaves it alone and installs nothing.`, 'tell the user; the overlay cannot be installed over it');
  const data = fs.readFileSync(target);
  if (data.includes(0)) throw new ApexError(`${short(target)} is not a text file; an overlay changes only text configuration.`, 'tell the user');
  return { state: { exists: true, sha: keep(root, data), mode: st.mode & 0o777 }, text: data.toString('utf8') };
}
const stateFor = (root, text, mode) => (text === null || text === undefined ? { exists: false } : { exists: true, sha: keep(root, Buffer.from(text, 'utf8')), mode: mode || 0o644 });
const same = (x, y) => (!x.exists && !y.exists) || (x.exists && y.exists && x.sha === y.sha);

/** Puts a file into a recorded state: its kept content, or no file. Each file is replaced in one step. */
function put(root, target, want, content = null) {
  if (!want.exists) { fs.rmSync(target, { force: true }); return; }
  const data = content !== null && content !== undefined ? Buffer.from(content, 'utf8') : fs.readFileSync(blob(root, want.sha));
  if (sha256(data) !== want.sha) throw new ApexError(`The kept copy of ${short(target)} does not match its record; nothing more is changed.`, 'tell the user; their file is as it is now');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = path.join(path.dirname(target), `.${path.basename(target)}.modjolt-${process.pid}`);
  fs.writeFileSync(tmp, data, { mode: want.mode || 0o644 });
  fs.chmodSync(tmp, want.mode || 0o644);
  fs.renameSync(tmp, target);
}

// folders an install made: taken away again (only when empty) after undo or recovery
const rmEmptyDirs = (dirs) => { for (const d of [...new Set(dirs || [])].sort((x, y) => y.length - x.length)) { try { fs.rmdirSync(d); } catch { /* not empty, or gone */ } } };
function missingDirs(target, stop) {
  const dirs = [];
  for (let d = path.dirname(target); inside(d, stop) && !fs.existsSync(d); d = path.dirname(d)) dirs.push(d);
  return dirs;
}

/** An operation interrupted part way (a crash, a killed process): every file it touched goes back to how it was before it started. */
export function recoverOverlay(root, out = null) {
  const t = readJson(txnFile(root), null);
  if (!t) return false;
  for (const f of t.files) {
    try { fs.rmSync(path.join(path.dirname(f.target), `.${path.basename(f.target)}.modjolt-${t.pid}`), { force: true }); } catch { /* none */ }
    put(root, f.target, f.start);
  }
  rmEmptyDirs(t.dirs);
  fs.rmSync(txnFile(root), { force: true });
  out?.lines.push(`  ! an earlier ${t.kind === 'off' ? 'removal' : 'install'} of this overlay (${t.at}) did not finish; every file it touched is back as it was before it started: ${t.files.map((f) => short(f.target)).join(', ')}`);
  return true;
}

// Writes the planned files under a journal; on any failure, everything written goes back at once. The caller
// removes the journal once its record says what is installed (an interruption before that puts all back).
function transact(root, kind, plan, dirs = []) {
  const dir = dirOf(root);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const t = { kind, at: now(), pid: process.pid, files: plan.map((p) => ({ target: p.target, start: p.start, want: p.want })), dirs };
  writeJson(txnFile(root), t);
  const failAfter = process.env.MODJOLT_TEST_OVERLAY_FAIL ? process.env.MODJOLT_TEST_OVERLAY_FAIL.split(':') : null; // tests only: "<n>:throw" or "<n>:kill"
  let n = 0;
  try {
    for (const p of plan) {
      if (failAfter && n === Number(failAfter[0])) {
        if (failAfter[1] === 'kill') process.kill(process.pid, 'SIGKILL');
        throw new Error('test: stopped part way');
      }
      put(root, p.target, p.want, p.content);
      n += 1;
    }
  } catch (e) {
    recoverOverlay(root);
    if (e instanceof ApexError) throw e;
    throw new ApexError(`Writing ${short(plan[n]?.target || '')} failed (${e.message}); every file already written is back as it was. Nothing changed.`, 'tell the user; fix what the message names, then run it again');
  }
}

// ---- temporary files (in ModJolt's state, never in a shared folder: they hold the user's configuration) ----

function tmpDir(root) { const t = path.join(dirOf(root), 'tmp'); fs.mkdirSync(t, { recursive: true, mode: 0o700 }); return fs.mkdtempSync(path.join(t, 'w-')); }

/** The lines that differ between two contents (git's own diff of two temporary files). */
function diffLines(root, a, b, max = 150) {
  const d = tmpDir(root);
  try {
    fs.writeFileSync(path.join(d, 'a'), a ?? '');
    fs.writeFileSync(path.join(d, 'b'), b ?? '');
    const r = run('git', ['-c', 'core.attributesFile=/dev/null', 'diff', '--no-index', '--no-color', '--no-ext-diff', '--no-textconv', '-U1', '--', 'a', 'b'], { cwd: d });
    const ls = r.out.replace(/\n$/, '').split('\n');
    const at = ls.findIndex((l) => l.startsWith('@@'));
    const body = at < 0 ? [] : ls.slice(at);
    return body.length > max ? [...body.slice(0, max), `… ${body.length - max} more lines`] : body;
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
}

// ---- append and include: a block of lines, taken out again exactly ------------------------------------

function addBlock(text, block, start) {
  const t = text ?? '';
  if (start) return { text: block + t, inserted: block };
  const inserted = (t && !t.endsWith('\n') ? '\n' : '') + block;
  return { text: t + inserted, inserted };
}
// an update of a block installed before: the new block where the old one is (the user's lines around it stay where they are)
function inPlace(had, cur, block) {
  if (!had?.inserted || !cur.text) return null;
  const at = cur.text.indexOf(had.inserted);
  if (at < 0 || at !== cur.text.lastIndexOf(had.inserted)) return null;
  const inserted = (had.inserted.startsWith('\n') && !block.startsWith('\n') ? '\n' : '') + block;
  return { text: cur.text.slice(0, at) + inserted + cur.text.slice(at + had.inserted.length), inserted };
}
function takeBlock(text, inserted) {
  let b = inserted;
  if (text.indexOf(b) < 0 && b.startsWith('\n')) b = b.slice(1); // the user's file ends with a newline of its own since
  const first = text.indexOf(b);
  if (first < 0) return { gone: true, text };
  if (first !== text.lastIndexOf(b)) return { ambiguous: true };
  return { text: text.slice(0, first) + text.slice(first + b.length) };
}

// ---- merge: keys of JSON, TOML and INI files -------------------------------------------------------------

const unreadable = (what, i, why) => new ApexError(`${what}: line ${i + 1} cannot be read safely for a key-by-key change (${why}); nothing was written.`, 'use an include (if the app has one), a pure append or replace, or tell the user');

function splitKey(s) {
  const parts = []; let cur = ''; let q = null;
  for (const ch of s) {
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '.') { parts.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur.trim());
  return parts;
}
const normKey = (s) => splitKey(s).join('.');
function eqAt(line) {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '\\' && q === '"') { i++; continue; } if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") q = ch; else if (ch === '=') return i; else if (ch === '#') return -1;
  }
  return -1;
}
// a TOML value from a column on: where it ends (multi-line arrays, inline tables and strings followed), comments left out
function tomlValue(lines, i0, col, what) {
  let depth = 0; let s = null; let raw = '';
  for (let i = i0; i < lines.length; i++) {
    const l = i === i0 ? lines[i].slice(col) : lines[i];
    for (let k = 0; k < l.length; k++) {
      const ch = l[k];
      if (s === '"""' || s === "'''") {
        if (l.startsWith(s, k)) { raw += s; k += 2; s = null; continue; }
        if (ch === '\\' && s === '"""') { raw += l.slice(k, k + 2); k++; continue; }
        raw += ch; continue;
      }
      if (s === '"') { raw += ch; if (ch === '\\') { raw += l[k + 1] ?? ''; k++; } else if (ch === '"') s = null; continue; }
      if (s === "'") { raw += ch; if (ch === "'") s = null; continue; }
      if (l.startsWith('"""', k) || l.startsWith("'''", k)) { s = l.slice(k, k + 3); raw += s; k += 2; continue; }
      if (ch === '"' || ch === "'") { s = ch; raw += ch; continue; }
      if (ch === '#') break;
      if (ch === '[' || ch === '{') depth++;
      if (ch === ']' || ch === '}') depth--;
      raw += ch;
    }
    if (s === '"' || s === "'") throw unreadable(what, i, 'a string is not closed on its line');
    if (depth === 0 && !s) return { end: i, raw: raw.trim() };
    raw += '\n';
  }
  throw unreadable(what, i0, 'a value is not closed before the end of the file');
}
function scanKV(text, fmt, what) {
  const lines = (text ?? '').split('\n');
  const entries = []; const headers = [];
  let section = ''; let array = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; const t = l.trim();
    if (!t || t.startsWith('#') || (fmt === 'ini' && t.startsWith(';'))) continue;
    let m;
    if (fmt === 'toml' && (m = /^\[\[\s*([^[\]]+?)\s*\]\]\s*(#.*)?$/.exec(t))) { section = normKey(m[1]); array = true; headers.push({ name: section, line: i, array }); continue; }
    if ((m = /^\[\s*([^[\]]+?)\s*\]\s*([#;].*)?$/.exec(t))) { section = fmt === 'toml' ? normKey(m[1]) : m[1].trim(); array = false; headers.push({ name: section, line: i, array }); continue; }
    const eq = eqAt(l);
    if (eq < 0) {
      const last = entries.at(-1);
      if (fmt === 'ini' && /^\s/.test(l) && last && last.end === i - 1) { last.end = i; last.raw += `\n${t}`; continue; } // an indented continuation line
      throw unreadable(what, i, 'not a section, a key = value line or a comment');
    }
    const key = fmt === 'toml' ? normKey(l.slice(0, eq)) : l.slice(0, eq).trim();
    if (!key) throw unreadable(what, i, 'no key before =');
    const v = fmt === 'toml' ? tomlValue(lines, i, eq + 1, what) : { end: i, raw: l.slice(eq + 1).trim() };
    entries.push({ section, key, qual: fmt === 'toml' ? (section ? `${section}.${key}` : key) : `${section}\u0000${key}`, start: i, end: v.end, raw: v.raw, array });
    i = v.end;
  }
  return { lines, entries, headers };
}
const showQual = (q) => (q.includes('\u0000') ? `[${q.split('\u0000')[0]}] ${q.split('\u0000')[1]}` : q);
const entryText = (lines, e) => lines.slice(e.start, e.end + 1).join('\n');

function kvOps(before, after, fmt, what) {
  const b = scanKV(before, fmt, what); const a = scanKV(after, fmt, what);
  const bm = new Map(b.entries.map((e) => [e.qual, e]));
  const am = new Map(a.entries.map((e) => [e.qual, e]));
  const gone = [...bm.keys()].filter((q) => !am.has(q));
  if (gone.length) throw new ApexError(`${what}: the mod takes out ${gone.map(showQual).join(', ')}; a merge only sets keys.`, 'change the mod so it sets keys, never removes them');
  const ops = [];
  for (const e of a.entries) {
    const was = bm.get(e.qual);
    if (was && was.raw === e.raw) continue;
    if (e.array) throw new ApexError(`${what}: ${showQual(e.qual)} is in an array of tables ([[${e.section}]]); its keys cannot be matched one by one. Nothing was written.`, 'use an include or replace');
    ops.push({ qual: e.qual, section: e.section, key: e.key, from: was ? was.raw : null, line: entryText(a.lines, e) });
  }
  return ops;
}

function kvApply(text, ops, fmt, what) {
  let lines = (text ?? '').split('\n');
  const done = []; const conflicts = [];
  for (const op of ops) {
    const s = scanKV(lines.join('\n'), fmt, what);
    const es = s.entries.filter((e) => e.qual === op.qual);
    if (es.length > 1) { conflicts.push(`${showQual(op.qual)} is set ${es.length} times in the user's file`); continue; }
    const e = es[0];
    const to = scanKV(op.line, fmt, what).entries[0].raw;
    if (e) {
      const cur = entryText(s.lines, e);
      if (e.array) { conflicts.push(`${showQual(op.qual)} is in an array of tables in the user's file`); continue; }
      if (e.raw === to) { done.push({ qual: op.qual, before: cur, after: cur }); continue; }
      if (op.from === null || e.raw !== op.from) { conflicts.push(`${showQual(op.qual)} is the user's own setting:\n      theirs:  ${cur}\n      the mod: ${op.line}`); continue; }
      lines.splice(e.start, e.end - e.start + 1, ...op.line.split('\n'));
      done.push({ qual: op.qual, before: cur, after: op.line });
      continue;
    }
    if (op.from !== null) { conflicts.push(`${showQual(op.qual)} was taken out of the user's file (the app's default has it); the mod changes it`); continue; }
    // a new key: at the end of its section, or in a new section at the end of the file
    const headers = s.headers.filter((h) => h.name === op.section);
    if (headers.length > 1 || headers.some((h) => h.array)) { conflicts.push(`[${op.section}] appears more than once (or as an array of tables) in the user's file`); continue; }
    if (fmt === 'toml' && op.section && s.entries.some((x) => x.qual.startsWith(`${op.section}.`) && x.section !== op.section && !x.section.startsWith(`${op.section}.`))) { conflicts.push(`[${op.section}] is defined with dotted keys in the user's file; a key cannot be added to it without rewriting them`); continue; }
    let created = false; let blank = false;
    if (!op.section || headers.length) {
      const h = headers[0];
      const own = s.entries.filter((x) => x.section === op.section && (!h || x.start > h.line));
      const at = own.length ? own.at(-1).end + 1 : h ? h.line + 1 : (s.headers[0]?.line ?? (lines.at(-1) === '' ? lines.length - 1 : lines.length));
      lines.splice(at, 0, ...op.line.split('\n'));
    } else {
      if (lines.length === 1 && lines[0] === '') lines = [];
      if (lines.length && lines.at(-1) !== '') lines.push('');
      const add = [`[${op.section}]`, ...op.line.split('\n')];
      if (lines.length) { lines.splice(lines.length - 1, 0, '', ...add); blank = true; } else lines.push(...add, '');
      created = true;
    }
    done.push({ qual: op.qual, section: op.section, before: null, after: op.line, created, blank });
  }
  if (conflicts.length) throw new ApexError(`${what}: the mod and the user's own file disagree; nothing was written.\n    ${conflicts.join('\n    ')}`, 'show the user; they choose: keep their setting (take the mod out), or set their file back to the app\'s default there and run it again');
  return { text: lines.join('\n'), ops: done };
}

function kvUndo(text, ops, fmt, what) {
  const lines = text.split('\n');
  const conflicts = [];
  try {
    for (const op of [...ops].reverse()) {
      if (op.before === op.after) continue;
      const s = scanKV(lines.join('\n'), fmt, what);
      const es = s.entries.filter((e) => e.qual === op.qual);
      if (!es.length) continue; // the user took it out themselves: it stays out
      if (es.length > 1) { conflicts.push(`${showQual(op.qual)} is now set ${es.length} times`); continue; }
      const cur = entryText(s.lines, es[0]);
      if (cur !== op.after) { conflicts.push(`${showQual(op.qual)} was changed since ModJolt set it (ModJolt wrote: ${op.after}; now: ${cur})`); continue; }
      if (op.before !== null) { lines.splice(es[0].start, es[0].end - es[0].start + 1, ...op.before.split('\n')); continue; }
      lines.splice(es[0].start, es[0].end - es[0].start + 1);
      if (op.created) {
        const s2 = scanKV(lines.join('\n'), fmt, what);
        const h = s2.headers.find((x) => x.name === op.section);
        const next = h && s2.headers.find((x) => x.line > h.line);
        if (h && !lines.slice(h.line + 1, next ? next.line : lines.length).some((l) => l.trim())) {
          lines.splice(h.line, 1);
          if (op.blank && h.line > 0 && lines[h.line - 1] === '') lines.splice(h.line - 1, 1);
        }
      }
    }
  } catch (e) { return { conflicts: [e.message] }; }
  if (conflicts.length) return { conflicts };
  return { text: lines.join('\n') };
}

// JSON: changed key by key only when ModJolt can write the file back byte for byte (its own indentation, no comments)
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const deq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
function jsonRead(text, what) {
  if (text === null || text === undefined || text === '') return { obj: {}, indent: 2, nl: true };
  let obj;
  try { obj = JSON.parse(text); } catch (e) { throw new ApexError(`${what} is not plain JSON (${e.message.split('\n')[0]}; comments or trailing commas?); a key-by-key change could lose them. Nothing was written.`, 'use replace, or tell the user'); }
  if (!isObj(obj)) throw new ApexError(`${what} is not a JSON object.`);
  const m = /\n([ \t]+)"/.exec(text);
  const indent = m ? m[1] : 0;
  const nl = text.endsWith('\n');
  if (JSON.stringify(obj, null, indent) + (nl ? '\n' : '') !== text) throw new ApexError(`${what} cannot be written back byte for byte after a key-by-key change (its layout, number spelling, escapes or a repeated key would change); nothing was written.`, 'use replace (the user\'s file kept for undo), or tell the user');
  return { obj, indent, nl };
}
const jsonText = (r) => JSON.stringify(r.obj, null, r.indent) + (r.nl ? '\n' : '');
const getAt = (o, p) => p.reduce((x, k) => (isObj(x) && Object.hasOwn(x, k) ? x[k] : undefined), o);
function jsonOps(before, after, what) {
  const b = jsonRead(before, what).obj; const a = jsonRead(after, what).obj;
  const ops = [];
  const walk = (x, y, p) => {
    for (const k of Object.keys(x)) if (!Object.hasOwn(y, k)) throw new ApexError(`${what}: the mod takes out ${[...p, k].join('.')}; a merge only sets keys.`, 'change the mod so it sets keys, never removes them');
    for (const [k, v] of Object.entries(y)) {
      const was = Object.hasOwn(x, k) ? x[k] : undefined;
      if (isObj(v) && (was === undefined || isObj(was))) walk(was || {}, v, [...p, k]);
      else if (!deq(was, v)) ops.push({ path: [...p, k], from: was, to: v });
    }
  };
  walk(b, a, []);
  return ops;
}
function jsonApply(text, ops, what) {
  const r = jsonRead(text, what);
  const done = []; const conflicts = [];
  for (const op of ops) {
    const u = getAt(r.obj, op.path);
    if (deq(u, op.to)) { done.push({ path: op.path, same: true }); continue; }
    if (u === undefined && op.from !== undefined) { conflicts.push(`${op.path.join('.')} was taken out of the user's file; the mod changes it`); continue; }
    if (u !== undefined && !deq(u, op.from)) { conflicts.push(`${op.path.join('.')} is the user's own setting: theirs ${JSON.stringify(u)}, the mod's ${JSON.stringify(op.to)}`); continue; }
    let o = r.obj; const created = [];
    for (let i = 0; i < op.path.length - 1 && o; i++) {
      const k = op.path[i];
      if (!Object.hasOwn(o, k)) { o[k] = {}; created.push(op.path.slice(0, i + 1)); }
      if (!isObj(o[k])) { conflicts.push(`${op.path.slice(0, i + 1).join('.')} is not an object in the user's file`); o = null; break; }
      o = o[k];
    }
    if (!o) continue;
    o[op.path.at(-1)] = op.to;
    done.push({ path: op.path, before: u, after: op.to, created });
  }
  if (conflicts.length) throw new ApexError(`${what}: the mod and the user's own file disagree; nothing was written.\n    ${conflicts.join('\n    ')}`, 'show the user; they choose: keep their setting (take the mod out), or change their file and run it again');
  return { text: jsonText(r), ops: done };
}
function jsonUndo(text, ops, what) {
  let r;
  try { r = jsonRead(text, what); } catch (e) { return { conflicts: [e.message] }; }
  const conflicts = [];
  for (const op of [...ops].reverse()) {
    if (op.same) continue;
    const u = getAt(r.obj, op.path);
    if (u === undefined) continue; // taken out by the user: it stays out
    if (!deq(u, op.after)) { conflicts.push(`${op.path.join('.')} was changed since ModJolt set it (ModJolt wrote ${JSON.stringify(op.after)}; now ${JSON.stringify(u)})`); continue; }
    const parent = getAt(r.obj, op.path.slice(0, -1)) ?? r.obj;
    if (op.before === undefined) delete parent[op.path.at(-1)]; else parent[op.path.at(-1)] = op.before;
    for (const c of [...(op.created || [])].reverse()) { const v = getAt(r.obj, c); if (isObj(v) && !Object.keys(v).length) delete (getAt(r.obj, c.slice(0, -1)) ?? r.obj)[c.at(-1)]; }
  }
  if (conflicts.length) return { conflicts };
  return { text: jsonText(r) };
}

// ---- lines: the mod's patch, and taking it out again with a three-way merge ------------------------------

function applyPatch(root, cfg, f, base, state = root) {
  const patch = git(root, ['diff', '--no-color', '--no-ext-diff', cfg.base.sha, 'HEAD', '--', f.file]).out;
  const tmp = tmpDir(state);
  try {
    git(tmp, ['init', '-q']);
    fs.mkdirSync(path.dirname(path.join(tmp, f.file)), { recursive: true });
    fs.writeFileSync(path.join(tmp, f.file), base);
    fs.writeFileSync(path.join(tmp, 'mod.patch'), patch);
    const r = git(tmp, ['apply', '--whitespace=nowarn', 'mod.patch'], { ok: true });
    if (r.code !== 0) throw new ApexError(`The mod's lines for ${short(f.target)} do not apply to the user's own file (it differs from the app's template around them). Nothing was written.\n${patch.split('\n').filter((l) => /^[+-][^+-]/.test(l)).map((l) => `      ${l}`).join('\n')}`, 'show the user those lines; they can add them to their file themselves, or run modjolt use --overlay again after their file matches');
    return fs.readFileSync(path.join(tmp, f.file), 'utf8');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
/** current, with the change from base to other applied (git merge-file); null when that overlaps the user's own edits. */
function merge3(root, current, base, other) {
  const tmp = tmpDir(root);
  try {
    for (const [n, v] of [['current', current], ['base', base], ['other', other]]) fs.writeFileSync(path.join(tmp, n), v ?? '');
    const r = run('git', ['merge-file', '-p', 'current', 'base', 'other'], { cwd: tmp });
    return r.code === 0 ? r.out : null;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---- the plan: what each file becomes -------------------------------------------------------------------

/** Takes ModJolt's earlier change out of a file as it is now, keeping every edit of the user's own: { text } or { conflict }. */
function unapply(root, f, cur) {
  if (same(cur.state, f.after)) return { text: kept(root, f.orig), exact: true };
  const what = short(f.target);
  if (!cur.state.exists) return f.orig.exists ? { conflict: `${what} was deleted since ModJolt wrote it` } : { text: null, note: `${what} was already taken away (by the user)` };
  const empty = (t) => (t === '' && !f.orig.exists ? null : t);
  switch (f.strategy) {
    case 'append': case 'include-hook': {
      if (!f.inserted) return { text: cur.text };
      const r = takeBlock(cur.text, f.inserted);
      if (r.ambiguous) return { conflict: `${what}: ModJolt's lines are in it more than once now` };
      if (r.gone) return { text: cur.text, note: `${what}: ModJolt's lines were already taken out (by the user); the file stays as it is` };
      return { text: empty(r.text) };
    }
    case 'merge': {
      const r = f.format === 'json' ? jsonUndo(cur.text, f.ops, what) : kvUndo(cur.text, f.ops, f.format, what);
      if (r.conflicts) return { conflict: `${what}: ${r.conflicts.join('; ')}` };
      return { text: empty(r.text) };
    }
    case 'lines': {
      const t = merge3(root, cur.text, kept(root, f.after), kept(root, f.orig) ?? '');
      if (t === null) return { conflict: `${what}: the user's own changes overlap the mod's lines` };
      return { text: empty(t) };
    }
    default: return { conflict: `${what} was changed since ModJolt wrote it` };
  }
}
const conflictError = (items) => new ApexError(`Changed since ModJolt wrote them: ${items.map((c) => short(c.target)).join(', ')}. Nothing was changed (that would lose the user's own edits).\n${items.map((c) => `  ${c.why}${c.diff?.length ? `\n    what ModJolt wrote → what is there now:\n${c.diff.map((l) => `      ${l}`).join('\n')}` : ''}`).join('\n')}`,
  'show the user; they decide: keep their version (leave the overlay as it is), or move their own edits aside and run it again');

/** Files the overlays of other copies have written: two overlays never change the same file. */
function otherOverlays(root) {
  const all = path.dirname(dirOf(root));
  const mine = path.basename(dirOf(root));
  const taken = new Map();
  for (const d of fs.existsSync(all) ? fs.readdirSync(all) : []) {
    if (d === mine) continue;
    const rec = readJson(path.join(all, d, 'installed.json'), null);
    for (const f of rec?.files || []) taken.set(f.target, rec.project || `another copy (${d})`);
  }
  return taken;
}

/** Everything an install would do, computed without writing any of the user's files (copies of every state are kept in ModJolt's state). */
export function planOverlay(root, cfg, { state = root } = {}) {
  // state: the copy whose ModJolt state (journal, kept files, what is installed) counts; another folder only for a preview of a mod not added yet
  const ov = overlayOf(cfg);
  if (process.getuid?.() === 0 || process.env.MODJOLT_TEST_OVERLAY_UID === '0') // (the variable: tests only)
    throw new ApexError('ModJolt does not write a config overlay as root: it is the user\'s own configuration, written with their own rights.', 'run it as the user, without sudo');
  recoverOverlay(state);
  const { files, outside } = overlayChanges(root, cfg);
  if (outside.length) throw new ApexError(`The mods change files outside the user-config template (${rootsText(ov)}): ${outside.slice(0, 5).join(', ')}. A config overlay installs only the user's own files, never the app's.`, 'change the mods so they touch only that folder');
  if (!files.length) throw new ApexError('The mods change nothing in the user-config template.', 'modjolt status');
  const decl = ov.files || {};
  const items = [];
  const hooks = new Map();
  const problems = [];
  for (const f of files) {
    const d = decl[f.file] || {};
    if (f.status === 'D') throw new ApexError(`A mod deletes ${f.file}; a config overlay only adds files or changes them.`, 'change the mod so that it adds or edits, never deletes');
    if (f.mode === '120000' || f.mode === '160000') throw new ApexError(`A mod makes ${f.file} a ${f.mode === '120000' ? 'link' : 'submodule'}; a config overlay writes only plain files.`, 'change the mod');
    const before = f.status === 'A' ? null : git(root, ['show', `${cfg.base.sha}:${f.file}`]).out;
    const after = git(root, ['show', `HEAD:${f.file}`]).out;
    if (after.includes('\0')) throw new ApexError(`${f.file} is not a text file; an overlay changes only text configuration.`, 'change the mod');
    let strategy;
    if (d.strategy === 'include') {
      strategy = 'add';
      const m = mapCopyPath(ov, d.into);
      if (!m) throw new ApexError(`${d.into} (the main file ${f.file} is hooked into) is not inside a declared root.`, 'modjolt config overlay <folder or file of the copy> <~/…>');
      const h = hooks.get(m.target) || { ...m, copy: d.into, format: d.format, files: [] };
      if (h.format !== d.format) throw new ApexError(`${d.into} is declared with two include formats (${h.format}, ${d.format}).`);
      h.files.push(f.target);
      hooks.set(m.target, h);
    } else if (d.strategy && d.strategy !== 'auto') strategy = d.strategy;
    else if (f.status === 'A') strategy = 'add';
    else strategy = before.endsWith('\n') && after.startsWith(before) ? 'append' : 'lines';
    if (f.mode === '100755' && !d.executable) problems.push(`${f.file} is an executable file: it is written only when declared, and shown, as executable config (modjolt config overlay-file ${f.file} ${d.strategy || 'auto'} --executable)`);
    items.push({ ...f, strategy, before, after, exec: !!d.executable, format: d.format || MERGE_FORMATS[path.extname(f.file).toLowerCase()], fileMode: f.mode === '100755' && d.executable ? 0o755 : null });
  }
  for (const [target, h] of hooks) {
    if (items.some((i) => i.target === target)) throw new ApexError(`${h.copy} is changed by a mod and is also the file ${h.files.map(short).join(', ')} ${h.files.length > 1 ? 'are' : 'is'} hooked into; it can be only one of them.`, 'let the mod change it, or declare the include, not both');
    items.push({ file: h.copy, target, root: h.root, strategy: 'include-hook', format: h.format, includes: [...h.files].sort(), exec: !!decl[h.copy]?.executable });
  }
  // one order, whatever the order of the mods' changes: by the place each file goes
  items.sort((x, y) => (x.target < y.target ? -1 : x.target > y.target ? 1 : 0));
  const dup = items.find((x, i) => items.findIndex((y) => y.target === x.target) !== i);
  if (dup) throw new ApexError(`Two files of the copy go to ${short(dup.target)}.`, 'declare roots that do not overlap');
  // safety first, for every file, before anything is computed
  const taken = otherOverlays(state);
  for (const it of items) {
    checkTarget(state, it.root, it.target, root);
    const c = classify(it.target);
    it.class = c;
    if (c.never) throw new ApexError(`${short(it.target)} holds ${c.never}; no overlay ever writes it. Nothing was written.`, 'change the mod so it does not touch that file');
    if (c.login && !it.exec) problems.push(`${short(it.target)} is ${c.login}: it runs at login, not only when the app starts. It is written only when declared, and shown, as executable config: modjolt config overlay-file ${it.file} ${it.strategy === 'include-hook' ? 'auto' : (decl[it.file]?.strategy || 'auto')} --executable`);
    if (taken.has(it.target)) problems.push(`${short(it.target)} is already changed by the overlay of another copy (${taken.get(it.target)}). Two overlays never change the same file, so which one wins is never left to chance: take that one out first (in that copy: modjolt use --off), or put both mods in one copy (one order, one install)`);
  }
  if (problems.length) throw new ApexError(`Not installed; nothing was written:\n  - ${problems.join('\n  - ')}`, 'show the user; nothing changed');
  // what each file becomes: the user's file as it is now, with an earlier install taken out (their own edits kept), then the mod's change
  const prev = new Map((installedRecord(state)?.files || []).map((f) => [f.target, f]));
  const conflicts = []; const notes = []; const plan = []; const record = []; const dirs = [];
  for (const it of items) {
    const cur = readTarget(state, it.target);
    let base = cur.text;
    let baseMode = cur.state.mode;
    const had = prev.get(it.target);
    if (had) {
      const u = unapply(state, had, cur);
      if (u.conflict) { conflicts.push({ target: it.target, why: u.conflict, diff: diffLines(state, kept(state, had.after), cur.text) }); continue; }
      if (u.note) notes.push(u.note);
      base = u.text; baseMode = had.orig.mode || baseMode;
    }
    const what = short(it.target);
    let text; const extra = {};
    switch (it.strategy) {
      case 'add':
        if (base !== null && base !== it.after) throw new ApexError(`${what} is the user's own file, and the mod brings a file of the same name; nothing was written.`, `show the user both; to let the mod's file replace theirs (kept for undo): modjolt config overlay-file ${it.file} replace`);
        text = it.after; break;
      case 'replace': text = it.after; break;
      case 'append': {
        if (base === null) throw new ApexError(`The mod adds to ${what}, which the user does not have.`, 'tell the user; the overlay needs that file');
        const tail = it.after.slice(it.before.length);
        if (base.endsWith(tail)) { text = base; extra.inserted = null; break; } // the user has exactly these lines already: theirs
        const r = inPlace(had, cur, tail) || addBlock(base, tail, false); text = r.text; extra.inserted = r.inserted; break;
      }
      case 'include-hook': {
        const fmt = INCLUDE[it.format];
        for (const p of it.includes) if (/["\\\n]/.test(p)) throw new ApexError(`${short(p)}: a path with a quote, backslash or line break cannot be written into an include line.`);
        if (fmt.clash && base && fmt.clash.test(base)) throw new ApexError(`${what} already has ${it.format === 'alacritty' ? 'its own [general] or import settings' : 'its own include settings'}; adding ModJolt's would clash. Nothing was written.`, 'show the user; they can add the import line themselves');
        const block = `${fmt.c} ModJolt overlay: begin (modjolt use --off takes these lines out)\n${it.includes.map((p) => fmt.line(p)).join('\n')}\n${fmt.c} ModJolt overlay: end\n`;
        const r = inPlace(had, cur, block) || addBlock(base, block, fmt.start); text = r.text; extra.inserted = r.inserted; extra.place = fmt.start ? 'start' : 'end'; break;
      }
      case 'merge': {
        if (it.format === 'json') { const r = jsonApply(base, jsonOps(it.before, it.after, what), what); text = r.text; extra.ops = r.ops; }
        else if (it.format === 'toml' || it.format === 'ini') { const r = kvApply(base, kvOps(it.before, it.after, it.format, what), it.format, what); text = r.text; extra.ops = r.ops; }
        else throw new ApexError(`${what}: ModJolt merges only JSON, TOML and INI files key by key.`, `modjolt config overlay-file ${it.file} merge --format json|toml|ini   (or use another strategy)`);
        break;
      }
      case 'lines':
        if (base === null) throw new ApexError(`The mod adds to ${what}, which the user does not have.`, 'tell the user; the overlay needs that file');
        text = applyPatch(root, cfg, it, base, state); break;
      default: throw new ApexError(`Unknown strategy for ${what}: ${it.strategy}.`);
    }
    const orig = stateFor(state, base, baseMode);
    const want = stateFor(state, text, it.fileMode || (base !== null ? baseMode : 0o644));
    const mk = [...new Set([...(had?.dirs || []), ...missingDirs(it.target, expand(it.root.kind === 'dir' ? it.root.to : path.dirname(it.root.to)))])];
    dirs.push(...mk);
    plan.push({ target: it.target, start: cur.state, want, content: text, it, cur: cur.text });
    record.push({ target: it.target, copy: it.file, strategy: it.strategy, format: it.format, exec: it.exec, orig, after: want, dirs: mk, ...extra });
  }
  // files an earlier install wrote that this state no longer changes: ModJolt's change taken out, the user's edits kept
  for (const [target, had] of prev) {
    if (items.some((i) => i.target === target)) continue;
    const cur = readTarget(state, target);
    const u = unapply(state, had, cur);
    if (u.conflict) { conflicts.push({ target, why: u.conflict, diff: diffLines(state, kept(state, had.after), cur.text) }); continue; }
    const want = u.exact ? had.orig : stateFor(state, u.text, cur.state.mode);
    plan.push({ target, start: cur.state, want, content: u.exact ? null : u.text, removed: true, cur: cur.text, it: { strategy: had.strategy }, dirs: had.dirs });
  }
  if (conflicts.length) throw conflictError(conflicts);
  return { plan, record, notes, dirs };
}

const LABEL = {
  add: 'a new file', replace: 'replaces the user\'s file (theirs is kept for undo)', append: 'the mod\'s lines, appended at the end of the user\'s own file',
  'include-hook': 'an include line in the user\'s own file', merge: 'keys set in the user\'s own file (every other line kept as it is)', lines: 'the mod\'s lines, applied to the user\'s own file',
};
/** Every file and every line an install changes: what the user sees before agreeing. */
export function describePlan(root, p) {
  const L = [];
  for (const x of p.plan) {
    const changes = !same(x.start, x.want);
    const r = p.record.find((y) => y.target === x.target);
    L.push(`  ${short(x.target)}  ${x.removed ? 'no longer changed by the mods: ModJolt\'s change taken out' : `${LABEL[x.it.strategy]}${r?.place === 'start' ? ' (at the top)' : ''}${['merge', 'include-hook'].includes(x.it.strategy) ? ` [${x.it.format}]` : ''}`}${changes ? '' : '  (already so; nothing to write)'}`);
    if (x.it.exec) L.push(`    ! EXECUTABLE CONFIG${x.it.class?.login ? `: ${x.it.class.login}, run at login` : ''}; it runs with the user's rights`);
    else if (x.it.class?.code) L.push('    (the app runs code or commands from this file)');
    if (changes) L.push(...diffLines(root, x.cur ?? '', x.want.exists ? (x.content ?? kept(root, x.want)) : '').map((l) => `      ${l}`));
  }
  return L;
}

// ---- install and remove ------------------------------------------------------------------------

/** Install (or update to this state): every file of the plan, under the journal. */
export function installOverlay(root, cfg, { pin }) {
  const p = planOverlay(root, cfg);
  const shown = describePlan(root, p);
  const changing = p.plan.filter((x) => !same(x.start, x.want));
  if (changing.length) transact(root, 'install', changing, p.dirs.filter((d) => !fs.existsSync(d)));
  for (const x of p.plan.filter((y) => y.removed)) rmEmptyDirs(x.dirs);
  const rec = { v: 2, project: root, tree: git(root, ['rev-parse', 'HEAD^{tree}']).out.trim(), base: cfg.base, pin, at: now(), roots: rootsOf(cfg.overlay), to: cfg.overlay.to, mods: [...cfg.order], files: p.record };
  writeJson(recordFile(root), rec);
  // done only now: until the record is written, an interruption puts every file back as it was
  fs.rmSync(txnFile(root), { force: true });
  return { rec, changed: changing.map((x) => x.target), unchanged: p.plan.length - changing.length, shown, notes: p.notes };
}

export function removeOverlay(root) {
  recoverOverlay(root);
  const rec = installedRecord(root);
  if (!rec) return { removed: [], notes: [] };
  const plan = []; const conflicts = []; const notes = [];
  for (const f of rec.files) {
    const cur = readTarget(root, f.target);
    const u = unapply(root, f, cur);
    if (u.conflict) { conflicts.push({ target: f.target, why: u.conflict, diff: diffLines(root, kept(root, f.after), cur.text) }); continue; }
    if (u.note) notes.push(u.note);
    else if (!u.exact) notes.push(`${short(f.target)}: the user's own later edits are kept; only ModJolt's change was taken out`);
    plan.push({ target: f.target, start: cur.state, want: u.exact ? f.orig : stateFor(root, u.text, cur.state.mode), content: u.exact ? null : u.text });
  }
  if (conflicts.length) throw conflictError(conflicts);
  const dirs = rec.files.flatMap((f) => f.dirs || []);
  transact(root, 'off', plan.filter((x) => !same(x.start, x.want)), dirs);
  rmEmptyDirs(dirs);
  fs.rmSync(recordFile(root), { force: true });
  fs.rmSync(txnFile(root), { force: true });
  return { removed: plan.map((x) => x.target), notes };
}

/** One line for status: where the overlay is installed and whether the installed app is still the version it was verified on. */
export function overlayLine(root, cfg) {
  // an interrupted install or undo is put back first (the next modjolt command in the copy, whichever it is)
  const said = { lines: [] };
  let pending = false;
  try { recoverOverlay(root, said); } catch { pending = fs.existsSync(txnFile(root)); }
  const front = said.lines.length ? `${said.lines.join(' ').trim().replace(/^! /, '')}\n    ` : '';
  const r = overlayState(root, cfg, pending);
  return { ...r, line: front + r.line };
}
function overlayState(root, cfg, pending) {
  const rec = installedRecord(root);
  if (!rec) return { line: pending ? 'an install of the overlay was interrupted and could not be put back yet; the next modjolt command here tries again' : `not installed into ${rootsOf(cfg.overlay).map((r) => r.to).join(', ')} yet: modjolt use --overlay --preview shows every change, modjolt use --overlay writes it`, stale: true };
  const v = installedVersion(cfg.overlay);
  const files = rec.files.map((f) => short(f.target)).join(', ');
  if (v !== rec.pin) return { line: `installed in ${files}, verified on\n      ${rec.pin.split('\n').join(' | ')}\n    but the installed version is now\n      ${(v ?? '(the version command did not answer, or its output does not match the pattern)').split('\n').join(' | ')}\n    It is NOT verified on that version. ${cfg.base?.sha && cfg.base.sha !== rec.base?.sha && !cfg.overlay.pins?.[cfg.base.sha] ? `The copy is now at ${cfg.base.ref}: if that is the installed version, record it (modjolt config version --pin), then modjolt use --overlay` : 'Move the copy to it and check (modjolt update <its commit>), then modjolt config version --pin and modjolt use --overlay'}; or take the overlay out: modjolt use --off`, stale: true };
  const sameTree = rec.tree === git(root, ['rev-parse', 'HEAD^{tree}']).out.trim();
  return { line: `installed in ${files} (verified on ${rec.base.ref}${sameTree ? '' : '; the copy changed since: modjolt use --overlay installs this state'})`, stale: !sameTree };
}

// ---- sharing: the overlay settings travel with a mod; the plan is what a person approves ----------------------

const stable = (v) => (Array.isArray(v) ? `[${v.map(stable).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}` : JSON.stringify(v ?? null));
export const stableJson = stable;

/** What an export carries (mod.json "overlay"): every root, the version command, its pattern and the pin for this copy's commit, every file's strategy and executable flag. */
export function overlaySpec(cfg) {
  const ov = overlayOf(cfg);
  if (!ov) return null;
  const pin = ov.pins?.[cfg.base?.sha];
  return {
    roots: rootsOf(ov).map(({ from, to, kind }) => ({ from, to, kind })),
    ...(ov.version ? { version: ov.version } : {}), ...(ov.versionMatch ? { versionMatch: ov.versionMatch } : {}),
    ...(typeof pin === 'string' && cfg.base?.sha ? { pins: { [cfg.base.sha]: pin } } : {}),
    files: Object.fromEntries(Object.entries(ov.files || {}).sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, d]) => [k, Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined))])),
  };
}

/** The overlay settings of a mod that arrived: read strictly; anything unexpected refuses the mod. */
export function checkOverlaySpec(s) {
  const bad = (why) => new ApexError(`Refused: the mod's config overlay settings are malformed (${why}).`);
  const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  if (!obj(s)) throw bad('not an object');
  for (const k of Object.keys(s)) if (!['roots', 'version', 'versionMatch', 'pins', 'files'].includes(k)) throw bad(`unknown field "${k}"`);
  if (!Array.isArray(s.roots) || !s.roots.length || s.roots.length > 20) throw bad('roots');
  const roots = s.roots.map((r) => {
    if (!obj(r) || Object.keys(r).some((k) => !['from', 'to', 'kind'].includes(k))) throw bad('a root');
    const from = copyPath(r.from);
    if (!from || from !== r.from) throw bad(`root ${JSON.stringify(r.from)}`);
    const to = r.to;
    if (typeof to !== 'string' || to.length > 300 || !/^~\/[^\0\n\r\\]+$/.test(to) || /\/$|\/\//.test(to) || to.slice(2).split('/').some((x) => x === '.' || x === '..')) throw bad(`root target ${JSON.stringify(to)} (a folder or file inside the home folder, as ~/…)`);
    if (!['dir', 'file'].includes(r.kind)) throw bad('root kind');
    return { from, to, kind: r.kind };
  });
  for (let i = 0; i < roots.length; i++) for (let j = i + 1; j < roots.length; j++) {
    if (roots[i].from === roots[j].from || inside(roots[i].to, roots[j].to) || inside(roots[j].to, roots[i].to)) throw bad(`roots ${roots[i].to} and ${roots[j].to} overlap`);
  }
  const out = { roots };
  if (s.version !== undefined) {
    if (typeof s.version !== 'string' || !s.version.trim() || s.version.length > 500 || /[\0\n\r]/.test(s.version)) throw bad('version command');
    out.version = s.version;
  }
  if (s.versionMatch !== undefined) {
    if (typeof s.versionMatch !== 'string' || s.versionMatch.length > 300) throw bad('version pattern');
    try { new RegExp(s.versionMatch, 'm'); } catch { throw bad('version pattern'); }
    out.versionMatch = s.versionMatch;
  }
  if (s.pins !== undefined) {
    if (!obj(s.pins) || Object.keys(s.pins).length > 5) throw bad('pins');
    for (const [k, v] of Object.entries(s.pins)) if (!/^[0-9a-f]{40}$/.test(k) || typeof v !== 'string' || v.length > 2000) throw bad('a pin');
    out.pins = { ...s.pins };
  }
  const ov = { roots };
  out.files = {};
  if (s.files !== undefined) {
    if (!obj(s.files) || Object.keys(s.files).length > 500) throw bad('files');
    for (const [k, d] of Object.entries(s.files)) {
      if (copyPath(k) !== k || !mapCopyPath(ov, k)) throw bad(`file ${JSON.stringify(k)} (not inside a root)`);
      if (!obj(d) || Object.keys(d).some((x) => !['strategy', 'into', 'format', 'executable'].includes(x))) throw bad(`file ${k}`);
      if (!STRATEGIES.includes(d.strategy)) throw bad(`strategy of ${k}`);
      if (d.executable !== undefined && d.executable !== true) throw bad(`executable flag of ${k}`);
      if (d.strategy === 'include') {
        if (copyPath(d.into) !== d.into || d.into === k || !mapCopyPath(ov, d.into) || !INCLUDE[d.format]) throw bad(`include of ${k}`);
      } else if (d.into !== undefined) throw bad(`file ${k}`);
      if (d.strategy === 'merge') { if (!['json', 'toml', 'ini'].includes(d.format)) throw bad(`merge format of ${k}`); } else if (d.strategy !== 'include' && d.format !== undefined) throw bad(`file ${k}`);
      if (d.strategy === 'auto' && !d.executable) throw bad(`file ${k}`);
      out.files[k] = { ...d };
    }
  }
  return out;
}

// Someone else's version command runs each time the overlay is installed or its status is read. It is taken over
// only when it is plainly a version query: a package manager's query of named packages, or one program asked for its
// version. Anything else is shown, never set. Even then it runs as an argument list (no shell), with its program
// found outside the home folder, in the check sandbox, in an empty folder (installedVersion).
const VERSION_QUERY = [
  /^(pacman -Q|rpm -q|dpkg-query -W|brew list --versions|apk info -v|xbps-query -p pkgver|flatpak info)( [A-Za-z0-9][\w.+-]*)+$/,
  /^[A-Za-z0-9][\w.+-]* (--version|-V|version)$/,
];
// programs whose "version" (or -V) is not a version query: they run another program or a script named by their
// argument, fetch a package to run (npx version, uvx version), reach the network or a host, or run as someone else
const NOT_A_QUERY = new Set(['env', 'sudo', 'doas', 'su', 'pkexec', 'run0', 'xargs', 'nohup', 'nice', 'time', 'timeout', 'exec', 'command', 'builtin', 'eval', 'source', 'watch', 'script', 'setsid', 'stdbuf', 'chroot', 'unshare', 'nsenter', 'flock', 'caffeinate',
  'sh', 'bash', 'zsh', 'dash', 'ksh', 'mksh', 'csh', 'tcsh', 'fish', 'nu', 'elvish', 'xonsh', 'pwsh', 'busybox', 'toybox',
  'node', 'nodejs', 'deno', 'bun', 'bunx', 'npx', 'pnpx', 'npm', 'pnpm', 'yarn', 'corepack', 'uv', 'uvx', 'pipx', 'pip', 'pip3', 'poetry', 'pdm', 'hatch', 'conda', 'mamba', 'micromamba',
  'python', 'python2', 'python3', 'pypy', 'pypy3', 'perl', 'ruby', 'irb', 'php', 'lua', 'luajit', 'tclsh', 'wish', 'Rscript', 'R', 'julia', 'java', 'jshell', 'osascript', 'swift', 'awk', 'gawk', 'mawk', 'nawk', 'sed', 'expect', 'make', 'gmake', 'cmake', 'ninja', 'just', 'task', 'rake',
  'open', 'xdg-open', 'gio', 'kioclient', 'launchctl', 'systemctl', 'systemd-run', 'flatpak', 'snap', 'docker', 'podman', 'kubectl', 'nix', 'nix-shell', 'nix-env', 'guix',
  'curl', 'wget', 'aria2c', 'ssh', 'scp', 'sftp', 'rsync', 'nc', 'ncat', 'netcat', 'socat', 'telnet', 'ftp', 'gh', 'screen', 'emacs', 'vim', 'nvim', 'vi', 'code']);
// (for those, only "<program> --version" is taken over: every one of them prints its version for exactly that)
export const versionQuery = (cmd) => typeof cmd === 'string' && (VERSION_QUERY[0].test(cmd) || (VERSION_QUERY[1].test(cmd) && (!NOT_A_QUERY.has(cmd.split(' ')[0]) || cmd.endsWith(' --version'))));
const shq = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
/**
 * The argv an imported version command runs as: its program found on PATH (absolute folders only, never inside the
 * home folder, never a link that leads there), then its words as they are. null: not a plain version query, or no
 * such program outside the home folder.
 */
export function importedVersionArgv(cmd, PATH = process.env.PATH || '') {
  if (!versionQuery(cmd)) return null;
  const [prog, ...rest] = cmd.split(' ');
  const h = realHome();
  for (const d of PATH.split(':')) {
    if (!d || !path.isAbsolute(d)) continue;
    const f = path.join(d, prog);
    let real;
    try { if (!fs.statSync(f).isFile()) continue; fs.accessSync(f, fs.constants.X_OK); real = fs.realpathSync(f); } catch { continue; }
    if (inside(path.resolve(d), home()) || inside(real, h) || inside(real, home())) continue;
    // (the name as found, not its real path: programs that act on the name they are started by keep working)
    return [f, ...rest];
  }
  return null;
}

/** The overlay settings a copy takes over from a mod's (after the person's approval): { ov, notes }. */
export function overlayFromSpec(spec, baseSha) {
  const roots = spec.roots.map((r) => ({ ...r }));
  const ov = { roots, from: roots[0].from, to: roots[0].to, files: structuredClone(spec.files || {}) };
  const notes = [];
  if (spec.version && versionQuery(spec.version)) {
    ov.version = spec.version; ov.versionFrom = 'import';
    if (spec.versionMatch) ov.versionMatch = spec.versionMatch;
    if (typeof spec.pins?.[baseSha] === 'string') ov.pins = { [baseSha]: spec.pins[baseSha] };
  } else if (spec.version) notes.push(`its version command is not taken over (only a package query or "<program> --version" is: it would run with your rights): ${JSON.stringify(spec.version.slice(0, 200))}; set your own: modjolt config version "<command>"${spec.versionMatch ? ` --match ${JSON.stringify(spec.versionMatch)}` : ''}, then modjolt config version --pin`);
  return { ov, notes };
}

/** The settings this copy will use for a mod: its own when it has them (never replaced), else the mod's. */
export const effectiveOverlay = (cfg, spec) => cfg.overlay || (spec ? overlayFromSpec(spec, cfg.base?.sha).ov : null);

const tildeOf = (r, f) => (r.kind === 'dir' ? `${r.to}/${f.slice(r.from.length + 1)}` : r.to);

/** The plan for one mod's files, as settings (independent of the user's own files): where each file goes, how, executable or not, and the version it is pinned to. Its hash is what an approval binds. */
export function planSpec(ov, files, baseSha) {
  const decl = ov?.files || {};
  const entries = [];
  const seen = new Set();
  const add = (f, extra = {}) => {
    if (seen.has(f)) return;
    seen.add(f);
    const m = mapCopyPath(ov, f);
    if (!m) { entries.push({ file: f, outside: true }); return; }
    const d = decl[f] || {};
    const c = classify(m.target);
    entries.push({ file: f, to: tildeOf(m.root, f), strategy: d.strategy || 'auto', ...(d.format ? { format: d.format } : {}), ...(d.into ? { into: d.into } : {}), ...(d.executable ? { executable: true } : {}), ...(c.login ? { atLogin: c.login } : {}), ...(c.never ? { never: c.never } : {}), ...extra });
  };
  const own = [...new Set(files || [])].sort();
  for (const f of own) add(f);
  for (const f of own) if (decl[f]?.strategy === 'include' && decl[f].into) add(decl[f].into, { hook: true });
  entries.sort((x, y) => (x.file < y.file ? -1 : x.file > y.file ? 1 : 0));
  const spec = { roots: rootsOf(ov).map(({ from, to, kind }) => ({ from, to, kind })), version: ov?.version || null, versionMatch: ov?.versionMatch || null, pin: ov?.pins?.[baseSha] ?? null, files: entries };
  return { spec, hash: sha256(`modjolt-overlay-plan/1\n${stable(spec)}`) };
}

const STRATEGY_TEXT = { auto: 'added, appended or the mod\'s lines (chosen from the change)', add: 'a new file', replace: 'replaces the user\'s file (theirs kept for undo)', merge: 'keys set in the user\'s own file', include: 'a drop-in file, hooked in with an include line', lines: 'the mod\'s lines, applied to the user\'s own file' };
// the lines a patch changes in one file
function patchLines(patch, file) {
  const L = []; let on = false;
  for (const l of String(patch || '').split('\n')) {
    if (l.startsWith('diff --git ')) { on = l === `diff --git a/${file} b/${file}`; continue; }
    if (on && /^[+-]/.test(l) && !/^(\+\+\+|---) /.test(l)) L.push(l);
  }
  return L.slice(0, 150);
}

/** The plan as settings, file by file (shown when the plan cannot be computed against the user's own files). */
export function describeSpec(spec, patch = '') {
  const L = [];
  for (const e of spec.files) {
    if (e.outside) { L.push(`  ${e.file}  OUTSIDE every root: a config overlay refuses to install it`); continue; }
    L.push(`  ${e.to}  ${e.hook ? 'the user\'s own file, where an include line for the files hooked into it is added' : STRATEGY_TEXT[e.strategy] || e.strategy}${e.format ? ` [${e.format}]` : ''}${e.into ? `, hooked into ${e.into}` : ''}   (from ${e.file})`);
    if (e.never) L.push(`    ! holds ${e.never}: no overlay ever writes it (refused)`);
    if (e.executable) L.push(`    ! EXECUTABLE CONFIG${e.atLogin ? `: ${e.atLogin}, run at login` : ''}; it runs with the user's rights`);
    else if (e.atLogin) L.push(`    ! ${e.atLogin} (runs at login): refused unless declared executable config`);
    L.push(...patchLines(patch, e.file).map((l) => `      ${l}`));
  }
  return L;
}

/** The full plan (as modjolt use --overlay --preview shows it) of this copy with one more mod's patch applied, without adding it: null when the patch does not apply here. */
export function previewWith(root, cfg, ov, patch) {
  const d = tmpDir(root);
  const w = path.join(d, 'copy');
  try {
    git(d, ['clone', '-q', '--shared', '--no-checkout', '--', root, w]);
    git(w, ['-c', 'core.hooksPath=/dev/null', 'checkout', '-q', '--detach', git(root, ['rev-parse', 'HEAD']).out.trim()]);
    fs.writeFileSync(path.join(d, 'mod.patch'), patch);
    if (git(w, ['apply', '--whitespace=nowarn', path.join(d, 'mod.patch')], { ok: true }).code !== 0) return null;
    git(w, ['add', '-A']);
    git(w, ['-c', 'user.name=modjolt', '-c', 'user.email=modjolt@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--no-verify', '-m', 'preview']);
    const p = planOverlay(w, { ...cfg, overlay: ov }, { state: root });
    return { lines: describePlan(root, p), notes: p.notes };
  } finally {
    fs.rmSync(overlayHome(w), { recursive: true, force: true });
    fs.rmSync(d, { recursive: true, force: true });
  }
}
