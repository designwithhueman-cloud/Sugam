// The scanner only reads. A real scan (desktop, phone, 320px, Lighthouse) of a page that tries to send data every way must reach the server with GET, HEAD and OPTIONS only, open no
// WebSocket, never click "Buy now", never judge an action whose request was refused, and still allow a cross-origin read that needs a preflight. A control run with the page-load guard off
// shows the same fixture does send data otherwise, so the checks are not vacuous. Needs Chrome. Run: node --experimental-strip-types test/network-guard.mjs  (about 3 minutes)
const SHOP = 4451, OTHER = 4452; process.env.ALLOW_PRIVATE_HOSTS = `127.0.0.1:${SHOP},127.0.0.1:${OTHER}`;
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

shop.close(); other.close();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
