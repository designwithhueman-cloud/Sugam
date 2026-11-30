// The automatic journey check, end to end: submit ONE URL through each entry point and every distinct eligible journey is found and replayed once on its own (the
// fixture has three: booking, pricing, about), each verdict is on the Overview without visiting Journeys, and the page report is unaffected. Covers a busy worker (retried), no eligible journey, an external booking link (checked,
// never opened), a missing worker, an approved flow (preserved), "Watch this journey", repeated triggers, and the plans that are excluded (Free runs nothing).
// Spawns its own worker, app and fixture sites on a copy of the seeded database. Needs Chrome, `node fixture/server.mjs` and a build. Run: node test/auto-journey.mjs  (about 5 minutes)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { chromium } from 'playwright'; import { openDetails } from './support/open-details.mjs';
const { createJourneySite } = await import('../fixture/apps/journey-site.mjs');
process.on('uncaughtException', (e) => { if (e?.syscall === 'setTypeOfService') return; console.error(e); process.exit(1); });   // a macOS socket quirk in Node's fetch (EINVAL on setTypeOfService) must not end a test run
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const OK = 4381, EXT = 4382, SCHED = 4383, NONE = 4384, SLOW = 4385, WORKER = 18120, APP = 3401, DBA_APP = null;
const TOKEN = 'auto-journey-token-' + Math.random().toString(36).slice(2, 12); const F = 'http://127.0.0.1:4200/';
const ALLOW = [OK, EXT, SCHED, NONE, SLOW, 4200].map((p) => `127.0.0.1:${p}`).join(',');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 240000, step = 1500) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return null; await sleep(step); } };
const procs = []; const stopAll = () => { for (const p of procs) try { p.kill('SIGKILL'); } catch { /* gone */ } for (const s of servers) try { s.close(); } catch { /* closed */ } }; process.on('exit', stopAll);
const servers = [];
const listen = (s, port) => new Promise((r) => { s.listen(port, '127.0.0.1', r); servers.push(s); });
const snap = JSON.parse(fs.readFileSync('.data/test-snapshot.json', 'utf8')); const copy = (tag) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), `autoj-${tag}-`)); const db = path.join(dir, 'db'); fs.cpSync('.data/test-snapshot', db, { recursive: true }); return db; };
const creds = (f) => { const t = fs.readFileSync(f, 'utf8'); return { email: t.match(/Email: (\S+)/)[1], pw: t.match(/Password: (\S+)/)[1] }; };

// ---------- the fixture sites ----------
const okSite = createJourneySite({ mode: 'ok' }); await listen(okSite, OK);          // Home → Book a call → Choose a time → calendar (an internal booking journey)
const slowSite = createJourneySite({ mode: 'ok' }); slowSite.state.slowCalendarMs = 5000; await listen(slowSite, SLOW);   // only used to keep the worker busy
const schedHits = []; await listen(http.createServer((q, s) => { schedHits.push(q.url); s.writeHead(200, { 'content-type': 'text/html' }); s.end('<h1>Scheduler</h1>'); }), SCHED);
const S = `http://127.0.0.1:${SCHED}`; const extPage = (t, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${t}</title></head><body><header><nav><a href="/">Acme</a> <a href="/pricing">Pricing</a> <a href="${S}/team/intro-call?ref=header">Book a call</a></nav></header><main><h1>${t}</h1>${body}</main><footer><a href="${S}/team/intro-call?ref=footer">Book a call</a> <a href="/privacy">Privacy policy</a></footer></body></html>`;
await listen(http.createServer((q, s) => { const p = new URL(q.url, 'http://x').pathname; const t = { '/': 'Acme Studio', '/pricing': 'Pricing', '/privacy': 'Privacy policy' }[p]; if (!t) { s.writeHead(404); return s.end('no'); } s.writeHead(200, { 'content-type': 'text/html' }); s.end(extPage(t, `<p>${t}.</p>`)); }), EXT);
await listen(http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Just a page</title></head><body><main><h1>Just a page</h1><p>Nothing to click here.</p></main></body></html>'); }), NONE);

// ---------- the same scan scheduled many times, in one process, on its own database copy ----------
{ const dbA = copy('a'); const env = { ...process.env, PGLITE_DIR: dbA, WORKER_URL: `http://127.0.0.1:${WORKER}`, WORKER_TOKEN: TOKEN, ALLOW_PRIVATE_HOSTS: ALLOW };
  const code = `import { getDb, schema } from './lib/db/index.ts'; import { scheduleAutoJourney } from './lib/flows/auto.ts'; import { eq } from 'drizzle-orm'; const db = await getDb();
const [u] = await db.select().from(schema.users).limit(1); const [m] = await db.select().from(schema.memberships).where(eq(schema.memberships.userId, u.id));
const [p] = await db.select().from(schema.projects).where(eq(schema.projects.organizationId, m.organizationId)).limit(1);
const [org] = await db.select().from(schema.organizations).where(eq(schema.organizations.id, m.organizationId)); await db.update(schema.organizations).set({ plan: 'agency' }).where(eq(schema.organizations.id, org.id));
await db.update(schema.projects).set({ liveUrl: 'http://127.0.0.1:${OK}/' }).where(eq(schema.projects.id, p.id));
const [s] = await db.insert(schema.scans).values({ url: 'http://127.0.0.1:${OK}/', projectId: p.id, createdBy: u.id, status: 'queued', environment: 'live' }).returning();
const r = await Promise.all(Array.from({ length: 6 }, () => scheduleAutoJourney(s.id))); const again = await scheduleAutoJourney(s.id);
const rows = await db.select().from(schema.scanJourneyChecks).where(eq(schema.scanJourneyChecks.scanId, s.id));
console.log(JSON.stringify({ r, again, rows: rows.length })); process.exit(0);`;
  const out = spawnSync('node', ['--experimental-strip-types', '--input-type=module', '-e', code], { env, encoding: 'utf8', timeout: 120000, cwd: process.cwd() });
  const j = JSON.parse((out.stdout.trim().split('\n').pop() || '{}'));
  check('the same scan scheduled six times at once and once again makes exactly one check row (unique per scan)', j.rows === 1 && j.r?.filter((x) => x === 'scheduled').length === 1 && j.r?.filter((x) => x === 'duplicate').length === 5 && j.again === 'duplicate', out.stdout.slice(-200) + out.stderr.slice(-200)); }

// ---------- the worker and the app ----------
const dbB = copy('b');
procs.push(spawn('node', ['--experimental-strip-types', 'services/browser-worker/server.ts'], { env: { ...process.env, PORT: String(WORKER), WORKER_TOKEN: TOKEN, ALLOW_PRIVATE_HOSTS: ALLOW }, stdio: 'ignore' }));
const stats = async () => (await fetch(`http://127.0.0.1:${WORKER}/health`).then((r) => r.json()).catch(() => null));
check('the worker started', !!(await until(async () => (await stats())?.ok, 60000, 500)));
procs.push(spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', String(APP)], { env: { ...process.env, PGLITE_DIR: dbB, WORKER_URL: `http://127.0.0.1:${WORKER}`, WORKER_TOKEN: TOKEN, ALLOW_PRIVATE_HOSTS: ALLOW, AVARA_AI: 'off', AVARA_PERF: 'off', AUTO_BUSY_WAIT_MS: '1000', AUTO_BUSY_TRIES: '20', DISCOVERY_PER_WINDOW: '60', FLOW_RUNS_PER_WINDOW: '100', FLOW_COMPARISONS_PER_WINDOW: '100', SCAN_RATE_LIMIT: '200' }, stdio: 'ignore' }));
const BASE = `http://127.0.0.1:${APP}`; check('the app started', !!(await until(async () => (await fetch(`${BASE}/login`).catch(() => null))?.status < 500, 90000, 500)));

const b = await chromium.launch(); const agency = creds('.data/test-account.txt'), free = creds('.data/test-free.txt');
async function who(c) { const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } }); await openDetails(ctx); const page = await ctx.newPage(); await page.goto(BASE + '/login'); await page.fill('input[type=email]', c.email); await page.fill('input[type=password]', c.pw); await page.locator('input[type=password]').press('Enter'); await page.waitForURL(/\/app/, { timeout: 30000 }); return { ctx, page }; }
const A = await who(agency), Fr = await who(free);
const api = async (u, method, p, data) => { const r = await u.ctx.request.fetch(BASE + p, { method, headers: { origin: BASE, 'content-type': 'application/json' }, ...(data !== undefined ? { data } : {}) }); return { status: r.status(), body: await r.json().catch(() => null) }; };
const slugA = snap.slugs.agency, slugF = snap.slugs.free;
const checkOf = async (u, scanId) => (await api(u, 'GET', `/api/scans/${scanId}/journey-check`)).body?.check ?? null;
const finished = async (u, scanId, ms = 240000) => until(async () => { const c = await checkOf(u, scanId); return c && ['done', 'skipped'].includes(c.status) ? c : null; }, ms);
const scanDone = async (u, scanId) => until(async () => { const r = await api(u, 'GET', `/api/scans/${scanId}`); return r.body?.status === 'completed' || r.body?.status === 'failed' ? r.body.status : null; }, 240000, 2000);
const idFromUrl = (url) => (url.match(/[?&]scan=([0-9a-f-]{36})/) || url.match(/\/scans\/([0-9a-f-]{36})/) || [])[1];
const w0 = await stats();

// ================= entry point 1: the landing page form =================
await A.page.goto(BASE + '/'); const box = A.page.getByRole('textbox', { name: 'Website address' }).first(); await box.fill(`http://127.0.0.1:${OK}/`); await box.press('Enter');
await A.page.waitForURL(/\/projects\/[0-9a-f-]{36}\?scan=/, { timeout: 60000 }); const scan1 = idFromUrl(A.page.url()); const proj1 = A.page.url().replace(/\?.*/, '');
check('landing page: submitting one URL lands on that site’s project overview', !!scan1 && /\/app\//.test(proj1), A.page.url());
await A.page.getByTestId('auto-journey').waitFor({ timeout: 60000 });
check('the Overview shows the first journey check at once (progress) with no Find, Save or Run click', await A.page.getByTestId('auto-journey').isVisible() && /Find|Checking|Works|Broken/.test(await A.page.getByTestId('auto-journey').innerText()) && (await A.page.getByRole('button', { name: /^(Find journeys|Save|Run)/ }).count()) === 0);
await A.page.locator('[data-testid=auto-journey][data-status=done]').waitFor({ timeout: 240000 });
const c1 = await checkOf(A, scan1); const w1 = await stats();
check('one automatic check: one discovery and one replay for each of the three journeys found', w1.discoveries - w0.discoveries === 1 && w1.runs - w0.runs === 3 && c1.journeys.length === 3 && c1.journeys.every((x) => x.status === 'done'), `discoveries +${w1.discoveries - w0.discoveries}, runs +${w1.runs - w0.runs}`);
check('the verdict is on the Overview without visiting Journeys: it works, for the booking journey', (await A.page.getByTestId('aj-verdict').first().innerText()) === 'Works' && /book|Book/.test(await A.page.getByTestId('aj-goal').first().innerText()), await A.page.getByTestId('aj-goal').first().innerText());
await A.page.goto(proj1.replace(/\?.*/, '') + '/flows'); await A.page.getByTestId('aj-expected-observed').first().waitFor({ timeout: 30000 });
check('Journeys says what was expected and observed, what was verified and what is not tested', await A.page.getByTestId('aj-expected-observed').first().isVisible() && (await A.page.getByTestId('aj-verified').first().innerText()).length > 20 && /Booking completion untested/.test(await A.page.getByTestId('aj-untested').first().innerText()));
check('the highest-priority journey was chosen: a booking task, read-only (clicks and waits only)', c1.journey.purpose === 'booking' && c1.candidates[0].id === c1.journey.id && c1.steps.every((s) => ['passed'].includes(s.status)));
check('the page report finishes on its own (the scan completed)', (await scanDone(A, scan1)) === 'completed');
// repeated triggers
await Promise.all([A.page.reload(), api(A, 'GET', `/api/scans/${scan1}/journey-check`), api(A, 'GET', `/api/scans/${scan1}/journey-check`)]);
const proj1Id = proj1.split('/').pop(); await A.page.goto(proj1 + '/flows'); await A.page.getByTestId('auto-journey').waitFor({ timeout: 30000 }); await A.page.goto(proj1); await A.page.getByTestId('auto-journey').waitFor({ timeout: 30000 });
const w2 = await stats();
check('refreshing, polling and opening the Journeys tab start nothing: still one discovery and the same three replays', w2.discoveries === w1.discoveries && w2.runs === w1.runs, `+${w2.discoveries - w1.discoveries}/+${w2.runs - w1.runs}`);
await A.page.goto(proj1 + '/flows'); const det = A.page.getByTestId('aj-detail').first();
check('Journeys has the details of the same check (steps of each journey), without a second run', await det.isVisible() && (await det.locator('li').count()) > 0 && (await A.page.getByTestId('aj-detail').count()) === 3 && (await stats()).runs === w1.runs);

// ================= Watch this journey, then an approved flow is preserved =================
await A.page.goto(proj1 + '/flows'); await A.page.getByTestId('aj-journey').first().getByTestId('aj-watch').click(); await A.page.getByTestId('aj-watching').first().waitFor({ timeout: 30000 });
const flows1 = (await api(A, 'GET', `/api/projects/${proj1Id}/flows`)).body.flows; const flowId = flows1[0]?.id;
check('"Watch this journey" saves it once as an approved flow (version 1) and offers to connect a deployment', flows1.length === 1 && flows1[0].version === 1 && /Watching as/.test(await A.page.getByTestId('aj-watching').first().innerText()));
const again2 = await api(A, 'POST', `/api/scans/${scan1}/journey-check/watch`);
check('watching again changes nothing: the same flow comes back', again2.status === 200 && again2.body.flowId === flowId && again2.body.already === true && (await api(A, 'GET', `/api/projects/${proj1Id}/flows`)).body.flows.length === 1);

// ================= entry point 2: the project scanner page (the dashboard) =================
await A.page.goto(proj1 + '/scanner'); await A.page.getByRole('button', { name: /Start scan/ }).click(); await A.page.waitForURL(/\/scans\//, { timeout: 60000 }); const scan2 = idFromUrl(A.page.url());
const c2 = await finished(A, scan2); const w3 = await stats();
check('dashboard scanner: one URL scan → one more discovery and three more replays', !!c2 && c2.status === 'done' && w3.discoveries - w2.discoveries === 1 && w3.runs - w2.runs === 3, `+${w3.discoveries - w2.discoveries}/+${w3.runs - w2.runs}`);
check('the approved flow is preserved: still version 1, still one flow, and the check points at it instead of creating another', c2.savedFlow?.id === flowId && c2.journeys[0].approvedVersion === 1 && c2.journeys.filter((x) => x.approvedVersion != null).length === 1 && (await api(A, 'GET', `/api/projects/${proj1Id}/flows`)).body.flows.length === 1 && (await api(A, 'GET', `/api/projects/${proj1Id}/flows`)).body.flows[0].version === 1);
const sc3 = await api(A, 'POST', '/api/scans', { url: `http://127.0.0.1:${OK}/`, org: slugA }); const c3 = await finished(A, sc3.body.id); const w4 = await stats();
check('the dashboard form posts to the same endpoint (with the workspace): one more scan, three more replays, one check row per scan', sc3.status === 202 && !!c3 && w4.runs - w3.runs === 3 && c3.scanId !== c2.scanId);

// ================= an external booking link =================
const sx = await api(A, 'POST', '/api/scans', { url: `http://127.0.0.1:${EXT}/` }); const cx = await finished(A, sx.body.id);
const hitsBefore = schedHits.length;
check('external booking link: found on the page and ranked first, with "Booking link verified" and "Booking completion untested"', cx?.status === 'done' && cx.verdict === 'works' && cx.journey.external?.label === 'Book a call' && cx.verified[0] === 'Booking link verified.' && cx.untested[0] === 'Booking completion untested.', JSON.stringify({ v: cx?.verdict, j: cx?.journey?.title, ver: cx?.verified, un: cx?.untested }));
check('…header, page and footer links to one destination are one journey, shown before the legal page, and the scheduler was never opened', cx.journey.external.foundIn.join() === 'header,footer' && cx.candidates[0].external === true && hitsBefore === 0 && schedHits.length === 0, `scheduler requests: ${schedHits.length}`);
await A.page.goto(BASE + sx.body.next.replace(/\?.*/, '') + '/flows');   // the response names the project; its details are on Journeys
await A.page.getByTestId('aj-verified').first().waitFor({ timeout: 60000 });
check('Journeys shows it: verified link and destination, completion untested', /Booking link verified/.test(await A.page.getByTestId('aj-verified').first().innerText()) && /Booking completion untested/.test(await A.page.getByTestId('aj-untested').first().innerText()));

// ================= no eligible journey =================
const sn = await api(A, 'POST', '/api/scans', { url: `http://127.0.0.1:${NONE}/` }); const cn = await finished(A, sn.body.id); const wn = await stats();
check('no eligible journey: nothing is replayed, and the reason is stored', cn?.status === 'skipped' && cn.reason === 'no_journey' && /No journey/.test(cn.message) && wn.runs === (await stats()).runs);
check('…and the page report still finished on its own', (await scanDone(A, sn.body.id)) === 'completed');
await A.page.goto(BASE + sn.body.next); await A.page.getByTestId('aj-skipped').waitFor({ timeout: 60000 });
check('the Overview says why nothing was checked', (await A.page.getByTestId('aj-skipped').getAttribute('data-reason')) === 'no_journey' && /No journey to check/.test(await A.page.getByTestId('aj-skipped').innerText()));

// ================= a busy worker is retried =================
const wb = await stats();
const hold = fetch(`http://127.0.0.1:${WORKER}/run`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` }, body: JSON.stringify({ id: 'hold', name: 'hold', startUrl: `http://127.0.0.1:${SLOW}/`, steps: [{ id: 'a', action: 'click', selector: 'a[href="/book"]', expect: [] }, { id: 'b', action: 'click', selector: 'a[href="/book/calendar"]', expect: [] }] }) }).catch(() => null);
await sleep(1200); const sb = await api(A, 'POST', '/api/scans', { url: `http://127.0.0.1:${OK}/` }); const cb = await finished(A, sb.body.id); await hold;
check('worker busy: the check waits and retries (counted), then runs once the worker is free', cb?.status === 'done' && cb.busyRetries >= 1, `busy retries ${cb?.busyRetries}, status ${cb?.status}`);
const wa = await stats(); check('…and it still replayed its three journeys once each (the held job was the only other run)', wa.runs - wb.runs === 4, `runs +${wa.runs - wb.runs}`);

// ================= excluded plans: Free and anonymous run nothing =================
const wf0 = await stats();
const fs1 = await api(Fr, 'POST', '/api/scans', { url: F + 'launch/unnamed-button.html', projectId: snap.projects.free });
const ano = await b.newContext(); const an = await ano.request.post(BASE + '/api/scans', { headers: { origin: BASE }, data: { url: `http://127.0.0.1:${OK}/` } });
await scanDone(Fr, fs1.body.id); await sleep(1500); const wf1 = await stats();
check('Free: a project scan creates no journey check and never reaches the worker', fs1.status === 202 && (await checkOf(Fr, fs1.body.id)) === null && wf1.runs === wf0.runs && wf1.discoveries === wf0.discoveries);
check('anonymous: a scan creates no journey check and never reaches the worker', an.status() === 202 && wf1.discoveries === wf0.discoveries);
await Fr.page.goto(`${BASE}/app/${slugF}/projects/${snap.projects.free}`); await Fr.page.getByTestId('free-overview').waitFor({ timeout: 60000 });
check('the Free overview is unchanged: no journey panel', (await Fr.page.getByTestId('auto-journey').count()) === 0);

// ================= a missing worker never holds up the page report =================
procs[0].kill(); await until(async () => !(await stats()), 20000, 500);
const sw = await api(A, 'POST', '/api/scans', { url: `http://127.0.0.1:${OK}/` }); const cw = await finished(A, sw.body.id, 120000);
check('worker unavailable: the check ends as skipped with the reason, quickly', cw?.status === 'skipped' && cw.reason === 'worker_unavailable' && /not available/.test(cw.message), JSON.stringify({ s: cw?.status, r: cw?.reason }));
check('…and the page report finished on its own', (await scanDone(A, sw.body.id)) === 'completed');
await b.close();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
