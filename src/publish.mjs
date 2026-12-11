// Sharing a mod with everyone, from the user's own GitHub account, in two steps:
//
//   modjolt publish <mod>                     prepares everything locally and prints the exact plan:
//                                             the repository, its visibility, its files, topics and licence.
//                                             Nothing is sent anywhere.
//   modjolt publish <mod> --confirm <plan>    after the user said yes to that plan: creates the repository,
//                                             pushes the mod, adds its pinned link and topics, and checks
//                                             that someone else can fetch exactly that content.
//
// The plan id covers everything the user saw; any change (content, account, name, visibility) makes a new
// plan. Every step is recorded, so an interrupted publication continues where it stopped and never
// creates a second repository. ModJolt never deletes, renames, force-pushes or changes the visibility of
// a repository, and never publishes to an address it did not create in this plan.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ApexError, git, listFiles, readJson, run, sha256, writeJson } from './util.mjs';
import { adir, checkId, loadCfg, requireRoot } from './project.mjs';
import { requireNoOp } from './stack.mjs';
import { exportCmd, hashOfDir } from './share.mjs';
import { BRAND } from './brand.mjs';

const API = () => process.env.MODJOLT_GITHUB_API || 'https://api.github.com';
const NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);

/** The user's own GitHub CLI; its credentials never pass through ModJolt. */
function gh(args, opts = {}) {
  const r = run('gh', args, { ...opts, env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' } });
  if (/ENOENT/.test(r.err) && !r.out) {
    throw new ApexError('The GitHub CLI (gh) is not installed. ModJolt does not install it.', `ask the user to install it (https://cli.github.com), then sign in: gh auth login   (or publish by hand: ${BRAND.command} export <mod> <folder>)`, 2);
  }
  return r;
}

/** Who is signed in, and whether the token can create repositories (when gh can tell). */
function account() {
  const u = gh(['api', 'user', '--jq', '.login + " " + (.id|tostring)']);
  if (u.code !== 0) {
    throw new ApexError('Not signed in to GitHub (gh has no working login), so nothing can be published.', 'ask the user to run in their own terminal: gh auth login   then ask me again', 2);
  }
  const [login, id] = u.out.trim().split(/\s+/);
  const st = gh(['auth', 'status']);
  const scopes = ((st.out + st.err).match(/Token scopes:\s*(.*)/) || [])[1];
  let canCreate = 'unknown';
  if (scopes !== undefined) canCreate = /'(repo|public_repo)'/.test(scopes) ? 'yes' : 'no';
  return { login, id, canCreate };
}

/** Whether anyone (no credentials) can read owner/name: true, false, or null when it cannot be told now. */
export function anonymouslyPublic(owner, name) {
  const r = run('curl', ['-sS', '--max-time', '15', '--proto', /^file:/.test(API()) ? '=file' : '=https', '-H', 'Accept: application/vnd.github+json', '-H', 'User-Agent: modjolt', '-w', '\n%{http_code}', `${API()}/repos/${owner}/${name}`]);
  if (/^file:/.test(API())) return r.code === 0 ? (() => { try { return JSON.parse(r.out.slice(0, r.out.lastIndexOf('\n'))).private !== true; } catch { return false; } })() : false;
  const status = Number(r.out.slice(r.out.lastIndexOf('\n') + 1)) || 0;
  if (status === 200) { try { return JSON.parse(r.out.slice(0, r.out.lastIndexOf('\n'))).private !== true; } catch { return null; } }
  if (status === 404) return false;
  return null;
}

const ghRepoOf = (url) => (String(url || '').match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/|$)/) || []).slice(1);
const pubDir = (root, id) => path.join(adir(root), 'publish', id);

function ignorePublishFolder(root) {
  const gi = path.join(adir(root), '.gitignore');
  try { const t = fs.readFileSync(gi, 'utf8'); if (!/^publish\/$/m.test(t)) fs.appendFileSync(gi, `${t.endsWith('\n') ? '' : '\n'}publish/\n`); } catch { /* no records yet */ }
}

/** Export the mod into `dest` through the normal export (same screen, same refusals). */
async function exportInto(id, dest, { author, title, url }) {
  // always a fresh folder: a file the mod no longer has must never be published from an earlier export
  fs.rmSync(dest, { recursive: true, force: true });
  const sub = { lines: [], next: null, code: 0 };
  await exportCmd({ _: [id, dest], ...(author ? { author } : {}), ...(title ? { title } : {}), ...(url ? { url } : {}) }, sub);
  if (sub.code !== 0) {
    const e = new ApexError(`Not published: the export was refused.\n${sub.lines.join('\n')}`, sub.next || 'fix the mod, then ask again', 2);
    throw e;
  }
  return sub.lines;
}

function planOf(root, cfg, id, a, acct, exp) {
  const mod = readJson(path.join(exp, 'mod.json'), {});
  const app = String(cfg.app || '');
  const publicApp = /^[\w.-]+\/[\w.-]+$/.test(app);
  const name = typeof a.repo === 'string' ? a.repo : `${slug(app.split('/').pop() || 'app')}-${id}`;
  if (!NAME_RE.test(name)) throw new ApexError(`"${name}" cannot be a GitHub repository name.`, `${BRAND.command} publish ${id} --repo <letters, digits, . _ ->`);
  const visibility = a.private ? 'private' : 'public';
  // a private app's name never goes into public topics
  const topics = [BRAND.topic, BRAND.formatTopic, ...(publicApp ? [`${slug(app.split('/').pop())}-mod`] : [])];
  const description = `${String(mod.title || id).slice(0, 120)} (a ${BRAND.product} mod for ${publicApp ? app : 'an app'} ${mod.base?.ref || ''})`.replace(/\s+\)/, ')');
  const files = listFiles(exp).sort().map((f) => ({ f, sha: sha256(fs.readFileSync(path.join(exp, f))).slice(0, 16) }));
  const plan = { owner: acct.login, name, visibility, topics, description, mod: id, hash: mod.hash, app, base: mod.base?.ref, author: mod.author || null, requires: mod.requires || [], files };
  plan.id = sha256(JSON.stringify(plan)).slice(0, 12);
  return plan;
}

/** Problems that stop a publication before anything is sent: parents others cannot fetch, a missing licence. */
function blockers(root, plan, exportLines) {
  const out = [];
  for (const r of plan.requires) {
    if (!r.source) { out.push(`it builds on "${r.id}", which has no public address: nobody else could install it. Publish "${r.id}" first (${BRAND.command} publish ${r.id}), then this one.`); continue; }
    const [o, n] = ghRepoOf(r.source);
    if (!o) continue;
    const pub = anonymouslyPublic(o, n);
    if (pub === false && plan.visibility === 'public') out.push(`it builds on "${r.id}" from github.com/${o}/${n}, which is private or gone: people without access could not install this mod. Make that parent public first, or publish this one privately (--private).`);
    if (pub === null) out.push(`it builds on "${r.id}" from github.com/${o}/${n}, and GitHub could not be asked whether that is public right now. Try again later.`);
  }
  if (exportLines.some((l) => /licence of .* could not be read/.test(l))) out.push('the licence of the app could not be read, so it is not known whether a modified version may be shared. Check it, then publish with --license-checked.');
  return out;
}

function repoExists(owner, name) {
  const r = gh(['api', `repos/${owner}/${name}`, '--jq', '.full_name']);
  return r.code === 0;
}

/** The visibility GitHub reports for owner/name now: 'public', 'private', or null (gone or unknown). */
function liveVisibility(owner, name) {
  const r = gh(['api', `repos/${owner}/${name}`, '--jq', '.private']);
  if (r.code !== 0) return null;
  const v = r.out.trim();
  return v === 'true' ? 'private' : v === 'false' ? 'public' : null;
}

/**
 * git for the published repository: only ModJolt's settings and the plan's identity reach the commits.
 * The user's global and system git configuration (autocrlf, templates, identity) and identity variables
 * (GIT_AUTHOR_*, GIT_COMMITTER_*, EMAIL) never change what is committed; dates are UTC. Pushing keeps the
 * user's own configuration (proxies, the network), with ModJolt's credential helper.
 */
function isolatedEnv(plan, acct) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^GIT_/.test(k) && k !== 'EMAIL') env[k] = v;
  const name = plan.author || acct.login;
  const email = `${acct.id}+${acct.login}@users.noreply.github.com`;
  const date = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  return { ...env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, TZ: 'UTC' };
}

const GIT_ID = (plan, acct) => ['-c', `user.name=${plan.author || acct.login}`, '-c', `user.email=${acct.id}+${acct.login}@users.noreply.github.com`, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
const PUSH = ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential'];

export async function publish(a, out) {
  const root = requireRoot();
  requireNoOp(root);
  const cfg = loadCfg(root);
  const id = checkId(a._[0] || '');
  if (!cfg.order.includes(id)) throw new ApexError(`"${id}" is not a saved mod.`, `${BRAND.command} status`);
  const author = typeof a.author === 'string' ? a.author.slice(0, 100) : undefined;
  const title = typeof a.title === 'string' ? a.title.slice(0, 120) : undefined;
  const acct = account();
  const dir = pubDir(root, id);
  fs.mkdirSync(dir, { recursive: true });
  ignorePublishFolder(root);
  const exp = path.join(dir, 'export');
  const exportLines = await exportInto(id, exp, { author, title });
  const plan = planOf(root, cfg, id, a, acct, exp);
  const stateFile = path.join(dir, 'state.json');
  let state = readJson(stateFile, {});
  // a record of a publication to another repository (another name or account) is kept aside, never reused
  if (state.created && (state.owner !== plan.owner || state.name !== plan.name)) {
    const tag = `${state.owner}-${state.name}-${Date.now()}`;
    fs.renameSync(stateFile, path.join(dir, `state-${tag}.json`));
    // its local history belongs to that repository and never goes to another one
    if (fs.existsSync(path.join(dir, 'repo'))) fs.renameSync(path.join(dir, 'repo'), path.join(dir, `repo-${tag}`));
    state = {};
  }
  const ours = !!state.created;
  // ModJolt never changes a repository's visibility, and never sends content into one whose visibility is not the plan's
  const visibilityProblem = () => {
    if (!ours) return null;
    if (state.visibility && state.visibility !== plan.visibility) return `github.com/${plan.owner}/${plan.name} was published ${state.visibility}, and this plan says ${plan.visibility}. ModJolt never changes a repository's visibility: publish under another name (--repo <name>)${state.visibility === 'public' ? ' or keep it public (without --private)' : ' or keep it private (--private)'}.`;
    const live = liveVisibility(plan.owner, plan.name);
    if (live === null) return `github.com/${plan.owner}/${plan.name}, which ModJolt created for this mod, could not be found or read on GitHub now (deleted, renamed or no access). Nothing was sent; publish under another name (--repo <name>) or try again later.`;
    if (live !== plan.visibility) return `github.com/${plan.owner}/${plan.name} is ${live} on GitHub now, and this plan says ${plan.visibility}. ModJolt never changes a repository's visibility and never sends a ${plan.visibility} plan into a ${live} repository: publish under another name (--repo <name>), or change the plan to match.`;
    return null;
  };
  if (!a.confirm) {
    const block = blockers(root, plan, exportLines).filter((b) => !(a['license-checked'] && /licence/.test(b)));
    if (acct.canCreate === 'no') block.push(`the GitHub login (${acct.login}) cannot create repositories with its current permissions. Ask the user to run in their own terminal: gh auth refresh -s ${plan.visibility === 'public' ? 'public_repo' : 'repo'}`);
    const vis = visibilityProblem();
    if (vis) block.push(vis);
    if (!ours && repoExists(plan.owner, plan.name)) block.push(`github.com/${plan.owner}/${plan.name} already exists, and ModJolt never publishes into a repository it did not create for this mod. Choose another name: --repo <name>`);
    writeJson(path.join(dir, 'plan.json'), plan);
    out.lines.push(`Plan to publish "${id}" (nothing has been sent):`);
    out.lines.push(`  repository:  https://github.com/${plan.owner}/${plan.name}   (${plan.visibility}, created under the user's own GitHub account ${plan.owner})`);
    out.lines.push(`  description: ${plan.description}`);
    out.lines.push(`  topics:      ${plan.topics.join(', ')}${plan.visibility === 'private' ? '   (a private repository is not found by anyone else)' : ''}`);
    out.lines.push(`  author:      ${plan.author || plan.owner}; commits as ${plan.author || plan.owner} <${acct.id}+${acct.login}@users.noreply.github.com> (no personal email)`);
    out.lines.push(`  files:       ${plan.files.map((x) => x.f).join(', ')}`);
    out.lines.push(`  then:        a second commit adds the mod's pinned link to its README; the link printed at the end is pinned to the first commit, so it never changes`);
    out.lines.push(...exportLines.filter((l) => /licen[cs]e|screened|builds on/.test(l)));
    if (block.length) {
      out.lines.push('✋ Not ready to publish:');
      for (const b of block) out.lines.push(`    ! ${b}`);
      out.next = 'tell the user what stops it (in those words) and what they can do; nothing was sent';
      out.code = 2;
      return;
    }
    out.lines.push(`  plan id: ${plan.id}${ours ? '   (continues a publication that was interrupted)' : ''}`);
    out.next = `show the user this plan, word for word, and ask whether to publish exactly this. Only after their explicit yes: ${BRAND.command} publish ${id}${a.repo ? ` --repo ${plan.name}` : ''}${a.private ? ' --private' : ''}${author ? ` --author "${author}"` : ''}${title ? ` --title "${title}"` : ''} --confirm ${plan.id}`;
    return;
  }

  // ---- the user said yes to plan <confirm> --------------------------------------------------------
  if (String(a.confirm) !== plan.id) {
    throw new ApexError(`Not published: the plan the user approved (${a.confirm}) is not the plan now (${plan.id}): the mod, the account, the name or the visibility changed.`, `show the user the new plan: ${BRAND.command} publish ${id}${a.repo ? ` --repo ${plan.name}` : ''}${a.private ? ' --private' : ''}`, 2);
  }
  const block = blockers(root, plan, exportLines).filter((b) => !(a['license-checked'] && /licence/.test(b)));
  if (block.length) throw new ApexError(`Not published: ${block[0]}`, 'nothing was sent; tell the user', 2);
  const vis = visibilityProblem();
  if (vis) throw new ApexError(`Not published: ${vis}`, 'nothing was sent; show the user this and ask what they want', 2);
  const save = (patch) => { Object.assign(state, patch); writeJson(stateFile, state); };
  // the repository this mod's earlier plan created stays its home; new content is pushed again
  if (state.planId !== plan.id) save({ planId: plan.id, owner: plan.owner, name: plan.name, visibility: state.visibility || (state.created ? undefined : plan.visibility), created: !!state.created, pinned: null, readme: false, topics: false, done: false });
  const full = `${plan.owner}/${plan.name}`;
  const remote = `https://github.com/${full}.git`;

  // 1. the repository: created once, by this plan; anything already there that this plan did not make is left alone
  if (!state.created) {
    if (repoExists(plan.owner, plan.name)) throw new ApexError(`Not published: github.com/${full} already exists, and ModJolt never publishes into a repository it did not create.`, `choose another name: ${BRAND.command} publish ${id} --repo <name>`, 2);
    const c = gh(['repo', 'create', full, `--${plan.visibility}`, '--description', plan.description, '--disable-wiki']);
    if (c.code !== 0) {
      const why = (c.err || c.out).trim().split('\n').pop();
      throw new ApexError(`Not published: GitHub did not create github.com/${full}: ${why}`, /permission|scope|403|forbidden/i.test(why) ? `the login may lack permission to create repositories; ask the user to run in their own terminal: gh auth refresh -s ${plan.visibility === 'public' ? 'public_repo' : 'repo'}` : 'nothing else was changed; ask again later', 2);
    }
    save({ created: true, visibility: plan.visibility });
    out.lines.push(`  created https://github.com/${full} (${plan.visibility})`);
  }

  // 2. the mod itself: the first commit, which the pinned link names
  const repo = path.join(dir, 'repo');
  // history only for the repository this state created; anything older here is never pushed
  if (!state.pinned && fs.existsSync(repo) && git(repo, ['rev-parse', '-q', '--verify', 'HEAD'], { ok: true }).code === 0) {
    const remoteHead = git(repo, [...PUSH, 'ls-remote', remote, 'refs/heads/main'], { ok: true }).out.trim().split(/\s+/)[0] || '';
    const localHead = git(repo, ['rev-parse', 'HEAD']).out.trim();
    if (remoteHead !== localHead) { fs.renameSync(repo, path.join(dir, `repo-unpublished-${Date.now()}`)); }
  }
  if (!fs.existsSync(path.join(repo, '.git'))) { fs.mkdirSync(repo, { recursive: true }); git(repo, ['init', '-q', '-b', 'main']); }
  const commitAll = (msg) => {
    const env = isolatedEnv(plan, acct);
    git(repo, ['-c', 'core.autocrlf=false', 'add', '-A'], { env });
    if (git(repo, ['diff', '--cached', '--quiet'], { ok: true, env }).code === 0) return git(repo, ['rev-parse', 'HEAD'], { ok: true }).out.trim();
    git(repo, [...GIT_ID(plan, acct), 'commit', '-q', '-m', msg], { env });
    return git(repo, ['rev-parse', 'HEAD']).out.trim();
  };
  const copyIn = (from) => {
    for (const f of fs.readdirSync(repo)) if (f !== '.git') fs.rmSync(path.join(repo, f), { recursive: true, force: true });
    for (const f of fs.readdirSync(from)) fs.cpSync(path.join(from, f), path.join(repo, f), { recursive: true });
  };
  const push = () => {
    const p = git(repo, [...PUSH, 'push', '-q', remote, 'main'], { ok: true });
    if (p.code !== 0) throw new ApexError(`Not finished: pushing to github.com/${full} failed: ${p.err.trim().split('\n').pop()}`, `the repository exists and is ModJolt's for this mod; run the same command again to continue: ${BRAND.command} publish ${id} --confirm ${plan.id}`, 2);
  };
  if (!state.pinned) {
    copyIn(exp);
    const c1 = commitAll(`${plan.description.slice(0, 70)}`);
    push();
    save({ pinned: c1 });
  }
  const pinnedUrl = `https://github.com/${full}/tree/${state.pinned}`;

  // 3. the README's request names the pinned link (the mod's content is unchanged: same hash)
  if (!state.readme) {
    const exp2 = path.join(dir, 'export-linked');
    await exportInto(id, exp2, { author, title, url: pinnedUrl });
    const now = listFiles(exp2).sort().map((f) => ({ f, sha: sha256(fs.readFileSync(path.join(exp2, f))).slice(0, 16) }));
    const key = (xs) => JSON.stringify(xs.filter((x) => x.f !== 'README.md'));
    if (hashOfDir(exp2) !== plan.hash || key(now) !== key(plan.files) || !now.some((x) => x.f === 'README.md') !== !plan.files.some((x) => x.f === 'README.md')) throw new ApexError('Not finished: the files to publish are no longer exactly the ones in the plan the user approved.', `show the user the new plan: ${BRAND.command} publish ${id}`, 2);
    copyIn(exp2);
    commitAll('Add the pinned link to the README');
    push();
    save({ readme: true });
  }

  // 4. topics: how people find it (public repositories only appear in search)
  if (!state.topics) {
    const t = gh(['repo', 'edit', full, ...plan.topics.flatMap((x) => ['--add-topic', x])]);
    if (t.code !== 0) out.lines.push(`  ! topics could not be added (${(t.err || '').trim().split('\n').pop()}); the link works without them. Run the same command again to retry.`);
    else save({ topics: true });
  }

  // 5. what a stranger gets: exactly this content, with no credentials
  if (plan.visibility === 'public') {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'modjolt-verify-'));
    const anon = ['-c', 'credential.helper=', '-c', 'core.hooksPath=/dev/null'];
    git(tmp, ['init', '-q']);
    const f = git(tmp, [...anon, 'fetch', '-q', '--depth', '1', remote, state.pinned], { ok: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '/usr/bin/false' } });
    let same = false;
    if (f.code === 0) {
      git(tmp, ['checkout', '-q', 'FETCH_HEAD']);
      same = hashOfDir(tmp) === plan.hash;
    }
    fs.rmSync(tmp, { recursive: true, force: true });
    if (!same) out.lines.push(`  ! the pinned link could not be fetched without credentials yet${f.code !== 0 ? ` (${f.err.trim().split('\n').pop()})` : ' (different content)'}; try the link again in a few minutes before sharing it.`);
    else out.lines.push('  checked: fetched without any login, the pinned link gives exactly this mod (same content hash)');
  }
  save({ done: true });
  out.lines.push(`✓ published "${id}": ${pinnedUrl}`);
  out.lines.push(`  page: https://github.com/${full}   (its README has the request for the next person)`);
  if (plan.visibility === 'public') out.lines.push(`  GitHub search can take from minutes to a day to list a new repository under its topics (${plan.topics.join(', ')}). The link works now; ${BRAND.command} find will show it once GitHub has indexed it.`);
  out.next = `give the user the pinned link (${pinnedUrl}) and the page; nothing else to do`;
}
