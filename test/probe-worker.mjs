// Standing probe for the browser worker. Rerun it after ANY change to a guarded browser (guard, launch args, close, replay, discovery).
// It starts a copy of the real worker and sends it a page that tries to write on load (fetch POST, sendBeacon, WebRTC) and a button that writes on click.
// Passes only if the page's server saw no write at all, the UDP listener got no packet, the click run ended "blocked" with "Request refused",
// the read-only run passed, and journey discovery answered 200. Limit: WebRTC is shown by code path plus this check, not a per-replay packet capture.
// Run: node --experimental-strip-types test/probe-worker.mjs
import crypto from 'node:crypto'; import http from 'node:http'; import dgram from 'node:dgram'; import { spawn } from 'node:child_process';
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const PAGE = 4472, UDP = 4473, WORKER = 4474, TOKEN = crypto.randomUUID();
const seen = []; let packets = 0;
const udp = dgram.createSocket('udp4'); udp.on('message', () => packets++); await new Promise((r) => udp.bind(UDP, '127.0.0.1', r));
const site = http.createServer((q, res) => { seen.push(`${q.method} ${q.url}`); res.writeHead(200, { 'content-type': 'text/html' });
  res.end(`<!doctype html><html lang="en"><head><title>Probe</title></head><body><main><h1>Probe</h1><button id="go">Refresh preview</button><a href="/more">More</a></main><script>
fetch('/beacon', { method: 'POST', body: 'a' }).catch(() => {}); navigator.sendBeacon('/beacon2', 'b');
try { const p = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${UDP}' }] }); p.createDataChannel('x'); p.createOffer().then((o) => p.setLocalDescription(o)); } catch {}
document.getElementById('go').onclick = () => fetch('/clicked', { method: 'POST', body: 'c' }).catch(() => {});</script></body></html>`); });
await new Promise((r) => site.listen(PAGE, '127.0.0.1', r));
const worker = spawn('node', ['--experimental-strip-types', 'services/browser-worker/server.ts'], { env: { ...process.env, PORT: String(WORKER), WORKER_TOKEN: TOKEN, ALLOW_PRIVATE_HOSTS: `127.0.0.1:${PAGE}` }, stdio: 'ignore' });
for (let i = 0; i < 50; i++) { try { if ((await fetch(`http://127.0.0.1:${WORKER}/health`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
const post = (p, body) => fetch(`http://127.0.0.1:${WORKER}${p}`, { method: 'POST', headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));
const url = `http://127.0.0.1:${PAGE}/`; const writes = () => seen.filter((s) => !/^(GET|HEAD|OPTIONS) /.test(s));
const ro = await post('/run', { id: 'ro', name: 'read only', startUrl: url, steps: [{ id: 's1', action: 'reload' }] });
check('a read-only run passes', ro.json?.status === 'passed', ro.json?.status);
const ck = await post('/run', { id: 'ck', name: 'click', startUrl: url, steps: [{ id: 'go', action: 'click', selector: '#go' }] });
const step = ck.json?.steps?.find((s) => s.stepId === 'go');
check('a click that tries to write ends "blocked" and says "Request refused"', ck.json?.status === 'blocked' && /^Request refused: /.test(step?.error ?? ''), `${ck.json?.status} ${step?.error ?? ''}`);
const dc = await post('/discover', { startUrl: url }); check('journey discovery answers 200', dc.status === 200, String(dc.status));
await new Promise((r) => setTimeout(r, 500));
check('the page server saw no write: not on load, not on close, not on click', writes().length === 0, writes().join(', '));
check('no WebRTC packet reached the UDP listener', packets === 0, `${packets} packets`);
check('the page was really loaded (the probe is not vacuous)', seen.filter((s) => s === 'GET /').length >= 3, `${seen.length} requests`);
worker.kill(); site.close(); udp.close(); const failed = results.filter((x) => !x).length; console.log(`\n${results.length - failed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
