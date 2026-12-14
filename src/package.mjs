// The package a mod is shared as (modjolt export / publish): one README structure, in the same section order
// as the official mod pages (title, problem, evidence, try it, what it does, checks, licence, footer), the
// suggested GitHub listing, and what must never be published by accident.
//
// A package made by the tool is always a COMMUNITY mod: "Community mod by <author>", verified by its author
// on the system it names, never reviewed or verified by ModJolt. Only the catalog's own generator renders
// official pages; nothing here ever says so.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listFiles, run } from './util.mjs';
import { BRAND } from './brand.mjs';

export const INSTALL = '/plugin install modjolt --marketplace modjolt/modjolt';
/** The request's wording after the link: the same as the catalog's page generator (publish-mod.py TAIL). */
export const requestTail = (app) => ` and nothing else. Use ModJolt from its Claude Code plugin; if ModJolt is not installed, stop and ask me to run ${INSTALL} first. Use a fresh copy of the ${app} version the mod names. Show me what the mod changes and stop for my own approval before any third-party code runs. Then open the working app.`;
export const FOOTER = `Built with [${BRAND.product}](https://github.com/${BRAND.releaseRepo || 'modjolt/modjolt'}).`;
// the name a licence file of the app has in a package: UPSTREAM-LICENSE for a plain LICENSE, else UPSTREAM-<its name>
export const upstreamName = (f) => (/^LICEN[CS]E$/i.test(f) ? 'UPSTREAM-LICENSE' : `UPSTREAM-${f}`);

// ---- where it was verified, in words --------------------------------------------------------------

export const verifiedState = (s) => s === 'verified' || s === 'vm-verified';

/** "macOS 15.2 (Apple silicon)", "Linux (x86-64)", or ModJolt's Linux VM on a Mac: from the evidence the author's run recorded. */
export function systemName(on = {}) {
  if (on.platform === 'linux-vm' || /Linux VM/.test(String(on.os || ''))) return "ModJolt's Linux VM on a Mac (Debian 13; its browser checks ran there, not on macOS)";
  const [p, arch] = String(on.os || '').split('-');
  const name = { darwin: 'macOS', linux: 'Linux', win32: 'Windows' }[p] || p || 'a system it did not record';
  const a = { arm64: p === 'darwin' ? 'Apple silicon' : 'arm64', x64: p === 'darwin' ? 'Intel' : 'x86-64' }[arch] || arch || '';
  return `${name}${on.osVersion ? ` ${String(on.osVersion).slice(0, 40)}` : ''}${a ? ` (${a})` : ''}`;
}

const NOT_VERIFIED_WHY = {
  partly: "the author's newest change to it is not proven by any check (what it did before is)",
  incomplete: "some of its checks gave no clear answer on the author's machine",
  broken: "its checks failed on the author's machine",
  unverified: 'no check detects what it changes',
};
const notVerifiedWhy = (s) => NOT_VERIFIED_WHY[s] || `the author's evidence says ${String(s || 'nothing').toUpperCase()}`;
const REIMPORT = 'When you import it, ModJolt runs its checks again on your machine before anything is kept.';

/** The one sentence on how it was verified. "Verified" only when the author's evidence says so. */
export function verificationLine(meta) {
  const ev = meta.evidence || {};
  const on = ev.on || {};
  if (verifiedState(ev.state)) return `Verified by the author on ${systemName(on)} with ${BRAND.product} ${meta.madeWith || '(version not recorded)'}${on.date ? ` (${on.date})` : ''}. Not reviewed or verified by ${BRAND.product}. ${REIMPORT}`;
  return `NOT VERIFIED: ${notVerifiedWhy(ev.state)}. Not reviewed or verified by ${BRAND.product}. ${REIMPORT}`;
}

// ---- the suggested GitHub listing (PUBLICATION-CHECKLIST: topics and one-sentence description) -----------

const topicOf = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);

/** The language a person would search for, read from the app's own files (null when it cannot be told). */
export function appLanguage(root) {
  const has = (f) => fs.existsSync(path.join(root, f));
  if (has('Cargo.toml')) return 'rust';
  if (has('go.mod')) return 'go';
  if (has('pyproject.toml') || has('setup.py') || has('setup.cfg')) return 'python';
  if (has('package.json')) return has('tsconfig.json') ? 'typescript' : 'javascript';
  if (has('Gemfile')) return 'ruby';
  if (has('composer.json')) return 'php';
  if (has('pom.xml') || has('build.gradle') || has('build.gradle.kts')) return 'java';
  if (has('CMakeLists.txt')) return 'cpp';
  try { if (fs.readdirSync(root).some((f) => /\.(sh|bash)$/.test(f)) || has('bin')) return 'shell'; } catch { /* none */ }
  return null;
}

/** What kind of change it is, when the app says so plainly: configuration (an overlay) or a command-line tool. */
export function modKind(root, cfg) {
  if (cfg?.overlay) return 'configuration';
  const read = (f) => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch { return ''; } };
  try { if (JSON.parse(read('package.json') || '{}').bin) return 'cli'; } catch { /* not JSON */ }
  if (/\[\[bin\]\]/.test(read('Cargo.toml')) || fs.existsSync(path.join(root, 'src', 'main.rs'))) return 'cli';
  if (/\[project\.scripts\]/.test(read('pyproject.toml'))) return 'cli';
  // a shell tool: its commands in bin/ (pyenv, nvm-style tools)
  try { if (!read('package.json') && fs.readdirSync(path.join(root, 'bin')).length) return 'cli'; } catch { /* no bin/ */ }
  return null;
}

/** { description, topics } as PUBLICATION-CHECKLIST.md asks: required topics, the app, its language and kind; one sentence. */
export function listing(meta, { language = null, kind = null } = {}) {
  const app = String(meta.app || '');
  const publicApp = /^[\w.-]+\/[\w.-]+$/.test(app);
  const short = topicOf(app.split('/').pop());
  // a private app's name (or anything about it) never goes into public topics
  const topics = [BRAND.topic, BRAND.formatTopic, ...(publicApp ? [`${short}-mod`, short, language, kind] : [])]
    .map(topicOf).filter((t, i, all) => t && all.indexOf(t) === i).slice(0, 20);
  const ev = meta.evidence || {};
  const on = ev.on || {};
  const os_ = String(on.os || '').split('-')[0];
  let where;
  if (!verifiedState(ev.state)) where = 'NOT VERIFIED by its author';
  else {
    const other = on.platform === 'linux-vm' ? 'not verified on macOS itself or on Linux' : os_ === 'darwin' ? 'Linux not yet verified' : os_ === 'linux' ? 'macOS not yet verified' : '';
    where = `verified by its author on ${systemName(on).replace(/ \(Debian 13;.*\)$/, '')}${other ? `; ${other}` : ''}`;
  }
  const title = String(meta.title || meta.id || 'A mod').replace(/\s+/g, ' ').replace(/[.\s]+$/, '').slice(0, 120);
  const description = `${title}: a community ${BRAND.product} mod for ${publicApp ? app : 'an app'}${meta.base?.ref ? ` ${meta.base.ref}` : ''}, ${where}.`.slice(0, 350);
  return { description, topics };
}

// ---- README sections between markers ---------------------------------------------------------------

const begin = (n) => `<!-- modjolt:begin ${n} -->`;
const end = (n) => `<!-- modjolt:end ${n} -->`;
export const section = (name, lines) => [begin(name), ...lines, end(name)].join('\n');
const SECTION_RE = /<!-- modjolt:begin ([a-z-]+) -->[\s\S]*?<!-- modjolt:end \1 -->/g;
// the README an export made before markers existed (0.4.0-rc.4 and older): ModJolt's own, safe to replace
const OLD_GENERATED = (t) => /^## Compatibility and verification$/m.test(t) && /^## Credits and license$/m.test(t) && /Made with ModJolt \(this line may be removed/.test(t);
/** Text that came from a mod (its intent) never closes or opens a section. */
export const unmark = (s) => String(s || '').replace(/<!--\s*modjolt:(begin|end)[^>]*-->/g, '');

/**
 * A README the author may have edited, and a fresh one: { text, how }. Only ModJolt's marked sections are
 * regenerated; everything outside them stays. A section the author removed stays removed. A README with no
 * markers is the author's own and is never overwritten: { text: null, how: 'own' }.
 */
export function mergeReadme(old, fresh) {
  if (old === null || old === undefined || old === fresh) return { text: fresh, how: 'new' };
  if (OLD_GENERATED(old)) return { text: fresh, how: 'replaced' };
  if (!SECTION_RE.test(old)) return { text: null, how: 'own' };
  SECTION_RE.lastIndex = 0;
  const now = new Map([...fresh.matchAll(SECTION_RE)].map((m) => [m[1], m[0]]));
  const text = old.replace(SECTION_RE, (all, name) => (now.has(name) ? now.get(name) : '')).replace(/\n{3,}/g, '\n\n');
  return { text, how: 'merged' };
}

// ---- what must never be published by accident -------------------------------------------------------

// every file a single mod's package is made of; anything else in it is unrelated to the mod
const PACKAGE_FILE = /^(mod\.json|intent\.md|README\.md|README\.modjolt\.md|LICENSE|patch\.diff|UPSTREAM-[\w.-]+|patches\/[0-9a-f]{12}\.diff|checks\/.+|images\/[^/]+\.(png|jpe?g|gif|webp)|evidence\/transcript\.txt|DEMO\.txt)$/;
/** Files in a package that are not part of the mod (notes, an .env, anything left in the mod's folder). */
export const unrelatedFiles = (dir) => listFiles(dir).filter((f) => !PACKAGE_FILE.test(f));

/** A check transcript as it may leave the machine: no colour codes, no folder of this machine. */
export function cleanTranscript(text, root) {
  const home = os.homedir();
  let t = String(text).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r/g, '');
  for (const [from, to] of [[root, '<app>'], ...(root ? [[fs.realpathSync(root), '<app>']] : []), [fs.realpathSync(os.tmpdir()), '$TMPDIR'], [os.tmpdir(), '$TMPDIR'], [fs.realpathSync(home), '~'], [home, '~']]) if (from && from.length > 1) t = t.split(from).join(to);
  return t.replace(/\/Volumes\/[^/\s]+/g, '<volume>').replace(/\/(Users|home)\/[^/\s]+/g, '~');
}

/** The image files a package may show: real pictures in images/, that exist; never a made-up one. */
export function packageImages(dir) {
  const d = path.join(dir, 'images');
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((f) => /\.(png|jpe?g|gif|webp)$/i.test(f) && fs.statSync(path.join(d, f)).isFile() && fs.statSync(path.join(d, f)).size > 0)
    .sort((x, y) => ((/^before/i.test(y) ? 1 : 0) - (/^before/i.test(x) ? 1 : 0)) || (x < y ? -1 : 1)).map((f) => `images/${f}`);
}

// ---- what someone else can reach -------------------------------------------------------------------

const API = () => process.env.MODJOLT_GITHUB_API || 'https://api.github.com';
/** Whether anyone (no credentials) can read owner/name: true, false, or null when it cannot be told now. */
export function anonymouslyPublic(owner, name) {
  const r = run('curl', ['-sS', '--max-time', '15', '--proto', /^file:/.test(API()) ? '=file' : '=https', '-H', 'Accept: application/vnd.github+json', '-H', 'User-Agent: modjolt', '-w', '\n%{http_code}', `${API()}/repos/${owner}/${name}`]);
  if (/^file:/.test(API())) return r.code === 0 ? (() => { try { return JSON.parse(r.out.slice(0, r.out.lastIndexOf('\n'))).private !== true; } catch { return false; } })() : false;
  const status = Number(r.out.slice(r.out.lastIndexOf('\n') + 1)) || 0;
  if (status === 200) { try { return JSON.parse(r.out.slice(0, r.out.lastIndexOf('\n'))).private !== true; } catch { return null; } }
  if (status === 404) return false;
  return null;
}

export const ghRepoOf = (url) => (String(url || '').match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/|$)/) || []).slice(1);
