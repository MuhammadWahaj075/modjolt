import { spawnSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** An error the agent can act on: `next` says exactly what to do. */
export class ApexError extends Error {
  constructor(message, next, code = 1) {
    super(message);
    this.next = next;
    this.exitCode = code;
  }
}

export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {
    cwd: opts.cwd,
    env: opts.env || process.env,
    input: opts.input,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    timeout: opts.timeout,
  });
  return {
    code: r.status ?? 1,
    out: r.stdout || '',
    err: r.stderr || (r.error ? String(r.error.message) : ''),
  };
}

// ModJolt's git calls never depend on the user's git set-up and never run the
// app's own commit hooks (husky and friends).
// Nor do they follow replace refs or a configured file-system monitor (both are ways a
// repository's own files could change what git shows or make git run a program).
const GITC = [
  '--no-replace-objects',
  '-c', 'core.fsmonitor=false',
  '-c', 'filter.lfs.smudge=', '-c', 'filter.lfs.clean=', '-c', 'filter.lfs.process=', '-c', 'filter.lfs.required=false',
  '-c', 'core.hooksPath=/dev/null',
  '-c', 'commit.gpgsign=false',
  '-c', 'user.name=ModJolt',
  '-c', 'user.email=apex@localhost',
  '-c', 'advice.detachedHead=false',
  '-c', 'core.quotepath=false',
  '-c', 'rerere.enabled=false',
];

export function git(root, args, opts = {}) {
  const r = run('git', [...GITC, '-C', root, ...args], opts);
  if (r.code !== 0 && !opts.ok) {
    const why = (r.err || r.out).trim().split('\n').slice(-3).join(' | ');
    throw new ApexError(`git ${args.slice(0, 3).join(' ')} failed: ${why}`);
  }
  return r;
}

export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (fallback !== undefined) return fallback;
    throw new ApexError(`cannot read ${file}: ${e.message}`);
  }
}

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

export function tail(text, n = 20) {
  const lines = text.replace(/\s+$/, '').split('\n');
  return (lines.length > n ? ['…'] : []).concat(lines.slice(-n)).join('\n');
}

export function listFiles(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p, base));
    else out.push(path.relative(base, p));
  }
  return out.sort();
}

export const secs = (ms) => (ms < 950 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(ms < 9500 ? 1 : 0)}s`);

/** Processes as [pid, ppid, start time] (the start time tells a reused process number apart). */
function processTable() {
  const r = spawnSync('/bin/ps', ['-axo', 'pid=,ppid=,lstart='], { encoding: 'utf8', timeout: 5000 });
  return (r.stdout || '').split('\n').map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/)).filter(Boolean).map((m) => [Number(m[1]), Number(m[2]), m[3]]);
}

/**
 * Run a command with a time limit, output to a log file, and no survivors:
 * the whole process group is killed when it ends, so a check that boots a
 * server cannot leave it running. A process that left the group (setsid) is
 * found through the process tree, which is followed while the command runs:
 * every descendant seen is stopped at the end, and only those.
 */
export function execLogged(file, args, { cwd, env, timeoutMs, logFile, idleMs = 0, beat = null }) {
  return new Promise((resolve) => {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    const fd = fs.openSync(logFile, 'w');
    const t0 = Date.now();
    let timedOut = false;
    let child;
    try {
      child = spawn(file, args, { cwd, env, detached: true, stdio: ['ignore', fd, fd] });
    } catch (e) {
      fs.closeSync(fd);
      return resolve({ code: 127, timedOut: false, ms: 0, error: e.message });
    }
    const seen = new Map([[child.pid, null]]); // descendant pid -> start time
    const follow = () => {
      const table = processTable();
      for (let grew = true; grew;) {
        grew = false;
        for (const [pid, ppid, start] of table) if (!seen.has(pid) && seen.has(ppid)) { seen.set(pid, start); grew = true; }
      }
    };
    const tracker = setInterval(follow, 400);
    const killGroup = () => {
      try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ }
    };
    // a time limit or a silent run: on Linux the isolated step's runner is asked first, so it can still move
    // aside what the step left (bwrap-run.mjs); whatever is left is killed a few seconds later
    const stopGroup = () => {
      if (process.platform !== 'linux') return killGroup();
      try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ }
      setTimeout(killGroup, 5000).unref();
    };
    const killSeen = () => {
      clearInterval(tracker);
      follow();
      const now = new Map(processTable().map(([pid, , start]) => [pid, start]));
      for (const [pid, start] of seen) if (pid !== child.pid && start && now.get(pid) === start) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } }
    };
    const timer = setTimeout(() => { timedOut = true; stopGroup(); }, timeoutMs);
    // optional: a sign of life for the person waiting, and an end to runs that
    // print nothing for a long time (a hung test keeps a suite alive for ever)
    let idle = false;
    let lastSize = -1;
    let lastChange = Date.now();
    const watch = (idleMs || beat) ? setInterval(() => {
      let size = 0;
      try { size = fs.statSync(logFile).size; } catch { /* not yet */ }
      if (size !== lastSize) { lastSize = size; lastChange = Date.now(); }
      if (beat) beat(Date.now() - t0, Date.now() - lastChange);
      if (idleMs && Date.now() - lastChange > idleMs) { idle = true; stopGroup(); }
    }, 15000) : null;
    child.on('error', (e) => {
      clearTimeout(timer);
      clearInterval(tracker);
      fs.closeSync(fd);
      resolve({ code: 127, timedOut: false, ms: Date.now() - t0, error: e.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (watch) clearInterval(watch);
      killGroup();
      killSeen();
      fs.closeSync(fd);
      resolve({ code: code ?? 1, timedOut, idle, ms: Date.now() - t0 });
    });
  });
}

/** Text from someone else, made safe to print: terminal control codes shown, never obeyed. */
export const printable = (t) => String(t).replace(/\x1b/g, '\\e')
  .replace(/[\x00-\x08\x0b-\x1f\x7f\x80-\x9f]/g, (c) => `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`)
  // invisible and direction-changing characters (bidi overrides, zero-width, line separators): shown as codes
  .replace(/[\p{Cf}\u2028\u2029]/gu, (c) => `\\u{${c.codePointAt(0).toString(16)}}`);
