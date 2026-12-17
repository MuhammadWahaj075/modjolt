// ModJolt works with any agent that can run shell commands. This file only
// places the same short guide where each agent looks for instructions.

import fs from 'node:fs';
import { noSandboxWhy, sandboxKind } from './sandbox.mjs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { git, run, shell } from './util.mjs';
import { BRAND } from './brand.mjs';
import { apexHome, legacyHomes } from './project.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const MARK = '<!-- modjolt -->';
const BLOCK_START = '<!-- modjolt:start -->';
const BLOCK_END = '<!-- modjolt:end -->';
// what versions before the rename wrote: recognised (and only then removed or replaced), never written
const LEGACY_MARK = '<!-- apex-mods -->';
const LEGACY_BLOCKS = [['<!-- apex-mods:start -->', '<!-- apex-mods:end -->']];
const ours = (t) => t.includes(MARK) || t.includes(LEGACY_MARK);

const realOr = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };

/**
 * This installation is a Claude Code plugin: its root holds the plugin manifest and lies in Claude
 * Code's plugins folder (~/.claude/plugins/…, or CLAUDE_CONFIG_DIR/plugins/…), or is the
 * CLAUDE_PLUGIN_ROOT Claude Code names. The plugin then brings the skill and puts bin/modjolt on
 * Claude's PATH, and its folder is replaced on every update.
 */
export function pluginInstall(root = path.resolve(here, '..')) {
  const r = realOr(root);
  if (!fs.existsSync(path.join(r, '.claude-plugin', 'plugin.json'))) return false;
  if (process.env.CLAUDE_PLUGIN_ROOT && realOr(process.env.CLAUDE_PLUGIN_ROOT) === r) return true;
  const bases = [path.join(os.homedir(), '.claude'), process.env.CLAUDE_CONFIG_DIR].filter(Boolean).map(realOr);
  return bases.some((b) => r.startsWith(path.join(b, 'plugins') + path.sep)) || /[\\/]\.claude[\\/]plugins[\\/]/.test(r);
}

/** Claude Code already has the ModJolt plugin installed (CLI installed separately): the plugin brings the skill. */
export function claudeHasPlugin(cfg = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(cfg, 'plugins', 'installed_plugins.json'), 'utf8'));
    return Object.keys(j.plugins || {}).some((k) => /^modjolt@/.test(k));
  } catch { return false; }
}

/** How an agent should invoke this very installation. */
export function apexCommand() {
  // the plugin's bin/ is on Claude Code's PATH; its own folder changes with every update
  if (pluginInstall()) return BRAND.command;
  const bin = path.resolve(here, '..', 'bin', 'modjolt.mjs');
  const onPath = run(shell(), ['-c', `command -v ${BRAND.command}`]).out.trim();
  try {
    if (onPath && [bin, path.join(path.dirname(bin), BRAND.command)].some((b) => fs.realpathSync(onPath) === realOr(b))) return BRAND.command;
    // the user-level installer's launcher: it always runs the installed current version
    if (onPath && fs.readFileSync(onPath, 'utf8').includes('made by the modjolt installer')) return BRAND.command;
  } catch { /* fall through */ }
  return process.env.MODJOLT_INVOKE || process.env.APEX_INVOKE || `node ${bin}`;
}

export function guideText({ frontmatter = false } = {}) {
  let text = fs.readFileSync(path.resolve(here, '..', 'skill', 'SKILL.md'), 'utf8').replaceAll('{{APEX}}', apexCommand());
  if (!frontmatter) text = text.replace(/^---\n[\s\S]*?\n---\n+/, '');
  return text;
}

const pointer = () => `${MARK}
# This app is customised with ModJolt

Changes to this app are kept as mods (intent + checks + code) in \`.apex/\` (ModJolt's project folder).
Before changing anything here, run \`${apexCommand()} guide\` and follow it.
Quick view of what is installed: \`${apexCommand()} status\`.
`;

const PROJECT_FILES = {
  'AGENTS.md': () => pointer(),
  '.cursor/rules/modjolt.mdc': () => `---\ndescription: This app is customised with ModJolt\nalwaysApply: true\n---\n${pointer()}`,
  '.claude/skills/modjolt/SKILL.md': () => guideText({ frontmatter: true }) + `\n${MARK}\n`,
};
// the same notes under the names versions before the rename used; removed only when they carry our mark
const LEGACY_PROJECT_FILES = ['.cursor/rules/apex-mods.mdc', '.claude/skills/apex-mods/SKILL.md'];
const ALL_PROJECT_FILES = () => [...Object.keys(PROJECT_FILES), ...LEGACY_PROJECT_FILES];

/** Remove our pointer files (before the tree moves to another version). */
export function removeProjectAgentFiles(root) {
  for (const rel of ALL_PROJECT_FILES()) {
    const f = path.join(root, rel);
    try {
      if (ours(fs.readFileSync(f, 'utf8'))) fs.rmSync(f);
    } catch { /* not there */ }
  }
}

/** Write pointer files where the app does not have its own file. Returns the paths written. */
export function writeProjectAgentFiles(root) {
  const written = [];
  // notes an earlier version wrote under the old names give way to the new ones
  for (const rel of LEGACY_PROJECT_FILES) {
    const f = path.join(root, rel);
    try { if (ours(fs.readFileSync(f, 'utf8'))) { fs.rmSync(f); pruneEmpty(root, f); } } catch { /* not there */ }
  }
  for (const [rel, make] of Object.entries(PROJECT_FILES)) {
    const f = path.join(root, rel);
    // with the plugin, Claude Code already has the skill: a second copy in the app folder is ours to take away
    if (rel.startsWith('.claude/') && pluginInstall()) {
      try { if (ours(fs.readFileSync(f, 'utf8'))) { fs.rmSync(f); pruneEmpty(root, f); } } catch { /* not there */ }
      continue;
    }
    // a Cursor rule only for someone who uses Cursor; one ModJolt wrote earlier (with its mark) goes
    if (rel.startsWith('.cursor/') && !usesCursor(root)) {
      try { if (ours(fs.readFileSync(f, 'utf8'))) { fs.rmSync(f); pruneEmpty(root, f); } } catch { /* not there */ }
      continue;
    }
    if (fs.existsSync(f) && !ours(fs.readFileSync(f, 'utf8'))) continue; // the app's own file
    if (git(root, ['ls-files', '--error-unmatch', rel], { ok: true }).code === 0) continue;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, make());
    written.push(rel);
  }
  // git must never see our notes as part of the app (or of a mod): each one is in the copy's exclude
  // list, also in copies made before the rename, whose list names only the old note names
  try {
    if (!fs.statSync(path.join(root, '.git')).isDirectory()) throw new Error('not a plain git folder');
    const ex = path.join(root, '.git', 'info', 'exclude');
    const cur = fs.existsSync(ex) ? fs.readFileSync(ex, 'utf8') : '';
    const have = new Set(cur.split('\n').map((l) => l.trim()));
    const missing = written.filter((rel) => !have.has(rel));
    if (missing.length) { fs.mkdirSync(path.dirname(ex), { recursive: true }); fs.appendFileSync(ex, `${cur && !cur.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`); }
  } catch { /* not a plain git folder: nothing to list */ }
  return written;
}

/** The person uses Cursor: ~/.cursor exists, or the app folder has a .cursor/ with anything ModJolt did not write. */
export function usesCursor(root) {
  if (fs.existsSync(path.join(os.homedir(), '.cursor'))) return true;
  const own = (d) => {
    let es;
    try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return false; }
    return es.some((e) => {
      const p = path.join(d, e.name);
      if (e.isDirectory()) return own(p);
      try { return !ours(fs.readFileSync(p, 'utf8')); } catch { return true; }
    });
  };
  return own(path.join(root, '.cursor'));
}

/** Empty folders left by a removed note, up to (not including) root. */
function pruneEmpty(root, file) {
  let d = path.dirname(file);
  while (d.startsWith(root + path.sep)) { try { fs.rmdirSync(d); } catch { break; } d = path.dirname(d); }
}

/** A guide section an earlier version wrote, cut out of the text (or the text unchanged). */
function withoutBlocks(t, blocks) {
  for (const [s0, e0] of blocks) {
    const a = t.indexOf(s0); const b = t.indexOf(e0);
    if (a >= 0 && b > a) t = (t.slice(0, a) + t.slice(b + e0.length).replace(/^\n/, '')).replace(/\n{3,}$/, '\n');
  }
  return t;
}

function upsertBlock(file, body) {
  const block = `${BLOCK_START}\n${body.trim()}\n${BLOCK_END}\n`;
  let cur = '';
  try { cur = withoutBlocks(fs.readFileSync(file, 'utf8'), LEGACY_BLOCKS); } catch { /* new file */ }
  const a = cur.indexOf(BLOCK_START);
  const b = cur.indexOf(BLOCK_END);
  const next = a >= 0 && b > a ? cur.slice(0, a) + block + cur.slice(b + BLOCK_END.length).replace(/^\n/, '') : `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}${cur ? '\n' : ''}${block}`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, next);
}

/** Once per machine: teach the agents that are installed here. */
export async function setup(a, out) {
  if (a.off) {
    const r = unsetup();
    out.lines.push(r.length ? `✓ removed what setup placed:\n${r.map((x) => `  ${x}`).join('\n')}` : 'Nothing that setup placed was found.');
    out.lines.push(`  Kept: your app copies, their mods, exports and approvals (in ${appHomesInUse().join(' and ')}).`);
    const l = appLaunchers();
    if (l.length) {
      out.lines.push('  Kept: these app commands made by "use --link"; each still runs its customised app. To remove one, delete that file:');
      for (const x of l) out.lines.push(`    rm ${x.path}    (${x.app})`);
    }
    return;
  }
  const home = os.homedir();
  const done = [];
  const has = (d) => fs.existsSync(path.join(home, d));
  // Claude Code: also on a machine where it has not created its folder yet (installed, never run)
  const claudeCli = run(shell(), ['-c', 'command -v claude']).code === 0;
  if (has('.claude') || claudeCli || process.env.CLAUDE_CONFIG_DIR) {
    const f = claudeSkill();
    // the skill an earlier version installed under its old name goes, if (and only if) it carries our mark
    const old = claudeSkill('apex-mods');
    try { if (ours(fs.readFileSync(old, 'utf8'))) { fs.rmSync(old); try { fs.rmdirSync(path.dirname(old)); } catch { /* not empty */ } done.push(`Claude Code   replaced the skill an earlier version installed (${old})`); } } catch { /* not there */ }
    const cur = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
    if (pluginInstall() || claudeHasPlugin()) {
      // the plugin brings the skill; a copy an earlier setup wrote would make Claude see two
      if (cur !== null && ours(cur)) { fs.rmSync(f); try { fs.rmdirSync(path.dirname(f)); } catch { /* not empty */ } done.push(`Claude Code   the ModJolt plugin brings the skill; removed the copy an earlier setup installed (${f})`); }
      else done.push(`Claude Code   the ModJolt plugin brings the skill (nothing written to ${path.dirname(path.dirname(f))})${cur !== null ? `; ${f} was not made by ${BRAND.product} and was left alone` : ''}`);
    } else
    // a skill of the same name that someone else wrote is never replaced
    if (cur !== null && !ours(cur)) { // only the mark says it is ours (every version wrote it)
      done.push(`Claude Code   ! ${f} exists and was not made by ${BRAND.product}; left alone (the guide: ${apexCommand()} guide)`);
    } else {
      const next = guideText({ frontmatter: true }) + `\n${MARK}\n`;
      if (cur !== next) {
        fs.mkdirSync(path.dirname(f), { recursive: true });
        const tmp = `${f}.${process.pid}`;
        fs.writeFileSync(tmp, next);
        fs.renameSync(tmp, f);
      }
      done.push(`Claude Code   ${f}${cur === next ? ' (already current)' : ''}`);
    }
  }
  if (has('.codex')) {
    upsertBlock(path.join(home, '.codex', 'AGENTS.md'), guideText());
    done.push(`Codex         ${path.join(home, '.codex', 'AGENTS.md')}`);
  }
  if (has('.gemini')) {
    upsertBlock(path.join(home, '.gemini', 'GEMINI.md'), guideText());
    done.push(`Gemini CLI    ${path.join(home, '.gemini', 'GEMINI.md')}`);
  }
  // app folders whose notes ModJolt wrote (old or new names): rewritten, so they name the current command
  let refreshed = 0;
  for (const app of appCopies()) {
    if (!ALL_PROJECT_FILES().some((rel) => { try { return ours(fs.readFileSync(path.join(app, rel), 'utf8')); } catch { return false; } })) continue;
    try { removeProjectAgentFiles(app); for (const rel of LEGACY_PROJECT_FILES) pruneEmpty(app, path.join(app, rel)); writeProjectAgentFiles(app); refreshed++; } catch { /* left as it was */ }
  }
  if (refreshed) done.push(`App folders  the notes in ${refreshed} app folder(s) were brought up to date`);
  // what ModJolt needs on this machine, so a first user learns it now and not in the middle of a change
  const gitV = run('git', ['--version']);
  const kind = sandboxKind();
  out.lines.push('This machine:');
  out.lines.push(gitV.code === 0 ? `  ✓ ${gitV.out.trim()}` : '  ✗ git is missing. ModJolt needs it: install git first.');
  out.lines.push(kind ? `  ✓ checks run isolated (${kind}): no network, no access to known secret locations` : `  ! no sandbox${noSandboxWhy()}. Your own mods still work; mods from others are refused on this machine (modjolt doctor).`);
  out.lines.push(`  ✓ node ${process.versions.node}`);
  // apps that use yarn (Excalidraw, for one) are installed and started through Corepack when yarn is missing;
  // Node 25 and later no longer include it
  if (run(shell(), ['-c', 'command -v corepack || command -v yarn']).code !== 0) out.lines.push('  ! neither Corepack nor yarn was found (Node 25 and later no longer include Corepack): apps that use yarn, such as Excalidraw, cannot be installed. Node 20, 22 or 24 includes it.');
  if (done.length) out.lines.push('✓ These agents now know ModJolt:', ...done.map((d) => `  ${d}`));
  else out.lines.push('No known agent settings folder was found on this machine.');
  out.lines.push(`  Other agents: every ModJolt project carries its own instructions (AGENTS.md${has('.cursor') ? ', and a Cursor rule since Cursor is used here' : ''}),`);
  out.lines.push(`  and any agent can read the guide with: ${apexCommand()} guide`);
  out.next = 'ask your agent, in any folder: "use ModJolt to give me <app> with <the change you want>"';
}

/** Claude Code's user skills folder: CLAUDE_CONFIG_DIR when set (as Claude Code itself reads it), else ~/.claude. */
function claudeSkill(name = BRAND.skill) {
  const base = process.env.CLAUDE_CONFIG_DIR ? path.resolve(process.env.CLAUDE_CONFIG_DIR) : path.join(os.homedir(), '.claude');
  return path.join(base, 'skills', name, 'SKILL.md');
}

export async function guide(a, out) {
  out.lines.push(guideText());
}

/** App folders in use: the current one and, if it exists, the one versions before the rename used. */
function appHomesInUse() {
  return [...new Set([apexHome(), ...legacyHomes()])].filter((h) => fs.existsSync(h));
}

/** App copies (folders holding ModJolt's project folder) in every apps folder. */
function appCopies() {
  const apps = [];
  for (const h of appHomesInUse()) {
    try { apps.push(...fs.readdirSync(h).map((d) => path.join(h, d)).filter((d) => fs.existsSync(path.join(d, '.apex')))); } catch { /* unreadable */ }
  }
  return apps;
}

/** Commands made by "use --link" that still exist and still carry the launcher mark (ours, old or new). */
export function appLaunchers() {
  const found = [];
  for (const app of appCopies()) {
    try {
      const u = JSON.parse(fs.readFileSync(path.join(app, '.apex', 'apex.json'), 'utf8')).use;
      if (u?.kind === 'link' && fs.existsSync(u.path) && /# made by (modjolt|apex)/.test(fs.readFileSync(u.path, 'utf8'))) found.push({ path: u.path, app });
    } catch { /* no link */ }
  }
  return found;
}

/** Take away what setup placed, and nothing else. Projects, mods and exports are left as they are. */
export function unsetup() {
  const home = os.homedir();
  const removed = [];
  for (const f of [claudeSkill(), claudeSkill('apex-mods')]) {
    try {
      const t = fs.readFileSync(f, 'utf8');
      if (ours(t)) { fs.rmSync(f); try { fs.rmdirSync(path.dirname(f)); } catch { /* not empty */ } removed.push(f); }
    } catch { /* not there */ }
  }
  for (const g of [path.join(home, '.codex', 'AGENTS.md'), path.join(home, '.gemini', 'GEMINI.md')]) {
    try {
      const t = fs.readFileSync(g, 'utf8');
      const u = withoutBlocks(t, [[BLOCK_START, BLOCK_END], ...LEGACY_BLOCKS]);
      if (u !== t) { fs.writeFileSync(g, u); removed.push(`${g} (its ${BRAND.product} section)`); }
    } catch { /* not there */ }
  }
  // the short notes written into each app folder (only files carrying our mark), in the apps folder and
  // in the one versions before the rename used; the apps, their mods and any launcher stay
  for (const app of appCopies()) {
    const before = ALL_PROJECT_FILES().filter((rel) => fs.existsSync(path.join(app, rel)));
    removeProjectAgentFiles(app);
    const gone = before.filter((rel) => !fs.existsSync(path.join(app, rel)));
    for (const rel of gone) pruneEmpty(app, path.join(app, rel));
    if (gone.length) removed.push(`${app}: agent notes (${gone.join(', ')})`);
  }
  return removed;
}
