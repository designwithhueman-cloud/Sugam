// Release monitoring end to end (M2): watch a healthy journey → a scheduled run catches a planted break → repeated failure, a rejected delivery (retry) and an app restart produce
// exactly ONE failure alert → an inconclusive run leaves the incident open → a passing PREVIEW cannot close the PRODUCTION incident → restoration produces exactly ONE recovery alert linked to
// the original failure. Also: pause and resume, release ids from the deployment webhook, and the same pinned version on both sides of a comparison. Real worker, real app, local receiver.
// Run: node test/release-monitoring.mjs   (about 3 minutes; needs a build, Chrome and `node fixture/server.mjs`)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { chromium } from 'playwright'; import { openDetails } from './support/open-details.mjs';
const { createJourneySite } = await import('../fixture/apps/journey-site.mjs');
process.on('uncaughtException', (e) => { if (e?.syscall === 'setTypeOfService') return; console.error(e); process.exit(1); });   // a macOS socket quirk in Node's fetch (EINVAL on setTypeOfService) must not end a test run
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const PUB = 4391, PREV = 4392, RECV = 4393, WORKER = 18130, APP = 3402; const TOKEN = 'monitor-token-' + Math.random().toString(36).slice(2, 12); const SECRET = 'S3CR3T-PATH-' + Math.random().toString(36).slice(2, 8);
const ALLOW = [PUB, PREV, RECV].map((p) => `127.0.0.1:${p}`).join(',');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (fn, ms = 120000, step = 400) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms * 5) return null; await sleep(step); } };   // x5: every wait here is for something that must happen, so on a loaded machine a longer limit only delays a real failure
const procs = []; const servers = []; const stopAll = () => { for (const p of procs) try { p.kill('SIGKILL'); } catch { /* gone */ } for (const s of servers) try { s.close(); } catch { /* closed */ } }; process.on('exit', stopAll);
const listen = (s, port) => new Promise((r) => { s.listen(port, '127.0.0.1', r); if (!servers.includes(s)) servers.push(s); });
const snap = JSON.parse(fs.readFileSync('.data/test-snapshot.json', 'utf8')); const pid = snap.projects.agency; const slug = snap.slugs.agency; const creds = fs.readFileSync('.data/test-account.txt', 'utf8');
const db = (() => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-')); const d = path.join(dir, 'db'); fs.cpSync('.data/test-snapshot', d, { recursive: true }); return d; })();
const pub = createJourneySite({ mode: 'ok' }), prev = createJourneySite({ mode: 'ok' }); await listen(pub, PUB); await listen(prev, PREV);
// ---- the alert receiver: records every request; can reject the next N ----
const got = []; let failNext = 0; const receiver = http.createServer(async (q, s) => { let b = ''; for await (const ch of q) b += ch; const body = JSON.parse(b || '{}'); const ok = failNext <= 0; got.push({ key: q.headers['idempotency-key'], body, ok }); if (!ok) { failNext--; s.writeHead(500); return s.end('rejected'); } s.writeHead(200); s.end('ok'); }); await listen(receiver, RECV);
const accepted = (type, extra = () => true) => { const m = new Map(); for (const g of got) if (g.ok && g.body.type === type && extra(g.body)) m.set(g.key, g.body); return [...m.values()]; };
const run = (code) => spawnSync('node', ['--experimental-strip-types', '--input-type=module', '-e', code], { env: { ...process.env, PGLITE_DIR: db, ALLOW_PRIVATE_HOSTS: ALLOW }, encoding: 'utf8', timeout: 120000 });
const s0 = run(`import { getDb, schema } from './lib/db/index.ts'; import { eq } from 'drizzle-orm'; const d = await getDb(); await d.update(schema.projects).set({ liveUrl: 'http://127.0.0.1:${PUB}/', stagingUrl: 'http://127.0.0.1:${PREV}/' }).where(eq(schema.projects.id, '${pid}')); process.exit(0);`); check('(setup) the project’s live address is the published fixture and its staging address the preview', s0.status === 0, s0.stderr?.slice(0, 200));
const env = { ...process.env, PGLITE_DIR: db, WORKER_URL: `http://127.0.0.1:${WORKER}`, WORKER_TOKEN: TOKEN, ALLOW_PRIVATE_HOSTS: ALLOW, AVARA_AI: 'off', AVARA_PERF: 'off', MONITOR_INTERVAL_MS: '3000', MONITOR_TICK_MS: '500', MONITOR_RETRY_MS: '1500', ALERT_BACKOFF_MS: '400', AUTO_BUSY_WAIT_MS: '500', DEPLOY_BUSY_WAIT_MS: '800', DEPLOY_BUSY_TRIES: '150', FLOW_RUNS_PER_WINDOW: '200', FLOW_COMPARISONS_PER_WINDOW: '200', DEPLOY_EVENTS_PER_WINDOW: '50', SUGAM_URL: 'https://avara.example' };
procs.push(spawn('node', ['--experimental-strip-types', 'services/browser-worker/server.ts'], { env: { ...process.env, PORT: String(WORKER), WORKER_TOKEN: TOKEN, ALLOW_PRIVATE_HOSTS: ALLOW }, stdio: 'ignore' }));
const stats = async () => fetch(`http://127.0.0.1:${WORKER}/health`).then((r) => r.json()).catch(() => null); check('the worker started', !!(await until(async () => (await stats())?.ok, 60000, 500)));
const BASE = `http://127.0.0.1:${APP}`; let app; const startApp = async () => { app = spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', String(APP)], { env, stdio: 'ignore' }); procs.push(app); return !!(await until(async () => (await fetch(`${BASE}/login`).catch(() => null))?.status < 500, 90000, 500)); };
check('the app started', await startApp());
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } }); const page = await ctx.newPage(); await openDetails(ctx);
await page.goto(BASE + '/login'); await page.fill('input[type=email]', creds.match(/Email: (\S+)/)[1]); await page.fill('input[type=password]', creds.match(/Password: (\S+)/)[1]); await page.locator('input[type=password]').press('Enter'); await page.waitForURL(/\/app/, { timeout: 30000 });
const api = async (method, p, data) => { const r = await ctx.request.fetch(BASE + p, { method, headers: { origin: BASE, 'content-type': 'application/json' }, ...(data !== undefined ? { data } : {}) }); return { status: r.status(), body: await r.json().catch(() => null) }; };
const mon = async () => (await api('GET', `/api/projects/${pid}/monitoring`)).body;
const inc = async (env0, status) => (await mon()).incidents.filter((i) => (!env0 || i.environment === env0) && (!status || i.status === status));
const flowDef = { name: 'Visitor books a call', startUrl: `http://127.0.0.1:${PUB}/`, steps: [{ id: 'open', action: 'click', selector: 'a[href="/book"]', label: 'Open the booking page', expect: [{ type: 'url_contains', value: '/book' }] }, { id: 'pick', action: 'click', selector: 'a[href="/book/calendar"]', label: 'Choose a time', expect: [{ type: 'visible', selector: '#booking-calendar' }] }] };
const mk = await api('POST', `/api/projects/${pid}/flows`, flowDef); const FLOW = mk.body?.id; check('(setup) the journey is saved as an approved flow (version 1)', mk.status === 201 && !!FLOW, JSON.stringify(mk.body));

// ================= the alert address =================
const setA = await api('PUT', `/api/projects/${pid}/alerts`, { url: `http://127.0.0.1:${RECV}/hook/${SECRET}` });
check('the alert address is saved, and shown masked (the secret path never comes back)', setA.status === 200 && !JSON.stringify(await mon()).includes(SECRET) && /127\.0\.0\.1:4393/.test((await mon()).alertAddress));
check('a private or non-web address is refused', (await api('PUT', `/api/projects/${pid}/alerts`, { url: 'ftp://x' })).status === 400);

// ================= watch a healthy journey =================
const w = await api('POST', `/api/flows/${FLOW}/watch`, { action: 'start' }); check('"Watch this journey" starts a watch', w.status === 200 && w.body.watch.status === 'active' && new Date(w.body.watch.nextCheckAt) > new Date());
const again = await api('POST', `/api/flows/${FLOW}/watch`, { action: 'start' }); check('watching again changes nothing (one watch per journey)', again.body.watch.status === 'active' && (await mon()).watches.length === 1);
const wt = async () => (await mon()).watches[0];
const first = await until(async () => { const x = await wt(); return x?.lastOutcome === 'pass' ? x : null; }, 60000);
check('a scheduled production check ran and passed, and the next check is shown', !!first && first.status === 'active' && !!first.nextCheckAt && first.version === 1, JSON.stringify(first));
const t1 = (await wt()).lastCheckedAt; await until(async () => (await wt()).lastCheckedAt !== t1, 30000); check('it keeps checking on its schedule', (await wt()).lastOutcome === 'pass');
check('a healthy journey opens no incident and sends no alert', (await inc()).length === 0 && got.length === 0);

// ================= pause and resume =================
await api('POST', `/api/flows/${FLOW}/watch`, { action: 'pause' }); await sleep(1500); const r0 = (await stats()).runs; await sleep(8000);
check('paused: no check runs for several intervals, and the next check is cleared', (await stats()).runs === r0 && (await wt()).status === 'paused' && (await wt()).nextCheckAt === null, `runs ${r0} → ${(await stats()).runs}`);
await api('POST', `/api/flows/${FLOW}/watch`, { action: 'resume' }); const r1 = (await stats()).runs; await until(async () => (await stats()).runs > r1, 30000);
check('resumed: checks run again on the schedule', (await stats()).runs > r1 && (await wt()).status === 'active');

// ================= a planted break, a rejected delivery, repeated failures =================
failNext = 1; pub.state.mode = 'broken-calendar';
const opened = await until(async () => (await inc('production', 'open'))[0], 60000);
check('a scheduled run catches the planted break: one open PRODUCTION incident, a regression (it passed before) on version 1', !!opened && opened.kind === 'regression' && opened.version === 1 && opened.environment === 'production', JSON.stringify(opened)?.slice(0, 200));
await until(() => accepted('journey.failed').length === 1, 30000);
const fa = accepted('journey.failed')[0];
check('exactly ONE failure alert reached the receiver, after the first delivery was rejected and retried', accepted('journey.failed').length === 1 && got.filter((g) => g.body.type === 'journey.failed').length === 2 && new Set(got.filter((g) => g.body.type === 'journey.failed').map((g) => g.key)).size === 1, `${got.filter((g) => g.body.type === 'journey.failed').length} POSTs`);
check('the alert shows the journey, environment, version, the release (not known for a scheduled check), the failed step, expected and observed result, and masked evidence', fa.journey.name === 'Visitor books a call' && fa.environment === 'production' && fa.journey.version === 1 && fa.releaseId === null && /not known/.test(fa.text) && fa.failedStep === 'Choose a time' && /booking calendar appears/.test(fa.expected) && /not visible/.test(fa.observed) && Array.isArray(fa.evidence?.steps) && fa.evidence.steps.some((s) => s.status === 'failed'));
check('it says why there is no screenshot', fa.screenshots.attached === false && /personal data/.test(fa.screenshots.why));
await until(async () => (await inc('production', 'open'))[0]?.failures >= 4, 60000);
const i4 = (await inc('production', 'open'))[0];
check('repeated failures keep the one incident open (counted), with no further alert', i4.failures >= 4 && (await inc('production')).length === 1 && accepted('journey.failed').length === 1);

// ================= a restart =================
app.kill('SIGTERM'); await until(async () => !(await fetch(`${BASE}/login`).catch(() => null)), 20000, 300); const rr = (await stats()).runs;
check('(setup) the app restarted', await startApp()); await sleep(7000); const rr2 = (await stats()).runs;
check('after the restart the schedule continues without a burst of repeats', rr2 > rr && rr2 - rr <= 5, `runs +${rr2 - rr} in 7 s`);
await until(async () => (await inc('production', 'open'))[0]?.failures > i4.failures, 40000);   // the first run after a restart may meet a worker still finishing the killed process's job
const i5 = (await inc('production', 'open'))[0]; check('the incident is the same one, still open, and still exactly ONE failure alert was sent', i5?.id === opened.id && i5.failures > i4.failures && accepted('journey.failed').length === 1 && got.filter((g) => g.body.type === 'journey.failed').length === 2, JSON.stringify({ same: i5?.id === opened.id, failures: [i4.failures, i5?.failures], accepted: accepted('journey.failed').length, posts: got.filter((g) => g.body.type === 'journey.failed').length }));

// ================= an inconclusive run =================
pub.close(); pub.closeAllConnections?.();
const incon = await until(async () => { const x = (await inc('production', 'open'))[0]; return x?.inconclusiveRuns >= 1 ? x : null; }, 60000);
check('an inconclusive run (the site did not answer) is counted and the incident stays OPEN', !!incon && incon.status === 'open' && incon.id === opened.id);
check('…and it sends nothing: no recovery, no second failure alert', accepted('journey.recovered').length === 0 && accepted('journey.failed').length === 1);
pub.state.mode = 'broken-calendar'; await listen(pub, PUB);

// ================= a passing PREVIEW cannot close the PRODUCTION incident; same pinned version on both sides =================
prev.state.mode = 'ok';   // monitoring stays active: a manual comparison that meets a scheduled run waits for the worker (see test/compare-busy.mjs). The wait (150 tries x 800 ms) outlasts a failing scheduled run on a loaded machine: it is repeated once and can hold the worker well past the former 6 tries
let cmp = { status: 0 };
 await until(async () => { cmp = await api('POST', `/api/flows/${FLOW}/comparisons`); return cmp.status === 202; }, 60000, 300); const cmpDone = await until(async () => { const l = (await api('GET', `/api/flows/${FLOW}/comparisons`)).body?.comparisons?.[0]; return l?.status === 'done' ? l : null; }, 90000);
check('a manual comparison ran: published is broken, preview is fine', cmp.status === 202 && cmpDone?.verdict === 'passing_on_preview', JSON.stringify({ status: cmp.status, v: cmpDone?.verdict, why: cmpDone?.detail?.reason }));
check('both sides ran the same pinned version and the same assertions', !!cmpDone?.published?.result && !!cmpDone?.preview?.result && cmpDone.published.version === cmpDone.preview.version && JSON.stringify(cmpDone.published.result.steps.map((s) => s.assertions.map((a) => a.assertion))) === JSON.stringify(cmpDone.preview.result.steps.map((s) => s.assertions.map((a) => a.assertion))));
await sleep(1500); const still = (await inc('production', 'open'))[0];
check('the preview’s success did NOT close the production incident, and no recovery alert was sent', still?.id === opened.id && still.status === 'open' && accepted('journey.recovered').length === 0 && (await inc('preview')).length === 0);

// ================= restoration: exactly one recovery alert, linked to the original failure =================
pub.state.mode = 'ok';
const rec = await until(async () => (await inc('production', 'recovered'))[0], 60000);
await until(() => accepted('journey.recovered').length === 1, 30000);
check('restoring the target closes the incident after a confirmed pass on the same version and environment', !!rec && rec.id === opened.id && rec.version === 1);
const ra = accepted('journey.recovered')[0];
check('exactly ONE recovery alert, linked to the original failure (same incident, failed step, expected, observed)', accepted('journey.recovered').length === 1 && ra.incidentId === fa.incidentId && ra.originalFailure.failedStep === 'Choose a time' && ra.originalFailure.expected === fa.expected && /closed the failure/.test(ra.text));
const nf = accepted('journey.failed').length; await sleep(7000);
check('further passing checks send nothing more', accepted('journey.recovered').length === 1 && accepted('journey.failed').length === nf && (await wt()).lastOutcome === 'pass');

// ================= releases: the deployment webhook names the release =================
const tok = await api('POST', `/api/projects/${pid}/deploy-token`); const hook = (id) => fetch(`${BASE}/api/projects/${pid}/deployments`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${tok.body.token}` }, body: JSON.stringify({ deploymentId: id, previewUrl: `http://127.0.0.1:${PREV}/` }) }).then((r) => r.status);
prev.state.mode = 'broken-calendar'; const h7 = await hook('rel-7'); const pinc = await until(async () => (await inc('preview', 'open'))[0], 90000);
check('a release that breaks the preview opens a PREVIEW incident and names the release', h7 === 202 && !!pinc && pinc.releaseId === 'rel-7' && pinc.kind === 'regression', JSON.stringify(pinc)?.slice(0, 160));
await until(() => accepted('journey.failed', (x) => x.environment === 'preview').length === 1, 30000); const pf = accepted('journey.failed', (x) => x.environment === 'preview')[0];
check('its alert carries the release id, the preview environment and the failed step', pf.releaseId === 'rel-7' && pf.environment === 'preview' && /rel-7/.test(pf.text) && pf.failedStep === 'Choose a time');
check('the live site (production) is untouched by the preview failure', (await inc('production', 'open')).length === 0);
prev.state.mode = 'ok'; const h8 = await hook('rel-8'); await until(async () => (await inc('preview', 'recovered'))[0], 90000); await until(() => accepted('journey.recovered', (x) => x.environment === 'preview').length === 1, 30000);
const pr = accepted('journey.recovered', (x) => x.environment === 'preview')[0];
check('the next release that fixes it recovers the preview incident with one recovery alert that names both releases', h8 === 202 && pr.recovered.releaseId === 'rel-8' && pr.originalFailure.releaseId === 'rel-7' && pr.incidentId === pf.incidentId && accepted('journey.recovered').length === 2);

// ================= the page =================
await until(async () => (await wt()).lastOutcome === 'pass', 40000);   // a scheduled run that met the release comparison on the worker is inconclusive, which is correct; wait for a clean one
await page.goto(`${BASE}/app/${slug}/projects/${pid}/flows`); await page.getByTestId('monitoring').waitFor({ timeout: 30000 });
// The schedule is still running: a line read while a check is mid-flight says "Running". The panel refreshes itself, so wait for a verdict and judge that one reading.
let watchLine = ''; await until(async () => { watchLine = await page.getByTestId('watch-line').first().innerText(); return /Passed in a/.test(watchLine) && /Next check/.test(watchLine); }, 60000, 500);
check('the Journeys page shows the watch with its last verdict and next check, the incidents with their alerts, and the masked alert address', /Passed in a (scheduled check|manual run|release comparison)/.test(watchLine) && /Next check/.test(watchLine) && (await page.locator('[data-testid=incident][data-status=recovered]').count()) === 2 && !(await page.getByTestId('monitoring').innerText()).includes(SECRET), JSON.stringify({ line: watchLine, recovered: await page.locator('[data-testid=incident][data-status=recovered]').count(), all: await page.locator('[data-testid=incident]').count() }));
check('an incident lists its alerts and how it was distinguished (regression)', /Recovery alert: sent/.test(await page.locator('[data-testid=incident]').first().innerText()) && (await page.locator('[data-testid=incident][data-kind=regression]').count()) === 2);
await page.getByTestId('pause').click(); await page.locator('[data-testid=watch][data-status=paused]').waitFor({ timeout: 15000 }); check('Pause works from the page, and Resume brings it back', /Paused/.test(await page.getByTestId('watch-line').first().innerText()));
await page.getByTestId('resume').click(); await page.locator('[data-testid=watch][data-status=active]').waitFor({ timeout: 15000 });
await b.close();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
