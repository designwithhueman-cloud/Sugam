// The automatic passive security check, through the real app: it starts by itself when a link is pasted, on every plan, anonymous included, and reads with GET only.
// Needs an app server on a copy of the seeded database, started by the runner (npm run test:all -- --only auto-security) with ALLOW_PRIVATE_HOSTS=127.0.0.1:4336,127.0.0.1:4337,localhost:4336.
// Run by hand: node test/auto-security.mjs http://127.0.0.1:3390
import { chromium } from 'playwright'; import fs from 'node:fs'; import http from 'node:http';
const LEAKY = 4336, DOWN = 4337; process.env.ALLOW_PRIVATE_HOSTS = `127.0.0.1:${LEAKY},127.0.0.1:${DOWN},localhost:${LEAKY}`;
const { createLeakyApp, STRIPE, SERVICE, OPEN_ROW } = await import('../fixture/apps/leaky-app.mjs');
const base = process.argv[2] || 'http://127.0.0.1:3390'; const FIX = `http://127.0.0.1:${LEAKY}/`;
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// the leaky fixture, with every request it receives written down
const fx = createLeakyApp({ leaky: true }); const seen = [];
const front = http.createServer((q, r) => { seen.push({ method: q.method, path: q.url }); fx.emit('request', q, r); }); await new Promise((r) => front.listen(LEAKY, '127.0.0.1', r));
const down = http.createServer((q, r) => { r.writeHead(500); r.end('down'); }); await new Promise((r) => down.listen(DOWN, '127.0.0.1', r));
const b = await chromium.launch({ channel: 'chrome' });
async function signIn(file) { const t = fs.readFileSync(file, 'utf8'); const ctx = await b.newContext(); const p = await ctx.newPage(); await p.goto(base + '/login'); await p.fill('input[type=email]', t.match(/Email: (\S+)/)[1]); await p.fill('input[type=password]', t.match(/Password: (\S+)/)[1]); await p.locator('input[type=password]').evaluate((e) => e.form.requestSubmit()); await p.waitForURL('**/app**', { timeout: 30000 }); return { ctx, page: p, rq: ctx.request }; }
const call = async (rq, method, path, data) => { const r = await rq.fetch(base + path, { method, headers: { origin: base, 'content-type': 'application/json' }, ...(data !== undefined ? { data } : {}) }); const text = await r.text(); let body = null; try { body = JSON.parse(text); } catch { /* not json */ } return { status: r.status(), body, text }; };
const start = async (rq, url, extra = {}) => { const r = await call(rq, 'POST', '/api/scans', { url, ...extra }); if (r.status !== 202) throw new Error(`scan ${r.status} ${r.text.slice(0, 200)}`); return r.body.id; };
// wait for the scan to finish AND the security check to settle (a done check shows SEC-001 to SEC-010 once the scan has produced its review)
const settle = async (rq, id, ms = 150000) => { const t0 = Date.now(); let last = null, lastScan = null; while (Date.now() - t0 < ms) { const s = await call(rq, 'GET', `/api/scans/${id}`); const g = await call(rq, 'GET', `/api/scans/${id}/security`); last = g.body?.security ?? null; lastScan = { status: s.body?.status, progress: s.body?.progress?.step };
    if (['completed', 'failed'].includes(s.body?.status) && last && last.status !== 'checking' && (s.body.status === 'failed' || last.checks.some((c) => /^SEC-0(0[1-9]|10)$/.test(c.id)))) return { scan: s.body.status, view: last, text: g.text }; await sleep(2000); } console.log('  (settle timed out)', id, 'scan', JSON.stringify(lastScan), 'checks', (last?.checks ?? []).map((c) => c.id).join()); return { scan: 'timeout', view: last, text: '' }; };
const get = (v, id) => v?.checks.find((c) => c.id === id);
const writes = () => seen.filter((x) => !['GET', 'HEAD', 'OPTIONS'].includes(x.method));
const banned = (from = 0) => ['/.env', '/.git', '.map'].filter((p) => seen.slice(from).some((x) => x.path.includes(p)));
const WORDS = /\b(secure|safe|compliant|protected)\b/i;

const anonCtx = await b.newContext(); const anon = anonCtx.request;
const free = await signIn('.data/test-free.txt'), agency = await signIn('.data/test-account.txt');

// ---- 1. paste a link as an anonymous visitor: nothing else to click ----
const idA = await start(anon, FIX); const A = await settle(anon, idA);
check('anonymous: the security check finished by itself, beside the scan, with no extra request from the person', A.scan === 'completed' && A.view?.status === 'done', `${A.scan} ${A.view?.status}`);
check('anonymous: the verdict is one of the three allowed labels, and here it is "Exposure found"', A.view?.verdict?.label === 'Exposure found');
{ const s11 = get(A.view, 'SEC-011');
  check('anonymous: SEC-011 is found and lists only a type and a count', s11?.state === 'exposure' && s11.evidence.length >= 1 && s11.evidence.every((e) => /^\d+ × [^:]+$/.test(e) && !/ \(in /.test(e)), JSON.stringify(s11?.evidence));
  check('anonymous: no key, no masked preview and no "(in <file>)" location anywhere in the response', ![STRIPE, SERVICE, 'sk_live_', 'eyJ'].some((s) => A.text.includes(s)) && !/\(in /.test(A.text), [STRIPE, SERVICE, 'sk_live_', 'eyJ'].filter((x) => A.text.includes(x)).join() + (/\(in /.test(A.text) ? ' (in' : ''));
  check('anonymous: the SEC-011 finding itself names no file', !JSON.stringify(s11).includes('/assets/') && !JSON.stringify(s11).includes('.js')); }
check('anonymous: SEC-012 to SEC-014 are "Not checked" with the reason, never a pass', ['SEC-012', 'SEC-013', 'SEC-014'].every((id) => get(A.view, id)?.state === 'not_checked' && /Creator and Agency/.test(get(A.view, id).plain)));
check('anonymous: the report says what was not checked, every time', A.view?.notChecked?.some((x) => /Database and storage exposure \(requires ownership verification\)/.test(x)) && /not a security audit/.test(A.view?.footer ?? ''));
check('anonymous: SEC-001 to SEC-010 are listed beside SEC-011', ['SEC-001', 'SEC-005', 'SEC-010'].every((id) => !!get(A.view, id)));
check('anonymous: the words secure, safe, compliant and protected are not used for the verdict or for SEC-011 to SEC-014', !WORDS.test(JSON.stringify([A.view?.verdict, ...['SEC-011', 'SEC-012', 'SEC-013', 'SEC-014'].map((id) => get(A.view, id))])));
check('the check read with GET only: not one write reached the site, from the scan or from the security check', writes().length === 0, JSON.stringify(writes()));
check('the passive check never asked for /.env, /.git or a source map', banned().length === 0, banned().join());
check('the check made a bounded number of requests to the site (the scan, then the page and its scripts)', seen.length > 0 && seen.length < 120, String(seen.length));
{ const pg = await anonCtx.newPage(); await pg.goto(`${base}/scans/${idA}`); await pg.getByTestId('security-panel').waitFor({ timeout: 30000 }); const html = await pg.content();
  check('anonymous: the report page shows the Security panel with the verdict, and no key in the page', (await pg.getByTestId('security-verdict').innerText()) === 'Exposure found' && ![STRIPE, SERVICE].some((s) => html.includes(s)) && (await pg.getByTestId('security-not-checked').count()) === 1); }

// ---- 2. someone else cannot read it; a scan that does not exist has no check ----
check('another browser cannot read an anonymous scan’s security result (404)', (await call(await b.newContext().then((c) => c.request), 'GET', `/api/scans/${idA}/security`)).status === 404);
check('a made-up scan id has no result (404)', (await call(anon, 'GET', '/api/scans/00000000-0000-0000-0000-000000000000/security')).status === 404);

// ---- 3. Free and Creator/Agency without proof see the same as anonymous ----
const idF = await start(free.rq, FIX); const F = await settle(free.rq, idF);
const slug = new URL(agency.page.url()).pathname.split('/')[2];
await agency.page.goto(`${base}/app/${slug}/projects`); await agency.page.fill('#p-name', 'Auto security fixture ' + Date.now()); await agency.page.fill('#p-live', FIX);
const cname = agency.page.locator('#p-cname'); if (await cname.count() && await cname.isVisible()) await cname.fill('Fixture client');
await agency.page.getByRole('button', { name: 'Add project' }).click(); await agency.page.waitForURL(/\/projects\/[0-9a-f-]{36}/, { timeout: 30000 });
const P = agency.page.url().match(/projects\/([0-9a-f-]{36})/)[1]; const API = `/api/projects/${P}/launch-check`;
const idP = await start(agency.rq, FIX, { projectId: P }); const AG = await settle(agency.rq, idP);
const key = (v) => JSON.stringify({ verdict: v?.verdict?.label, s11: ((x) => x && { state: x.state, plain: x.plain, ev: x.evidence })(get(v, 'SEC-011')), rest: ['SEC-012', 'SEC-013', 'SEC-014'].map((id) => get(v, id)?.state) });
check('Free: the check ran by itself and the result is the same as anonymous', F.view?.status === 'done' && key(F.view) === key(A.view), F.scan);
check('Agency before proof: the same result as anonymous and Free: a type and a count only', AG.view?.status === 'done' && key(AG.view) === key(A.view) && AG.view.detail === false, AG.scan);
check('the reason differs by what the person can do: Free and anonymous are told it needs a plan; a paid site that is not proved yet is told to confirm ownership', /Creator and Agency/.test(get(F.view, 'SEC-012')?.plain ?? '') && !/Creator and Agency/.test(get(AG.view, 'SEC-012')?.plain ?? '') && /confirm you own/i.test(get(AG.view, 'SEC-012')?.plain ?? ''), get(AG.view, 'SEC-012')?.plain?.slice(0, 80));
check('Free and Agency responses carry no key, preview or location either', ![F.text, AG.text].some((t) => [STRIPE, SERVICE].some((s) => t.includes(s)) || /\(in /.test(t)));

// ---- D1: the report lists SEC-001 to SEC-010 and SEC-011 once each, for a truly anonymous scan and for a Free account, from this page's real signals ----
{ const ids = (v) => v.checks.map((c) => c.id); const ten = Array.from({ length: 10 }, (_, i) => `SEC-0${String(i + 1).padStart(2, '0')}`);
  for (const [who, v] of [['anonymous (no account)', A.view], ['Free account', F.view]]) {
    check(`${who}: SEC-001 to SEC-010 and SEC-011 each appear exactly once, and no ID appears twice`, ten.concat('SEC-011').every((id) => ids(v).filter((x) => x === id).length === 1) && new Set(ids(v)).size === ids(v).length, ids(v).join());
    check(`${who}: the ten are real results of this page, not placeholders: each has a state, a label and its own wording, and the missing-header findings name the header`, ten.every((id) => { const c = get(v, id); return c && ['none_found', 'suggestion', 'exposure', 'could_not_check'].includes(c.state) && c.label === 'observed' && c.title && c.plain; }) && /Content-Security-Policy/.test(get(v, 'SEC-003')?.plain ?? '') && get(v, 'SEC-003').state === 'suggestion', ten.map((id) => `${id}:${get(v, id)?.state}`).join(' '));
  }
  check('anonymous and Free get the same state for each of SEC-001 to SEC-011 on the same page', ten.concat('SEC-011').every((id) => get(A.view, id)?.state === get(F.view, id)?.state), ten.concat('SEC-011').filter((id) => get(A.view, id)?.state !== get(F.view, id)?.state).join());
  check('SEC-011 agrees with the verdict: found, so the verdict is "Exposure found" and no other row repeats the same key', get(A.view, 'SEC-011')?.state === 'exposure' && A.view.verdict.label === 'Exposure found' && !ten.some((id) => /× .*(key|token)/i.test((get(A.view, id)?.evidence ?? []).join()))); }

// ---- 4. once the site is proved on a paid plan: the place and masked preview appear, and the ownership checks run by themselves ----
const g0 = await call(agency.rq, 'GET', API); fx.state.token = g0.body.token;
const own = await call(agency.rq, 'POST', API + '/ownership', {}); check('(setup) the site is proved by the line on the page', own.body?.verified === true);
const mark2 = seen.length;
const idP2 = await start(agency.rq, FIX, { projectId: P }); const AG2 = await settle(agency.rq, idP2);
{ const s11 = get(AG2.view, 'SEC-011');
  check('Agency after proof: SEC-011 shows where each key is, masked', AG2.view?.detail === true && s11?.state === 'exposure' && s11.evidence.length >= 1 && s11.evidence.every((e) => / \(in /.test(e)), JSON.stringify(s11?.evidence));
  check('Agency after proof: still no whole key in the response', ![STRIPE, SERVICE].some((s) => AG2.text.includes(s)));
  check('Agency after proof: the ownership checks ran by themselves after the scan, with no click: all four are found on the leaky site', AG2.view?.active === true && ['SEC-012', 'SEC-013', 'SEC-014'].every((id) => get(AG2.view, id)?.state === 'exposure' && get(AG2.view, id).evidence.length > 0), ['SEC-012', 'SEC-013', 'SEC-014'].map((id) => `${id}:${get(AG2.view, id)?.state}`).join(' '));
  check('Agency after proof: no file content, key or row value anywhere in the response', ![STRIPE, SERVICE, OPEN_ROW.email, OPEN_ROW.note, 'postgres://', 'STRIPE_KEY=abc', 'sourcesContent', 'export const x'].some((x) => AG2.text.includes(x)));
  check('Agency after proof: the coverage note says anonymous read access only, and the not-checked list names what is still not covered', /anonymous read access/.test(AG2.view?.accessNote ?? '') && AG2.view?.notChecked?.some((x) => /buckets|endpoints/i.test(x)) && !AG2.view?.notChecked?.some((x) => /^Database and storage exposure/.test(x)));
  check('Agency after proof: the verdict is "Exposure found" and uses no forbidden word', AG2.view?.verdict?.label === 'Exposure found' && !WORDS.test(JSON.stringify([AG2.view?.verdict, ...['SEC-011', 'SEC-012', 'SEC-013', 'SEC-014'].map((id) => get(AG2.view, id))]))); }
check('proved: the fixed-path and source-map reads happened, as GET, and only for this proved site', ['/.env', '/.git/config', '.map'].every((p) => seen.slice(mark2).some((x) => x.path.includes(p) && x.method === 'GET')) && writes().length === 0, JSON.stringify(writes()));
{ const lc = await call(agency.rq, 'GET', API); check('the Launch check history also has this automatic run, so the page and readiness stay consistent', lc.body?.runs?.[0]?.active === true && lc.body.runs[0].results.length === 4); }
check('unproved scans earlier in this test never asked for /.env, /.git or a source map', seen.slice(0, mark2).every((x) => !/\/\.env|\/\.git|\.map/.test(x.path)));

console.log(`  requests the site received: ${mark2 - 0} in all earlier scans (4 scans), ${seen.length - mark2} for the one proved scan`);
// the same project, another origin: the proof belongs to an exact origin, so this scan stays passive
const mark3 = seen.length; const idO = await start(agency.rq, FIX.replace('127.0.0.1', 'localhost'), { projectId: P }); const O = await settle(agency.rq, idO);
check('a scan of another origin inside the proved project stays passive: no ownership check, no /.env, /.git or source-map request', O.view?.active === false && ['SEC-012', 'SEC-013', 'SEC-014'].every((id) => get(O.view, id)?.state === 'not_checked') && banned(mark3).length === 0, `active ${O.view?.active} ${banned(mark3).join()}`);

// the line is taken off the site: the next scan re-checks it live and does not run the ownership checks
fx.state.token = '';
const mark4 = seen.length; const idP3 = await start(agency.rq, FIX, { projectId: P }); const AG3 = await settle(agency.rq, idP3);
check('proof removed from the site: the next scan re-checks it, the ownership checks do not run, and the reason is shown', AG3.view?.active === false && ['SEC-012', 'SEC-013', 'SEC-014'].every((id) => get(AG3.view, id)?.state === 'not_checked' && /could not confirm your verification line/.test(get(AG3.view, id).plain)), get(AG3.view, 'SEC-012')?.plain?.slice(0, 80));
check('proof removed: not one request to /.env, /.git or a source map', banned(mark4).length === 0, banned(mark4).join());
check('proof removed: the passive result is unchanged and the key detail is still limited by the same rule as before (the record exists, the plan is paid)', get(AG3.view, 'SEC-011')?.state === 'exposure');
check('through all of it, not one write reached the site', writes().length === 0, JSON.stringify(writes()));

// ---- 5. a site that is down: "Could not check", never a clean verdict ----
const idD = await start(anon, `http://127.0.0.1:${DOWN}/`); const D = await settle(anon, idD);
check('a site that cannot be read: the verdict is "Could not check", never "No exposure found"', D.view?.verdict?.label === 'Could not check' && get(D.view, 'SEC-011')?.state === 'could_not_check', `${D.scan} ${D.view?.verdict?.label}`);
check('a site that cannot be read: SEC-012 to SEC-014 are still "Not checked", and nothing is called fine', !JSON.stringify(D.view).includes('No exposure found') && ['SEC-012', 'SEC-013', 'SEC-014'].every((id) => get(D.view, id)?.state === 'not_checked'));

// ---- 6. a blocked address never reaches the check ----
const bad = await call(anon, 'POST', '/api/scans', { url: 'http://169.254.169.254/' });
check('a private or metadata address is refused at scan creation, so no security check starts for it', bad.status === 422, String(bad.status));

await b.close(); front.close(); down.close();
const failed = results.filter((x) => !x).length; console.log(`\n${results.length - failed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
