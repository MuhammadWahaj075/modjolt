// The package a mod is shared as (modjolt export / publish): one README structure, in the same section order
// as the official mod pages (title, problem, evidence, try it, what it does, checks, licence, footer), the
// suggested GitHub listing, the evidence the author selected, and what must never be published by accident.
//
// A package made by the tool is a COMMUNITY (or local) mod: the creator's name first, then "A community mod.
// Not reviewed by ModJolt." Only the catalog's own generator renders official pages. A mod based on an official
// one links to it ("Based on the official ModJolt mod <link>"); the package itself is never official.
// Verification is a check record with four fields (exact content, environment, checks and results, the check's
// own date); whatever is missing says "not recorded".

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listFiles, run } from './util.mjs';
import { BRAND } from './brand.mjs';

export const INSTALL = '/plugin install modjolt --marketplace modjolt/modjolt';
/** The request's wording after the link: the same as the catalog's page generator (publish-mod.py TAIL). */
export const requestTail = (app) => ` and nothing else. Use ModJolt from its Claude Code plugin; if ModJolt is not installed, stop and ask me to run ${INSTALL} first. Use a fresh copy of the ${app} version the mod names. Show me what the mod changes and stop for my own approval before any third-party code runs. Then open the working app.`;
export const FOOTER = `Made with [${BRAND.product}](https://github.com/${BRAND.releaseRepo || 'modjolt/modjolt'}). This line may be removed. The licence notice stays.`;
export const COMMUNITY = `A community mod. Not reviewed by ${BRAND.product}.`;
/** The Node.js majors the full test suite of this release ran on (FIXES/CREATOR-RC5-CAND2.md); nothing else is claimed. */
export const TESTED_NODE = [20, 22, 24];
export const testedNode = () => `${BRAND.product} is tested with Node.js ${TESTED_NODE.slice(0, -1).join(', ')} and ${TESTED_NODE[TESTED_NODE.length - 1]}`;
/** An upstream address as a person opens it: no .git, no credentials. */
export const upstreamLink = (u) => String(u || '').replace(/^https:\/\/[^/@]+@/, 'https://').replace(/\.git$/, '');
// the name a licence file of the app has in a package: UPSTREAM-LICENSE for a plain LICENSE, else UPSTREAM-<its name>
export const upstreamName = (f) => (/^LICEN[CS]E$/i.test(f) ? 'UPSTREAM-LICENSE' : `UPSTREAM-${f}`);

// ---- the check record ----------------------------------------------------------------------------

export const verifiedState = (s) => s === 'verified' || s === 'vm-verified';

/** "macOS 15.2 (Apple silicon)", "Linux (x86-64)": a system as a person reads it. */
export function systemName(on = {}) {
  const [p, arch] = String(on.os || '').split(/[-\s]/);
  const name = { darwin: 'macOS', linux: 'Linux', win32: 'Windows' }[p] || p || '';
  if (!name) return '';
  const a = { arm64: p === 'darwin' ? 'Apple silicon' : 'arm64', x64: p === 'darwin' ? 'Intel' : 'x86-64' }[arch] || arch || '';
  return `${name}${on.osVersion ? ` ${String(on.osVersion).slice(0, 40)}` : ''}${a ? ` (${a})` : ''}`;
}

const NOT_VERIFIED_WHY = {
  partly: "the newest change to it is not proven by any check (what it did before is)",
  incomplete: 'some of its checks gave no clear answer without the mod',
  broken: 'its checks failed',
  unverified: 'no check detects what it changes',
};
export const notVerifiedWhy = (s) => NOT_VERIFIED_WHY[s] || `its record says ${String(s || 'nothing').toUpperCase()}`;

/**
 * The record as a mod.json carries it (evidence.record), with its status: the one state every part of a page reads
 * (checks.mjs verification). An older record (0.4.0-rc.5-cand.3 and before, or none) never held a run on exactly
 * its code apart from the saved proof history: it is "not checked on this exact code" (or not verified), and its
 * checks have no results.
 */
export function recordOf(meta) {
  const ev = meta.evidence || {};
  const vSt = (s) => (['partly', 'incomplete', 'unverified', 'broken'].includes(s) ? 'not-verified' : null);
  if (ev.record?.status) return { ...ev.record, state: ev.record.state || ev.state };
  if (ev.record) {
    const r = ev.record;
    const exact = !!r.exact && Array.isArray(r.checks);
    return { ...r, exact, checks: exact ? r.checks : null, env: exact ? r.env : null, state: ev.state, status: vSt(ev.state) || (exact ? (r.checks.every((c) => c.result === 'pass') ? (ev.state === 'vm-verified' ? 'vm-verified' : 'verified') : 'failed') : 'not-checked') };
  }
  const on = ev.on || {};
  return { ref: on.version || meta.base?.ref || null, commit: on.commit || meta.base?.sha || null, content: meta.hash || null,
    // where it was exported is not where (or whether) its checks ran: no environment is claimed for such a record
    env: null, checks: null, date: null, exact: false, legacy: true, state: ev.state, status: (meta.checks || []).length ? vSt(ev.state) || 'not-checked' : 'no-checks' };
}

/** The one line under the title for a state that is not a pass on exactly this code (null for one that is). */
export function statusBanner(rec) {
  switch (rec.status) {
    case 'verified': case 'vm-verified': return null;
    case 'failed': return `**Failed on this exact code:** ${(rec.checks || []).filter((c) => c.result === 'fail').map((c) => `\`${c.name}\``).join(', ')}${rec.date ? ` (${rec.date})` : ''}.`;
    case 'not-verified': return `**Not verified:** ${notVerifiedWhy(rec.state)}.`;
    case 'no-checks': return '**No checks.** Nothing about its behaviour was checked.';
    default: return `**Not checked on this exact code${rec.legacy ? ' (no check record with its own date)' : ''}.**`;
  }
}

/** What one check shows, from the record alone: a result only for a run on exactly this code. */
export function checkShows(rec, name) {
  const c = rec.exact ? (rec.checks || []).find((x) => x.name === name) : null;
  if (!c || !c.result) return 'not checked on this exact code';
  if (c.result === 'fail') return 'failed on this exact code';
  if (c.role === 'proof') return 'proof: failed without the mod, passed with it';
  if (c.role === 'guard') return 'guard: passed with and without the mod';
  return 'passed; not settled (no clear answer without the mod)';
}

const NR = 'not recorded';
/** The four fields as a sentence each: Code (the commit first), Environment, Checks and results, Date (the check's own). */
export function recordText(rec, meta) {
  const code = rec.commit || rec.ref || rec.content
    ? `${rec.commit ? `commit \`${String(rec.commit).slice(0, 12)}\`${rec.ref && !/^[0-9a-f]{7,40}$/.test(rec.ref) ? ` (from ${rec.refKind || (/^v?\d/.test(rec.ref) ? 'tag' : 'branch')} \`${rec.ref}\`)` : ''}` : `${rec.ref || NR}`}, mod content \`${rec.content ? String(rec.content).slice(0, 12) : NR}\``
    : NR;
  const env = rec.env ? `${systemName({ os: `${rec.env.os}-${rec.env.arch}`, osVersion: rec.env.osVersion }) || NR}, ${rec.env.where === 'linux-vm' ? "inside ModJolt's Linux VM on a Mac" : 'on the host'}` : NR;
  let checks;
  if (!rec.exact) checks = rec.legacy ? NR : 'not checked on this exact code';
  else checks = (rec.checks || []).map((c) => `${c.name} ${c.result === 'pass' ? 'passed' : c.result === 'fail' ? 'FAILED' : NR}`).join(', ') || NR;
  const by = meta?.madeWith && rec.exact ? ` ${BRAND.product} ${meta.madeWith}.` : '';
  return `Code: ${code}. Environment: ${env}. Checks: ${checks}. Date: ${rec.exact && rec.date ? rec.date : NR}.${by}`;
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

/** { description, topics } as PUBLICATION-CHECKLIST.md and VISUAL-STANDARD.md ask: never "a ModJolt mod". */
export function listing(meta, { language = null, kind = null } = {}) {
  const app = String(meta.app || '');
  const publicApp = /^[\w.-]+\/[\w.-]+$/.test(app);
  const short = topicOf(app.split('/').pop());
  // a private app's name (or anything about it) never goes into public topics
  const topics = [BRAND.topic, BRAND.formatTopic, ...(publicApp ? [`${short}-mod`, short, language, kind] : [])]
    .map(topicOf).filter((t, i, all) => t && all.indexOf(t) === i).slice(0, 20);
  const rec = recordOf(meta);
  let runtime;
  if (rec.status === 'failed') runtime = 'Its checks failed on this exact code.';
  else if (rec.status === 'not-verified') runtime = `Not verified: ${notVerifiedWhy(rec.state)}.`;
  else if (rec.status === 'no-checks') runtime = 'No checks.';
  else if (rec.status === 'not-checked' || !rec.exact) runtime = 'Not checked on this exact code.';
  else if (rec.env?.where === 'linux-vm') runtime = "Checked in ModJolt's Linux VM on a Mac; not a native Mac check.";
  else if (rec.env?.os === 'darwin') runtime = 'Runs on macOS. Linux not recorded.';
  else if (rec.env?.os === 'linux') runtime = 'Runs on Linux. macOS not recorded.';
  else runtime = 'Check environment not recorded.';
  const title = String(meta.title || meta.id || 'A mod').replace(/\s+/g, ' ').replace(/[.\s]+$/, '').slice(0, 120);
  const who = meta.author ? `Community mod by ${String(meta.author).slice(0, 60)}.` : 'Community mod.';
  // a version people can rely on: a tag, else the commit (a branch name moves)
  const tagged = meta.base?.ref && (rec.refKind ? rec.refKind === 'tag' : /^v?\d/.test(meta.base.ref));
  const version = tagged ? ` ${meta.base.ref}` : meta.base?.sha ? ` at commit ${String(meta.base.sha).slice(0, 12)}` : meta.base?.ref ? ` ${meta.base.ref}` : '';
  const description = `${title}, for ${publicApp ? app : 'an app'}${version}. ${who} Not reviewed by ${BRAND.product}. ${runtime}`.slice(0, 350);
  return { description, topics };
}

// ---- the generated region ---------------------------------------------------------------------------

// VISUAL-STANDARD.md: one region; the creator's text around it is theirs. Named regions (<!-- modjolt:generated
// start <name> -->, 0.4.0-rc.5-cand.2) and <!-- modjolt:begin/end <name> --> pairs (cand.1) are read too.
export const GENERATED_START = '<!-- modjolt:generated start -->';
export const GENERATED_END = '<!-- modjolt:generated end -->';
const REGION = /<!-- modjolt:generated start( [a-z-]+)? -->[\s\S]*?<!-- modjolt:generated end\1 -->|<!-- modjolt:begin ([a-z-]+) -->[\s\S]*?<!-- modjolt:end \2 -->/g;
// the README an export made before markers existed (0.4.0-rc.4 and older): ModJolt's own, safe to replace
const OLD_GENERATED = (t) => /^## Compatibility and verification$/m.test(t) && /^## Credits and license$/m.test(t) && /Made with ModJolt \(this line may be removed/.test(t);
/** Text that came from a mod (its intent) never closes or opens a region. */
export const unmark = (s) => String(s || '').replace(/<!--\s*modjolt:[^>]*-->/g, '');
export const hasMarkers = (t) => [...String(t || '').matchAll(REGION)].length > 0;
// the older footer sections: ModJolt's, replaced by the line outside the region when the page is remade
const OLD_FOOTER = /<!-- modjolt:(?:generated start|begin) footer -->[\s\S]*?<!-- modjolt:(?:generated end|end) footer -->\n*/g;

/**
 * A README the creator may have edited (here or on GitHub), and a fresh one: { text, how }. Only ModJolt's region
 * is replaced (the first region takes the fresh one; older per-section regions after it go); everything outside it
 * stays, the optional credit line included or deleted as the creator left it. With no markers the README is the
 * creator's own: { text: null, how: 'own' }.
 */
export function mergeReadme(old, fresh) {
  if (old === null || old === undefined || old === fresh) return { text: fresh, how: 'new' };
  if (OLD_GENERATED(old)) return { text: fresh, how: 'replaced' };
  if (!hasMarkers(old)) return { text: null, how: 'own' };
  const region = (fresh.match(REGION) || [fresh])[0];
  // an older page's footer section becomes the line outside the region, unless --no-footer left it out
  const hadFooter = /<!-- modjolt:(?:generated start|begin) footer -->/.test(old);
  let first = true;
  let text = old.replace(OLD_FOOTER, '').replace(REGION, () => (first ? ((first = false), region) : ''));
  if (hadFooter && fresh.includes(FOOTER) && !text.includes(FOOTER)) text = `${text.trimEnd()}\n\n${FOOTER}\n`;
  return { text: text.replace(/\n{3,}/g, '\n\n'), how: 'merged' };
}

// ---- what must never be published by accident -------------------------------------------------------

// every file a single mod's package is made of; anything else in it is unrelated to the mod
const PACKAGE_FILE = /^(mod\.json|intent\.md|README\.md|README\.modjolt\.md|LICENSE|patch\.diff|UPSTREAM-[\w.-]+|patches\/[0-9a-f]{12}\.diff|checks\/.+|images\/[^/]+\.(png|jpe?g|gif|webp)|evidence\.json|evidence\/[^/]+|DEMO\.txt)$/;
/** Files in a package that are not part of the mod (notes, an .env, anything left in the mod's folder). */
export const unrelatedFiles = (dir) => listFiles(dir).filter((f) => !PACKAGE_FILE.test(f));

/** A check transcript as it may leave the machine: no colour codes, no folder of this machine. */
export function cleanTranscript(text, root) {
  const home = os.homedir();
  let t = String(text).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r/g, '');
  for (const [from, to] of [[root, '<app>'], ...(root ? [[fs.realpathSync(root), '<app>']] : []), [fs.realpathSync(os.tmpdir()), '$TMPDIR'], [os.tmpdir(), '$TMPDIR'], [fs.realpathSync(home), '~'], [home, '~']]) if (from && from.length > 1) t = t.split(from).join(to);
  return t.replace(/\/Volumes\/[^/\s]+/g, '<volume>').replace(/\/(Users|home)\/[^/\s]+/g, '~');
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
