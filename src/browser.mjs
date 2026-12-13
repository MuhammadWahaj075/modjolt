// The browser for isolated checks, started by ModJolt itself, never by the check.
//
// A check that starts "$CHROME" runs a small stand-in (chrome-shim.mjs) that asks a broker over a socket to
// start the real browser, headless, with a profile folder ModJolt chooses, in a sandbox of its own, and with
// the browser's own sandbox on where it can run (Linux; see macOS below). What the check may ask for is an allow-list: a few harmless switches and
// local addresses, checked here by the same code on every platform. The project the browser is confined to is
// the one ModJolt started the check for, never what the request says.
//
// macOS: Google Chrome needs LaunchServices to start, and LaunchServices can also start any other program
// outside the sandbox (`open`). So code from a mod never gets LaunchServices: the broker lives in the ModJolt
// process (one socket per project) and starts Chrome under a seatbelt profile with the check's read, write and
// network limits plus LaunchServices for the browser alone; a watchdog outside it ends Chrome with ModJolt.
// Chrome's own sandbox cannot run inside a seatbelt profile (the kernel refuses a second sandbox_init), so on macOS
// that profile is the browser's only one, and it must keep WindowServer and LaunchServices open for Chrome to start.
// That is kept for the user's own mods only: where someone else's code is or was in the project, checks get no
// browser on macOS (sandbox.mjs, macBrowserRefusal). Chrome outside any seatbelt (its own sandbox on) was measured
// and rejected: its browser process has the user's rights and a check's debugging protocol reaches it (file:// pages
// of the home folder, downloads into any folder).
//
// Linux: a check may not make user namespaces, and Chromium's own sandbox needs them. So the broker is a small
// host process (bwrap-host.mjs) that starts the check and, on request, Chromium, each in a bubblewrap sandbox of
// its own: Chromium's has the check's reads, writes and masks but may make user namespaces, for its own sandbox.
// The two share one network namespace that holds nothing but a loopback (the check reaches the browser's
// debugging port and the browser the app under test, as on macOS's localhost). Every browser ends with its
// check. Each launch is verified: the switches that turn Chromium's sandbox off are never passed on (without
// it, Chromium refuses to start), and its renderers are checked to run in namespaces of their own under seccomp.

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
const SWITCH_OK = new RegExp(`^--?(${[
  'headless(=(new|old))?', 'disable-gpu', 'disable-dev-shm-usage', 'disable-crash-reporter', 'disable-breakpad', 'disable-extensions',
  'disable-background-networking', 'disable-component-update', 'disable-default-apps', 'disable-sync', 'disable-translate', 'mute-audio',
  'hide-scrollbars', 'no-first-run', 'no-default-browser-check', 'remote-debugging-port=\\d{1,5}', 'window-size=\\d{1,5},\\d{1,5}',
  'force-device-scale-factor=\\d{1,2}(\\.\\d{1,3})?', 'dump-dom', 'enable-logging(=stderr)?', 'v=\\d', 'lang=[\\w-]{2,12}', 'user-data-dir=.*',
  // what Puppeteer starts Chrome with. Each changes only the scheduling of background pages and timers, prompts,
  // infobars and popups, PDF and colour output, or says that automation is on; none reaches files, the network,
  // other programs, extensions or any sandbox. (--password-store=basic and --use-mock-keychain ModJolt sets
  // anyway; metrics are recorded, never sent: the browser has no network.)
  'allow-pre-commit-input', 'disable-background-timer-throttling', 'disable-backgrounding-occluded-windows', 'disable-renderer-backgrounding',
  'disable-client-side-phishing-detection', 'disable-component-extensions-with-background-pages', 'disable-hang-monitor', 'disable-infobars',
  'disable-ipc-flooding-protection', 'disable-popup-blocking', 'disable-prompt-on-repost', 'disable-search-engine-choice-screen',
  'enable-automation', 'export-tagged-pdf', 'generate-pdf-document-outline', 'force-color-profile=srgb', 'metrics-recording-only',
  'password-store=basic', 'use-mock-keychain',
].join('|')})$`);
// switches that turn off the browser's own sandbox: never taken from the check, whatever it asks (on Linux the
// browser always keeps its own sandbox; on macOS see browserBroker). Dropped with a note rather than refused:
// checks written for CI containers routinely pass them.
const SANDBOX_OFF = /^--?(no-sandbox|disable-setuid-sandbox|no-zygote)$/;
// --allow-file-access-from-files lets a file:// page read other files: never passed on (pages for checks are blank,
// data: or localhost ones). Dropped with a note: QUnit's Puppeteer runner passes it by default, for pages it then
// loads over localhost anyway.
const FILE_ACCESS = /^--?allow-file-access-from-files$/;
// features a check may switch off or on (Puppeteer's: UI, caching, PDF); other names are dropped with a note,
// never passed on (some features decide process isolation, or move the network service into the browser process)
const FEATURES_OFF = new Set(['Translate', 'BackForwardCache', 'AcceptCHFrame', 'MediaRouter', 'OptimizationHints', 'DialMediaRouteProvider', 'ProcessPerSiteUpToMainFrameThreshold', 'RenderDocument']);
const FEATURES_ON = new Set(['PdfOopif']);
// pages a check may open: blank pages, inline content and this machine only
const URL_OK = /^(about:blank|data:[^\s]*|https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?(\/[^\s]*)?)$/;

// every stage is bounded, so neither a check nor a broken request can hold ModJolt: the request must
// arrive within REQUEST_MS, and a browser is stopped (with everything it started) after its lifetime
const REQUEST_MS = 10 * 1000;
export const browserLifetimeS = () => Math.max(1, Number(process.env.MODJOLT_BROWSER_MAX_S) || 600);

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

/**
 * What a check asked for, checked: { refuse } or { fixed (the browser's whole argument list), profile, notes }.
 * `root` is the project ModJolt started the check for, `tmp` the temporary folder of its zone.
 */
export function browserRequest(args, root, tmp) {
  const notes = [];
  const kept = [];
  const features = [];
  for (const a of args) {
    if (FILE_ACCESS.test(a)) { notes.push(`${a} is not passed on: pages for checks are blank, data: or localhost ones`); continue; }
    if (SANDBOX_OFF.test(a)) { notes.push(`${a} is not passed on: how the browser for checks is sandboxed is ModJolt's decision, not the check's`); continue; }
    const f = a.match(/^--?(disable|enable)-features=(.*)$/);
    if (f) {
      const ok = f[1] === 'disable' ? FEATURES_OFF : FEATURES_ON;
      const names = f[2].split(',').filter(Boolean);
      const keep = names.filter((n) => ok.has(n));
      if (keep.length < names.length) notes.push(`--${f[1]}-features: not passed on: ${names.filter((n) => !ok.has(n)).join(',').slice(0, 200)}`);
      if (keep.length) features.push(`--${f[1]}-features=${keep.join(',')}`);
      continue;
    }
    kept.push(a);
  }
  const bad = kept.find((a) => (a.startsWith('-') ? !SWITCH_OK.test(a) : !URL_OK.test(a)));
  if (bad) return { refuse: `the browser for checks does not allow ${bad.split('=')[0].slice(0, 80)}` };
  // the profile folder: the check's own (checks read the browser's port from it) only inside this project or
  // its zone, where the browser's sandbox lets it write anyway; otherwise a fresh one in the zone's temporary folder
  const realOr = (d) => { try { return fs.realpathSync(d); } catch { return d; } };
  const roots = [realOr(root), realOr(path.dirname(tmp))];
  const inside = (d) => roots.some((r) => d !== r && d.startsWith(`${r}/`));
  const asked = kept.filter((a) => /^--?user-data-dir=/.test(a)).map((a) => a.slice(a.indexOf('=') + 1)).pop();
  let profile = path.join(tmp, `chrome-${crypto.randomBytes(8).toString('hex')}`);
  if (asked !== undefined) {
    const no = { refuse: 'the browser profile must be a folder in the check\'s own temporary folder or project' };
    if (!path.isAbsolute(asked)) return no;
    const want = path.resolve(asked);
    let realParent = null;
    try { realParent = fs.realpathSync(path.dirname(want)); } catch { /* no such folder */ }
    let isLink = false;
    try { isLink = fs.lstatSync(want).isSymbolicLink(); } catch { /* not there yet */ }
    if (!realParent || !inside(path.join(realParent, path.basename(want))) || isLink) return no;
    profile = path.join(realParent, path.basename(want));
    // never in a folder the browser could not write (the repository, ModJolt's state, agent files): it would only wait there
    if (/\/(\.git|\.apex|\.claude|\.cursor|\.codex|\.vscode|\.husky|\.github|node_modules)(\/|$)/i.test(profile.slice(roots.find((r) => profile.startsWith(`${r}/`)).length))) return no;
  }
  const fixed = [...features, ...kept.filter((a) => !/^--?(headless|user-data-dir|password-store|use-mock-keychain)/.test(a)), '--headless=new', '--disable-extensions', '--disable-component-extensions-with-background-pages', '--use-mock-keychain', '--password-store=basic', '--no-first-run', '--no-default-browser-check', '--disable-crash-reporter', `--user-data-dir=${profile}`];
  return { fixed, profile, notes };
}

/** Folders of brokers whose ModJolt process is gone (after a crash or a forced stop), removed. */
export function sweepBrokerDirs(base) {
  for (const e of fs.readdirSync(base)) {
    const m = e.match(/^modjolt-b-(\d+)-/);
    if (!m) continue;
    try { process.kill(Number(m[1]), 0); } catch (err) { if (err.code === 'ESRCH') fs.rmSync(path.join(base, e), { recursive: true, force: true }); }
  }
}

/** Every browser this process started, stopped with everything it started; resolves once they have ended. */
export function stopBrowsers() {
  const left = [...children];
  for (const c of left) { try { process.kill(-c.pid, 'SIGKILL'); } catch { /* gone */ } }
  return Promise.all(left.map((c) => (c.exitCode !== null || c.signalCode !== null ? null : new Promise((res) => { c.once('exit', res); setTimeout(res, 5000).unref(); }))));
}

function stopAll() {
  for (const c of children) { try { process.kill(-c.pid, 'SIGKILL'); } catch { /* gone */ } }
  children.clear();
  if (dir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* gone */ } }
}

/** macOS: the broker socket for checks of this project (one per project, the project fixed here), or null without a browser. */
export function browserBroker(root, profileFor) {
  const chrome = realBrowser();
  if (!chrome) return null;
  if (servers.has(root)) return { socket: servers.get(root) };
  if (!dir) {
    try { sweepBrokerDirs('/private/tmp'); } catch { /* nothing to sweep */ }
    // a short private folder for the sockets (socket paths are limited to about 100 characters)
    dir = fs.mkdtempSync(path.join('/private/tmp', `modjolt-b-${process.pid}-`));
    fs.chmodSync(dir, 0o700);
    // (on any other ending, the watchdog beside each browser ends it)
    process.on('exit', stopAll);
  }
  const sock = path.join(dir, String(servers.size));
  // a watchdog outside the browser's sandbox ends it when ModJolt is gone, however ModJolt ended
  const watch = 'mj=$1; shift; "$@" & c=$!; while kill -0 "$mj" 2>/dev/null && kill -0 "$c" 2>/dev/null; do sleep 1; done; if kill -0 "$c" 2>/dev/null; then kill -9 0; fi; wait "$c"';
  const prepare = () => {
    const p = profileFor(root);
    if (!p) return null;
    // macOS allows one seatbelt sandbox per process: Chrome's own cannot start inside ModJolt's (it stops with a
    // trap), so here ModJolt itself starts Chrome without it, and ModJolt's profile (the check's reads, writes and
    // network) confines the browser and every process it starts. Checks never choose this (browserRequest drops it).
    return { tmp: p.tmp, launch: (fixed) => spawn('/bin/sh', ['-c', watch, 'watch', String(process.pid), '/usr/bin/sandbox-exec', '-p', p.profile, '/usr/bin/env', '-i', ...p.env, chrome, ...fixed, '--no-sandbox'], { cwd: p.tmp, stdio: ['ignore', 'pipe', 'pipe'], detached: true }) };
  };
  const server = net.createServer((c) => { try { serveBrowser(c, { root, prepare }); } catch { try { c.destroy(); } catch { /* closed */ } } });
  server.on('error', () => {});
  server.listen(sock);
  server.unref();
  servers.set(root, sock);
  return { socket: sock };
}

/**
 * One browser request on a connection: checked (browserRequest), then started by prepare() →
 * { tmp, launch(fixed) → a detached child with piped output, verify?(child) → a reason to stop it or null (asked
 * every 2 s), failed?(stderr) → words for a browser that ended with an error, lifetimeS? } (prepare() null: no
 * browser here). Its output is relayed; it is stopped when the check closes the connection or after its lifetime.
 */
export function serveBrowser(conn, { root, prepare }) {
  let buf = '';
  let child = null;
  let done = false;
  const send = (o) => { try { conn.write(`${JSON.stringify(o)}\n`); } catch { /* closed */ } };
  const say = (t) => send({ e: Buffer.from(`modjolt: ${t}\n`).toString('base64') });
  const finish = (code) => { if (done) return; done = true; clearTimeout(wait); send({ exit: code }); conn.end(); setTimeout(() => conn.destroy(), 2000).unref(); };
  const refuse = (why) => { say(why); finish(2); };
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
      const p = prepare();
      if (!p) { refuse('no browser is available to isolated checks here'); return; }
      const r = browserRequest(args, root, p.tmp);
      if (r.refuse) { refuse(r.refuse); return; }
      for (const n of r.notes) say(n);
      child = p.launch(r.fixed);
      if (!child) { refuse('no browser is available to isolated checks here'); return; }
      children.add(child);
      clearTimeout(wait);
      const lifetimeS = p.lifetimeS || browserLifetimeS();
      let stopped = null;
      const life = setTimeout(() => { say(`the browser was stopped after ${lifetimeS} s`); killGroup('SIGKILL'); }, lifetimeS * 1000);
      life.unref();
      const watcher = p.verify ? setInterval(() => {
        if (stopped) return;
        const why = p.verify(child);
        if (why) { stopped = why; say(`the browser was stopped: ${why}`); killGroup('SIGKILL'); }
      }, 2000) : null;
      let err = '';
      child.stdout.on('data', (x) => send({ o: x.toString('base64') }));
      child.stderr.on('data', (x) => { err = (err + x).slice(-8000); send({ e: x.toString('base64') }); });
      const end = () => { clearTimeout(life); if (watcher) clearInterval(watcher); children.delete(child); };
      child.on('error', () => { end(); finish(1); });
      child.on('exit', (code, sig) => {
        end();
        killGroup('SIGKILL');
        if (code && p.failed && !stopped) { const why = p.failed(err); if (why) say(why); }
        finish(stopped ? 1 : code ?? (sig ? 1 : 0));
      });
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

// ---- Linux: is Chromium's own sandbox on? -------------------------------------------------------------
const procText = (p, f) => { try { return fs.readFileSync(`/proc/${p}/${f}`, 'utf8'); } catch { return null; } };
const nsOf = (p, n) => { try { return fs.readlinkSync(`/proc/${p}/ns/${n}`); } catch { return null; } };
/**
 * Chromium's processes under the process `top`, and whether its sandbox holds for each renderer: a user, PID and
 * network namespace other than the browser process's, and a seccomp-bpf filter (Seccomp: 2).
 * Returns { browser (pid or null), renderers: [{ pid, ok, why }] }.
 */
export function chromiumSandboxState(top, chrome) {
  const parent = new Map();
  for (const e of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(e)) continue;
    const st = procText(e, 'stat');
    if (!st) continue;
    parent.set(Number(e), Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[1]));
  }
  const under = (p) => { for (let q = parent.get(p), i = 0; q && i < 64; q = parent.get(q), i++) if (q === top) return true; return false; };
  // (Chromium rewrites the command lines of its child processes as one string with spaces)
  const ours = [...parent.keys()].filter(under).map((p) => ({ pid: p, argv: (procText(p, 'cmdline') || '').split('\0').flatMap((x) => x.split(' ')).filter(Boolean) }))
    .filter((x) => x.argv[0] === chrome || path.basename(x.argv[0] || '') === path.basename(chrome));
  const browser = ours.find((x) => !x.argv.some((a) => a.startsWith('--type=')));
  const renderers = [];
  for (const x of ours.filter((y) => y.argv.includes('--type=renderer'))) {
    const status = procText(x.pid, 'status');
    if (status === null) continue; // ended meanwhile
    const seccomp = (status.match(/^Seccomp:\s*(\d)/m) || [])[1];
    const same = browser ? ['user', 'pid', 'net'].filter((n) => { const a = nsOf(x.pid, n); return !a || a === nsOf(browser.pid, n); }) : ['(browser process not found)'];
    const why = seccomp !== '2' ? `renderer ${x.pid} runs without its seccomp-bpf filter (Seccomp: ${seccomp ?? '?'})` : same.length ? `renderer ${x.pid} is not in a user, PID and network namespace of its own (${same.join(', ')})` : null;
    renderers.push({ pid: x.pid, ok: !why, why });
  }
  return { browser: browser ? browser.pid : null, renderers };
}

/** Words for Chromium refusing to start without its sandbox (null: it ended for another reason). */
export function chromiumNoSandboxReason(stderr) {
  if (!/No usable sandbox|Failed to move to new namespace|zygote_host_impl|credentials\.cc|Operation not permitted.*namespace|namespace.*Operation not permitted/i.test(stderr || '')) return null;
  return 'Chromium\'s own sandbox cannot run here (it needs to make user namespaces, which this system refuses; on Ubuntu 23.10 and later, AppArmor does). Browser checks are refused on this machine: ModJolt never starts the browser without its sandbox. See modjolt doctor and docs/PLATFORMS.md';
}
