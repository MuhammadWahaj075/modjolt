// Linux: runs one isolated step (bubblewrap) and, when it ends, moves aside every protected path it made.
//
// bubblewrap mounts what exists read-only (.git, agent instructions, package-manager configuration, the
// dependency files), but it cannot refuse a name that does not exist yet, as macOS's patterns do: a check could
// create a CLAUDE.md or a sub/.npmrc. So this runner, outside the sandbox and with the user's rights, lists the
// protected paths before the step and after it; anything new or changed is renamed "<name>.modjolt-blocked-<time>"
// (never deleted) and the step fails. The sandbox's processes are all gone by then (their PID namespace ends with
// the step), so nothing can make them again. A record of the list is kept while the step runs: if this runner is
// stopped by force, the next isolated step does the sweep (sandbox.mjs, recoverSweeps).
//
//   node bwrap-run.mjs <spec json> -- bwrap <args…>

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { protectedScan, sweepAfter } from './sandbox.mjs';

const [specJson, dash, file, ...args] = process.argv.slice(2);
if (dash !== '--' || !file) { process.stderr.write('modjolt: bwrap-run: bad arguments\n'); process.exit(2); }
const spec = JSON.parse(specJson);
const opts = { install: spec.install, build: spec.build, outputs: spec.outputs || [] };
const before = protectedScan(spec.root, opts);
fs.mkdirSync(spec.records, { recursive: true, mode: 0o700 });
const record = path.join(spec.records, `${process.pid}-${crypto.randomBytes(4).toString('hex')}.json`);
fs.writeFileSync(record, JSON.stringify({ pid: process.pid, root: spec.root, ...opts, before: [...before] }));

let child;
try {
  child = spawn(file, args, { stdio: 'inherit' });
} catch (e) {
  fs.rmSync(record, { force: true });
  process.stderr.write(`modjolt: the sandbox could not start: ${e.message}\n`);
  process.exit(127);
}
let stopping = false;
const stop = () => { if (!stopping) { stopping = true; try { child.kill('SIGKILL'); } catch { /* gone */ } } };
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, stop);
// it did not start (nothing ran: no sweep needed); other errors (a failed kill) leave the sweep to 'close'
child.on('error', (e) => { if (child.pid) return; fs.rmSync(record, { force: true }); process.stderr.write(`modjolt: the sandbox could not start: ${e.message}\n`); process.exit(127); });
// (a step stopped by force: its sandboxes end with it, a moment later; the sweep waits for that moment)
child.on('close', (code, signal) => setTimeout(() => {
  let res = { moved: [], gone: [] };
  try { res = sweepAfter(spec.root, before, opts); } finally { fs.rmSync(record, { force: true }); }
  if (res.moved.length || res.gone.length) {
    const lines = [
      ...res.moved.map((p) => `  ${p}`),
      ...res.gone.map((p) => `  ${p} (protected; moved or removed by the step)`),
    ];
    process.stderr.write(`modjolt: this isolated step wrote where isolated steps may not (agent instructions, package-manager configuration, the app's dependency files or git data); moved aside as *.modjolt-blocked-*:\n${lines.join('\n')}\n`);
    process.exit(code && code !== 0 ? code : 126);
  }
  process.exit(stopping ? 143 : code ?? (signal ? 128 + 9 : 1));
}, stopping ? 500 : 0));
