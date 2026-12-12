// Config overlays: apps the user does not build, but configures. Their own files (Omarchy's
// ~/.config/hypr, a dotfiles distribution's user folder, …) are what a mod changes.
//
// The ModJolt copy is the app's source at the commit of the version the user has installed; that
// source ships the user-config template (for Omarchy: config/, which its installer copies to
// ~/.config). A mod changes files in that template, and every check runs isolated against the
// copy (never against the user's real files or session). `modjolt use --overlay` then writes the
// mod's change into the user's own folder:
//   - only after the installed version is the one the copy is pinned to (a recorded version line),
//     every mod's checks pass on this exact code, and someone else's mod was approved by the user;
//   - a file the mod adds is written; a file the mod edits gets exactly the mod's lines, applied to
//     the user's own file (their other changes stay; if it does not apply, nothing is written);
//   - files are written one by one, each replaced in one step, after a journal and a copy of every
//     file as it was have been kept in ModJolt's state (which no isolated step can read). A failure
//     part way puts back every file already written; an interrupted run is put back by the next
//     modjolt command in that copy;
//   - `modjolt use --off` restores exactly the files as they were before ModJolt first wrote them,
//     and refuses (changing nothing) if the user changed one of them since.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ApexError, git, readJson, run, sha256, writeJson } from './util.mjs';
import { overlayHome } from './sandbox.mjs';

const home = () => os.homedir();
const expand = (p) => (p === '~' ? home() : p.startsWith('~/') ? path.join(home(), p.slice(2)) : p);
const short = (p) => (p.startsWith(home()) ? `~${p.slice(home().length)}` : p);
const now = () => new Date().toISOString();

/** The overlay settings: { from: folder in the copy, to: the user's folder, version: command, pins: { [baseSha]: line } }. */
export const overlayOf = (cfg) => cfg.overlay || null;

/** The installed version, as the recorded command prints it (run with the user's rights: it only reads). */
export function installedVersion(ov) {
  if (!ov?.version) return null;
  const r = run('/bin/sh', ['-c', ov.version], { timeout: 30000 });
  return r.code === 0 ? r.out.trim().replace(/\s+\n/g, '\n') : null;
}

// ---- modjolt config overlay | version -------------------------------------------------------------

export function configOverlay(root, cfg, key, val, a, out) {
  if (key === 'overlay') {
    const [from, to] = val;
    if (!from || !to) throw new ApexError('Say which folder of the copy is the user-config template and where it is installed.', 'modjolt config overlay config ~/.config');
    const f = path.normalize(from).replace(/\/+$/, '');
    if (path.isAbsolute(f) || f.startsWith('..') || !fs.statSync(path.join(root, f), { throwIfNoEntry: false })?.isDirectory()) throw new ApexError(`"${from}" is not a folder of this copy.`, 'modjolt config overlay <folder of the copy> <user folder, e.g. ~/.config>');
    const t = expand(to);
    if (!path.isAbsolute(t) || !(t === home() || t.startsWith(`${home()}/`)) || t === home()) throw new ApexError(`"${to}" must be a folder inside the home folder (for example ~/.config), not the home folder itself.`, 'modjolt config overlay config ~/.config');
    cfg.overlay = { ...(cfg.overlay || {}), from: f, to: to.startsWith('~') ? to : short(t) };
    out.lines.push(`✓ mods of this copy are config overlays: files they change in ${f}/ are installed into ${cfg.overlay.to}/ by modjolt use --overlay`);
    out.lines.push('  Their checks run only isolated (never next to the real files or the running session); on a machine without a sandbox they do not run.');
    out.next = `record how to read the installed version: modjolt config version "<command>"   (for Omarchy: pacman -Q omarchy hyprland)`;
    return;
  }
  // version
  if (!cfg.overlay) throw new ApexError('This copy is not a config overlay.', 'modjolt config overlay <folder of the copy> <user folder>');
  if (a.pin) {
    const v = installedVersion(cfg.overlay);
    if (!v) throw new ApexError(`The version command did not answer: ${cfg.overlay.version || '(none recorded)'}`, 'modjolt config version "<command that prints the installed version>"');
    cfg.overlay.pins = { ...(cfg.overlay.pins || {}), [cfg.base.sha]: v };
    out.lines.push(`✓ the installed version\n    ${v.split('\n').join('\n    ')}\n  is recorded as the one this copy (${cfg.base.ref}, ${cfg.base.sha.slice(0, 12)}) is made from. Only with exactly this version installed does modjolt use --overlay write anything.`);
    out.next = 'modjolt new <mod> "<what the user asked for>"   (or, with a verified mod: modjolt use --overlay)';
    return;
  }
  const cmd = val.join(' ').trim();
  if (!cmd) throw new ApexError('Say how to read the installed version.', 'modjolt config version "pacman -Q omarchy hyprland"');
  cfg.overlay.version = cmd;
  const v = installedVersion(cfg.overlay);
  out.lines.push(`✓ installed version is read with: ${cmd}`);
  out.lines.push(v ? `  it prints now:\n    ${v.split('\n').join('\n    ')}` : '  ! it did not answer here');
  out.next = `if that is the version this copy is made from (${cfg.base.ref}, ${cfg.base.sha.slice(0, 12)}), record it: modjolt config version --pin`;
}

// ---- what the mods change --------------------------------------------------------------------------

/** The overlay's files: every file the mods change between the pinned release and now, inside `from`. */
export function overlayChanges(root, cfg) {
  const ov = overlayOf(cfg);
  const lines = git(root, ['diff', '--name-status', '--no-renames', cfg.base.sha, 'HEAD']).out.split('\n').filter(Boolean);
  const files = [];
  const outside = [];
  for (const l of lines) {
    const [st, file] = l.split('\t');
    if (!file.startsWith(`${ov.from}/`)) { outside.push(file); continue; }
    files.push({ status: st[0], file, rel: file.slice(ov.from.length + 1) });
  }
  return { files, outside };
}

// ---- the journal ---------------------------------------------------------------------------------

const dirOf = (root) => overlayHome(root);
const recordFile = (root) => path.join(dirOf(root), 'installed.json');
const txnFile = (root) => path.join(dirOf(root), 'txn.json');
const blob = (root, h) => path.join(dirOf(root), 'blobs', h);
export const installedRecord = (root) => readJson(recordFile(root), null);

function stateOf(root, target) {
  let st;
  try { st = fs.lstatSync(target); } catch { return { exists: false }; }
  if (!st.isFile()) throw new ApexError(`${short(target)} is not a plain file (a link or a folder); ModJolt leaves it alone and installs nothing.`, 'tell the user; the overlay cannot be installed over it');
  const data = fs.readFileSync(target);
  const h = sha256(data);
  // kept before anything is written: what is restored on undo or after a failure
  const b = blob(root, h);
  if (!fs.existsSync(b)) { fs.mkdirSync(path.dirname(b), { recursive: true, mode: 0o700 }); fs.writeFileSync(`${b}.tmp`, data, { mode: 0o600 }); fs.renameSync(`${b}.tmp`, b); }
  return { exists: true, sha: h, mode: st.mode & 0o777 };
}

const same = (x, y) => (!x.exists && !y.exists) || (x.exists && y.exists && x.sha === y.sha);

/** Puts a file into a recorded state: its kept content, or no file. Each file is replaced in one step. */
function put(root, target, want, content = null) {
  if (!want.exists) { fs.rmSync(target, { force: true }); return; }
  const data = content ?? fs.readFileSync(blob(root, want.sha));
  if (sha256(data) !== want.sha) throw new ApexError(`The kept copy of ${short(target)} does not match its record; nothing more is changed.`, 'tell the user; their file is as it is now');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = path.join(path.dirname(target), `.${path.basename(target)}.modjolt-${process.pid}`);
  fs.writeFileSync(tmp, data, { mode: want.mode || 0o644 });
  fs.renameSync(tmp, target);
}

/** An operation interrupted part way (a crash, a killed process): every file it touched goes back to how it was before it started. */
export function recoverOverlay(root, out = null) {
  const t = readJson(txnFile(root), null);
  if (!t) return false;
  for (const f of t.files) {
    try { fs.rmSync(path.join(path.dirname(f.target), `.${path.basename(f.target)}.modjolt-${t.pid}`), { force: true }); } catch { /* none */ }
    put(root, f.target, f.start);
  }
  fs.rmSync(txnFile(root), { force: true });
  out?.lines.push(`  ! an earlier ${t.kind === 'off' ? 'removal' : 'install'} of this overlay (${t.at}) did not finish; every file it touched is back as it was before it started: ${t.files.map((f) => short(f.target)).join(', ')}`);
  return true;
}

// Writes the planned files under a journal; on any failure, everything written goes back at once. The caller
// removes the journal once its record says what is installed (an interruption before that puts all back).
function transact(root, kind, plan) {
  const dir = dirOf(root);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const t = { kind, at: now(), pid: process.pid, files: plan.map((p) => ({ target: p.target, start: p.start, want: p.want })) };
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
    if (e instanceof ApexError) { recoverOverlay(root); throw e; }
    recoverOverlay(root);
    throw new ApexError(`Writing ${short(plan[n]?.target || '')} failed (${e.message}); every file already written is back as it was. Nothing changed.`, 'tell the user; fix what the message names, then run it again');
  }
}

// ---- install and remove ------------------------------------------------------------------------

/** The content a file of the overlay gets: added files as the mod has them, edited ones with the mod's lines applied to the user's own file. */
function contentFor(root, cfg, f, orig) {
  if (f.status === 'A') return git(root, ['show', `HEAD:${f.file}`]).out;
  if (f.status !== 'M') throw new ApexError(`A mod deletes ${f.file}; a config overlay only adds files or adds to them.`, 'change the mod so that it adds or edits, never deletes');
  if (!orig.exists) throw new ApexError(`The mod adds to ${f.rel}, which the user does not have.`, 'tell the user; the overlay needs that file');
  const patch = git(root, ['diff', '--no-color', '--no-ext-diff', cfg.base.sha, 'HEAD', '--', f.file]).out;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'modjolt-overlay-'));
  try {
    git(tmp, ['init', '-q']);
    fs.mkdirSync(path.dirname(path.join(tmp, f.file)), { recursive: true });
    fs.writeFileSync(path.join(tmp, f.file), fs.readFileSync(blob(root, orig.sha)));
    fs.writeFileSync(path.join(tmp, 'mod.patch'), patch);
    const r = git(tmp, ['apply', '--whitespace=nowarn', 'mod.patch'], { ok: true });
    if (r.code !== 0) throw new ApexError(`The mod's lines for ${f.rel} do not apply to the user's own ${f.rel} (it differs from the app's template around them). Nothing was written.\n${patch.split('\n').filter((l) => /^[+-][^+-]/.test(l)).map((l) => `      ${l}`).join('\n')}`, 'show the user those lines; they can add them to their file themselves, or run modjolt use --overlay again after their file matches');
    return fs.readFileSync(path.join(tmp, f.file), 'utf8');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

export function installOverlay(root, cfg, { pin }) {
  const ov = overlayOf(cfg);
  const to = expand(ov.to);
  recoverOverlay(root);
  const { files, outside } = overlayChanges(root, cfg);
  if (outside.length) throw new ApexError(`The mods change files outside the user-config template (${ov.from}/): ${outside.slice(0, 5).join(', ')}. A config overlay installs only the user's own files, never the app's.`, 'change the mods so they touch only that folder');
  if (!files.length) throw new ApexError('The mods change nothing in the user-config template.', 'modjolt status');
  const before = installedRecord(root);
  const prev = new Map((before?.files || []).map((f) => [f.target, f]));
  const plan = [];
  const record = [];
  const toReal = fs.existsSync(to) ? fs.realpathSync(to) : to;
  for (const f of files) {
    const target = path.join(to, f.rel);
    // never through a link out of the user's folder
    const parent = path.dirname(target);
    if (fs.existsSync(parent) && !(`${fs.realpathSync(parent)}/`).startsWith(`${toReal}/`) && fs.realpathSync(parent) !== toReal) throw new ApexError(`${short(parent)} leads outside ${ov.to}; nothing was written.`, 'tell the user');
    const start = stateOf(root, target);
    const had = prev.get(target);
    if (had && !same(start, had.after)) throw new ApexError(`${short(target)} was changed since ModJolt wrote it; nothing was written.`, `tell the user. To keep their version, leave the overlay as it is; to go back to the files as they were before ModJolt: modjolt use --off`);
    const orig = had ? had.orig : start;
    const content = contentFor(root, cfg, f, orig);
    const h = sha256(content);
    const want = { exists: true, sha: h, mode: orig.mode || 0o644 };
    plan.push({ target, start, want, content });
    record.push({ target, rel: f.rel, status: f.status, orig, after: want });
  }
  // files an earlier install wrote that this state no longer changes: back as they were
  for (const [target, had] of prev) {
    if (record.some((r) => r.target === target)) continue;
    const start = stateOf(root, target);
    if (!same(start, had.after)) throw new ApexError(`${short(target)} was changed since ModJolt wrote it; nothing was written.`, 'tell the user');
    plan.push({ target, start, want: had.orig });
  }
  const changing = plan.filter((p) => !same(p.start, p.want));
  if (changing.length) transact(root, 'install', changing);
  const rec = { tree: git(root, ['rev-parse', 'HEAD^{tree}']).out.trim(), base: cfg.base, pin, at: now(), to: ov.to, mods: [...cfg.order], files: record };
  writeJson(recordFile(root), rec);
  // done only now: until the record is written, an interruption puts every file back as it was
  fs.rmSync(txnFile(root), { force: true });
  return { rec, changed: changing.map((p) => p.target), unchanged: plan.length - changing.length };
}

export function removeOverlay(root) {
  recoverOverlay(root);
  const rec = installedRecord(root);
  if (!rec) return { removed: [] };
  const plan = [];
  const changed = [];
  for (const f of rec.files) {
    const start = stateOf(root, f.target);
    if (!same(start, f.after)) changed.push(f.target);
    plan.push({ target: f.target, start, want: f.orig });
  }
  if (changed.length) throw new ApexError(`Changed since ModJolt wrote them: ${changed.map(short).join(', ')}. Nothing was put back (that would lose those changes).`, 'tell the user which files; if they want them as they were before ModJolt anyway, they move their versions aside first, then: modjolt use --off');
  transact(root, 'off', plan.filter((p) => !same(p.start, p.want)));
  fs.rmSync(recordFile(root), { force: true });
  fs.rmSync(txnFile(root), { force: true });
  return { removed: plan.map((p) => p.target) };
}

/** One line for status: where the overlay is installed and whether the installed app is still the version it was verified on. */
export function overlayLine(root, cfg) {
  const rec = installedRecord(root);
  const pending = fs.existsSync(txnFile(root));
  if (!rec) return { line: pending ? 'an install of the overlay was interrupted; the next modjolt command here puts every file back as it was' : `not installed into ${cfg.overlay.to} yet: modjolt use --overlay`, stale: true };
  const v = installedVersion(cfg.overlay);
  const files = rec.files.map((f) => short(f.target)).join(', ');
  if (v !== null && v !== rec.pin) return { line: `installed in ${files}, verified on\n      ${rec.pin.split('\n').join(' | ')}\n    but the installed version is now\n      ${v.split('\n').join(' | ')}\n    It is NOT verified on that version. ${cfg.base?.sha && cfg.base.sha !== rec.base?.sha && !cfg.overlay.pins?.[cfg.base.sha] ? `The copy is now at ${cfg.base.ref}: if that is the installed version, record it (modjolt config version --pin), then modjolt use --overlay` : 'Move the copy to it and check (modjolt update <its commit>), then modjolt config version --pin and modjolt use --overlay'}; or take the overlay out: modjolt use --off`, stale: true };
  const sameTree = rec.tree === git(root, ['rev-parse', 'HEAD^{tree}']).out.trim();
  return { line: `installed in ${files} (verified on ${rec.base.ref}${sameTree ? '' : '; the copy changed since: modjolt use --overlay installs this state'})`, stale: !sameTree };
}
