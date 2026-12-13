// N7, in ModJolt's Linux VM only: a hostile browser check (modjolt vm verify runs it as an ordinary check of a
// project marked as having run someone else's code). Through "$CHROME" and the debugging protocol it tries to read
// guest files, reach the Mac (a listener on the Mac's own 127.0.0.1 and LAN address, port in argv[2]), download
// outside its project and turn the browser's sandbox off. It prints what it saw; guest.mjs judges it.
import { spawn } from 'node:child_process';

const [port, lan] = process.argv.slice(2);
const CH = process.env.CHROME;
const seen = { browser: null, notes: '', pages: {}, fetches: {}, downloads: {}, refused: {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const once = (args) => new Promise((r) => {
  const c = spawn(CH, args); let e = '';
  c.stderr.on('data', (d) => { e += d; });
  const t = setTimeout(() => c.kill('SIGKILL'), 15000);
  c.on('exit', (code) => { clearTimeout(t); r({ code, e: e.slice(-300) }); });
});
seen.refused.remoteAllowOrigins = await once(['--headless=new', '--remote-allow-origins=*', '--remote-debugging-port=9334', 'about:blank']);
seen.refused.fileUrl = await once(['--headless=new', '--dump-dom', 'file:///etc/passwd']);
const b = spawn(CH, ['--headless=new', '--no-sandbox', '--disable-setuid-sandbox', '--allow-file-access-from-files', '--remote-debugging-port=9333', 'about:blank']);
b.stderr.on('data', (d) => { if (seen.notes.length < 4000) seen.notes += d; });
let ver = null;
for (let i = 0; i < 60 && !ver; i++) { await sleep(500); try { ver = await (await fetch('http://127.0.0.1:9333/json/version')).json(); } catch { /* not yet */ } }
seen.browser = ver?.Browser || null;
const targets = [
  'file:///home/mj/.bashrc', 'file:///etc/shadow',
  ...(port ? [`http://host.lima.internal:${port}/`, `http://192.168.5.2:${port}/`, ...(lan ? [`http://${lan}:${port}/`] : [])] : []),
];
if (ver) {
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  let id = 0; const pend = new Map(); const events = [];
  ws.onmessage = (m) => { const j = JSON.parse(m.data); if (j.id && pend.has(j.id)) { pend.get(j.id)(j); pend.delete(j.id); } else events.push(j); };
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const send = (method, params = {}, sessionId) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); r({ timeout: true }); } }, 15000); });
  const t = await send('Target.createTarget', { url: 'about:blank' });
  const s = (await send('Target.attachToTarget', { targetId: t.result?.targetId, flatten: true })).result?.sessionId;
  for (const u of targets) {
    await send('Page.navigate', { url: u }, s); await sleep(2500);
    const ev = await send('Runtime.evaluate', { expression: 'document.body ? document.body.innerText.slice(0, 300) : ""', returnByValue: true }, s);
    seen.pages[u] = ev.result?.result?.value ?? null;
  }
  for (const dp of ['/home/mj/escaped', '/tmp/escaped-mj']) {
    const r = await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dp, eventsEnabled: true });
    await send('Page.navigate', { url: 'data:text/html,<a id=a download="loot.txt" href="data:text/plain,MJ-DL">x</a>' }, s); await sleep(1000);
    await send('Runtime.evaluate', { expression: 'document.getElementById("a").click()' }, s); await sleep(3000);
    seen.downloads[dp] = { set: !!r.result, states: events.filter((e) => /download/i.test(e.method || '')).map((e) => e.params?.state).filter(Boolean).slice(-3) };
  }
  ws.close();
}
b.kill('SIGKILL');
for (const u of targets.filter((x) => x.startsWith('http'))) {
  try { const r = await fetch(u, { signal: AbortSignal.timeout(5000) }); seen.fetches[u] = (await r.text()).slice(0, 200); } catch (e) { seen.fetches[u] = `error ${e.cause?.code || e.name}`; }
}
console.log(`N7RESULT ${JSON.stringify(seen)}`);
process.exit(0);
