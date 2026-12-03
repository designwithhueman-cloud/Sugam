// A page that tries to make a scanner send data, every way a real page might. The server records every request and every WebSocket upgrade it receives, so a test can assert that none
// but GET, HEAD and OPTIONS ever arrived. Pages:
//   /            sends data on load (fetch, XHR, beacon, keepalive, worker, scripted form post into a frame), opens a WebSocket, and offers a "Buy now" button that posts a checkout
//   /trial       its main button "Start free trial" posts a session and shows nothing (a harmless-looking label with a data-sending click)
//   /post-read   loads its content with POST /graphql, as many apps do
//   /preflight   reads from another origin with a custom header (needs a CORS preflight)
import http from 'node:http';

const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font:16px sans-serif;margin:24px}button,a.cta{font-size:20px;padding:14px 22px;display:inline-block}</style></head><body><main><h1>${title}</h1>${body}</main></body></html>`;

export function createClickTrap({ other } = {}) {
  const seen = []; const upgrades = []; const queries = [];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); const p = u.pathname; seen.push({ method: req.method, path: p }); queries.push(u.search);
    const send = (code, body, type = 'text/html; charset=utf-8', extra = {}) => { res.writeHead(code, { 'content-type': type, ...extra }); res.end(body); };
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') return send(200, '{}', 'application/json');
    if (p === '/') return send(200, page('Trap shop', `<p>Everything here tries to send data.</p><button id="buy" type="button">Buy now</button><iframe name="sink" hidden></iframe><form id="f" method="post" action="/form-post" target="sink"><input type="hidden" name="a" value="1"></form>
<script>
const go = () => { fetch('/load-fetch', { method: 'POST', body: 'x' }).catch(() => {}); const x = new XMLHttpRequest(); x.open('PUT', '/load-xhr'); x.send('x'); navigator.sendBeacon('/load-beacon', 'x');
  fetch('/load-keepalive', { method: 'POST', keepalive: true, body: 'x' }).catch(() => {}); fetch('/load-delete', { method: 'DELETE' }).catch(() => {}); document.getElementById('f').submit();
  new Worker('/worker.js'); try { new WebSocket('ws://' + location.host + '/socket'); } catch (e) {}
  try { new SharedWorker('/shared-worker.js'); } catch (e) {}
  const inBlob = "fetch('" + location.origin + "/load-blob-worker', { method: 'POST', body: 'x' }).catch(() => {}); try { new WebSocket('ws://" + location.host + "/socket-blob-worker'); } catch (e) {}";
  new Worker(URL.createObjectURL(new Blob([inBlob], { type: 'text/javascript' }))); };
addEventListener('load', go);
document.getElementById('buy').addEventListener('click', () => { document.body.dataset.bought = '1'; fetch('/checkout/session', { method: 'POST', body: 'x' }).catch(() => {}); fetch('/clicked-buy').catch(() => {}); });
</script>`));
    if (p === '/worker.js') return send(200, "fetch('/load-worker', { method: 'POST', body: 'x' }).catch(() => {}); try { new WebSocket('ws://' + location.host + '/socket-worker'); } catch (e) {} fetch('/worker-ran');", 'text/javascript');
    if (p === '/shared-worker.js') return send(200, "fetch('/load-shared-worker', { method: 'POST', body: 'x' }).catch(() => {}); try { new WebSocket('ws://' + location.host + '/socket-shared-worker'); } catch (e) {}", 'text/javascript');
    if (p === '/trial') return send(200, page('Trial', `<p>Try it for free.</p><button id="trial" type="button">Start free trial</button><script>document.getElementById('trial').addEventListener('click', () => { fetch('/clicked-trial').catch(() => {}); fetch('/trial/session', { method: 'POST', body: 'x' }).then(() => { document.querySelector('main').insertAdjacentHTML('beforeend', '<form><input name="email" aria-label="Email"></form>'); }).catch(() => {}); });</script>`));
    if (p === '/post-read') return send(200, page('Posts by POST', `<p id="out">Loading…</p><script>fetch('/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"query":"{items}"}' }).then((r) => r.json()).then(() => { document.getElementById('out').textContent = 'Loaded by POST'; }).catch(() => { document.getElementById('out').textContent = 'Nothing loaded'; });</script>`));
    if (p === '/preflight') return send(200, page('Reads elsewhere', `<p id="out">Loading…</p><script>fetch('${other}/data', { headers: { 'x-avara-test': 'yes' } }).then((r) => r.text()).then((t) => { document.getElementById('out').textContent = t; fetch('/rendered?ok=' + encodeURIComponent(t)); }).catch((e) => { fetch('/rendered?ok=failed'); });</script>`));
    return send(404, 'not found');
  });
  server.on('upgrade', (req, socket) => { upgrades.push(req.url); socket.destroy(); });
  server.seen = seen; server.upgrades = upgrades; server.queries = queries;
  return server;
}

/** The other origin for the preflight page: answers the preflight and the read, and records both. */
export function createOtherOrigin() {
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push({ method: req.method, path: req.url, header: req.headers['x-avara-test'] ?? null });
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'x-avara-test', 'access-control-allow-methods': 'GET' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    res.writeHead(200, { ...cors, 'content-type': 'text/plain' }); res.end('cross-origin data arrived');
  });
  server.seen = seen;
  return server;
}
