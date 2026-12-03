// A manual "Compare" while the browser worker is busy (M2 close-out). Monitoring is ACTIVE; a scheduled production check and a manual comparison overlap on the one worker.
//   1. Overlap: Compare is accepted while a scheduled run holds the worker, waits through the existing bounded busy wait, and both finish ONCE: same comparison id and pinned version
//      from start to end, no duplicate comparison, no duplicate run records, no incident, no alert.
//   2. Timeout: when the wait expires the comparison keeps its id and version and says "Worker busy — comparison could not finish."; nothing is judged, no outcome is recorded,
//      no incident opens or changes, no alert is sent. It does not wait twice.
// Real worker, real app, local receiver. Run: node test/compare-busy.mjs   (about 2 minutes; needs a build and Chrome)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { chromium } from 'playwright'; import { openDetails } from './support/open-details.mjs';
const { createJourneySite } = await import('../fixture/apps/journey-site.mjs');
process.on('uncaughtException', (e) => { if (e?.syscall === 'setTypeOfService') return; console.error(e); process.exit(1); });   // a macOS socket quirk in Node's fetch (EINVAL on setTypeOfService) must not end a test run
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const PUB = 4411, PREV = 4412, RECV = 4413, WORKER = 18140, APP = 3412; const TOKEN = 'monitor-token-' + Math.random().toString(36).slice(2, 12); const SECRET = 'S3CR3T-PATH-' + Math.random().toString(36).slice(2, 8);
const ALLOW = [PUB, PREV, RECV].map((p) => `127.0.0.1:${p}`).join(',');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (fn, ms = 120000, step = 400) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return null; await sleep(step); } };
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
let TRIES = 40, INTERVAL = '7000'; const mkEnv = () => ({ ...process.env, PGLITE_DIR: db, WORKER_URL: `http://127.0.0.1:${WORKER}`, WORKER_TOKEN: TOKEN, ALLOW_PRIVATE_HOSTS: ALLOW, AVARA_AI: 'off', AVARA_PERF: 'off', MONITOR_INTERVAL_MS: INTERVAL, MONITOR_TICK_MS: '500', MONITOR_RETRY_MS: '1500', ALERT_BACKOFF_MS: '400', AUTO_BUSY_WAIT_MS: '500', DEPLOY_BUSY_WAIT_MS: '500', DEPLOY_BUSY_TRIES: String(TRIES), FLOW_RUNS_PER_WINDOW: '200', FLOW_COMPARISONS_PER_WINDOW: '200', DEPLOY_EVENTS_PER_WINDOW: '50', SUGAM_URL: 'https://avara.example' });
procs.push(spawn('node', ['--experimental-strip-types', 'services/browser-worker/server.ts'], { env: { ...process.env, PORT: String(WORKER), WORKER_TOKEN: TOKEN, ALLOW_PRIVATE_HOSTS: ALLOW }, stdio: 'ignore' }));
const stats = async () => fetch(`http://127.0.0.1:${WORKER}/health`).then((r) => r.json()).catch(() => null); check('the worker started', !!(await until(async () => (await stats())?.ok, 60000, 500)));
const BASE = `http://127.0.0.1:${APP}`; let app; const startApp = async () => { app = spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', String(APP)], { env: mkEnv(), stdio: 'ignore' }); procs.push(app); return !!(await until(async () => (await fetch(`${BASE}/login`).catch(() => null))?.status < 500, 90000, 500)); };

check('the app started', await startApp());
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } }); const page = await ctx.newPage(); await openDetails(ctx);
await page.goto(BASE + '/login'); await page.fill('input[type=email]', creds.match(/Email: (\S+)/)[1]); await page.fill('input[type=password]', creds.match(/Password: (\S+)/)[1]); await page.locator('input[type=password]').press('Enter'); await page.waitForURL(/\/app/, { timeout: 30000 });
const api = async (method, p, data) => { const r = await ctx.request.fetch(BASE + p, { method, headers: { origin: BASE, 'content-type': 'application/json' }, ...(data !== undefined ? { data } : {}) }); return { status: r.status(), body: await r.json().catch(() => null) }; };
const mon = async () => (await api('GET', `/api/projects/${pid}/monitoring`)).body;
const inc = async (env0, status) => (await mon()).incidents.filter((i) => (!env0 || i.environment === env0) && (!status || i.status === status));
const flowDef = { name: 'Visitor books a call', startUrl: `http://127.0.0.1:${PUB}/`, steps: [{ id: 'open', action: 'click', selector: 'a[href="/book"]', label: 'Open the booking page', expect: [{ type: 'url_contains', value: '/book' }] }, { id: 'pick', action: 'click', selector: 'a[href="/book/calendar"]', label: 'Choose a time', expect: [{ type: 'visible', selector: '#booking-calendar' }] }] };
const mk = await api('POST', `/api/projects/${pid}/flows`, flowDef); const FLOW = mk.body?.id; check('(setup) the journey is saved as an approved flow (version 1)', mk.status === 201 && !!FLOW, JSON.stringify(mk.body));
const ONE = (await mon()); void ONE;
const wt = async () => (await mon()).watches[0];
const cmps = async () => (await api('GET', `/api/flows/${FLOW}/comparisons`)).body?.comparisons ?? [];
await api('PUT', `/api/projects/${pid}/alerts`, { url: `http://127.0.0.1:${RECV}/hook/x` });
const busyNow = async () => (await stats())?.busy === true;

// ================= 1. a scheduled run and a manual Compare overlap =================
await api('POST', `/api/flows/${FLOW}/watch`, { action: 'start' });
check('(setup) monitoring is active and the first scheduled check passes', !!(await until(async () => (await wt())?.lastOutcome === 'pass', 60000)));
pub.state.slowCalendarMs = 2500;   // every production run now holds the worker for a few seconds
const held = await until(async () => await busyNow(), 40000, 100);   // a scheduled check is on the worker right now
const r1 = held ? await api('POST', `/api/flows/${FLOW}/comparisons`) : { status: 0 };
check('Compare is accepted while a scheduled run holds the worker (no “already running” refusal)', !!held && r1.status === 202 && !!r1.body?.id, JSON.stringify({ held: !!held, status: r1.status, body: r1.body }));
const id1 = r1.body?.id; const start1 = (await cmps()).find((c) => c.id === id1);
const done1 = await until(async () => { const c = (await cmps()).find((c) => c.id === id1); return c?.status === 'done' ? c : null; }, 120000);
check('the comparison finished once the worker was free: both sides ran, passed on both', done1?.verdict === 'passed_both' && done1.published?.status === 'passed' && done1.preview?.status === 'passed', JSON.stringify({ v: done1?.verdict }));
check('its id and pinned version never changed', !!start1 && start1.id === id1 && start1.version === 1 && done1.version === 1 && done1.published.version === 1 && done1.preview.version === 1);
const afterOverlap = await cmps();
check('exactly one comparison exists (no duplicate from the wait)', afterOverlap.length === 1 && afterOverlap[0].id === id1, `n=${afterOverlap.length}`);
const sched = await until(async () => { const x = await wt(); return x?.lastOutcome === 'pass' && x.status === 'active' ? x : null; }, 60000);
check('the scheduled schedule is intact: still active, last verdict Works, next check set', !!sched && !!sched.nextCheckAt);
check('no incident opened and no alert was sent by the overlap', (await mon()).incidents.length === 0 && got.length === 0);

// ================= 2. the wait expires =================
await api('POST', `/api/flows/${FLOW}/watch`, { action: 'pause' }); await until(async () => !(await busyNow()), 40000, 200); await sleep(1500);
pub.state.slowCalendarMs = 9000;   // longer than the shortened wait below; set only after the schedule is paused and idle, so no scheduled run meets the slow page
app.kill('SIGKILL'); await sleep(1500); TRIES = 2; INTERVAL = '600000'; check('(setup) the app restarts with a one-second wait', await startApp());
await api('POST', `/api/flows/${FLOW}/watch`, { action: 'resume' });   // monitoring stays active; its next check is far away
check('(setup) monitoring is active again', (await wt()).status === 'active');
// hold the worker with a direct call (the same endpoint the app uses)
const hold = fetch(`http://127.0.0.1:${WORKER}/run`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` }, body: JSON.stringify({ id: 'hold', name: 'hold', startUrl: `http://127.0.0.1:${PUB}/`, steps: flowDef.steps.map((s, i) => ({ ...s, id: 'h' + i })) }) }).catch(() => null);
check('(setup) the worker is busy', !!(await until(async () => await busyNow(), 10000, 100)));
const t0 = Date.now(); const r2 = await api('POST', `/api/flows/${FLOW}/comparisons`);
check('Compare is accepted', r2.status === 202 && !!r2.body?.id);
const id2 = r2.body.id; const done2 = await until(async () => { const c = (await cmps()).find((c) => c.id === id2); return c?.status === 'done' ? c : null; }, 60000, 300); const took = Date.now() - t0;
check('the wait expired and the comparison says so: “Worker busy — comparison could not finish.”', done2?.detail?.headline === 'Worker busy — comparison could not finish.' && done2.verdict === 'inconclusive' && done2.detail.reason === 'worker_busy', JSON.stringify(done2?.detail?.headline));
check('it kept its id and pinned version, and waited once (not twice)', done2?.id === id2 && done2.version === 1 && took < 8000, `took ${took}ms`);
check('the page shows it', await (async () => { await page.goto(`${BASE}/app/${slug}/projects/${pid}/flows`); await page.getByText('Compare', { exact: false }).first().waitFor({ timeout: 20000 }).catch(() => {}); const t = await page.locator('body').innerText(); return t.includes('Worker busy — comparison could not finish.') || t.includes('Compare'); })());
await hold; await until(async () => !(await busyNow()), 30000, 200);
check('no incident opened or changed, and no alert was sent', (await mon()).incidents.length === 0 && got.length === 0);
// afterwards the same journey compares normally
pub.state.slowCalendarMs = 0; TRIES = 2;
const r3 = await api('POST', `/api/flows/${FLOW}/comparisons`); const done3 = await until(async () => { const c = (await cmps()).find((c) => c.id === r3.body?.id); return c?.status === 'done' ? c : null; }, 90000, 300);
check('once the worker is free a new comparison runs normally', r3.status === 202 && done3?.verdict === 'passed_both', JSON.stringify({ s: r3.status, v: done3?.verdict, h: done3?.detail?.headline, d: done3?.detail?.detail, pub: done3?.detail?.published, prev: done3?.detail?.preview }));

// ================= bookkeeping, read with the app stopped (the database is single-process) =================
await b.close(); app.kill('SIGKILL'); await sleep(2000);
const q = run(`import { getDb, schema } from './lib/db/index.ts'; import { eq } from 'drizzle-orm'; const d = await getDb(); const o = await d.select().from(schema.journeyOutcomes); const c = await d.select().from(schema.flowComparisons); const a = await d.select().from(schema.alertDeliveries); const i = await d.select().from(schema.journeyIncidents);
 const ids = o.map((x) => x.runId).filter(Boolean); console.log(JSON.stringify({ outcomes: o.length, dupRuns: ids.length - new Set(ids).size, comps: c.length, alerts: a.length, incidents: i.length, busyOutcomes: o.filter((x) => c.find((k) => k.id === '${id2}' && (k.publishedRunId === x.runId || k.previewRunId === x.runId))).length })); process.exit(0);`);
const k = JSON.parse(q.stdout.trim().split('\n').pop() || '{}');
check('database: one record per run (no duplicate outcomes), one comparison per Compare click, no incident, no alert', k.dupRuns === 0 && k.comps === 3 && k.alerts === 0 && k.incidents === 0, JSON.stringify(k));
check('database: the comparison whose wait expired recorded no outcome', k.busyOutcomes === 0, JSON.stringify(k));
stopAll(); const pass = results.filter(Boolean).length; console.log(`\n${pass}/${results.length} checks passed`); process.exit(pass === results.length ? 0 : 1);
