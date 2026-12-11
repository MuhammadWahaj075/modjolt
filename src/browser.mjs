// The browser for isolated checks, started by ModJolt itself, never by the check.
//
// Google Chrome on macOS needs LaunchServices to start, and LaunchServices can also start any other
// program outside the sandbox (`open`). So code from a mod never gets LaunchServices: a check that
// starts "$CHROME" runs a small stand-in that asks this broker (in the ModJolt process) to start the
// real browser, headless, with a fresh profile ModJolt chooses, in a sandbox of its own. That sandbox
// has the same read, write and network limits as the check, plus LaunchServices for the browser alone.
//
// What the check may ask for is an allow-list: a few harmless switches and local addresses. The
// project the browser is confined to is the one ModJolt started the check for (one socket per
// project), never what the request says.

import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SHIM = path.join(path.dirname(fileURLToPath(import.meta.url)), 'chrome-shim.mjs');
const CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
];
// switches a check may pass (Chrome reads both "-x" and "--x"); anything else is refused
const SWITCH_OK = /^--?(headless(=(new|old))?|no-sandbox|disable-gpu|disable-dev-shm-usage|disable-crash-reporter|disable-breakpad|disable-extensions|disable-background-networking|disable-component-update|disable-default-apps|disable-sync|disable-translate|mute-audio|hide-scrollbars|no-first-run|no-default-browser-check|no-zygote|remote-debugging-port=\d{1,5}|window-size=\d{1,5},\d{1,5}|force-device-scale-factor=\d{1,2}(\.\d{1,3})?|dump-dom|enable-logging(=stderr)?|v=\d|lang=[\w-]{2,12}|user-data-dir=.*)$/;
// pages a check may open: blank pages, inline content and this machine only
const URL_OK = /^(about:blank|data:[^\s]*|https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?(\/[^\s]*)?)$/;

// every stage is bounded, so neither a check nor a broken request can hold ModJolt: the request must
// arrive within REQUEST_MS, and a browser is stopped (with everything it started) after its lifetime
const REQUEST_MS = 10 * 1000;
const lifetimeMs = () => Math.max(1, Number(process.env.MODJOLT_BROWSER_MAX_S) || 600) * 1000;

const servers = new Map(); // real project root -> socket path
const children = new Set();
let dir = null;

/** The real browser this machine has (CHROME as the user set it, before ModJolt replaced it for checks). */
export function realBrowser() {
  const own = process.env.MODJOLT_REAL_CHROME || process.env.CHROME;
  if (own && !/\/bin\/chrome$/.test(own) && fs.existsSync(own)) return own;
  return CANDIDATES.find((c) => fs.existsSync(c)) || null;
}

/** The stand-in "$CHROME" a check runs, written into its zone (readable there). */
export function writeShim(zone) {
  const f = path.join(zone, 'bin', 'chrome');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `#!/bin/sh\nexec "${process.execPath}" "${SHIM}" "$@"\n`, { mode: 0o755 });
  return f;
}

// folders of brokers whose ModJolt process is gone (after a crash or a forced stop)
function sweep() {
  for (const e of fs.readdirSync('/private/tmp')) {
    const m = e.match(/^modjolt-b-(\d+)-/);
    if (!m) continue;
    try { process.kill(Number(m[1]), 0); } catch (err) { if (err.code === 'ESRCH') fs.rmSync(path.join('/private/tmp', e), { recursive: true, force: true }); }
  }
}

function stopAll() {
  for (const c of children) { try { process.kill(-c.pid, 'SIGKILL'); } catch { /* gone */ } }
  children.clear();
  if (dir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* gone */ } }
}

/** The broker socket for checks of this project (one per project, the project fixed here), or null without a browser. */
export function browserBroker(root, profileFor) {
  const chrome = realBrowser();
  if (!chrome) return null;
  if (servers.has(root)) return { socket: servers.get(root) };
  if (!dir) {
    try { sweep(); } catch { /* nothing to sweep */ }
    // a short private folder for the sockets (socket paths are limited to about 100 characters)
    dir = fs.mkdtempSync(path.join('/private/tmp', `modjolt-b-${process.pid}-`));
    fs.chmodSync(dir, 0o700);
    // (on any other ending, the watchdog beside each browser ends it)
    process.on('exit', stopAll);
  }
  const sock = path.join(dir, String(servers.size));
  const server = net.createServer((c) => { try { serve(c, chrome, root, profileFor); } catch { try { c.destroy(); } catch { /* closed */ } } });
  server.on('error', () => {});
  server.listen(sock);
  server.unref();
  servers.set(root, sock);
  return { socket: sock };
}

function serve(conn, chrome, root, profileFor) {
  let buf = '';
  let child = null;
  let done = false;
  const send = (o) => { try { conn.write(`${JSON.stringify(o)}\n`); } catch { /* closed */ } };
  const finish = (code) => { if (done) return; done = true; clearTimeout(wait); send({ exit: code }); conn.end(); setTimeout(() => conn.destroy(), 2000).unref(); };
  const refuse = (why) => { send({ e: Buffer.from(`modjolt: ${why}\n`).toString('base64') }); finish(2); };
  const killGroup = (sig) => { try { process.kill(-child.pid, sig); } catch { /* gone */ } };
  const wait = setTimeout(() => refuse('no browser request arrived'), REQUEST_MS);
  wait.unref();
  conn.on('error', () => {});
  conn.on('data', (d) => {
    try {
      if (child || done) return;
      buf += d;
      if (buf.length > 65536) { refuse('bad browser request'); return; }
      const nl = buf.indexOf('\n');
      if (nl < 0) return;
      let req;
      try { req = JSON.parse(buf.slice(0, nl)); } catch { refuse('bad browser request'); return; }
      const args = req?.args;
      if (!Array.isArray(args) || args.length > 64 || args.some((a) => typeof a !== 'string' || a.length > 4096)) { refuse('bad browser request'); return; }
      const bad = args.find((a) => (a.startsWith('-') ? !SWITCH_OK.test(a) : !URL_OK.test(a)));
      if (bad) { refuse(`the browser for checks does not allow ${bad.split('=')[0].slice(0, 80)}`); return; }
      const p = profileFor(root);
      if (!p) { refuse('no browser is available to isolated checks here'); return; }
      // the profile folder: the check's own (checks read the browser's port from it) only inside this
      // project or its zone, where the browser's sandbox lets it write anyway; otherwise a fresh one there
      const realOr = (d) => { try { return fs.realpathSync(d); } catch { return d; } };
      const roots = [realOr(root), realOr(path.dirname(p.tmp))];
      const inside = (d) => roots.some((r) => d !== r && d.startsWith(`${r}/`));
      const asked = args.filter((a) => /^--?user-data-dir=/.test(a)).map((a) => a.slice(a.indexOf('=') + 1)).pop();
      let profile = path.join(p.tmp, `chrome-${crypto.randomBytes(8).toString('hex')}`);
      if (asked !== undefined) {
        const want = path.resolve(asked);
        let realParent = null;
        try { realParent = fs.realpathSync(path.dirname(want)); } catch { /* no such folder */ }
        let isLink = false;
        try { isLink = fs.lstatSync(want).isSymbolicLink(); } catch { /* not there yet */ }
        if (!path.isAbsolute(asked) || !realParent || !inside(path.join(realParent, path.basename(want))) || isLink) { refuse('the browser profile must be a folder in the check\'s own temporary folder or project'); return; }
        profile = path.join(realParent, path.basename(want));
        // never in a folder the browser could not write (the repository, ModJolt's state, agent files): it would only wait there
        if (/\/(\.git|\.apex|\.claude|\.cursor|\.codex|\.vscode|\.husky|\.github|node_modules)(\/|$)/i.test(profile.slice(roots.find((r) => profile.startsWith(`${r}/`)).length))) { refuse('the browser profile must be a folder in the check\'s own temporary folder or project'); return; }
      }
      const fixed = [...args.filter((a) => !/^--?(headless|user-data-dir)/.test(a)), '--headless=new', '--disable-extensions', '--disable-component-extensions-with-background-pages', '--use-mock-keychain', '--password-store=basic', '--no-first-run', '--no-default-browser-check', '--disable-crash-reporter', `--user-data-dir=${profile}`];
      // a watchdog outside the browser's sandbox ends it when ModJolt is gone, however ModJolt ended
      const watch = 'mj=$1; shift; "$@" & c=$!; while kill -0 "$mj" 2>/dev/null && kill -0 "$c" 2>/dev/null; do sleep 1; done; if kill -0 "$c" 2>/dev/null; then kill -9 0; fi; wait "$c"';
      child = spawn('/bin/sh', ['-c', watch, 'watch', String(process.pid), '/usr/bin/sandbox-exec', '-p', p.profile, '/usr/bin/env', '-i', ...p.env, chrome, ...fixed], { cwd: p.tmp, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
      children.add(child);
      clearTimeout(wait);
      const life = setTimeout(() => { send({ e: Buffer.from(`modjolt: the browser was stopped after ${lifetimeMs() / 1000} s\n`).toString('base64') }); killGroup('SIGKILL'); }, lifetimeMs());
      life.unref();
      child.stdout.on('data', (x) => send({ o: x.toString('base64') }));
      child.stderr.on('data', (x) => send({ e: x.toString('base64') }));
      child.on('error', () => { clearTimeout(life); children.delete(child); finish(1); });
      child.on('exit', (code, sig) => { clearTimeout(life); children.delete(child); killGroup('SIGKILL'); finish(code ?? (sig ? 1 : 0)); });
    } catch { refuse('the browser could not be started'); }
  });
  // the check stopped the stand-in (or ended): the browser stops with it, with everything it started
  conn.on('close', () => {
    done = true;
    clearTimeout(wait);
    if (child && child.exitCode === null && child.signalCode === null) {
      killGroup('SIGTERM');
      setTimeout(() => killGroup('SIGKILL'), 3000).unref();
    }
  });
}
