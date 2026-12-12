// Who may let someone else's code run on this machine, and for exactly what.
//
// The boundary is the user's approval: nothing that came from someone else (its checks, the
// build of the app with it, the app itself) runs before a person approves exactly that content.
// The operating-system sandbox is a second layer under that, not the boundary.
//
// An approval is bound to one content hash. The hash covers what can run or decide what runs:
// the code (every stored version), the checks and their permissions (network), the check files,
// the intent, the pinned parents, the setup commands it brings, and the app it is for. Change any
// of it and it is new content, which needs a new approval. The same content, approved once, is
// not asked about again, in any project.
//
// An approval is also bound to the isolation rules it was given under (SANDBOX_POLICY): approvals
// recorded under earlier rules do not count, and the mod is imported and approved again.
//
// Limits (stated in SECURITY.md): an approval is typed at a terminal by whoever sits there. The
// tool refuses when it can tell that an AI agent is asking (no terminal, an agent's environment
// markers, an agent among the parent processes), but an agent with unrestricted shell access can
// still deliberately get around that. The agent's own permission settings are the boundary there.

import fs from 'node:fs';
import path from 'node:path';
import { readJson, run, writeJson } from './util.mjs';
import { apexHome } from './project.mjs';
import { SANDBOX_POLICY } from './sandbox.mjs';

const FILE = () => path.join(apexHome(), '.approvals.json');
const FORMAT = 2;

// Acceptance runs simulate the person with a script. Such approvals are recorded as simulated
// and honoured only by processes that run with the same marker: never in a user's own session.
export const SIMULATION = 'MODJOLT_OPERATOR_SIMULATION';
const simulating = () => process.env[SIMULATION] === '1';

function load() {
  const j = readJson(FILE(), {});
  // records from before 0.2.10 were bound to less of the content: they do not count any more
  return j && j.format === FORMAT && j.approvals && typeof j.approvals === 'object' ? j : { format: FORMAT, approvals: {} };
}

/** Is this exact content approved (by a person, or by a simulated person in a simulation)? */
export function approvedHash(hash) {
  if (typeof hash !== 'string') return false;
  const a = load().approvals[hash];
  if (!a) return false;
  // made under other isolation rules (or before they were recorded): it does not count; the mod is approved again
  if (a.policy !== SANDBOX_POLICY) return false;
  // both scopes are given together; a record without them (altered, or from elsewhere) does not count
  if (!a.scopes || !a.scopes.checks || !a.scopes.app) return false;
  return a.by === 'person' || (a.by === 'simulated' && simulating());
}

// What one approval allows, shown to the person and recorded with it
export const SCOPES = {
  checks: 'its checks, the build and the dependency install run isolated (sandboxed)',
  app: 'the app with this code runs when you start it, with your own rights (not sandboxed)',
};

export function approvalOf(hash) { return load().approvals[hash] || null; }

export function recordApprovals(items) {
  const j = load();
  // build: the mod's build command the person was shown as the one this copy will build with (share.mjs, import)
  // overlayPlan: the hash of the config-overlay plan the person was shown (src/overlay.mjs planSpec): where each file goes, how, executable or not
  for (const it of items) j.approvals[it.hash] = { id: it.id, source: it.source || null, by: simulating() ? 'simulated' : 'person', at: new Date().toISOString(), policy: SANDBOX_POLICY, scopes: SCOPES, ...(it.build ? { build: it.build } : {}), ...(it.overlayPlan ? { overlayPlan: it.overlayPlan } : {}) };
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  writeJson(FILE(), j);
}

// A config overlay writes someone else's files into the user's own configuration: that is done only with the
// plan the person approved (src/overlay.mjs planSpec). A plan that changed since (a root moved, a strategy or an
// executable flag changed, another version command) is approved again, shown as it is now.
export function overlayPlanApproved(approval, plan) {
  if (!approvedHash(approval)) return false;
  const j = load();
  if (j.approvals[approval]?.overlayPlan === plan) return true;
  const p = (j.overlayPlans || {})[plan];
  return !!p && p.approval === approval && p.policy === SANDBOX_POLICY && (p.by === 'person' || (p.by === 'simulated' && simulating()));
}
export function recordOverlayPlanApprovals(items) {
  const j = load();
  j.overlayPlans = j.overlayPlans && typeof j.overlayPlans === 'object' ? j.overlayPlans : {};
  for (const it of items) j.overlayPlans[it.overlayPlan] = { id: it.id, approval: it.approval, by: simulating() ? 'simulated' : 'person', at: new Date().toISOString(), policy: SANDBOX_POLICY };
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  writeJson(FILE(), j);
}

// ---- is a person asking? -----------------------------------------------------------------

const AGENT_ENV = ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'GEMINI_CLI', 'CODEX_SANDBOX', 'CODEX_SANDBOX_NETWORK_DISABLED', 'CURSOR_AGENT', 'AIDER_MODEL', 'OPENCODE'];
const AGENT_PROC = /(^|\/)(claude|cursor-agent|codex|gemini|aider|opencode|goose|amp)$|claude-code|@anthropic-ai\/claude|cursor-agent|@openai\/codex|@google\/gemini-cli/i;

/** Why this looks like an AI agent rather than a person at their terminal, or null. */
export function agentContext() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return 'it is not running in a terminal';
  const marker = AGENT_ENV.find((k) => process.env[k]);
  if (marker) return `it runs inside an AI agent's environment (${marker})`;
  // walk up the parent processes
  let pid = process.ppid;
  for (let i = 0; i < 40 && pid > 1; i++) {
    const r = run('ps', ['-o', 'ppid=,args=', '-p', String(pid)]);
    const line = r.out.trim();
    if (r.code !== 0 || !line) break;
    const m = line.match(/^(\d+)\s+(.*)$/);
    if (!m) break;
    const args = m[2];
    const exe = args.split(/\s+/)[0];
    if (AGENT_PROC.test(exe) || AGENT_PROC.test(args.slice(0, 300))) return `it was started by an AI agent (${path.basename(exe)})`;
    pid = Number(m[1]);
  }
  return null;
}

// ---- publishing: a person's yes to one exact publication plan ------------------------------
//
// Bound to the plan's full digest: the files and their contents, the GitHub account (login and id),
// the repository name, visibility, description, topics, author, the mods it builds on (pinned), and the
// licence answer. Kept in the same protected record as the approvals above (checks cannot read or write
// it). Same limit: a person at a terminal is what is asked for, not something an unrestricted agent
// cannot imitate.

const PUBLISH_FRESH_MS = 24 * 3600 * 1000;

export function recordPublishApproval(digest, rec) {
  const j = load();
  j.publish = j.publish && typeof j.publish === 'object' ? j.publish : {};
  j.publish[digest] = { ...rec, by: simulating() ? 'simulated' : 'person', at: new Date().toISOString() };
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  writeJson(FILE(), j);
}

/** A person's yes to this exact plan, or why there is none that counts. */
export function publishApproval(digest, { root, mod, starting }) {
  const a = (load().publish || {})[digest];
  if (!a) return { why: 'nobody has approved this exact plan in their own terminal' };
  if (!(a.by === 'person' || (a.by === 'simulated' && simulating()))) return { why: 'it was approved only in a test simulation' };
  if (a.root !== root || a.mod !== mod) return { why: 'it was approved for another project or mod' };
  if (starting && a.used) return { why: 'that yes was already used for a finished publication' };
  if (starting && !(Date.now() - Date.parse(a.at) < PUBLISH_FRESH_MS)) return { why: 'the yes is more than 24 hours old' };
  return { ok: a };
}

export function markPublishApprovalUsed(digest) {
  const j = load();
  if (j.publish?.[digest]) { j.publish[digest].used = new Date().toISOString(); writeJson(FILE(), j); }
}
