// Linux: the host of one isolated check that may drive a browser (see browser.mjs).
//
// It runs inside an outer bubblewrap that gives it, the check and the browser one network namespace with only a
// loopback, and nothing else (the outer sandbox opens no file system limits: each of the two inner sandboxes sets
// its own). It starts the check's own sandbox, serves the check's browser requests on a socket only that check
// sees (the allow-list in browser.mjs), starts each browser in a sandbox of its own, verifies Chromium's sandbox
// while it runs, and ends every browser before it ends itself, when the check ends.
//
//   node bwrap-host.mjs <spec json> -- bwrap <check args…>
//   node bwrap-host.mjs <spec json> --probe        (modjolt doctor: start a browser, report its sandbox, stop)

import fs from 'node:fs';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { serveBrowser, stopBrowsers, chromiumSandboxState, chromiumNoSandboxReason } from './browser.mjs';

const [specJson, mode, file, ...args] = process.argv.slice(2);
const spec = JSON.parse(specJson);
const launch = (fixed) => spawn(spec.bwrap, [...spec.browserArgs, '/usr/bin/env', '-i', ...spec.env, spec.chrome, ...fixed], { cwd: spec.tmp, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
const verify = (child) => { const bad = chromiumSandboxState(child.pid, spec.chrome).renderers.find((r) => !r.ok); return bad ? bad.why : null; };

if (mode === '--probe') {
  // a page in a browser started exactly as for a check; its sandbox must be seen on at least one renderer
  const child = launch(['--headless=new', '--disable-gpu', '--remote-debugging-port=0', '--password-store=basic', '--use-mock-keychain', '--disable-crash-reporter', '--no-first-run', `--user-data-dir=${spec.tmp}/probe-profile`, 'data:text/html,<p>modjolt</p>']);
  let err = '';
  child.stderr.on('data', (d) => { err = (err + d).slice(-8000); });
  child.stdout.resume();
  const report = (o) => { process.stdout.write(`${JSON.stringify(o)}\n`); try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } process.exit(0); };
  child.on('exit', (code) => report({ ok: false, why: chromiumNoSandboxReason(err) || `the browser ended at once (exit ${code}): ${err.trim().split('\n').slice(-3).join(' | ').slice(0, 600)}` }));
  const t0 = Date.now();
  const tick = setInterval(() => {
    const st = chromiumSandboxState(child.pid, spec.chrome);
    const bad = st.renderers.find((r) => !r.ok);
    if (bad) report({ ok: false, why: bad.why });
    else if (st.renderers.length) report({ ok: true, renderers: st.renderers.length });
    else if (Date.now() - t0 > 45000) report({ ok: false, why: 'no renderer of the browser was seen within 45 s' });
  }, 500);
  tick.unref();
} else {
  if (mode !== '--' || !file) { process.stderr.write('modjolt: bwrap-host: bad arguments\n'); process.exit(2); }
  fs.rmSync(spec.socket, { force: true });
  const server = net.createServer((c) => {
    try { serveBrowser(c, { root: spec.root, prepare: () => ({ tmp: spec.tmp, launch, verify, failed: chromiumNoSandboxReason, lifetimeS: spec.lifetimeS }) }); } catch { try { c.destroy(); } catch { /* closed */ } }
  });
  server.on('error', (e) => { process.stderr.write(`modjolt: the browser for checks is not available (${e.code})\n`); });
  server.listen(spec.socket, () => {
    let child;
    try { child = spawn(file, args, { stdio: 'inherit' }); } catch (e) { process.stderr.write(`modjolt: the sandbox could not start: ${e.message}\n`); process.exit(127); }
    let ending = false;
    // the check ended (or is stopped): every browser ends first, with everything it started, then this host
    const end = async (code) => {
      if (ending) return;
      ending = true;
      await stopBrowsers();
      server.close();
      try { fs.rmSync(spec.dir, { recursive: true, force: true }); } catch { /* gone */ }
      process.exit(code);
    };
    for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => { try { child.kill('SIGKILL'); } catch { /* gone */ } });
    child.on('error', (e) => { if (!child.pid) { process.stderr.write(`modjolt: the sandbox could not start: ${e.message}\n`); end(127); } });
    child.on('close', (code, signal) => end(code ?? (signal ? 128 + 9 : 1)));
  });
}
