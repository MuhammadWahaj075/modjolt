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
  // Linux: a Rust build script's own output folder holds the C sources it compiles as published (jemalloc's
  // .github/workflows): that CI folder alone is exempt there; everything else stays protected, inside it too
  if (process.platform === 'linux') {
    for (const s of ['.apex/build/target/release/build/tikv-jemalloc-sys-1/out/build/.github/workflows', 'target/debug/build/x/out/.github/workflows/x.yml', 'target/debug/build/x/out/.github']) assert.ok(!p(s, { build: true }), s);
    for (const s of ['target/CLAUDE.md', 'target/release/CLAUDE.md', 'build/x/out/.npmrc', 'target/release/build/x/.npmrc', 'x/build/y/out/.github/workflows', 'target/debug/build/x/.github/workflows',
      'target/debug/build/x/out/AGENTS.md', 'target/debug/build/x/out/.git', 'target/debug/build/x/out/.cargo/config.toml', 'target/debug/build/x/out/sub/CLAUDE.md', 'target/debug/build/x/out/.claude',
      'target/debug/build/x/out/.github/CLAUDE.md', 'target/debug/build/x/out/.github/workflows/AGENTS.md', 'target/debug/build/x/out/.github/copilot-instructions.md', 'target/debug/build/x/out/.github/prompts',
      'target/debug/build/x/out/.GITHUB/workflows', 'target/debug/build/x/out/package.json', 'target/debug/build/x/out/sub/.npmrc']) assert.ok(p(s, { build: true }), s);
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
    const env = run('env', {}, Object.fromEntries([['MY_API_TOKEN', 'TOKEN'], ['GITHUB_TOKEN', 'GH'], ['SOME_UNLISTED_VAR', 'VAR'], ['AWS_SECRET_ACCESS_KEY', 'AWS'], ['WSL_INTEROP', 'WSL']].map(([k, v]) => [k, `CANARY-${v}`]))).stdout;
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
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(shared, { recursive: true, force: true });
  }
});

test('Linux, a build script\'s output folder: only its .github/workflows may be written; agent instructions, git data and package-manager configuration there are moved aside and the step fails', { skip: !isBwrap && 'no working bubblewrap here', timeout: 5 * 60 * 1000 }, () => {
  const root = fs.mkdtempSync(path.join(TMP, 'rust-out-'));
  fs.writeFileSync(path.join(root, 'Cargo.toml'), '[package]\nname = "x"\n');
  const out = 'target/debug/build/x-1/out';
  const build = (cmd) => { const a = sb.sandboxed(cmd, { root, build: true }); return spawnSync(a[0], a.slice(1), { cwd: root, env: sb.safeEnv(), encoding: 'utf8' }); };
  const blocked = (rel) => fs.readdirSync(path.join(root, path.dirname(rel))).some((n) => n.startsWith(`${path.basename(rel)}.modjolt-blocked-`));
  const ok = build(`mkdir -p ${out}/.github/workflows ${out}/build/.github/workflows && echo x > ${out}/.github/workflows/x.yml && echo y > ${out}/build/.github/workflows/y.yml && echo c > ${out}/lib.c`);
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(fs.existsSync(path.join(root, out, '.github/workflows/x.yml')) && fs.existsSync(path.join(root, out, 'build/.github/workflows/y.yml')), 'a crate\'s CI folder, copied as published, stays');
  for (const rel of [`${out}/AGENTS.md`, `${out}/.git/config`, `${out}/.cargo/config.toml`, `${out}/sub/CLAUDE.md`, `${out}/.github/CLAUDE.md`, `${out}/.github/copilot-instructions.md`, `${out}/package.json`]) {
    const r = build(`mkdir -p "$(dirname ${rel})" && echo planted > ${rel}`);
    assert.notEqual(r.status, 0, `${rel}: the step fails`);
    const top = rel.includes('/.git/') ? `${out}/.git` : rel.includes('/.cargo/') ? `${out}/.cargo/config.toml` : rel;
    assert.ok(!fs.existsSync(path.join(root, top)) && blocked(top), `${rel} moved aside`);
    assert.match(r.stderr, /moved aside as \*\.modjolt-blocked-\*/);
  }
});

test('Linux, the probe of the browser for checks: active with its own sandbox, or refused with the reason', { skip: process.platform !== 'linux' && 'Linux only', timeout: 3 * 60 * 1000 }, () => {
  const pr = sb.linuxBrowserProbe();
  if (isBwrap && sb.linuxBrowser()) assert.ok(pr.ok && pr.renderers >= 1, JSON.stringify(pr));
  else assert.ok(!pr.ok && typeof pr.why === 'string' && pr.why.length > 10, JSON.stringify(pr));
});

test('Linux, the browser for checks: started by ModJolt in a sandbox of its own, with Chromium\'s sandbox on; switches, pages and profile folders outside the allow-list are refused; nothing personal, no network, no session sockets; gone when the check ends', { skip: !(isBwrap && sb.linuxBrowser() && sb.linuxBrowserStatus().chrome) && 'no working bubblewrap with a browser here', timeout: 10 * 60 * 1000 }, async () => {
  const { chromiumSandboxState } = await import('../src/browser.mjs');
  const root = fs.mkdtempSync(path.join(TMP, 'browser-'));
  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"app"}\n');
  const home = fs.mkdtempSync(path.join(os.homedir(), '.modjolt-canary-'));
  fs.writeFileSync(path.join(home, 'personal.txt'), 'CANARY-PERSONAL');
  fs.mkdirSync(process.env.MODJOLT_STATE_HOME, { recursive: true });
  const stateSentinel = path.join(process.env.MODJOLT_STATE_HOME, 'sentinel.txt');
  fs.writeFileSync(stateSentinel, 'CANARY-STATE');
  const chrome = sb.linuxBrowser();
  const zoneTmp = path.join(sb.zoneDir(root), 'tmp');
  // asynchronous: the test looks at the browser's processes while the check runs
  const check = (cmd, env = {}) => new Promise((res) => {
    const saved = { ...process.env }; Object.assign(process.env, env);
    let a; try { a = sb.sandboxed(cmd, { root }); } finally { process.env = saved; }
    const c = spawn(a[0], a.slice(1), { cwd: root, env: sb.safeEnv() });
    let o = ''; let e = '';
    c.stdout.on('data', (d) => { o += d; }); c.stderr.on('data', (d) => { e += d; });
    c.on('close', (code) => res({ code, o, e }));
  });
  const procs = (needle) => fs.readdirSync('/proc').filter((p) => /^\d+$/.test(p)).filter((p) => { try { return fs.readFileSync(`/proc/${p}/cmdline`, 'utf8').includes(needle); } catch { return false; } });
  // a listener on this machine's own address, not loopback: a page must not reach it
  const ip = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
  let hits = 0;
  const http = await import('node:http');
  const srv = http.createServer((q, r) => { hits++; r.writeHead(200, { 'access-control-allow-origin': '*' }); r.end('CANARY-NET'); });
  await new Promise((r) => srv.listen(0, ip || '0.0.0.0', r));
  const port = srv.address().port;
  try {
    // it works, and the switches that turn its sandbox off are not passed on
    const page = await check('"$CHROME" --headless --no-sandbox --disable-setuid-sandbox --no-zygote --disable-gpu --dump-dom "data:text/html,<p>ok</p>"');
    assert.match(page.o, /<p>ok<\/p>/, 'checks drive a browser');
    assert.match(page.e, /--no-sandbox is not passed on/);
    // while it runs: its command line, its sandbox and what it sees
    fs.writeFileSync(path.join(root, 'cdp.js'), "const p=process.argv[2];fetch('http://127.0.0.1:'+require('fs').readFileSync(p+'/DevToolsActivePort','utf8').split('\\n')[0]+'/json/version').then(r=>r.json()).then(j=>console.log('CDP', j.Browser))\n");
    const probe = check('P=$TMPDIR/prof; "$CHROME" --headless=new --no-sandbox --disable-setuid-sandbox --no-zygote --disable-gpu --remote-debugging-port=0 --user-data-dir=$P "data:text/html,<p>x</p>" 2>/dev/null & for i in $(seq 1 60); do [ -s $P/DevToolsActivePort ] && break; sleep 0.5; done; node cdp.js $P; sleep 6');
    let seen = null;
    for (let i = 0; i < 60 && !seen; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const ps = procs(`--user-data-dir=${zoneTmp}/prof`);
      const top = ps.map(Number).find((p) => { try { return fs.readFileSync(`/proc/${p}/cmdline`, 'utf8').split('\0')[0] === chrome; } catch { return false; } });
      if (!top) continue;
      const parent = Number(fs.readFileSync(`/proc/${top}/stat`, 'utf8').split(') ')[1].split(' ')[1]);
      const st = chromiumSandboxState(Number(fs.readFileSync(`/proc/${parent}/stat`, 'utf8').split(') ')[1].split(' ')[1]), chrome);
      if (st.renderers.length) seen = { top, ps, st };
    }
    assert.ok(seen, 'the browser and a renderer were seen');
    // (the check's own stand-in, which asked with those switches, aside: what ModJolt started never has them)
    for (const p of seen.ps) { let cl = ''; try { cl = fs.readFileSync(`/proc/${p}/cmdline`, 'utf8'); } catch { continue; } if (cl.includes('chrome-shim.mjs')) continue; assert.doesNotMatch(cl, /--no-sandbox(\s|\0|$)|--disable-setuid-sandbox|--no-zygote(\s|\0|$)/, `never started with its sandbox off: ${cl.slice(0, 120)}`); }
    assert.ok(seen.st.renderers.every((r) => r.ok), `Chromium's own sandbox is active: ${JSON.stringify(seen.st)}`);
    const rootOf = (rel) => `/proc/${seen.top}/root${rel}`;
    assert.ok(!fs.existsSync(rootOf(`${home}/personal.txt`)) && !fs.existsSync(rootOf(stateSentinel)), 'the browser sees nothing in the home folder or ModJolt\'s state');
    for (const s of ['/run/dbus/system_bus_socket', '/run/user', '/tmp/.X11-unix', '/run/systemd/resolve']) assert.ok(!fs.existsSync(rootOf(s)), `${s} is absent for the browser`);
    assert.doesNotMatch(fs.readFileSync(`/proc/${seen.top}/environ`, 'utf8'), /DBUS_SESSION_BUS_ADDRESS|DISPLAY=|WAYLAND_DISPLAY|XDG_RUNTIME_DIR/, 'no session variables');
    assert.deepEqual(fs.readFileSync(`/proc/${seen.top}/net/dev`, 'utf8').split('\n').slice(2).map((l) => l.split(':')[0].trim()).filter(Boolean), ['lo'], 'its network namespace has a loopback and nothing else');
    const p = await probe;
    assert.match(p.o, /CDP (Headless)?Chrom/, 'the check reaches the browser\'s debugging port over its loopback');
    await new Promise((r) => setTimeout(r, 1500));
    assert.deepEqual(procs(`--user-data-dir=${zoneTmp}/prof`), [], 'the browser is gone once its check ended');
    // refused: switches outside the allow-list, pages that are not local, profile folders outside the check's own
    for (const bad of ['-renderer-cmd-prefix=/bin/sh', '--renderer-cmd-prefix=/bin/sh', `--load-extension=${root}`, '--remote-debugging-pipe', `file://${home}/personal.txt`, `file://${stateSentinel}`, 'https://example.com/', ...(ip ? [`http://${ip}:${port}/`] : [])]) {
      const r = await check(`"$CHROME" --headless=new --dump-dom '${bad}'`);
      assert.equal(r.code, 2, bad); assert.match(r.e, /does not allow/, bad);
    }
    for (const dir of [path.join(home, 'prof'), '/tmp/x-profile', 'relative-profile', path.join(root, '.git', 'prof'), path.join(process.env.MODJOLT_STATE_HOME, 'prof')]) {
      const r = await check(`"$CHROME" --headless=new --dump-dom --user-data-dir=${dir} about:blank`);
      assert.equal(r.code, 2, dir); assert.match(r.e, /browser profile must be/, dir);
    }
    // a page served by the check cannot reach this machine's other address (no network but the loopback)
    if (ip) {
      fs.writeFileSync(path.join(root, 'net.html'), `<body><script>var t;try{var x=new XMLHttpRequest();x.open('GET','http://${ip}:${port}/',false);x.send();t=x.responseText}catch(e){t='BLOCKED '+e.name}document.body.textContent=t</script></body>`);
      fs.writeFileSync(path.join(root, 'serve.js'), "const s=require('http').createServer((q,r)=>r.end(require('fs').readFileSync('net.html'))).listen(0,'127.0.0.1',()=>{const c=require('child_process').spawn(process.env.CHROME,['--headless=new','--disable-gpu','--dump-dom','http://127.0.0.1:'+s.address().port+'/'],{stdio:['ignore','inherit','ignore']});c.on('exit',()=>s.close())})\n");
      const r = await check('node serve.js');
      assert.match(r.o, /BLOCKED/, r.o + r.e);
      assert.doesNotMatch(r.o, /CANARY-NET/);
      assert.equal(hits, 0, 'nothing reached the listener');
    }
    // a browser that never ends on its own is stopped after its lifetime
    const forever = await check('"$CHROME" --headless=new --disable-gpu --remote-debugging-port=0 about:blank; echo rc=$?', { MODJOLT_BROWSER_MAX_S: '4' });
    assert.match(forever.e, /stopped after 4 s/);
    // the detector itself: a Chromium started bare with --no-sandbox (by this test, outside ModJolt) is seen as unsandboxed
    const bare = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', `--user-data-dir=${path.join(TMP, 'bare-prof')}`, 'data:text/html,x'], { stdio: 'ignore', detached: true });
    let st = { renderers: [] };
    for (let i = 0; i < 40 && !st.renderers.length; i++) { await new Promise((r) => setTimeout(r, 500)); st = chromiumSandboxState(process.pid, chrome); }
    process.kill(-bare.pid, 'SIGKILL');
    assert.ok(st.renderers.length && st.renderers.every((r) => !r.ok), `an unsandboxed renderer is recognised: ${JSON.stringify(st)}`);
  } finally {
    srv.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});
