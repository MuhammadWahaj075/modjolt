// The copy the user runs day to day is never the working copy.
//
// ModJolt changes the working copy all the time: to prove a check fails without a mod it
// switches to an earlier state, an update rebuilds it on a new release, a repair is
// unfinished code. None of that may ever be what the user's command runs. So the
// program in use runs from an *activated* snapshot of a finished state: its own git
// worktree, its own installed dependencies and its own build. A new snapshot is
// prepared next to the current one and switched to with one atomic rename of a
// symlink, only after the command that produced it has finished. A crash at any
// point leaves the previous snapshot in place; a failed or stopped update never
// replaces it.

import fs from 'node:fs';
import path from 'node:path';
import { ApexError, git, readJson, secs, writeJson } from './util.mjs';
import { approvalOf } from './trust.mjs';
import { userCommand } from './brand.mjs';
import { adir, compilerNote, finalRun, hasThirdParty, headSha, installRun, isDirty, loadMod, profileFor, runInstallSteps, unreviewed } from './project.mjs';
import { pickPython, pythonUnchanged, sealPython } from './pyseal.mjs';
import { runStep } from './checks.mjs';
import { parseLockCommand } from './pylock.mjs';
import { activeHome, unsandboxed, markUntrusted, noSandboxWhy, safeEnv, sandboxKind, sandboxed, taintedProject, zoneDir } from './sandbox.mjs';

export const activeBase = (root) => activeHome(root);
export const currentLink = (root) => path.join(activeBase(root), 'current');
const stateFile = (root) => path.join(activeBase(root), 'current.json');

/** The snapshot in use: where its code and its build are, and what it is. */
export function activeState(root) {
  const link = currentLink(root);
  let target;
  try { target = fs.readlinkSync(link); } catch { return null; }
  const dir = path.join(activeBase(root), target);
  const tree = path.join(dir, 'tree');
  if (!fs.existsSync(tree)) return null;
  const sha = git(tree, ['rev-parse', 'HEAD'], { ok: true }).out.trim();
  const rec = readJson(stateFile(root), {});
  // the record is only information; the symlink and the snapshot's own HEAD are the truth
  return { ...(rec.sha === sha ? rec : {}), dir, tree, build: path.join(dir, 'build'), sha };
}

/** Paths the launcher uses: they go through the symlink, so a switch is one rename. */
export const launchPaths = (root) => ({ tree: path.join(currentLink(root), 'tree'), build: path.join(currentLink(root), 'build') });

/**
 * Make the finished state of the working copy the one in use.
 * Returns { changed, ms, sha } or throws; on any failure the previous snapshot stays in use.
 */
export async function activate(root, cfg, { note = () => {} } = {}) {
  if (isDirty(root)) throw new ApexError('activate: the working copy has unsaved changes');
  const waiting = (cfg.order || []).filter((id) => unreviewed(root, loadMod(root, id)));
  if (waiting.length) {
    throw new ApexError(`Not made the copy in use: ${waiting.map((x) => `"${x}"`).join(', ')} ${waiting.length > 1 ? 'were' : 'was'} saved or repaired while code from someone else could change files in this folder, so ${waiting.length > 1 ? 'they' : 'it'} may hold more than was meant. A person checks the change once, then it runs.`,
      `ask the user to run in their own terminal:  cd ${root} && ${userCommand()} approve ${waiting.join(' ')}`, 2);
  }
  const sha = headSha(root);
  const cur = activeState(root);
  // (a sealed Python app is made again when the interpreter it was made with is gone or changed)
  if (cur && cur.sha === sha && fs.existsSync(cur.build) && pythonStill(cur.dir)) return { changed: false, sha };
  const t0 = Date.now();
  const base = activeBase(root);
  fs.mkdirSync(base, { recursive: true });
  // projects made before snapshots existed: keep them out of ModJolt's own records
  const gi = path.join(adir(root), '.gitignore');
  try { const t = fs.readFileSync(gi, 'utf8'); if (!/^active\/$/m.test(t)) fs.appendFileSync(gi, `${t.endsWith('\n') ? '' : '\n'}active/\n`); } catch { /* no records yet */ }
  const name = `${sha.slice(0, 12)}-${Date.now().toString(36)}`;
  const dir = path.join(base, name);
  const tree = path.join(dir, 'tree');
  const build = path.join(dir, 'build');
  const log = path.join(adir(root), 'logs', 'activate.log');
  fs.mkdirSync(path.dirname(log), { recursive: true });
  // Someone else's code is in this state, or ran in this project before (that never stops counting).
  // Then the install and the build run isolated in a throwaway folder (outside the project, with a
  // zone of its own, new each time; they cannot read the working copy), and what the user runs is
  // sealed from it into a new folder: the source checked out from ModJolt's own records, what the
  // install and build made copied as new files. Nothing an isolated step started, still running or
  // not, can write the sealed folder or anything above it.
  const untrusted = hasThirdParty(root, cfg) || taintedProject(root);
  const work = untrusted ? path.join(base, `${name}.work`) : dir;
  const wtree = path.join(work, 'tree');
  const wbuild = path.join(work, 'build');
  // an isolated step cannot open files outside its own folder (the user's own build too, when it runs
  // sandboxed), so every step logs there and the text is copied out; the copy in use keeps no log file
  const slog = path.join(work, 'step.log');
  fs.writeFileSync(log, '');
  const keepLog = () => { try { fs.appendFileSync(log, fs.readFileSync(slog)); fs.rmSync(slog, { force: true }); } catch { /* no output */ } };
  try {
    if (untrusted) {
      if (!sandboxKind()) throw new ApexError(`the copy in use was not prepared: someone else's code is or was in this app and this machine has no sandbox to isolate it${noSandboxWhy()}`);
      markUntrusted(root);
    }
    const w = git(root, ['worktree', 'add', '-q', '--detach', '-f', wtree, sha], { ok: true });
    if (w.code !== 0) throw new ApexError(`could not prepare the copy in use: ${w.err.trim()}`);
    fs.mkdirSync(wbuild, { recursive: true });
    // a Python app (uv.lock, or another lock through python-lock) to be sealed: the interpreter is chosen and recorded here, by ModJolt, before anything
    // isolated runs; the install is made for exactly it (pyseal.mjs)
    const pyApp = (profileFor(wtree)?.id === 'uv' && /\buv sync\b/.test(cfg.commands?.install || '')) || !!parseLockCommand(cfg.commands?.install || '');
    const py = untrusted && cfg.commands?.install && pyApp ? pickPython(wtree, cfg.commands.install) : null;
    // dependencies: the user's own install command, run in the snapshot itself (a Python
    // environment installed "editable" would otherwise point back at the working copy).
    // Nothing is copied from the working copy's dependency folders: checks may write there,
    // and what the user runs must not inherit what a check left behind.
    if (cfg.commands?.install) {
      note('  preparing the copy in use: installing its dependencies…');
      const how = installRun(root, work, cfg, cfg.commands.install, py ? { python: py.path, sealed: true } : {});
      const r = await runInstallSteps(how, { cwd: wtree, timeoutMs: 1800 * 1000, logFile: slog });
      let cc = '';
      if (r.code !== 0) try { cc = compilerNote(finalRun(fs.readFileSync(slog, 'utf8'))); } catch { /* no log */ }
      keepLog();
      if (r.code !== 0) { throw new ApexError(`installing the dependencies of the copy in use failed (${cfg.commands.install})${cc ? `: ${cc}` : ''}; see ${log}`); }
    }
    // the build: made in the snapshot itself, from the snapshot's own files and fresh dependencies
    // (the working copy's build could have read what a check wrote there)
    if (cfg.commands?.build) {
      note('  preparing the copy in use: building it…');
      const kind = sandboxKind();
      const argv = (kind && sandboxed(cfg.commands.build, { root: work, net: false, build: true, untrusted })) || unsandboxed(root, cfg.commands.build);
      const r = await runStep(argv, { root: argv[0] === '/bin/sh' ? root : work, cwd: wtree, env: safeEnv({ APEX_ROOT: wtree, APEX_BUILD: wbuild }), logFile: slog, timeoutMs: 1800 * 1000, build: true, note });
      keepLog();
      if (r.code !== 0) throw new ApexError(`building the copy in use failed${r.diag ? `: ${r.diag}` : ''}; see ${log}`);
    }
    if (untrusted) {
      note('  preparing the copy in use: sealing it…');
      seal(root, sha, work, dir, py);
      if (py) writeJson(path.join(dir, 'python.json'), py);
      removeSnapshot(root, work);
      fs.rmSync(zoneDir(work), { recursive: true, force: true }); // that step's own zone: never used again
    }
    // made on approvals that a test script gave, not a person: the launcher runs it only inside that simulation
    const simulated = (cfg.order || []).map((id) => loadMod(root, id).origin).filter((o) => o && !o.firstParty)
      .some((o) => approvalOf(o.approval || o.hash)?.by === 'simulated')
      || (cfg.order || []).some((id) => loadMod(root, id).review?.by === 'simulated');
    if (simulated) fs.writeFileSync(path.join(dir, 'SIMULATED'), 'approved by a simulated person (MODJOLT_OPERATOR_SIMULATION); not runnable in a normal session\n');
    // the switch: one rename, so a command started at any moment runs either the old or the new snapshot
    const tmp = path.join(base, `.current-${process.pid}`);
    fs.rmSync(tmp, { force: true });
    fs.symlinkSync(name, tmp);
    fs.renameSync(tmp, currentLink(root));
    writeJson(stateFile(root), { sha, version: cfg.base?.ref, mods: [...(cfg.order || [])], at: new Date().toISOString(), snapshot: name });
  } catch (e) {
    removeSnapshot(root, dir);
    if (work !== dir) removeSnapshot(root, work);
    throw e;
  }
  prune(root, cur?.dir);
  return { changed: true, sha, ms: Date.now() - t0, took: secs(Date.now() - t0) };
}

/**
 * The sealed copy: the source checked out again from ModJolt's own records (never the files an
 * isolated step could write), and what the install and the build made, copied as new files (clones on
 * APFS), so no hard link or open file of a process that is still running reaches it. A link that leads
 * back to a place any isolated step could write stops it: nothing of that is used.
 */
function seal(root, sha, work, dir, py = null) {
  const tree = path.join(dir, 'tree');
  const wtree = path.join(work, 'tree');
  const w = git(root, ['worktree', 'add', '-q', '--detach', '-f', tree, sha], { ok: true });
  if (w.code !== 0) throw new ApexError(`could not prepare the copy in use: ${w.err.trim()}`);
  const clone = (from, to) => fs.cpSync(from, to, { recursive: true, mode: fs.constants.COPYFILE_FICLONE, verbatimSymlinks: true, force: true, errorOnExist: false });
  const made = git(wtree, ['ls-files', '--others', '--directory', '-z'], { ok: true }).out.split('\0').filter(Boolean);
  for (const rel of made) clone(path.join(wtree, rel.replace(/\/$/, '')), path.join(tree, rel.replace(/\/$/, '')));
  clone(path.join(work, 'build'), path.join(dir, 'build'));
  // a Python environment is not sealed as it is (its python is a link out of the copy): its site-packages,
  // checked against the packages' records, and programs ModJolt writes itself (pyseal.mjs)
  if (py) sealPython(path.join(wtree, '.apex', 'venv'), path.join(tree, '.apex', 'venv'), py, root);
  const bad = linksLeaving(dir);
  if (bad.length) throw new ApexError(`the copy in use was not made: ${bad.length} link(s) in what the install or build made lead outside the copy (absolute, or out of it) (${bad.slice(0, 3).join(', ')}). Nothing of it was used.`, 'modjolt status', 2);
}

/** Links in a folder that lead outside it, absolute ones, and ones that lead nowhere (relative paths in it). */
export function linksLeaving(dir) {
  // a link may only lead somewhere inside the sealed copy itself: an absolute one, or one that leaves
  // it, could lead to a place isolated code can write (by any of the names a path has on macOS). It is
  // judged by where the system really takes it (every link on the way followed), not by its text; a
  // link that leads nowhere is refused too
  const realDir = fs.realpathSync.native(dir);
  const inside = (p) => p === realDir || p.startsWith(`${realDir}${path.sep}`);
  const bad = [];
  const walk = (d) => {
    let ents = [];
    // a folder that cannot be read cannot be checked: refused, never skipped
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { bad.push(path.relative(dir, d) || '.'); return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) {
        const t = fs.readlinkSync(p);
        let real = null;
        try { real = fs.realpathSync.native(p); } catch { /* leads nowhere */ }
        if (path.isAbsolute(t) || !real || !inside(real)) bad.push(path.relative(dir, p));
      } else if (e.isDirectory()) walk(p); // every folder, .git ones too (the copy's own .git is a file)
    }
  };
  walk(dir);
  return bad;
}

const pythonStill = (dir) => { const f = path.join(dir, 'python.json'); return !fs.existsSync(f) || pythonUnchanged(readJson(f, null)); };

function removeSnapshot(root, dir) {
  git(root, ['worktree', 'remove', '--force', path.join(dir, 'tree')], { ok: true });
  fs.rmSync(dir, { recursive: true, force: true });
  git(root, ['worktree', 'prune'], { ok: true });
}

// keep the snapshot in use and the one before it (a program started a moment ago may still run from it)
function prune(root, previousDir) {
  const base = activeBase(root);
  const cur = activeState(root);
  for (const e of fs.readdirSync(base, { withFileTypes: true })) {
    const d = path.join(base, e.name);
    if (e.name.startsWith('.current-')) { fs.rmSync(d, { force: true }); continue; } // a switch cut short
    if (!e.isDirectory()) continue;
    if (d === cur?.dir || d === previousDir) continue;
    removeSnapshot(root, d);
  }
}

/** Take every snapshot away (modjolt use --off). The working copy is untouched. */
export function deactivate(root) {
  const base = activeBase(root);
  if (!fs.existsSync(base)) return;
  for (const e of fs.readdirSync(base, { withFileTypes: true })) if (e.isDirectory()) removeSnapshot(root, path.join(base, e.name));
  fs.rmSync(base, { recursive: true, force: true });
}

/** One line for status: what the user's command runs, and how that relates to the working copy. */
export function activeLine(root, cfg) {
  const a = activeState(root);
  if (!a) return null;
  const mods = (a.mods || []).filter((id) => { try { return !!loadMod(root, id); } catch { return true; } });
  const same = a.sha === headSha(root) && !isDirty(root);
  return { same, text: `runs ${a.version || a.sha.slice(0, 10)}${mods.length ? ` with ${mods.join(', ')}` : ' with no mods'}${same ? '' : ' — the working copy has changed since; that change reaches the command in use only when it is finished (saved, update completed)'}` };
}
