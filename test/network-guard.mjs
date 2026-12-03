// The scanner only reads. A real scan (desktop, phone, 320px, Lighthouse) of a page that tries to send data every way must reach the server with GET, HEAD and OPTIONS only, open no
// WebSocket, never click "Buy now", never judge an action whose request was refused, and still allow a cross-origin read that needs a preflight. A control run with the page-load guard off
// shows the same fixture does send data otherwise, so the checks are not vacuous. Needs Chrome. Run: node --experimental-strip-types test/network-guard.mjs  (about 3 minutes)
const SHOP = 4451, OTHER = 4452, RTC = 4453, UDP = 4454; process.env.ALLOW_PRIVATE_HOSTS = `127.0.0.1:${SHOP},127.0.0.1:${OTHER},127.0.0.1:${RTC}`;
process.on('uncaughtException', (e) => { if (e?.syscall === 'setTypeOfService') return; console.error(e); process.exit(1); });
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { createClickTrap, createOtherOrigin } = await import('../fixture/apps/click-trap.mjs');
const { scanUrl } = await import('../scanner/scanner.ts');
const { verifyProbes } = await import('../scanner/avara-verify.ts');
const shop = createClickTrap({ other: `http://127.0.0.1:${OTHER}` }); const other = createOtherOrigin();
await new Promise((r) => shop.listen(SHOP, '127.0.0.1', r)); await new Promise((r) => other.listen(OTHER, '127.0.0.1', r));
const URL0 = `http://127.0.0.1:${SHOP}`;
const writes = () => shop.seen.filter((x) => !['GET', 'HEAD', 'OPTIONS'].includes(x.method));
const got = (p) => shop.seen.some((x) => x.path === p);
const reset = () => { shop.queries.length = 0; shop.seen.length = 0; shop.upgrades.length = 0; other.seen.length = 0; };
const list = (a) => [...new Set(a.map((x) => `${x.method} ${x.path}`))].join(', ');
const actionOf = (out, name) => out.viewports.find((v) => v.name === name)?.avara;

// ---- control: the page really does send data when nothing stops it at load ----
reset(); const control = await scanUrl(`${URL0}/`, 'wcag22aa', undefined, { guardLoad: false, perf: true });
check('control (load not guarded): the fixture does send data and open a socket, through the page passes and Lighthouse', writes().length >= 5 && shop.upgrades.length >= 1, `${list(writes())}; upgrades ${shop.upgrades.length}`);
check('control: workers send too: a dedicated, a blob and a shared worker each reach the server when nothing stops them', ['/load-worker', '/load-blob-worker', '/load-shared-worker'].every(got) && ['/socket-worker', '/socket-blob-worker', '/socket-shared-worker'].every((u) => shop.upgrades.includes(u)), shop.upgrades.join(' '));
check('control: even then, Avara never clicked "Buy now"', !got('/clicked-buy') && !got('/checkout/session'), list(shop.seen.filter((x) => /buy|checkout/.test(x.path))));

// ---- the real scan ----
reset(); const out = await scanUrl(`${URL0}/`, 'wcag22aa', undefined, { perf: true });
check('a real scan, Lighthouse included, reaches the server with only GET, HEAD and OPTIONS', writes().length === 0 && out.analyzers.performance.status === 'ok', `writes: ${list(writes()) || 'none'}; lighthouse ${out.analyzers.performance.status} ${out.analyzers.performance.message ?? ''}`);
check('dedicated and blob workers still run, so pages that use them are read as before; the site never sees the guard’s tag', got('/worker-ran') && got('/worker.js') && !shop.seen.some((x) => x.path.includes('__avara')) && shop.queries.every((q) => !q.includes('__avara')), shop.queries.filter(Boolean).join(' '));
check('no WebSocket reaches the server, from the page or from any kind of worker', shop.upgrades.length === 0 && out.guard.websockets >= 1, `upgrades ${shop.upgrades.join(' ') || 0}, refused ${out.guard.websockets}`);
check('what was refused is counted and said in the report, with no address or body', out.guard.requests >= 5 && out.limitations.some((l) => /Avara only reads/.test(l)) && !JSON.stringify(out.guard).includes('load-'), JSON.stringify(out.guard));
check('"Buy now" is the main action and is never clicked, on any screen', !got('/clicked-buy') && !got('/checkout/session'));
const wfs = ['desktop', 'mobile'].map((n) => actionOf(out, n)?.workflow);
check('the report says why it was not clicked', wfs.some((w) => w?.outcome === 'not_activated' && /did not click it/.test(w.reason)) && wfs.every((w) => !w || w.outcome === 'not_activated'), JSON.stringify(wfs.map((w) => w && [w.outcome, w.reason])));

// ---- a harmless label whose click sends data ----
reset(); const trial = await scanUrl(`${URL0}/trial`, 'wcag22aa', undefined, { perf: false });
const tw = ['desktop', 'mobile'].map((n) => actionOf(trial, n)?.workflow).filter(Boolean);
check('a button that is clicked and then tries to send data: the click happened, nothing was sent', got('/clicked-trial') && writes().length === 0, list(shop.seen.filter((x) => /trial/.test(x.path))));
check('and it is not judged broken: "not checked", never "no response"', tw.length > 0 && tw.every((w) => w.outcome === 'not_activated' && /tried to send data/.test(w.reason)), JSON.stringify(tw.map((w) => [w.outcome, w.reason])));

// ---- a page that reads by POST ----
reset(); const pr = await scanUrl(`${URL0}/post-read`, 'wcag22aa', undefined, { perf: false });
check('a page that loads its content by POST is reported as possibly incomplete, and the POST never arrives', writes().length === 0 && pr.limitations.some((l) => /may be missing from this report/.test(l)) && pr.guard.byMethod.POST >= 1, JSON.stringify(pr.guard));

// ---- a cross-origin read with a custom header ----
reset(); await scanUrl(`${URL0}/preflight`, 'wcag22aa', undefined, { perf: true });
const rendered = shop.seen.filter((x) => x.path === '/rendered').length; const failed = other.seen.length === 0;
check('a cross-origin read that needs a preflight still works under the guard', !failed && rendered >= 1 && other.seen.some((x) => x.method === 'GET' && x.header === 'yes') && other.seen.every((x) => ['GET', 'OPTIONS'].includes(x.method)), `other origin saw: ${[...new Set(other.seen.map((x) => x.method))].join(', ')}`);

// ---- rescan verification opens and uses the page too ----
reset(); const cand = out.viewports.find((v) => v.name === 'mobile').avara.candidates[0].candidate;
const v = await verifyProbes(`${URL0}/`, [{ kind: 'workflow', viewport: 'mobile', width: 390, widths: [390], text: cand.text, selector: cand.selector }], { perf: null, pageWidths: {} });
check('rescan verification sends nothing, never clicks "Buy now", and does not claim it was fixed', writes().length === 0 && !got('/clicked-buy') && v[0].outcome === 'could_not_verify', JSON.stringify(v[0]).slice(0, 220));

// ---- WebRTC goes around the egress proxy: no browser Avara drives may use it, and journey finding only reads too ----
const dgram = await import('node:dgram'); const http = await import('node:http'); const { runFlow } = await import('../packages/flow-engine/index.ts'); const { discover } = await import('../packages/flow-engine/discover.ts'); const { parseFlow } = await import('../packages/contracts/index.ts');
let packets = 0; const udp = dgram.createSocket('udp4'); udp.on('message', () => packets++); await new Promise((r) => udp.bind(UDP, '127.0.0.1', r));
let posts = 0; const rtc = http.createServer((q, res) => { if (!['GET', 'HEAD', 'OPTIONS'].includes(q.method)) posts++; res.writeHead(200, { 'content-type': 'text/html' });
  res.end(`<!doctype html><html lang="en"><head><title>Chat</title></head><body><main><h1>Chat</h1><a href="/pricing">Pricing</a><p id="has"></p></main><script>
fetch('/on-load', { method: 'POST', body: 'a' }).catch(() => {}); document.getElementById('has').textContent = 'rtc:' + typeof window.RTCPeerConnection;
try { const p = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${UDP}' }] }); p.createDataChannel('x'); p.createOffer().then((o) => p.setLocalDescription(o)); } catch (e) {}</script></body></html>`); });
await new Promise((r) => rtc.listen(RTC, '127.0.0.1', r)); const CHAT = `http://127.0.0.1:${RTC}/`;
const { chromium: bare } = await import('playwright'); { const b = await bare.launch({ channel: 'chrome' }); const pg = await b.newPage(); await pg.goto(CHAT); await pg.waitForTimeout(2000); await b.close(); }
check('control: an unguarded browser does send WebRTC packets and a POST from this page', packets > 0 && posts > 0, `udp ${packets}, posts ${posts}`);
const tryIt = async (name, run) => { packets = 0; posts = 0; await run(); await new Promise((r) => setTimeout(r, 800)); check(`${name}: no WebRTC packet and no write leaves the browser`, packets === 0 && posts === 0, `udp ${packets}, posts ${posts}`); };
await tryIt('a scan, Lighthouse included', () => scanUrl(CHAT, 'wcag22aa', undefined, { perf: true }));
await tryIt('a saved journey replay', () => runFlow(parseFlow({ id: 'rtc', name: 'rtc', startUrl: CHAT, steps: [{ id: 'w', action: 'wait_for', selector: '#has' }] }).flow, { assertWaitMs: 1500 }));
await tryIt('finding journeys', () => discover(CHAT));
// Rescan verification uses two further browsers (the page, and the page with a patch applied). The page here has a button so each has something to measure.
const { verifyProbes: verifyRtc, remeasureWithCss } = await import('../scanner/avara-verify.ts');
await tryIt('rescan verification of a fix', () => verifyRtc(CHAT, [{ kind: 'workflow', viewport: 'mobile', width: 390, widths: [390], text: 'Pricing', selector: 'a[href="/pricing"]' }], { perf: null, pageWidths: {} }));
await tryIt('trying a style patch before it is applied', () => remeasureWithCss(CHAT, 'a { color: #000 }', 'Pricing', null, [390]));
// The sixth browser an automatic scan opens reads the page's own scripts and source maps for the library checks (SEC-015, SEC-016, SEC-020). It is guarded and has WebRTC off like the rest.
const { observeSite } = await import('../scanner/observe.ts');
await tryIt('reading the page for the security library checks', () => observeSite(CHAT, { maxPages: 1, routes: false }));
// A browser that closes straight after a page loads must not let that page's last request out (found by the Step 1 probe: a beacon fired at load reached the server while the browser shut down).
let late = 0; const lateSeen = []; const lateServer = http.createServer((q, res) => { if (!['GET', 'HEAD', 'OPTIONS'].includes(q.method)) { late++; lateSeen.push(`${q.method} ${q.url}`); res.writeHead(204); return res.end(); } res.writeHead(200, { 'content-type': 'text/html' });
  res.end(`<!doctype html><html lang="en"><title>t</title><body><main><h1>Closing</h1><a href="/next">Pricing</a></main><script>navigator.sendBeacon('/b' + location.pathname.replace(/\\W/g, ''), 'z'); fetch('/f', { method: 'POST', body: 'x', keepalive: true }).catch(() => {});</script></body></html>`); });
await new Promise((r) => lateServer.listen(4455, '127.0.0.1', r)); process.env.ALLOW_PRIVATE_HOSTS += ',127.0.0.1:4455';
for (let i = 0; i < 6; i++) { await observeSite('http://127.0.0.1:4455/', { maxPages: 1, routes: false }); await discover('http://127.0.0.1:4455/'); await runFlow(parseFlow({ id: 'late', name: 'late', startUrl: 'http://127.0.0.1:4455/', steps: [{ id: 'w', action: 'wait_for', selector: 'h1' }] }).flow); await new Promise((r) => setTimeout(r, 250)); }
check('eighteen runs that close right after a page loads (the library read, journey finding and replay) send nothing', late === 0, `${late} reached the server: ${[...new Set(lateSeen)].join(', ')}`);
lateServer.close();
rtc.close(); udp.close();

shop.close(); other.close();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
