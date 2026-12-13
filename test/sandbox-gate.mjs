// Whether this machine has a sandbox, asked once per test file in a child process (so the probe never touches the
// state folder of the test that imports this). Tests that need one skip with NO_SANDBOX as the stated reason; what
// ModJolt refuses instead on such a machine (Ubuntu 24.04 by default) is tested explicitly in refusals.test.mjs.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'sandbox.mjs');
const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mj-gate-'));
const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const s = await import(${JSON.stringify(SRC)}); s.sandboxKind(); console.log(JSON.stringify(s.sandboxStatus()))`],
  { encoding: 'utf8', env: { ...process.env, MODJOLT_STATE_HOME: path.join(dir, 'state'), MODJOLT_UNTRUSTED_HOME: path.join(dir, 'zones') }, timeout: 120000 });
fs.rmSync(dir, { recursive: true, force: true });
let status = null;
try { status = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { /* the probe broke: tests run, and fail visibly */ }
/** The sandbox this machine has ('seatbelt', 'bwrap') or null; and why not. */
export const SANDBOX = status ? status.kind : 'unknown';
export const SANDBOX_REASON = status?.reason || null;
/** A skip reason for tests that need a sandbox, or false where there is one. */
export const NO_SANDBOX = status && !status.kind ? `needs a sandbox; this machine has none (${status.reason || 'unknown'}). Refusing someone else's mods instead is tested in refusals.test.mjs` : false;
