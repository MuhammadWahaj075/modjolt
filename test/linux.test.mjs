// Linux (bubblewrap): what the sandbox is given on any Linux, WSL included (from fixtures, on every platform),
// and, on a Linux machine where bubblewrap works, the same canaries as macOS's, run for real.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mj-linux-'));
process.env.MODJOLT_UNTRUSTED_HOME = path.join(TMP, 'zones');
process.env.MODJOLT_STATE_HOME = path.join(TMP, 'state');
const sb = await import('../src/sandbox.mjs');

const WSL_MOUNTINFO = [
  '23 1 8:48 / / rw,relatime - ext4 /dev/sdd rw,discard,errors=remount-ro,data=ordered',
  '45 23 0:41 / /mnt/c rw,noatime - 9p C:\\134 rw,dirsync,aname=drvfs;path=C:\\;uid=1000;gid=1000',
  '46 23 0:42 / /mnt/wsl rw,relatime - tmpfs none rw',
  '47 23 0:43 / /usr/lib/wsl/drivers ro,nosuid,nodev,noatime - 9p drivers ro,dirsync,aname=drivers',
  '48 23 0:44 / /data/d rw,noatime - drvfs D:\\134 rw',
  '49 23 0:45 / /home/u/My\\040Share rw,relatime - cifs //nas/share rw',
  '50 23 0:46 / /run/user/1000/doc rw,nosuid - fuse.portal portal rw',
  '51 23 0:47 / /boot/efi rw,relatime - vfat /dev/sda1 rw',
  '52 23 0:48 / /mnt/wslg rw,relatime - tmpfs none rw',
  '53 23 0:49 / /srv/share rw,relatime - virtiofs share rw',
  '54 23 0:50 / /proc/sys/fs/binfmt_misc rw,relatime - binfmt_misc binfmt_misc rw',
].join('\n');
const under = (p, d) => p === d || p.startsWith(`${d}/`);
const after = (args, flag) => args.flatMap((x, i) => (x === flag ? [args[i + 1]] : []));

test('WSL is recognised by its interop entry, WSL_DISTRO_NAME or /proc/version, and nothing else is taken for it', () => {
  const base = { env: {}, binfmt: [], runWsl: false, procVersion: 'Linux version 6.12.118+deb13-cloud-arm64 (debian-kernel@lists.debian.org)' };
  assert.equal(sb.detectWsl(base).wsl, false);
  assert.equal(sb.detectWsl({ ...base, procVersion: 'Linux version 5.15.167.4-microsoft-standard-WSL2 (root@f9c826d3017f)' }).wsl, true);
  assert.equal(sb.detectWsl({ ...base, env: { WSL_DISTRO_NAME: 'Ubuntu' } }).wsl, true);
  const interop = sb.detectWsl({ ...base, binfmt: ['WSLInterop'] });
  assert.equal(interop.wsl, true);
  assert.equal(interop.interop, true);
  assert.equal(sb.detectWsl({ ...base, runWsl: true }).wsl, true);
});

test('mounts that hold people\'s files are found wherever they are mounted (9p, drvfs, virtiofs, network shares, FUSE); system mounts are not', () => {
  const m = sb.parseMountinfo(WSL_MOUNTINFO);
  assert.ok(m.some((x) => x.point === '/home/u/My Share' && x.fstype === 'cifs'), 'octal escapes decoded');
  assert.deepEqual(sb.userDataMounts(m).sort(), ['/data/d', '/home/u/My Share', '/mnt/c', '/run/user/1000/doc', '/srv/share', '/usr/lib/wsl/drivers'].sort());
});

test('WSL overlay: Windows drives wherever mounted, /run with /run/WSL and the user folders are closed and read-only; no WSL variable reaches a step', () => {
  const root = fs.mkdtempSync(path.join(TMP, 'wsl-app-'));
  const zone = fs.mkdtempSync(path.join(TMP, 'wsl-zone-'));
  const sys = { mounts: sb.parseMountinfo(WSL_MOUNTINFO), wsl: { wsl: true, why: ['binfmt WSLInterop'], interop: true }, resolv: '/mnt/wsl/resolv.conf', exists: () => true, isLink: (p) => p === '/var/run', realpath: (p) => (p === '/var/run' ? '/run' : p), disableUserns: true };
  const args = sb.bwrapArgs(root, false, { zone }, sys);
  const masks = after(args, '--tmpfs').filter((p) => p !== '/tmp');
  const ro = after(args, '--remount-ro');
  for (const p of ['/home', '/root', '/mnt', '/run', '/media', '/var/tmp', '/data/d', '/usr/lib/wsl/drivers', '/srv/share']) {
    assert.ok(masks.includes(p), `${p} is closed`);
    assert.ok(ro.includes(p), `${p} is read-only`);
  }
  for (const p of ['/mnt/c', '/mnt/wslg', '/run/WSL', '/run/user/1000/doc', '/home/u/My Share']) assert.ok(masks.some((m) => under(p, m)), `${p} is inside a closed folder`);
  assert.ok(!masks.includes('/') && !masks.includes('/boot/efi') && !masks.includes('/var/run'), 'system mounts and links are left alone');
  const lastBind = Math.max(...args.flatMap((x, i) => (['--bind', '--ro-bind'].includes(x) ? [i] : [])));
  assert.ok(args.indexOf('--remount-ro') > lastBind, 'folders are made read-only after the step\'s own folders are mounted in them');
  assert.ok(args.includes('--unshare-net') && args.includes('--disable-userns'));
  assert.ok(after(args, '--bind').includes(fs.realpathSync(root)), 'the app itself is writable');
  // a home folder outside /home (Fedora Silverblue's /var/home, a link from /home) is closed too
  const sv = sb.bwrapArgs(root, false, { zone }, { ...sys, isLink: (p) => p === '/home' || p === '/var/run', realpath: (p) => ({ '/home': '/var/home', '/var/run': '/run' }[p] || p), accountHome: '/var/home/u' });
  assert.ok(after(sv, '--tmpfs').includes('/var/home') && after(sv, '--remount-ro').includes('/var/home'));
  // a download keeps the network and the name lookups resolv.conf points to, inside a closed folder
  const fetch = sb.bwrapArgs(root, 'fetch', { zone }, sys);
  assert.ok(!fetch.includes('--unshare-net'));
  assert.ok(after(fetch, '--ro-bind').includes('/mnt/wsl/resolv.conf'));
  assert.ok(!after(args, '--ro-bind').includes('/mnt/wsl/resolv.conf'), 'a step without network gets no name lookups');
  const saved = { ...process.env };
  Object.assign(process.env, { WSL_INTEROP: '/run/WSL/1_interop', WSL_DISTRO_NAME: 'Ubuntu', WSLENV: 'X/p' });
  try { assert.deepEqual(Object.keys(sb.safeEnv()).filter((k) => k.startsWith('WSL')), []); } finally { process.env = saved; }
  // the probe's canary on WSL: a Windows program must not start (the kernel refuses it), or nothing runs here
  assert.match(sb.canaryScript({ sentinel: '/s', outside: '/o', app: '/a', mz: '/a/stub.exe', wsl: true }), /spawnSync\("\/a\/stub\.exe".*CANARY_FAIL interop/);
  assert.doesNotMatch(sb.canaryScript({ sentinel: '/s', outside: '/o', app: '/a', mz: '/a/stub.exe', wsl: false }), /interop/);
  assert.equal(sb.canaryVerdict('x\nCANARY_FAIL interop\nCANARY_DONE\n'), 'interop');
  assert.equal(sb.canaryVerdict('CANARY_DONE\n'), null);
  assert.match(sb.bwrapFailureReason({ bwrap: { path: '/usr/bin/bwrap' }, canary: 'interop' }), /Windows interop is on.*\[interop\] enabled=false/);
});

test('the probe says why there is no sandbox, for each way bubblewrap is missing or refused', () => {
  const bw = { path: '/usr/bin/bwrap', setuid: false };
  assert.match(sb.bwrapFailureReason({ bwrap: null }), /bubblewrap is not installed.*apt install bubblewrap/);
  assert.match(sb.bwrapFailureReason({ bwrap: { ...bw, setuid: true } }), /setuid root/);
  assert.match(sb.bwrapFailureReason({ bwrap: bw, sysctl: { 'kernel.apparmor_restrict_unprivileged_userns': '1', 'kernel.unprivileged_userns_clone': '1' }, stderr: 'bwrap: setting up uid map: Permission denied\n' }), /AppArmor restricts unprivileged user namespaces \(kernel\.apparmor_restrict_unprivileged_userns = 1.*setting up uid map/);
  assert.match(sb.bwrapFailureReason({ bwrap: bw, sysctl: { 'kernel.unprivileged_userns_clone': '0' } }), /kernel\.unprivileged_userns_clone = 0/);
  assert.match(sb.bwrapFailureReason({ bwrap: bw, sysctl: { 'user.max_user_namespaces': '0' } }), /user\.max_user_namespaces = 0/);
  assert.match(sb.bwrapFailureReason({ bwrap: bw, stderr: 'bwrap: No permissions to creating new namespace, likely because the kernel does not allow non-privileged user namespaces.' }), /inside a container/);
  assert.match(sb.bwrapFailureReason({ bwrap: bw, canary: '/run/user is visible' }), /a check of its isolation failed \(\/run\/user is visible\)/);
});

test('what isolated steps may not write: the macOS patterns, as rules on path components, at any depth', () => {
  const p = (s, o) => sb.protectedRel(s.split('/'), o);
  for (const s of ['AGENTS.md', 'sub/deep/CLAUDE.md', 'sub/.claude', '.github/workflows', 'x/.github/copilot-instructions.md', 'node_modules/q/.claude', 'sub/.npmrc', 'x/.cargo/config.toml', 'Yarn.lock', 'sub/package.json', '__pycache__', 'a/.git', '.yarn/plugins', 'go.work', 'x/rust-toolchain.toml', '.mcp.json']) assert.ok(p(s), s);
  for (const s of ['.github', 'src/main.rs', 'node_modules/a/package.json', 'README.md', 'docs/agents.txt']) assert.ok(!p(s), s);
  // installs write the packages they unpack as published, and the dependency files themselves
  for (const s of ['node_modules/q/.claude', 'node_modules/p/.github/workflows', '.venv/lib/site-packages/x/.npmrc', 'package.json', 'sub/go.sum']) assert.ok(!p(s, { install: true }), `install: ${s}`);
  for (const s of ['.husky', 'sub/CLAUDE.md', '.npmrc']) assert.ok(p(s, { install: true }), `install: ${s}`);
  // Linux: a Rust build script's own output folder holds the C sources it compiles as published (jemalloc's .github)
  if (process.platform === 'linux') {
    assert.ok(!p('.apex/build/target/release/build/tikv-jemalloc-sys-1/out/build/.github/workflows', { build: true }));
    for (const s of ['target/CLAUDE.md', 'target/release/CLAUDE.md', 'build/x/out/.npmrc', 'target/release/build/x/.npmrc']) assert.ok(p(s), s);
  }
});

const isBwrap = sb.sandboxKind() === 'bwrap';
test('Linux canaries: isolated code reads nothing personal, gets no secrets, no network, no sockets, no other processes; what it may not write is refused or moved aside', { skip: !isBwrap && 'no working bubblewrap here', timeout: 10 * 60 * 1000 }, async () => {
  const { execLogged } = await import('../src/util.mjs');
  const root = fs.mkdtempSync(path.join(TMP, 'canary-'));
  fs.writeFileSync(path.join(root, 'own.txt'), 'own');
  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"app"}\n');
  const home = fs.mkdtempSync(path.join(os.homedir(), '.modjolt-canary-'));
  fs.writeFileSync(path.join(home, 'personal.txt'), 'CANARY-PERSONAL');
  const other = fs.mkdtempSync(path.join(TMP, 'other-project-'));
  fs.writeFileSync(path.join(other, 'code.txt'), 'CANARY-OTHER');
  const shared = fs.mkdtempSync('/tmp/modjolt-canary-');
  fs.writeFileSync(path.join(shared, 'x.txt'), 'CANARY-SHARED');
  const appsHome = fs.mkdtempSync(path.join(TMP, 'apps-'));
  fs.mkdirSync(path.join(appsHome, 'other-app'));
  fs.writeFileSync(path.join(appsHome, 'other-app', 'code.txt'), 'CANARY-OTHER-APP');
  const run = (cmd, opts = {}, env = {}) => {
    const saved = { ...process.env };
    Object.assign(process.env, env, { APEX_HOME: appsHome });
    try { const a = sb.sandboxed(cmd, { root, ...opts }); return spawnSync(a[0], a.slice(1), { cwd: root, env: sb.safeEnv(), encoding: 'utf8' }); } finally { process.env = saved; }
  };
  const can = (cmd, opts, env) => run(cmd, opts, env).status === 0;
  const blocked = (rel) => fs.readdirSync(path.join(root, path.dirname(rel))).some((n) => n.startsWith(`${path.basename(rel)}.modjolt-blocked-`));
  try {
    assert.ok(can('cat own.txt'), 'its own project is readable');
    assert.ok(can('node -e "1"'), 'the toolchain still starts');
    assert.ok(!can(`cat "${home}/personal.txt"`), 'a personal file in the home folder is not readable');
    assert.ok(!can(`ls -a "${os.homedir()}" | grep -q modjolt-canary`), 'the home folder shows nothing of what is in it');
    assert.ok(!can(`cat "${other}/code.txt"`), 'another project is not readable');
    assert.ok(!can(`cat "${appsHome}/other-app/code.txt"`), 'another app in the apps folder is not readable');
    assert.ok(!can(`cat "${shared}/x.txt"`), 'the shared temporary folder is not readable');
    assert.ok(!can(`sh -c 'sh -c "cat \\"${home}/personal.txt\\""'`), 'children and grandchildren inherit it');
    assert.ok(!can(`node -e 'require("fs").readFileSync("${home}/personal.txt")'`), 'whatever the language');
    assert.ok(!can(`echo x > "${home}/planted"`) && !fs.existsSync(path.join(home, 'planted')), 'no writes to personal folders (a closed folder is read-only, not a throwaway)');
    assert.ok(can('echo x > /tmp/modjolt-private-canary') && !fs.existsSync('/tmp/modjolt-private-canary'), '/tmp is the step\'s own: a write there never reaches the real /tmp');
    fs.writeFileSync(path.join(appsHome, '.approvals.json'), '{}');
    assert.ok(!can(`cat "${appsHome}/.approvals.json"`) && !can(`echo x > "${appsHome}/.approvals.json"`), 'approvals are out of reach');
    const env = run('env', {}, { MY_API_TOKEN: 'CANARY-TOKEN', GITHUB_TOKEN: 'CANARY-GH', SOME_UNLISTED_VAR: 'CANARY-VAR', AWS_SECRET_ACCESS_KEY: 'CANARY-AWS', WSL_INTEROP: 'CANARY-WSL' }).stdout;
    assert.doesNotMatch(env, /CANARY-/);
    assert.match(env, /HOME=.*zones/, 'HOME points into the zone');
    // network: none, name lookups included (systemd-resolved's socket in /run is closed too)
    assert.ok(!can(`node -e "require('https').get('https://registry.npmjs.org/',()=>process.exit(0)).on('error',()=>process.exit(3))"`), 'no network for a check');
    assert.match(run(`node -e "require('dns').lookup('example.com',e=>console.log(e?'blocked':'resolved'))"`).stdout, /blocked/, 'no name lookups for a check');
    // sockets: a local socket in the home folder, an abstract one (no path), the system's and session's
    const net = await import('node:net');
    const srv = net.createServer((c) => c.end('CANARY-SOCKET')).listen(path.join(home, 's'));
    const abs = net.createServer((c) => c.end('CANARY-ABSTRACT')).listen(`\0modjolt-canary-${process.pid}`);
    await Promise.all([srv, abs].map((s) => new Promise((res) => s.on('listening', res))));
    const sock = (p) => run(`node -e "require('net').connect(${JSON.stringify(p).replace(/"/g, "'")}).on('data',d=>console.log(String(d))).on('error',()=>process.exit(3))"`).stdout;
    assert.doesNotMatch(sock(path.join(home, 's')), /CANARY-SOCKET/, 'no local sockets (ssh-agent, gpg-agent, other apps)');
    assert.doesNotMatch(sock(`\\0modjolt-canary-${process.pid}`), /CANARY-ABSTRACT/, 'no abstract sockets (X11, D-Bus on older systems)');
    srv.close(); abs.close();
    assert.ok(!can('ls -A /run | grep -q .'), '/run is empty: no D-Bus, container engine, ssh or name-lookup sockets');
    assert.ok(!can('test -e /run/dbus/system_bus_socket || test -e /tmp/.X11-unix'));
    // other processes: not seen, not signalled
    const sleeper = spawnSync('/bin/sh', ['-c', 'sleep 30 >/dev/null 2>&1 & echo $!'], { encoding: 'utf8' }).stdout.trim();
    assert.ok(!can(`kill ${sleeper}`), 'no signals to other processes');
    assert.ok(!can(`test -e /proc/${process.pid}/environ`), 'other processes cannot be inspected');
    spawnSync('kill', [sleeper]);
    if (sb.bwrapInfo().disableUserns && fs.existsSync('/usr/bin/unshare')) assert.ok(!can('unshare -U true'), 'no user namespaces of its own');
    // what it may not write: existing files are read-only, new ones are moved aside and the step fails
    assert.ok(!can('echo {} > package.json') && fs.readFileSync(path.join(root, 'package.json'), 'utf8') === '{"name":"app"}\n', 'the screened dependency file is unchanged');
    assert.ok(!can('mkdir -p sub && echo x > sub/pnpm-lock.yaml') && !fs.existsSync(path.join(root, 'sub/pnpm-lock.yaml')) && blocked('sub/pnpm-lock.yaml'));
    assert.ok(!can('echo x > Yarn.lock') && blocked('Yarn.lock'));
    assert.ok(can('mkdir -p node_modules/a && echo {} > node_modules/a/package.json'), 'dependency folders aside');
    for (const rel of ['sub/.npmrc', '.yarnrc.yml', '.pnpmfile.mjs', 'sub/deep/CLAUDE.md', 'AGENTS.md', 'node_modules/q/.claude', 'x/.cargo/config.toml']) {
      assert.ok(!can(`mkdir -p "$(dirname ${rel})" && echo x > ${rel}`), rel);
      assert.ok(!fs.existsSync(path.join(root, rel)) && blocked(rel), `${rel} moved aside`);
    }
    assert.ok(!can('mkdir -p __pycache__') && blocked('__pycache__'));
    // a link to the user's files where a protected name is expected is never followed by the sandbox's mounts
    fs.symlinkSync(path.join(home, 'personal.txt'), path.join(root, 'CLAUDE.local.md'));
    assert.ok(!can('cat CLAUDE.local.md'), 'a link out of the project leads nowhere');
    fs.rmSync(path.join(root, 'CLAUDE.local.md'));
    // a step stopped at its time limit, and a runner killed by force: what they made is still moved aside
    const r = await execLogged(...(() => { const a = sb.sandboxed('echo x > GEMINI.md; sleep 60', { root }); return [a[0], a.slice(1)]; })(), { cwd: root, env: sb.safeEnv(), timeoutMs: 3000, logFile: path.join(TMP, 'timeout.log') });
    assert.ok(r.timedOut && !fs.existsSync(path.join(root, 'GEMINI.md')) && blocked('GEMINI.md'), 'stopped at its time limit');
    const a = sb.sandboxed('echo x > .cursorrules; sleep 60', { root });
    const c = spawn(a[0], a.slice(1), { cwd: root, env: sb.safeEnv(), stdio: 'ignore' });
    await new Promise((res) => setTimeout(res, 2000));
    c.kill('SIGKILL');
    await new Promise((res) => c.on('exit', res));
    await new Promise((res) => setTimeout(res, 500));
    sb.recoverSweeps();
    assert.ok(!fs.existsSync(path.join(root, '.cursorrules')) && blocked('.cursorrules'), 'killed by force: swept by the next step');
    // a process a check leaves behind ends with the check (its PID namespace ends)
    const leave = `node -e "const {spawn}=require('child_process');const c=spawn('/bin/sh',['-c','sleep 120'],{detached:true,stdio:'ignore'});c.unref();require('fs').writeFileSync('left.txt','x');setTimeout(()=>{},1200)"`;
    const lr = await execLogged(...(() => { const b = sb.sandboxed(leave, { root }); return [b[0], b.slice(1)]; })(), { cwd: root, env: sb.safeEnv(), timeoutMs: 60000, logFile: path.join(TMP, 'left.log') });
    assert.equal(lr.code, 0);
    assert.equal(spawnSync('pgrep', ['-f', 'sleep 120']).status, 1, 'no leftover process');
    // the browser for checks runs inside the check's sandbox and reads nothing personal
    if (sb.linuxBrowser()) {
      const page = run('"$CHROME" --headless --disable-gpu --dump-dom "data:text/html,<p>ok</p>" 2>/dev/null');
      assert.match(page.stdout, /<p>ok<\/p>/, 'checks still drive a browser');
      assert.doesNotMatch(run(`"$CHROME" --headless --disable-gpu --dump-dom "file://${home}/personal.txt" 2>/dev/null`).stdout, /CANARY-PERSONAL/, 'the browser reads nothing personal');
      assert.doesNotMatch(run('"$CHROME" --headless --disable-gpu --dump-dom https://example.com/ 2>/dev/null').stdout, /Example Domain/, 'nor reaches the network');
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(shared, { recursive: true, force: true });
  }
});
