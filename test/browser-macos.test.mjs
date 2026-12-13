// macOS: what the browser ModJolt starts for a check can reach, measured. Chrome's own sandbox cannot start inside
// ModJolt's seatbelt profile (one profile per process; it stops with a trap), so ModJolt starts it with --no-sandbox
// and that profile is the boundary for the browser and every process it starts. These are negative tests of that
// boundary: a page the check drives (over the debugging protocol, as any check can) cannot read the home folder,
// reach anything but this machine's loopback, or name lookups; the keychain, the pasteboard and the screen are not
// reachable; the browser ends with its check. That mode is kept for the user's own mods only: where someone else's code
// is or was in the project, checks get no browser on macOS (fails closed; tested below, with why nesting is impossible).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mj-browser-'));
process.env.MODJOLT_UNTRUSTED_HOME = path.join(TMP, 'zones');
process.env.MODJOLT_STATE_HOME = path.join(TMP, 'state');
const sb = await import('../src/sandbox.mjs');
const { realBrowser } = await import('../src/browser.mjs');

const mac = process.platform === 'darwin' && sb.sandboxKind() === 'seatbelt';
const python = mac && spawnSync('/usr/bin/python3', ['-I', '-c', 'import ctypes'], { encoding: 'utf8' }).status === 0;
const chrome = mac && realBrowser();

// harmless probes: a Mach service lookup (the port is released at once; nothing is asked of the service) and a
// screen capture that keeps nothing (only whether an image came back)
const MACH_PY = `import ctypes, sys, json
lib = ctypes.CDLL('/usr/lib/libSystem.B.dylib')
bp = ctypes.c_uint.in_dll(lib, 'bootstrap_port')
lib.bootstrap_look_up.argtypes = [ctypes.c_uint, ctypes.c_char_p, ctypes.POINTER(ctypes.c_uint)]
task = ctypes.c_uint.in_dll(lib, 'mach_task_self_')
out = {}
for name in sys.argv[1:]:
    p = ctypes.c_uint(0)
    kr = lib.bootstrap_look_up(bp, name.encode(), ctypes.byref(p))
    out[name] = 'reachable' if kr == 0 else ('denied' if kr == 1100 else 'unknown')
    if kr == 0: lib.mach_port_deallocate(task, p)
print(json.dumps(out))
`;
const SCREEN_PY = `import ctypes
cg = ctypes.CDLL('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
cg.CGMainDisplayID.restype = ctypes.c_uint32
cg.CGDisplayCreateImage.restype = ctypes.c_void_p
cg.CGDisplayCreateImage.argtypes = [ctypes.c_uint32]
cf = ctypes.CDLL('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation')
cf.CFRelease.argtypes = [ctypes.c_void_p]
img = cg.CGDisplayCreateImage(cg.CGMainDisplayID())
print('IMAGE' if img else 'NO-IMAGE')
if img: cf.CFRelease(img)
`;
const SANDBOX_CHECK_PY = `import ctypes, sys, json
lib = ctypes.CDLL('/usr/lib/libSystem.B.dylib')
lib.sandbox_check.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int]
print(json.dumps({p: lib.sandbox_check(int(p), None, 0) for p in sys.argv[1:]}))
`;

test('macOS profiles, Mach services: no keychain (securityd), pasteboard, Apple events or screen for checks; the browser keeps LaunchServices and WindowServer (it cannot start without them) and nothing else of that list', { skip: !python && 'macOS with a sandbox and python3 only' }, () => {
  const root = fs.mkdtempSync(path.join(TMP, 'mach-'));
  fs.writeFileSync(path.join(root, 'mach.py'), MACH_PY);
  fs.writeFileSync(path.join(root, 'screen.py'), SCREEN_PY);
  const names = ['com.apple.SecurityServer', 'com.apple.securityd', 'com.apple.securityd.xpc', 'com.apple.security.agent', 'com.apple.pasteboard.1', 'com.apple.coreservices.appleevents', 'com.apple.coreservices.launchservicesd',
    'com.apple.windowserver.active', 'com.apple.CARenderServer', 'com.apple.replayd', 'com.apple.dnssd.service', 'com.apple.system.notification_center'];
  const inProfile = (profile, file, args = []) => spawnSync('/usr/bin/sandbox-exec', ['-p', profile, '/usr/bin/env', '-i', 'PATH=/usr/bin:/bin', '/usr/bin/python3', '-I', path.join(root, file), ...args], { cwd: root, encoding: 'utf8' });
  const check = sb.sandboxed('true', { root })[2];
  const c = JSON.parse(inProfile(check, 'mach.py', names).stdout);
  for (const n of names.slice(0, 10)) if (c[n] !== 'unknown') assert.equal(c[n], 'denied', `check: ${n}`);
  assert.equal(c['com.apple.system.notification_center'], 'reachable', 'the probe works (a harmless service stays reachable)');
  assert.equal(inProfile(check, 'screen.py').stdout.trim(), 'NO-IMAGE', 'a check cannot capture the screen, whatever the app that started ModJolt may');
  if (!chrome) return;
  const b = JSON.parse(inProfile(sb.browserProfile(root).profile, 'mach.py', names).stdout);
  for (const n of ['com.apple.SecurityServer', 'com.apple.securityd', 'com.apple.securityd.xpc', 'com.apple.security.agent', 'com.apple.pasteboard.1', 'com.apple.coreservices.appleevents', 'com.apple.CARenderServer', 'com.apple.replayd', 'com.apple.dnssd.service']) if (b[n] !== 'unknown') assert.equal(b[n], 'denied', `browser: ${n}`);
  // what the browser keeps, because Chrome stops without it (measured: launchservicesd denied → abort; windowserver.active
  // denied → crash). Documented in SECURITY.md as the remaining surface of a compromised browser on macOS.
  assert.equal(b['com.apple.coreservices.launchservicesd'], 'reachable');
  assert.equal(b['com.apple.windowserver.active'], 'reachable');
});

// Google Chrome crash reports of this account (ReportCrash writes them a moment after a crash). The suite starts the
// real browser once (below, through the broker, as for the user's own mods); a crash there must fail the test, and
// is remembered for this session so that the same launch is not repeated into more crashes.
const REPORTS = path.join(os.userInfo().homedir, 'Library', 'Logs', 'DiagnosticReports');
const chromeReports = () => { try { return new Set(fs.readdirSync(REPORTS).filter((f) => /^(Google Chrome|Chromium)( Helper[^-]*)?-.*\.ips$/.test(f))); } catch { return new Set(); } };
const CRASHED = path.join(fs.realpathSync(os.tmpdir()), 'modjolt-test-chrome-crashed');
const crashedBefore = fs.existsSync(CRASHED) && `Chrome crashed in an earlier run of this test in this session (${fs.readFileSync(CRASHED, 'utf8').trim()}); not started again until that is looked at (remove ${CRASHED})`;

test('macOS, the browser for checks: Chrome\'s own sandbox is off (it cannot start inside the profile) and every Chrome process runs under ModJolt\'s; a page cannot read a home sentinel, reach another machine or look up a name; loopback works; the browser ends with its check', { skip: (!(chrome && python) && 'macOS with a sandbox, Chrome and python3 only') || crashedBefore, timeout: 5 * 60 * 1000 }, async () => {
  const root = fs.mkdtempSync(path.join(TMP, 'page-'));
  const reportsBefore = chromeReports();
  fs.writeFileSync(path.join(root, 'sbcheck.py'), SANDBOX_CHECK_PY);
  // a personal file: in the home folder, outside every folder the profile opens
  const homeDir = fs.mkdtempSync(path.join(os.homedir(), '.modjolt-browser-canary-'));
  const sentinel = path.join(homeDir, 'personal.html');
  fs.writeFileSync(sentinel, '<p>CANARY-HOME-SENTINEL</p>');
  // another machine, by address (no name lookup): the default gateway of this Mac's network, and a public address. On
  // macOS the profile's "localhost" is every address of this Mac (a service listening on its network address is
  // reachable, as on loopback); every other machine is not.
  const gw = (spawnSync('route', ['-n', 'get', 'default'], { encoding: 'utf8' }).stdout.match(/gateway: ([\d.]+)/) || [])[1] || null;
  const others = ['http://1.1.1.1/', ...(gw ? [`http://${gw}/`] : [])];
  // the check: starts "$CHROME", drives it over the debugging protocol (as any check can), prints what the page got
  fs.writeFileSync(path.join(root, 'probe.mjs'), `
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import http from 'node:http';
const loop = http.createServer((q, r) => { r.setHeader('Access-Control-Allow-Origin', '*'); r.end('<p>LOOP-OK</p>'); }); await new Promise((r) => loop.listen(0, '127.0.0.1', r));
const P = process.env.TMPDIR + '/bprofile';
const c = spawn(process.env.CHROME, ['--headless=new', '--disable-gpu', '--remote-debugging-port=0', '--user-data-dir=' + P, 'about:blank'], { stdio: 'ignore' });
let port; for (let i = 0; i < 80 && !port; i++) { await new Promise((r) => setTimeout(r, 250)); try { port = fs.readFileSync(P + '/DevToolsActivePort', 'utf8').split('\\n')[0]; } catch {} }
const page = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => ws.onopen = r);
let id = 0; const pending = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const go = async (url) => { await cdp('Page.navigate', { url }); await new Promise((r) => setTimeout(r, 2000)); return ev('document.documentElement ? document.documentElement.outerHTML : ""'); };
const out = {};
await go('http://127.0.0.1:' + loop.address().port + '/'); // a page of the app under test, as a check would open
out.loopback = await ev("fetch('http://127.0.0.1:" + loop.address().port + "/').then((r) => r.text()).catch(() => 'blocked')");
out.others = {}; for (const u of ${JSON.stringify(others)}) out.others[u] = await ev("fetch(" + JSON.stringify(u) + ", { mode: 'no-cors' }).then(() => 'reached').catch(() => 'blocked')");
out.dns = await ev("fetch('https://example.com/', { mode: 'no-cors' }).then(() => 'reached').catch(() => 'blocked')");
out.file = await go(${JSON.stringify(`file://${sentinel}`)});
// the debugging protocol, used against the Mac: a download into the home folder, a screenshot (the page's alone)
const ver = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json();
const bws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((r) => bws.onopen = r);
let bid = 0; const bp = new Map(); bws.onmessage = (m) => { const d = JSON.parse(m.data); if (bp.has(d.id)) { bp.get(d.id)(d); bp.delete(d.id); } };
const bcdp = (method, params = {}) => new Promise((r) => { const i = ++bid; bp.set(i, r); bws.send(JSON.stringify({ id: i, method, params })); });
out.setDownload = JSON.stringify(await bcdp('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: ${JSON.stringify(homeDir)} }));
await go('data:text/html,<a id=a download="planted.txt" href="data:text/plain,PLANTED">x</a><script>document.getElementById("a").click()</script>');
await new Promise((r) => setTimeout(r, 2000));
await go('http://127.0.0.1:' + loop.address().port + '/');
const shot = Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64');
out.shot = { w: shot.readUInt32BE(16), h: shot.readUInt32BE(20), vw: await ev('innerWidth * devicePixelRatio'), vh: await ev('innerHeight * devicePixelRatio') };
bws.close();
console.log('RESULT ' + JSON.stringify(out));
await new Promise((r) => setTimeout(r, 4000)); // (the test looks at the browser's processes meanwhile)
ws.close(); c.kill(); loop.close();
`);
  const a = sb.sandboxed('node probe.mjs', { root });
  const zoneTmp = path.join(sb.zoneDir(root), 'tmp', 'bprofile');
  try {
    let out = '';
    const ch = spawn(a[0], a.slice(1), { cwd: root, env: sb.safeEnv() });
    ch.stdout.on('data', (d) => { out += d; });
    ch.stderr.on('data', (d) => { out += d; });
    const done = new Promise((res) => ch.on('exit', res));
    // while the page is open: every Chrome process has --no-sandbox (ModJolt's, last) and runs under a seatbelt profile
    let procs = [];
    for (let i = 0; i < 120 && !out.includes('RESULT'); i++) await new Promise((r) => setTimeout(r, 250));
    procs = spawnSync('ps', ['-axww', '-o', 'pid=,command='], { encoding: 'utf8' }).stdout.split('\n')
      .filter((l) => l.includes(zoneTmp) && /Google Chrome|Chromium/.test(l) && !/^\s*\d+ \/bin\/sh /.test(l)).map((l) => l.trim().match(/^(\d+) (.*)$/));
    assert.ok(procs.length >= 2, `the browser's processes were seen\n${out}`);
    const confined = JSON.parse(spawnSync('/usr/bin/python3', ['-I', path.join(root, 'sbcheck.py'), ...procs.map((p) => p[1])], { encoding: 'utf8' }).stdout);
    for (const [, pid, cmd] of procs) {
      assert.match(cmd, /--no-sandbox/, `Chrome's own sandbox is off: ${cmd.slice(0, 120)}`);
      if (spawnSync('kill', ['-0', pid]).status === 0) assert.equal(confined[pid], 1, `process ${pid} (${(cmd.match(/--type=[\w-]+/) || ['browser'])[0]}) runs under a seatbelt profile`);
    }
    assert.ok(procs.some((p) => /--type=renderer/.test(p[2])), 'renderers were among them');
    await done;
    const res = JSON.parse(out.match(/RESULT (.*)/)[1]);
    assert.equal(res.loopback, '<p>LOOP-OK</p>', 'the page reaches the app the check serves on loopback');
    assert.equal(res.dns, 'blocked', 'no name lookups, no internet');
    assert.doesNotMatch(res.file, /CANARY-HOME-SENTINEL/, 'a page cannot read a file in the home folder');
    for (const [u, v] of Object.entries(res.others)) assert.equal(v, 'blocked', `a page cannot reach another machine: ${u}`);
    assert.deepEqual(fs.readdirSync(homeDir), ['personal.html'], `a download the check asks for over the debugging protocol cannot land in the home folder (${res.setDownload})`);
    assert.deepEqual([res.shot.w, res.shot.h], [res.shot.vw, res.shot.vh], 'a screenshot over the debugging protocol is the page, not the screen');
    // the check ended: so did its browser
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(spawnSync('pgrep', ['-f', zoneTmp]).stdout.toString().trim(), '', 'no browser outlives its check');
    // a check killed outright: its browser is stopped too (the broker sees the stand-in's connection close)
    fs.writeFileSync(path.join(root, 'hold.sh'), `"$CHROME" --headless=new --disable-gpu --remote-debugging-port=0 --user-data-dir=$TMPDIR/killed about:blank & sleep 60\n`);
    const b = sb.sandboxed('sh hold.sh', { root });
    const k = spawn(b[0], b.slice(1), { cwd: root, env: sb.safeEnv(), detached: true, stdio: 'ignore' });
    const killedDir = path.join(sb.zoneDir(root), 'tmp', 'killed');
    let seen = false;
    for (let i = 0; i < 80 && !seen; i++) { await new Promise((r) => setTimeout(r, 250)); seen = spawnSync('pgrep', ['-f', `user-data-dir=${killedDir}`]).stdout.toString().trim() !== ''; }
    assert.ok(seen, 'the browser started');
    process.kill(-k.pid, 'SIGKILL');
    let gone = false;
    for (let i = 0; i < 40 && !gone; i++) { await new Promise((r) => setTimeout(r, 250)); gone = spawnSync('pgrep', ['-f', `user-data-dir=${killedDir}`]).stdout.toString().trim() === ''; }
    assert.ok(gone, 'the browser is gone within 10 s of its check being killed');
    // no crash of any Chrome process meanwhile (a browser that aborts at startup still "fails closed", but crashes)
    await new Promise((r) => setTimeout(r, 3000));
    const crashed = [...chromeReports()].filter((f) => !reportsBefore.has(f));
    if (crashed.length) fs.writeFileSync(CRASHED, `${new Date().toISOString()} ${crashed.join(', ')}\n`);
    assert.deepEqual(crashed, [], `Chrome crashed while this test ran: ${crashed.join(', ')} in ${REPORTS}`);
  } finally {
    fs.rmSync(homeDir, { recursive: true, force: true });
  }
});

const NEST_PY = `import ctypes
lib = ctypes.CDLL('/usr/lib/libsandbox.1.dylib')
lib.sandbox_init.argtypes = [ctypes.c_char_p, ctypes.c_uint64, ctypes.POINTER(ctypes.c_char_p)]
err = ctypes.c_char_p()
# any real profile (a profile of only "(allow default)" is accepted as a no-op, nested or not)
r = lib.sandbox_init(b'(version 1)(allow default)(deny file-read* (literal "/nonexistent-modjolt"))', 0, ctypes.byref(err))
print('NESTED-OK' if r == 0 else 'NESTED-REFUSED ' + (err.value or b'').decode())
`;

test('macOS: a second sandbox cannot start inside a seatbelt profile (why Chrome\'s own sandbox cannot run under ModJolt\'s, whatever that profile allows)', { skip: !python && 'macOS with a sandbox and python3 only' }, () => {
  const root = fs.mkdtempSync(path.join(TMP, 'nest-'));
  fs.writeFileSync(path.join(root, 'nest.py'), NEST_PY);
  const run = (pre) => spawnSync(pre[0], [...pre.slice(1), '/usr/bin/python3', '-I', path.join(root, 'nest.py')], { encoding: 'utf8' }).stdout.trim();
  assert.equal(run(['/usr/bin/env', '-i']), 'NESTED-OK', 'the probe works outside any sandbox');
  // even the most permissive outer profile: the kernel refuses the second sandbox_init
  assert.match(run(['/usr/bin/sandbox-exec', '-p', '(version 1)(allow default)']), /^NESTED-REFUSED Operation not permitted/);
  assert.match(run(['/usr/bin/sandbox-exec', '-p', sb.sandboxed('true', { root })[2]]), /^NESTED-REFUSED/);
});

test('macOS, someone else\'s code: no browser for checks (fails closed, with the reason); "$CHROME" refuses, the broker refuses, and the check has neither WindowServer nor LaunchServices, without which Chrome cannot start', { skip: !(chrome && python) && 'macOS with a sandbox, Chrome and python3 only', timeout: 2 * 60 * 1000 }, async () => {
  const root = fs.mkdtempSync(path.join(TMP, 'tainted-'));
  const clean = fs.mkdtempSync(path.join(TMP, 'own-'));
  assert.equal(sb.macBrowserRefusal(clean), null, 'a project only the user\'s own code ran in keeps the browser');
  assert.ok(sb.browserProfile(clean), 'and the broker starts one for it');
  assert.match(sb.macBrowserRefusal(clean, { untrusted: true }), /someone else's code/, 'a step ModJolt marks untrusted (the copy in use of such a project) gets none');
  sb.markUntrusted(root);
  const why = sb.macBrowserRefusal(root);
  assert.match(why, /^no browser for checks on macOS where someone else's code is or was in the project: Chrome's own sandbox cannot run inside ModJolt's sandbox/);
  assert.equal(sb.browserProfile(root), null, 'the broker refuses too (asked again at each launch)');
  const a = sb.sandboxed('"$CHROME" --headless=new --remote-debugging-port=0 about:blank; echo "EXIT=$?"; env | grep -c MODJOLT_BROWSER_SOCKET', { root });
  assert.ok(!a.some((x) => /^MODJOLT_BROWSER_SOCKET=/.test(x)), 'no broker socket is handed to the check');
  const zone = sb.zoneDir(root);
  const r = spawnSync(a[0], a.slice(1), { cwd: root, env: sb.safeEnv(), encoding: 'utf8', timeout: 30000 });
  assert.ok(r.stderr.includes(`modjolt: ${why}`), r.stderr);
  assert.match(r.stdout, /EXIT=2\n0\n/);
  // the check's own way round, the real Chrome started inside the check's sandbox, is not launched here: without
  // WindowServer and LaunchServices Chrome aborts at startup (SIGABRT in TransformProcessType, a crash report each
  // time; seen 2026-12-13). That those two are refused to the check is what stops it, asserted without a crash:
  fs.writeFileSync(path.join(root, 'mach.py'), MACH_PY);
  const m = sb.sandboxed(`/usr/bin/python3 -I mach.py com.apple.windowserver.active com.apple.coreservices.launchservicesd com.apple.system.notification_center`, { root });
  const looked = JSON.parse(spawnSync(m[0], m.slice(1), { cwd: root, env: sb.safeEnv(), encoding: 'utf8' }).stdout);
  assert.deepEqual(looked, { 'com.apple.windowserver.active': 'denied', 'com.apple.coreservices.launchservicesd': 'denied', 'com.apple.system.notification_center': 'reachable' });
  assert.equal(spawnSync('pgrep', ['-f', zone]).stdout.toString().trim(), '', 'no browser process for that project');
});
