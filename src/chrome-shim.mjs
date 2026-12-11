// What "$CHROME" is inside an isolated check: it asks ModJolt to start the real browser (see
// browser.mjs), relays its output and exit code, and stops it when the check stops this process.
import net from 'node:net';

const sock = process.env.MODJOLT_BROWSER_SOCKET;
if (!sock) { process.stderr.write('modjolt: no browser is available to isolated checks here\n'); process.exit(2); }
const c = net.connect(sock);
c.on('error', (e) => { process.stderr.write(`modjolt: the browser could not be started (${e.code})\n`); process.exit(2); });
c.on('connect', () => c.write(`${JSON.stringify({ args: process.argv.slice(2) })}\n`));
let buf = '';
c.on('data', (d) => {
  buf += d;
  let nl;
  while ((nl = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, nl);
    buf = buf.slice(nl + 1);
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    if (m.o) process.stdout.write(Buffer.from(m.o, 'base64'));
    if (m.e) process.stderr.write(Buffer.from(m.e, 'base64'));
    if (m.exit !== undefined) process.exit(m.exit);
  }
});
c.on('close', () => process.exit(1));
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => { c.destroy(); process.exit(143); });
