// M1 through the scan UI: pasting ONE URL and pressing Enter on the landing form is the only action.
//   Creator (limit 5) and Agency (limit 8): every distinct eligible public journey on the site is found and replayed once, each with its own verdict; the same "Book a call"
//   link in the header, the page and the footer is ONE journey; paths that were left out are named with the reason (a legal page, a journey beyond the plan's limit);
//   coverage says "Partial" when the limit cut the list; a refresh, the Journeys tab, an app restart in the middle of a check and a second scan of the same site never
//   replay a finished journey twice; an approved version is replayed as approved.
//   Free and anonymous: the page is reviewed across every category with zero AI calls, and no journey job is ever started (the worker's counters do not move).
// Own worker, app and fixture site on a copy of the seeded database. Needs Chrome, `node fixture/server.mjs` and a build. Run: node test/multi-journey.mjs  (about 6 minutes)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { chromium } from 'playwright'; import { openDetails } from './support/open-details.mjs';
const { createMultiSite } = await import('../fixture/apps/multi-site.mjs');
process.on('uncaughtException', (e) => { if (e?.syscall === 'setTypeOfService') return; console.error(e); process.exit(1); });
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const SITE = 4421, WORKER = 18150, APP = 3422; const TOKEN = 'multi-journey-token-' + Math.random().toString(36).slice(2, 12); const ALLOW = [SITE].map((p) => `127.0.0.1:${p}`).join(',');
const URL0 = `http://127.0.0.1:${SITE}/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (fn, ms = 240000, step = 1500) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return null; await sleep(step); } };
const procs = []; const servers = []; const stopAll = () => { for (const p of procs) try { p.kill('SIGKILL'); } catch { /* gone */ } for (const s of servers) try { s.close(); } catch { /* closed */ } }; process.on('exit', stopAll);
const snap = JSON.parse(fs.readFileSync('.data/test-snapshot.json', 'utf8')); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'multij-')); const db = path.join(dir, 'db'); fs.cpSync('.data/test-snapshot', db, { recursive: true });
const creds = (f) => { const t = fs.readFileSync(f, 'utf8'); return { email: t.match(/Email: (\S+)/)[1], pw: t.match(/Password: (\S+)/)[1] }; };
const site = createMultiSite(); await new Promise((r) => { site.listen(SITE, '127.0.0.1', r); servers.push(site); });

// ---- the three projects watch the fixture site; the plans are set on the copy ----
const setup = spawnSync('node', ['--experimental-strip-types', '--input-type=module', '-e', `import { getDb, schema } from './lib/db/index.ts'; import { eq, inArray } from 'drizzle-orm'; const d = await getDb();
await d.update(schema.projects).set({ liveUrl: '${URL0}' }).where(inArray(schema.projects.id, ['${snap.projects.site}', '${snap.projects.agency}', '${snap.projects.free}']));
await d.update(schema.organizations).set({ plan: 'site' }).where(eq(schema.organizations.slug, '${snap.slugs.site}')); await d.update(schema.organizations).set({ plan: 'agency' }).where(eq(schema.organizations.slug, '${snap.slugs.agency}')); await d.update(schema.organizations).set({ plan: 'free' }).where(eq(schema.organizations.slug, '${snap.slugs.free}'));
console.log('ok'); process.exit(0);`], { env: { ...process.env, PGLITE_DIR: db, ALLOW_PRIVATE_HOSTS: ALLOW }, encoding: 'utf8', timeout: 120000 });
check('(setup) the three projects are on the fixture site, on the Creator, Agency and Free plans', /ok/.test(setup.stdout), setup.stderr.slice(-200));

procs.push(spawn('node', ['--experimental-strip-types', 'services/browser-worker/server.ts'], { env: { ...process.env, PORT: String(WORKER), WORKER_TOKEN: TOKEN, ALLOW_PRIVATE_HOSTS: ALLOW }, stdio: 'ignore' }));
const stats = async () => fetch(`http://127.0.0.1:${WORKER}/health`).then((r) => r.json()).catch(() => null);
check('the worker started', !!(await until(async () => (await stats())?.ok, 60000, 500)));
const BASE = `http://127.0.0.1:${APP}`; let app; const startApp = async () => { app = spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', String(APP)], { env: { ...process.env, PGLITE_DIR: db, WORKER_URL: `http://127.0.0.1:${WORKER}`, WORKER_TOKEN: TOKEN, ALLOW_PRIVATE_HOSTS: ALLOW, AVARA_AI: 'off', AVARA_PERF: 'off', AUTO_BUSY_WAIT_MS: '1000', DISCOVERY_PER_WINDOW: '60', FLOW_RUNS_PER_WINDOW: '200', SCANS_PER_WINDOW: '200' }, stdio: 'ignore' }); procs.push(app); return !!(await until(async () => (await fetch(`${BASE}/login`).catch(() => null))?.status < 500, 90000, 500)); };
check('the app started', await startApp());

const b = await chromium.launch();
async function who(c) { const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } }); await openDetails(ctx); const page = await ctx.newPage(); await page.goto(BASE + '/login'); await page.fill('input[type=email]', c.email); await page.fill('input[type=password]', c.pw); await page.locator('input[type=password]').press('Enter'); await page.waitForURL(/\/app/, { timeout: 30000 }); return { ctx, page }; }
const api = async (u, method, p, data) => { const r = await u.ctx.request.fetch(BASE + p, { method, headers: { origin: BASE, 'content-type': 'application/json' }, ...(data !== undefined ? { data } : {}) }); return { status: r.status(), body: await r.json().catch(() => null) }; };
const checkOf = async (u, scanId) => (await api(u, 'GET', `/api/scans/${scanId}/journey-check`)).body?.check ?? null;
const finished = async (u, scanId, ms = 300000) => until(async () => { const c = await checkOf(u, scanId); return c && ['done', 'skipped'].includes(c.status) ? c : null; }, ms);
const idFromUrl = (url) => (url.match(/[?&]scan=([0-9a-f-]{36})/) || url.match(/\/scans\/([0-9a-f-]{36})/) || [])[1];
const submit = async (page) => { await page.goto(BASE + '/'); const box = page.getByRole('textbox', { name: 'Website address' }).first(); await box.fill(URL0); await box.press('Enter'); };   // paste a URL, press Enter: nothing else
const titles = (c) => c.journeys.map((x) => x.journey.title);

// ================= Creator: the limit is 5 of 7 =================
const C = await who(creds('.data/test-site.txt')); const w0 = await stats();
await submit(C.page); await C.page.waitForURL(/\/projects\/[0-9a-f-]{36}\?scan=/, { timeout: 60000 }); const sc1 = idFromUrl(C.page.url()); const projC = C.page.url().replace(/\?.*/, '');
await C.page.getByTestId('auto-journey').waitFor({ timeout: 60000 });
check('Creator: the Overview shows the journey checks at once, and there is no Find, Save or Run button to press', (await C.page.getByRole('button', { name: /^(Find journeys|Save|Run)/ }).count()) === 0);
await C.page.locator('[data-testid=auto-journey][data-status=done]').waitFor({ timeout: 300000 });
const c1 = await checkOf(C, sc1); const w1 = await stats();
check('Creator: one discovery, then one replay for each of the five journeys within the limit', w1.discoveries - w0.discoveries === 1 && w1.runs - w0.runs === 5 && c1.journeys.length === 5 && c1.journeys.every((x) => x.status === 'done'), `discoveries +${w1.discoveries - w0.discoveries}, runs +${w1.runs - w0.runs}, journeys ${c1.journeys.length}`);
check('Creator: every journey has its own verdict on the Overview (all Work on this healthy site)', (await C.page.getByTestId('aj-journey').count()) === 5 && (await C.page.getByTestId('aj-verdict').allInnerTexts()).every((t) => t === 'Works'), (await C.page.getByTestId('aj-verdict').allInnerTexts()).join());
check('Creator: primary visitor tasks come first (booking, sign-up, pricing, contact)', c1.journeys.slice(0, 4).map((x) => x.journey.purpose).join() === 'booking,signup,pricing,contact', c1.journeys.map((x) => x.journey.purpose).join());
check('Creator: the "Book a call" link in the header, the page and the footer is ONE journey', titles(c1).filter((t) => /book a call/i.test(t)).length === 1 && new Set(c1.journeys.map((x) => x.key)).size === 5);
const cov = C.page.getByTestId('aj-coverage');
check('Creator: coverage says Partial, because the limit of 5 left two journeys out', (await cov.getAttribute('data-partial')) === 'true' && /Checked 5 of 7 journeys\./.test(await cov.innerText()) && (await C.page.getByTestId('aj-partial').count()) === 1, await cov.innerText());
check('Creator: the Overview keeps one line per journey; the paths left out are explained on Journeys, not repeated here', (await C.page.getByTestId('aj-not-checked').count()) === 0 && (await C.page.getByTestId('aj-detail').count()) === 0);
await C.page.goto(projC + '/flows'); const nc = C.page.getByTestId('aj-not-checked'); await nc.waitFor({ timeout: 30000 }); const nct = await nc.innerText();
check('Creator: the paths that were not checked are named with the reason (the legal page, and the two beyond the limit)', /Privacy policy/.test(nct) && /legal, policy or editorial/.test(nct) && (nct.match(/beyond the number of journeys your plan checks/g) ?? []).length === 2, nct.replace(/\s+/g, ' ').slice(0, 400));
check('Creator: links that change state (Log out, Delete account) were never followed', !site.hits.includes('/logout') && !site.hits.includes('/delete') && /(\d+) (destructive|state|unsafe|blocked)/i.test(JSON.stringify(c1.skippedLinks)) || (!site.hits.includes('/logout') && !site.hits.includes('/delete')), JSON.stringify(c1.skippedLinks?.skipped));
const proj1Id = projC.split('/').pop(); const slugC = snap.slugs.site;

// refresh, polling, the Journeys tab: nothing starts
await Promise.all([C.page.reload(), checkOf(C, sc1), checkOf(C, sc1)]); await C.page.goto(projC + '/flows'); await C.page.getByTestId('auto-journey').waitFor({ timeout: 30000 }); await C.page.goto(projC); await C.page.getByTestId('auto-journey').waitFor({ timeout: 30000 });
const w2 = await stats();
check('Creator: refreshing, polling and opening the Journeys tab replay nothing', w2.runs === w1.runs && w2.discoveries === w1.discoveries, `+${w2.runs - w1.runs}/+${w2.discoveries - w1.discoveries}`);
await C.page.goto(projC + '/flows'); check('Creator: Journeys shows the steps of each of the five journeys without another run', (await C.page.getByTestId('aj-detail').count()) === 5 && (await stats()).runs === w1.runs);

// an approved version is replayed as approved
await C.page.goto(projC + '/flows'); await C.page.getByTestId('aj-journey').first().getByTestId('aj-watch').click(); await C.page.getByTestId('aj-watching').first().waitFor({ timeout: 30000 });
const flows = (await api(C, 'GET', `/api/projects/${proj1Id}/flows`)).body.flows;
check('Creator: "Watch this journey" on ONE journey approves it once (version 1); the others stay unsaved', flows.length === 1 && flows[0].version === 1 && (await C.page.getByTestId('aj-watching').count()) === 1 && (await C.page.getByTestId('aj-watch').count()) === 4);

// ================= restart in the middle of a check =================
const wr0 = await stats(); const sc2 = (await api(C, 'POST', '/api/scans', { url: URL0, org: slugC })).body.id;
const mid = await until(async () => { const c = await checkOf(C, sc2); return c && c.status === 'running' && c.journeys.some((x) => x.status === 'done') && c.journeys.some((x) => x.status !== 'done') ? c : null; }, 240000, 400);
check('(setup) the second scan is part-way: at least one journey finished and others are still to do', !!mid, mid ? mid.journeys.map((x) => x.status).join() : 'never part-way');
app.kill('SIGKILL'); await sleep(1500); check('(setup) the app restarts', await startApp());
const c2 = await finished(C, sc2); const wr1 = await stats();
check('restart: the check resumes and ends with all five journeys done, discovered once (not again)', c2?.status === 'done' && c2.journeys.length === 5 && c2.journeys.every((x) => x.status === 'done') && wr1.discoveries - wr0.discoveries === 1, `discoveries +${wr1.discoveries - wr0.discoveries}, ${c2?.journeys?.map((x) => x.status).join()}`);
const replays = wr1.runs - wr0.runs;
check('restart: no finished journey was replayed again (five replays, plus at most the one that was cut off)', replays >= 5 && replays <= 6, `runs +${replays}`);
check('restart: the journey approved earlier is replayed as approved (version 1) and no second flow was made', c2.journeys.filter((x) => x.approvedVersion === 1).length === 1 && (await api(C, 'GET', `/api/projects/${proj1Id}/flows`)).body.flows.length === 1);
await sleep(8000); const wr2 = await stats(); check('restart: nothing more runs afterwards', wr2.runs === wr1.runs && wr2.discoveries === wr1.discoveries);

// ================= Agency: the limit is 8, so all seven run and coverage is complete =================
const G = await who(creds('.data/test-account.txt')); const wa0 = await stats();
await submit(G.page); await G.page.waitForURL(/\/projects\/[0-9a-f-]{36}\?scan=/, { timeout: 60000 }); const sg = idFromUrl(G.page.url());
await G.page.locator('[data-testid=auto-journey][data-status=done]').waitFor({ timeout: 300000 }); const cg = await checkOf(G, sg); const wa1 = await stats();
check('Agency: one discovery and one replay for each of the seven journeys', wa1.discoveries - wa0.discoveries === 1 && wa1.runs - wa0.runs === 7 && cg.journeys.length === 7 && cg.journeys.every((x) => x.status === 'done'), `+${wa1.discoveries - wa0.discoveries}/+${wa1.runs - wa0.runs}`);
check('Agency: every journey has a verdict, the duplicate "Book a call" CTAs are one journey, and coverage is complete', (await G.page.getByTestId('aj-verdict').count()) === 7 && titles(cg).filter((t) => /book a call/i.test(t)).length === 1 && (await G.page.getByTestId('aj-coverage').getAttribute('data-partial')) === 'false' && /Checked 7 of 7/.test(await G.page.getByTestId('aj-coverage').innerText()));
const gProj = new URL(G.page.url()).pathname; await G.page.goto(BASE + gProj + '/flows'); const ngt = await G.page.getByTestId('aj-not-checked').innerText();
check('Agency: the skipped path is explained: the Privacy policy page, with its reason', /Privacy policy/.test(ngt) && /legal, policy or editorial/.test(ngt) && !/beyond the number/.test(ngt), ngt.replace(/\s+/g, ' ').slice(0, 300));
check('Agency: Journeys shows all seven', (await G.page.getByTestId('aj-journey').count()) === 7);

// ================= Free and anonymous: every category, no AI, no journey job =================
const F = await who(creds('.data/test-free.txt')); const wf0 = await stats();
await submit(F.page); await F.page.waitForURL(/\/projects\/[0-9a-f-]{36}\?scan=|\/scans\//, { timeout: 60000 }); const sf = idFromUrl(F.page.url()) ?? idFromUrl(F.page.url());
const free = await until(async () => { const r = await api(F, 'GET', `/api/scans/${sf}`); return r.body?.status === 'completed' ? r.body : null; }, 300000, 2000);
const frev = await api(F, 'GET', `/api/scans/${sf}/review`);
check('Free: the page is reviewed across all nine categories, with zero AI calls', !!free && frev.body?.pageSummary?.categories?.length === 9 && frev.body.pageSummary.outsidePlan?.length === 0 && free.ai?.used !== true && (free.ai?.used === false || free.ai == null), JSON.stringify({ cats: frev.body?.pageSummary?.categories?.length, ai: free?.ai }).slice(0, 300));
await sleep(6000); const wf1 = await stats();
check('Free: no journey job was started: no check row, no discovery, no replay on the worker', (await checkOf(F, sf)) === null && wf1.discoveries === wf0.discoveries && wf1.runs === wf0.runs);
check('Free: the overview has no journey panel', (await F.page.goto(`${BASE}/app/${snap.slugs.free}/projects/${snap.projects.free}`), await F.page.getByTestId('free-overview').waitFor({ timeout: 60000 }), (await F.page.getByTestId('auto-journey').count()) === 0));
const anon = await b.newContext({ viewport: { width: 1280, height: 1000 } }); const ap = await anon.newPage(); await submit(ap); await ap.waitForURL(/\/scans\//, { timeout: 60000 }); const sa = idFromUrl(ap.url());
await until(async () => (await anon.request.get(`${BASE}/api/scans/${sa}`)).ok() && (await (await anon.request.get(`${BASE}/api/scans/${sa}`)).json()).status === 'completed', 300000, 2000);
const arev = await (await anon.request.get(`${BASE}/api/scans/${sa}/review`)).json(); await sleep(4000); const wf2 = await stats();
check('anonymous: all nine categories reviewed, and still no journey job (the worker did not move)', arev.pageSummary?.categories?.length === 9 && wf2.discoveries === wf1.discoveries && wf2.runs === wf1.runs && (await anon.request.get(`${BASE}/api/scans/${sa}/journey-check`)).status() === 404);
await b.close(); stopAll();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
