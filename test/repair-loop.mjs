// M3 through the UI: Find the problem -> understand why -> fix it in your builder -> prove it is fixed -> prove you did not break something else.
//   A Creator project is scanned healthy; the owner approves the Pricing journey and tightens what success means (the page must say its plan sentence: version 2). The site then changes that
//   sentence. The next scan replays the approved version and Pricing is Broken, with the failed condition named in plain words and a fix written from it for the tool the person builds with.
//   The tool is remembered on the server: for the journey, for the project (the journey's own choice wins), and for a single finding of a page report. "Verify repair" replays the SAME approved
//   version plus one adjacent journey that worked: not fixed -> "Target still failing"; fixed but a link the neighbour needs was removed -> "Adjacent journey newly failing"; fixed properly ->
//   "Target fixed" and "Adjacent journey still works". A double press does not start two, a busy worker ends as "Worker busy — verification could not finish." (nothing judged), a restart
//   interrupts and one press starts exactly one new verification. Free has no journey verification; builder choice is for project members only.
//   The same loop works on a saved flow on the saved journey itself: the failed Pricing flow explains itself, offers the fix, and Verify repair compares with the original failure and the saved Contact flow.
// Own worker, app and fixture site on a copy of the seeded database. Needs Chrome and a build. Run: node test/repair-loop.mjs  (about 8 minutes)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { chromium } from 'playwright'; import { openDetails } from './support/open-details.mjs';
const { createMultiSite } = await import('../fixture/apps/multi-site.mjs');
process.on('uncaughtException', (e) => { if (e?.syscall === 'setTypeOfService') return; console.error(e); process.exit(1); });
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const SITE = 4441, WORKER = 18160, APP = 3424; const TOKEN = 'repair-loop-token-' + Math.random().toString(36).slice(2, 12); const ALLOW = `127.0.0.1:${SITE}`; const URL0 = `http://127.0.0.1:${SITE}/`;
const PLAN_SENTENCE = 'Simple plans for every team.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (fn, ms = 240000, step = 1500) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return null; await sleep(step); } };
const procs = []; const servers = []; const stopAll = () => { for (const p of procs) try { p.kill('SIGKILL'); } catch { /* gone */ } for (const s of servers) try { s.close(); } catch { /* closed */ } }; process.on('exit', stopAll);
const snap = JSON.parse(fs.readFileSync('.data/test-snapshot.json', 'utf8')); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'repair-')); const db = path.join(dir, 'db'); fs.cpSync('.data/test-snapshot', db, { recursive: true });
const creds = (f) => { const t = fs.readFileSync(f, 'utf8'); return { email: t.match(/Email: (\S+)/)[1], pw: t.match(/Password: (\S+)/)[1] }; };
const site = createMultiSite(); await new Promise((r) => { site.listen(SITE, '127.0.0.1', r); servers.push(site); });

const setup = spawnSync('node', ['--experimental-strip-types', '--input-type=module', '-e', `import { getDb, schema } from './lib/db/index.ts'; import { eq, inArray } from 'drizzle-orm'; const d = await getDb();
await d.update(schema.projects).set({ liveUrl: '${URL0}' }).where(inArray(schema.projects.id, ['${snap.projects.site}', '${snap.projects.free}']));
await d.update(schema.organizations).set({ plan: 'site' }).where(eq(schema.organizations.slug, '${snap.slugs.site}')); await d.update(schema.organizations).set({ plan: 'free' }).where(eq(schema.organizations.slug, '${snap.slugs.free}'));
console.log('ok'); process.exit(0);`], { env: { ...process.env, PGLITE_DIR: db, ALLOW_PRIVATE_HOSTS: ALLOW }, encoding: 'utf8', timeout: 120000 });
check('(setup) the Creator and Free projects watch the fixture site', /ok/.test(setup.stdout), setup.stderr.slice(-200));

procs.push(spawn('node', ['--experimental-strip-types', 'services/browser-worker/server.ts'], { env: { ...process.env, PORT: String(WORKER), WORKER_TOKEN: TOKEN, ALLOW_PRIVATE_HOSTS: ALLOW }, stdio: 'ignore' }));
const stats = async () => fetch(`http://127.0.0.1:${WORKER}/health`).then((r) => r.json()).catch(() => null);
check('the worker started', !!(await until(async () => (await stats())?.ok, 60000, 500)));
const idle = () => until(async () => { const s = await stats(); return s && !s.busy; }, 60000, 300);
const BASE = `http://127.0.0.1:${APP}`; let app; const startApp = async () => { app = spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', String(APP)], { env: { ...process.env, PGLITE_DIR: db, WORKER_URL: `http://127.0.0.1:${WORKER}`, WORKER_TOKEN: TOKEN, ALLOW_PRIVATE_HOSTS: ALLOW, AVARA_AI: 'off', AVARA_PERF: 'off', AUTO_BUSY_WAIT_MS: '1000', MONITOR_INTERVAL_MS: '600000', DISCOVERY_PER_WINDOW: '60', FLOW_RUNS_PER_WINDOW: '300', SCANS_PER_WINDOW: '200' }, stdio: 'ignore' }); procs.push(app); return !!(await until(async () => (await fetch(`${BASE}/login`).catch(() => null))?.status < 500, 90000, 500)); };
check('the app started', await startApp());

const b = await chromium.launch();
async function who(c, { closed = false } = {}) { const ctx = await b.newContext({ viewport: { width: 1280, height: 1100 } }); if (!closed) await openDetails(ctx); const page = await ctx.newPage(); await page.goto(BASE + '/login'); await page.fill('input[type=email]', c.email); await page.fill('input[type=password]', c.pw); await page.locator('input[type=password]').press('Enter'); await page.waitForURL(/\/app/, { timeout: 30000 }); return { ctx, page }; }
const api = async (u, method, p, data, headers = {}) => { const r = await u.ctx.request.fetch(BASE + p, { method, headers: { origin: BASE, 'content-type': 'application/json', ...headers }, ...(data !== undefined ? { data } : {}) }); return { status: r.status(), body: await r.json().catch(() => null) }; };
const checkOf = async (u, scanId) => (await api(u, 'GET', `/api/scans/${scanId}/journey-check`)).body?.check ?? null;
const finished = (u, scanId, ms = 300000) => until(async () => { const c = await checkOf(u, scanId); return c && ['done', 'skipped'].includes(c.status) ? c : null; }, ms);
const idFromUrl = (url) => (url.match(/[?&]scan=([0-9a-f-]{36})/) || url.match(/\/scans\/([0-9a-f-]{36})/) || [])[1];
const submit = async (page) => { await page.goto(BASE + '/'); const box = page.getByRole('textbox', { name: 'Website address' }).first(); await box.fill(URL0); await box.press('Enter'); };
const ofPurpose = (c, p) => c.journeys.find((x) => x.journey.purpose === p);
const builders = (u, pid) => api(u, 'GET', `/api/projects/${pid}/builder`).then((r) => r.body);

// ================= 1. a healthy scan, then the owner approves Pricing and says what success means =================
const C = await who(creds('.data/test-site.txt')); const PID = snap.projects.site; const slugC = snap.slugs.site;
await submit(C.page); await C.page.waitForURL(/\/projects\/[0-9a-f-]{36}\?scan=/, { timeout: 60000 }); const sc1 = idFromUrl(C.page.url()); const projC = C.page.url().replace(/\?.*/, ''); const J = projC + '/flows';   // verdicts are on the Overview; the fix and Verify repair open on Journeys
await C.page.locator('[data-testid=auto-journey][data-status=done]').waitFor({ timeout: 300000 }); const c1 = await checkOf(C, sc1);
await C.page.goto(J); await C.page.getByTestId('aj-journey').first().waitFor({ timeout: 60000 });
check('a healthy site: every journey Works, so nothing offers a repair', c1.journeys.length === 5 && c1.journeys.every((x) => x.verdict === 'works') && (await C.page.getByTestId('aj-repair').count()) === 0);
await C.page.getByTestId('aj-journey').filter({ has: C.page.getByTestId('aj-goal').filter({ hasText: /pricing/i }) }).first().getByTestId('aj-watch').click(); await C.page.getByTestId('aj-watching').first().waitFor({ timeout: 30000 });
const flow = (await api(C, 'GET', `/api/projects/${PID}/flows`)).body.flows[0];
const v2 = await api(C, 'POST', `/api/flows/${flow.id}/versions`, { success: [{ type: 'url_contains', value: '/pricing' }, { type: 'text_contains', text: PLAN_SENTENCE }], note: 'The pricing page must say its plan sentence' });
const contactTitle = c1.journeys.find((x) => x.journey.purpose === 'contact').journey.title;
await C.page.getByTestId('aj-journey').filter({ has: C.page.getByTestId('aj-goal').filter({ hasText: contactTitle }) }).first().getByTestId('aj-watch').click(); await C.page.getByTestId('aj-watching').nth(1).waitFor({ timeout: 30000 });
const flowC = (await api(C, 'GET', `/api/projects/${PID}/flows`)).body.flows.find((f) => f.id !== flow.id);
check('the owner approves Pricing (version 1) and then says what success means: the page must say its plan sentence (version 2)', flow.version === 1 && v2.status === 201 && v2.body.version === 2, JSON.stringify(v2.body));

// ================= 2. the site changes that sentence; the next scan finds the problem =================
site.state.copy['/pricing'] = 'Plans are coming soon.';
await submit(C.page); await C.page.waitForURL(/\/projects\/[0-9a-f-]{36}\?scan=/, { timeout: 60000 }); const sc2 = idFromUrl(C.page.url());
await C.page.locator('[data-testid=auto-journey][data-status=done]').waitFor({ timeout: 300000 }); const c2 = await checkOf(C, sc2); const P = ofPurpose(c2, 'pricing'); const KEY = P.key;
check('Find: Pricing is Broken and every other journey Works', P.verdict === 'broken' && c2.journeys.filter((x) => x.verdict === 'works').length === 4, c2.journeys.map((x) => `${x.journey.purpose}:${x.verdict}`).join());
check('Find: the approved version (2) was the one replayed, and its success condition is the expected result', P.approvedVersion === 2 && P.expected.some((e) => e.includes(PLAN_SENTENCE)), JSON.stringify(P.expected));
// the Overview names the one problem and its link opens that journey; nothing else on Journeys is open until asked for
const Q = await who(creds('.data/test-site.txt'), { closed: true }); await Q.page.goto(projC); await Q.page.getByTestId('top-problem').getByTestId('view-fix').waitFor({ timeout: 60000 });
check('Find: the Overview shows one problem (the broken journey) and no repair panel of its own', /Pricing/i.test(await Q.page.getByTestId('top-problem').innerText()) && (await Q.page.getByTestId('aj-repair').count()) === 0);
await Q.page.getByTestId('top-problem').getByTestId('view-fix').click(); await Q.page.waitForURL(/flows\?journey=/); await Q.page.getByTestId('aj-repair').waitFor({ state: 'visible', timeout: 60000 });
check('Find: "View failed step" opens only that journey, with its fix', (await Q.page.locator('[data-testid=aj-journey] > details[open]').count()) === 1 && (await Q.page.locator('[data-testid=aj-repair]:visible').count()) === 1);
await Q.ctx.close();
await C.page.goto(J); const card = C.page.getByTestId('aj-journey').filter({ has: C.page.getByTestId('aj-goal').filter({ hasText: /pricing/i }) }).first(); await card.getByTestId('aj-repair').waitFor({ timeout: 60000 });
check('Find: only the broken journey offers a repair', (await C.page.getByTestId('aj-repair').count()) === 1 && (await card.getByTestId('aj-verdict').innerText()) === 'Broken');
const why = await card.getByTestId('aj-why-text').innerText();
check('Why: the failed condition is named in plain words, with what the page said instead', P.failure?.kind === 'missing_text' && why.includes(PLAN_SENTENCE) && /did not/.test(why) && /Plans are coming soon/.test(await card.getByTestId('aj-repair').innerText()), why.slice(0, 200));

{ const W = await C.ctx.newPage(); await W.goto(`${BASE}/app/${slugC}`); const att = W.getByTestId('attention-journey'); await att.waitFor({ timeout: 60000 });
  check('the workspace home leads with the journey visitors cannot finish, and links to its failed step', /Pricing/i.test(await att.innerText()) && /flows\?(journey|flow)=/.test(await att.getByRole('link').getAttribute('href')), await att.innerText());
  await W.goto(projC + '/ready'); const rd = await W.locator('main').innerText(); check('Ready to launch never says a journey the scan just checked "has not been run yet"', !/Pricing[^\n]*has not been run yet/i.test(rd), rd.match(/.{0,80}run yet.{0,20}/)?.[0] ?? '');
  await W.close(); }
// ================= 3. the fix, in the person's builder =================
const rep = card.getByTestId('aj-repair'); const sel = card.getByTestId('aj-builder');
check('Fix: nothing is saved yet, so the choice is open', (await card.getByTestId('aj-builder-source').getAttribute('data-source')) === '' && (await builders(C, PID)).project === null);
const pickTool = async (id) => { await sel.selectOption(id); await card.getByTestId('aj-builder-saved').waitFor({ timeout: 15000 }); await sleep(150); };
await pickTool('framer'); const steps = await card.getByTestId('aj-fix-steps').innerText();
check('Fix, Framer: the editor’s own steps, naming the sentence to restore (no prompt)', (await card.getByTestId('aj-fix-steps').locator('li').count()) >= 4 && steps.includes(PLAN_SENTENCE) && /Preview/.test(steps) && (await card.getByTestId('aj-fix-text').count()) === 0);
await pickTool('lovable'); const lov = await card.getByTestId('aj-fix-text').innerText();
check('Fix, Lovable: a paste-ready prompt built from the failed condition, with how it is proved', lov.includes(PLAN_SENTENCE) && /Change nothing else/.test(lov) && /Check: Press Verify repair/.test(lov) && /Contact/.test(lov) && /Evidence: /.test(lov) && /Expected: The page says/.test(lov) && /Constraints: .*weaken the success condition/.test(lov) && (await rep.innerText()).includes('In Lovable chat, paste'), lov.slice(0, 160));
await pickTool('nextjs'); const code = await card.getByTestId('aj-fix-code').innerText();
check('Fix, every tool: the evidence, what should happen and what the fix must not do are shown beside it', /Plans are coming soon/.test(await card.getByTestId('aj-fact-evidence').innerText()) && (await card.getByTestId('aj-fact-expected').innerText()).includes(PLAN_SENTENCE) && (await card.getByTestId('aj-fact-constraints').locator('li').count()) === 3 && /Constraints: /.test(steps));
check('Fix, Next.js: the change in code, and where it goes', code.includes(`<h1>${PLAN_SENTENCE}</h1>`) && /app\/layout\.tsx/.test(await card.getByTestId('aj-fix-where').innerText()));
check('the choice for this journey is saved on the server (not only in this browser)', (await builders(C, PID)).findings[`journey:${KEY}`] === 'nextjs' && (await builders(C, PID)).project === null);
await card.getByTestId('aj-builder-project').click(); await card.getByTestId('aj-builder-saved').filter({ hasText: /default for every fix in this project/ }).waitFor({ timeout: 15000 });
await pickTool('cursor');
const bs = await builders(C, PID);
check('per project and per finding: the project default is Next.js, and this journey’s own choice (Cursor) wins', bs.project === 'nextjs' && bs.findings[`journey:${KEY}`] === 'cursor');
const C2 = await who(creds('.data/test-site.txt')); await C2.page.goto(J); const sel2 = C2.page.getByTestId('aj-journey').filter({ has: C2.page.getByTestId('aj-goal').filter({ hasText: /pricing/i }) }).first();
await sel2.getByTestId('aj-repair').waitFor({ timeout: 60000 });
check('a fresh browser (nothing remembered locally) opens the same journey in Cursor, saved for this journey', (await sel2.getByTestId('aj-builder').inputValue()) === 'cursor' && (await sel2.getByTestId('aj-builder-source').getAttribute('data-source')) === 'finding');
await C2.ctx.close();

// ================= 4. prove it: not fixed yet =================
await C.page.goto(J); const cardE = C.page.getByTestId('aj-journey').filter({ has: C.page.getByTestId('aj-goal').filter({ hasText: /pricing/i }) }).first(); await cardE.getByTestId('aj-repair').waitFor({ timeout: 60000 });
const w0 = await stats(); await cardE.getByTestId('aj-verify').click(); await cardE.getByTestId('aj-verifying').waitFor({ timeout: 30000 });
const running = (await checkOf(C, sc2)).journeys.find((x) => x.key === KEY).repair; const dup = await api(C, 'POST', `/api/scans/${sc2}/journey-check/repair`, { journeyId: P.id, tool: 'cursor' });
check('a second press while it runs returns the same verification and starts nothing new', running?.status === 'running' && dup.status === 200 && dup.body?.already === true && dup.body?.repairId === running.id, JSON.stringify(dup.body));
const resE = cardE.getByTestId('aj-repair-result'); await resE.waitFor({ timeout: 240000 }); const w1 = await stats(); await idle();
check('Verify, before the site is fixed: "Target still failing"', (await resE.getAttribute('data-outcome')) === 'not_fixed' && (await resE.getAttribute('data-target')) === 'still_failing' && /Target still failing/.test(await cardE.getByTestId('aj-target-result').innerText()), await resE.innerText());
check('Verify: the neighbouring journey (Contact, the next one that worked) was re-checked and still works', /Adjacent journey still works: Contact/.test(await cardE.getByTestId('aj-adjacent-result').innerText()) && (await resE.getAttribute('data-adjacent')) === 'still_passing');
check('Verify: the approved version 2 was replayed, no discovery ran, and only this journey and its neighbour were replayed (the failed one once more to confirm it)', /approved version 2/.test(await resE.innerText()) && w1.discoveries === w0.discoveries && w1.runs - w0.runs >= 3 && w1.runs - w0.runs <= 4, `runs +${w1.runs - w0.runs}`);

// ================= 4b. the same loop on a saved flow on the saved journey itself (a flow whose last run failed) =================
const runFlow = async (id) => { await api(C, 'POST', `/api/flows/${id}/runs`); return until(async () => { const r = (await api(C, 'GET', `/api/flows/${id}/runs`)).body?.runs?.[0]; return r && r.status !== 'running' ? r : null; }, 180000, 1000); };
const rp = await runFlow(flow.id); const rc = await runFlow(flowC.id); await idle();
check('(setup) the saved Pricing flow fails its run on the changed site and the saved Contact flow passes', rp?.status === 'failed' && rc?.status === 'passed', `${rp?.status}/${rc?.status}`);
{ // one status, one source, one time: a manual run is called that, and the schedule never says "not run yet" beside it
  const M = await C.ctx.newPage(); await M.goto(projC + '/flows'); const line = M.getByTestId('flow-row').filter({ has: M.locator('p.truncate', { hasText: flow.name }) }).getByTestId('watch-line'); await line.waitFor({ timeout: 60000 }); const t = (await line.innerText()).replace(/\s+/g, ' ');
  check('a saved journey row states one result with its source and time, then its schedule: never "Failed" beside "not run yet"', /Failed in a manual run, \w{3} \d+/.test(t) && /(First scheduled|Next) check/.test(t) && !/not run yet|Last:/i.test(t), t);
  await M.close(); }
const FP = await C.ctx.newPage(); await FP.goto(projC + '/flows'); const rowP = FP.getByTestId('flow-row').filter({ has: FP.locator('p.truncate', { hasText: flow.name }) }); const rowC = FP.getByTestId('flow-row').filter({ has: FP.locator('p.truncate', { hasText: flowC.name }) });
const openRow = async () => { await rowP.getByRole('button', { name: /^(Why and how to fix|Last result)$/ }).first().click(); };
await openRow(); await rowP.getByTestId('aj-repair').waitFor({ timeout: 60000 });
const fwhy = await rowP.getByTestId('aj-why-text').innerText();
check('Saved flow: the failed run is explained in plain words, and only the failed flow offers a fix', fwhy.includes(PLAN_SENTENCE) && /did not/.test(fwhy) && (await rowC.getByTestId('aj-repair').count()) === 0 && (await FP.getByTestId('flow-fix').count()) === 1, fwhy.slice(0, 160));
check('Saved flow: the fix opens in the project’s tool (Next.js) and names the sentence to restore', (await rowP.getByTestId('aj-builder').inputValue()) === 'nextjs' && (await rowP.getByTestId('aj-builder-source').getAttribute('data-source')) === 'project' && (await rowP.getByTestId('aj-fix-code').innerText()).includes(`<h1>${PLAN_SENTENCE}</h1>`));
await rowP.getByTestId('aj-builder').selectOption('framer'); await rowP.getByTestId('aj-builder-saved').waitFor({ timeout: 15000 });
check('Saved flow: a different tool gives that tool’s steps, saved for this flow only', (await rowP.getByTestId('aj-fix-steps').innerText()).includes(PLAN_SENTENCE) && (await builders(C, PID)).findings[`journey:flow:${flow.id}`] === 'framer' && (await builders(C, PID)).project === 'nextjs');
await rowP.getByTestId('aj-verify').click(); const fN = rowP.locator('[data-testid=aj-repair-result][data-outcome=not_fixed]'); await fN.waitFor({ timeout: 240000 }); await idle();
check('Saved flow, site still broken: "Target still failing"; the saved Contact flow, which passed, was re-checked and still works', /Target still failing/.test(await rowP.getByTestId('aj-target-result').innerText()) && /Adjacent journey still works: /.test(await rowP.getByTestId('aj-adjacent-result').innerText()) && (await rowP.getByTestId('aj-adjacent-result').innerText()).includes(flowC.name));

// ---- acceptance: changing the assertion must never silently turn the original failure into a pass ----
const v3 = await api(C, 'POST', `/api/flows/${flow.id}/versions`, { success: [{ type: 'url_contains', value: '/pricing' }], note: 'loosened after the failure' });
check('(setup) after the failure the owner loosens what success means: the page no longer has to say its plan sentence (version 3)', v3.status === 201 && v3.body.version === 3, JSON.stringify(v3.body));
await FP.reload(); await openRow(); await rowP.getByTestId('aj-verify').click(); await rowP.locator('[data-testid=aj-repair-result][data-outcome=not_fixed]').filter({ has: FP.getByTestId('aj-assertion-changed') }).waitFor({ timeout: 240000 }); await idle();
const loose = await rowP.getByTestId('aj-repair-result').innerText();
check('loosened condition: the repair is still judged against the ORIGINAL one (version 2): "Target still failing", never a pass', /Target still failing/.test(loose) && /Replayed approved version 2, the version that failed/.test(loose) && !/Target fixed/.test(loose), loose.replace(/\s+/g, ' ').slice(0, 260));
check('loosened condition: the change is made visible (version 2 → 3) and the person is told how to check the new condition', /version 2 → 3/.test(await rowP.getByTestId('aj-assertion-changed').innerText()) && /run the journey again/.test(await rowP.getByTestId('aj-assertion-changed').innerText()));

// ================= 5. a "fix" that mends Pricing but takes out the Contact link =================
site.state.copy = {}; site.state.removed.add('/contact');
const w2 = await stats(); await cardE.getByTestId('aj-verify').click();
const resF = cardE.locator('[data-testid=aj-repair-result][data-outcome=fixed_but_regressed]'); await resF.waitFor({ timeout: 240000 }); await idle(); const w3 = await stats();
check('Prove it is fixed: "Target fixed"', /Target fixed/.test(await cardE.getByTestId('aj-target-result').innerText()) && (await resF.getAttribute('data-target')) === 'fixed');
check('the journey card shows the same notice: the approved version changed after the failure and the original condition was judged', /version 2 → 3/.test(await cardE.getByTestId('aj-assertion-changed').innerText()));
check('Prove nothing else broke: "Adjacent journey newly failing: Contact"', /Adjacent journey newly failing: Contact/.test(await cardE.getByTestId('aj-adjacent-result').innerText()) && (await resF.getAttribute('data-adjacent')) === 'regressed' && /another journey that worked before is now failing/.test(await cardE.getByTestId('aj-repair-message').innerText()), await resF.innerText());
check('the repaired journey was replayed once and its failing neighbour twice (a failure is confirmed once)', w3.runs - w2.runs === 3 && w3.discoveries === w2.discoveries, `runs +${w3.runs - w2.runs}`);

await rowP.getByTestId('aj-verify').click(); const fR = rowP.locator('[data-testid=aj-repair-result][data-outcome=fixed_but_regressed]'); await fR.waitFor({ timeout: 240000 }); await idle();
check('Saved flow, Pricing mended but Contact’s link gone: "Target fixed" and "Adjacent journey newly failing"', /Target fixed/.test(await rowP.getByTestId('aj-target-result').innerText()) && /Adjacent journey newly failing: /.test(await rowP.getByTestId('aj-adjacent-result').innerText()));
check('Saved flow: the verification is also a run of that flow, so its last result now says Passed, and the proof stays on screen', /Passed/i.test(await rowP.innerText()) && (await rowP.getByTestId('aj-repair-result').getAttribute('data-outcome')) === 'fixed_but_regressed');

// ================= 6. the real fix =================
site.state.removed.delete('/contact'); const w4 = await stats(); await cardE.getByTestId('aj-verify').click();
const resG = cardE.locator('[data-testid=aj-repair-result][data-outcome=fixed_clean]'); await resG.waitFor({ timeout: 240000 }); await idle(); const w5 = await stats();
check('fixed properly: "Target fixed" and "Adjacent journey still works: Contact"', /Target fixed/.test(await cardE.getByTestId('aj-target-result').innerText()) && /Adjacent journey still works: Contact/.test(await cardE.getByTestId('aj-adjacent-result').innerText()) && /Fixed\./.test(await cardE.getByTestId('aj-repair-message').innerText()), await resG.innerText());
check('both journeys passed first time, so each ran once', w5.runs - w4.runs === 2, `runs +${w5.runs - w4.runs}`);
check('after a clean verification the row says it is fixed since the scan; the scan’s own verdict stays on record, with the proof under it', (await cardE.getByTestId('aj-verdict').innerText()) === 'Fixed since the scan' && (await cardE.getAttribute('data-verdict')) === 'broken', await cardE.getByTestId('aj-verdict').innerText());
{ const line = (await cardE.getByTestId('watch-line').innerText()).replace(/\s+/g, ' ');
  check('the saved journey’s line names what proved it: the verified fix, not the page scan', !/Passed in a page scan/.test(line), line); }
{ const O = await C.ctx.newPage(); await O.goto(projC); const jr = O.getByTestId('journeys-summary'); await jr.waitFor({ timeout: 60000 }); const top = (await O.getByTestId('top-problem').innerText()).replace(/\s+/g, ' ');
  check('Overview after the verified fix: it no longer says visitors cannot finish Pricing', !/finish .{0,3}See pricing|Pricing.{0,20}(failing|broken)/i.test(top), top.slice(0, 160));
  await O.close(); }
await C.page.reload(); await C.page.getByTestId('aj-journey').filter({ has: C.page.getByTestId('aj-goal').filter({ hasText: /pricing/i }) }).first().locator('[data-testid=aj-repair-result][data-outcome=fixed_clean]').waitFor({ timeout: 60000 });
check('after a refresh the latest proof is still shown, and nothing ran', (await stats()).runs === w5.runs);

await rowP.getByTestId('aj-verify').click(); const fG = rowP.locator('[data-testid=aj-repair-result][data-outcome=fixed_clean]'); await fG.waitFor({ timeout: 240000 }); await idle();
check('Saved flow, properly fixed: "Target fixed" and "Adjacent journey still works", compared with the ORIGINAL failure (so a second press still works)', /Target fixed/.test(await rowP.getByTestId('aj-target-result').innerText()) && /Adjacent journey still works/.test(await rowP.getByTestId('aj-adjacent-result').innerText()));
await FP.reload(); await openRow(); await rowP.locator('[data-testid=aj-repair-result][data-outcome=fixed_clean]').waitFor({ timeout: 60000 });
check('Saved flow: after a refresh the proof is still shown', true);
const flowRuns = (await api(C, 'GET', `/api/flows/${flow.id}/runs`)).body.runs;
check('Saved flow: its run history holds the verification runs, newest passed', flowRuns[0].status === 'passed' && flowRuns.length >= 4, flowRuns.map((r) => r.status).join());

// ================= 7. a busy worker: nothing is judged =================
site.state.slowMs = 14000; const hold = fetch(`http://127.0.0.1:${WORKER}/run`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` }, body: JSON.stringify({ id: 'hold', name: 'hold', startUrl: `${URL0}slow`, steps: [{ id: 'h0', action: 'wait_for', selector: 'body', timeoutMs: 1000, expect: [] }] }) }).catch(() => null);
await until(async () => (await stats())?.busy, 20000, 200); const cardH = C.page.getByTestId('aj-journey').filter({ has: C.page.getByTestId('aj-goal').filter({ hasText: /pricing/i }) }).first(); await cardH.getByTestId('aj-verify').click();
const resH = cardH.locator('[data-testid=aj-repair-result][data-outcome=could_not_verify]'); await resH.waitFor({ timeout: 120000 });
check('a busy worker: "Worker busy — verification could not finish." and neither journey is judged', (await cardH.getByTestId('aj-repair-message').innerText()).includes('Worker busy — verification could not finish.') && (await cardH.getByTestId('aj-target-result').count()) === 0, await resH.innerText());
await hold; await idle(); site.state.slowMs = 0;

// ================= 8. a restart in the middle of a verification =================
const before = (await checkOf(C, sc2)).journeys.find((x) => x.key === KEY).repair; const w6 = await stats();
await cardH.getByTestId('aj-verify').click(); await cardH.getByTestId('aj-verifying').waitFor({ timeout: 30000 });
app.kill('SIGKILL'); await sleep(1500); check('(setup) the app restarts in the middle of a verification', await startApp());
await C.page.goto(J); const cardR = C.page.getByTestId('aj-journey').filter({ has: C.page.getByTestId('aj-goal').filter({ hasText: /pricing/i }) }).first(); await cardR.getByTestId('aj-repair').waitFor({ timeout: 60000 });
const interrupted = (await checkOf(C, sc2)).journeys.find((x) => x.key === KEY).repair;
check('restart: that verification is marked interrupted, nothing is running and nothing restarted by itself', interrupted.status === 'error' && /interrupted by a restart/.test(interrupted.message) && interrupted.id !== before.id && (await cardR.getByTestId('aj-verifying').count()) === 0);
await idle(); const w7 = await stats(); await sleep(5000); check('restart: the worker is not asked to repeat the interrupted work', (await stats()).runs === w7.runs, `+${w7.runs - w6.runs} from the interrupted one`);
await cardR.getByTestId('aj-verify').click(); await cardR.locator('[data-testid=aj-repair-result][data-outcome=fixed_clean]').waitFor({ timeout: 240000 });
const done = (await checkOf(C, sc2)).journeys.find((x) => x.key === KEY).repair;
check('restart: pressing again starts exactly one new verification, and it proves the fix', done.status === 'done' && done.outcome === 'fixed_clean' && done.id !== interrupted.id);

// ================= 9. a page finding follows the same rules (last: scanning another page starts its own journey check, which the project Overview then shows) =================
const pageScan = (await api(C, 'POST', '/api/scans', { url: `http://127.0.0.1:${SITE}/messy`, org: slugC })).body.id;
await until(async () => (await api(C, 'GET', `/api/scans/${pageScan}`)).body?.status === 'completed', 300000, 2000); await finished(C, pageScan);
const openFix = async (pg, n = 0) => { await pg.getByTestId('see-fix').nth(n).click(); const panel = pg.locator('[data-testid^="fix-"][data-tool]:visible'); await until(async () => (await panel.count()) > n, 20000, 200); return panel.nth(n); };   // See fix opens the panel; panels are closed after every load
await C.page.goto(`${BASE}/scans/${pageScan}`); await C.page.getByTestId('see-fix').first().waitFor({ timeout: 60000 }); const first = await openFix(C.page, 0);
check('a project report leads back to its project', (await C.page.getByTestId('back-to-project').getAttribute('href')) === `/app/${slugC}/projects/${PID}`);
check('a page finding opens in the project’s tool (Next.js) when it has none of its own', (await first.getAttribute('data-tool')) === 'nextjs' && (await first.getByTestId('fix-builder-source').getAttribute('data-source')) === 'project');
await first.locator('select').selectOption('shopify'); await first.getByTestId('fix-builder-source').filter({ hasText: /Chosen for this finding/ }).waitFor({ timeout: 15000 });
const bs2 = await builders(C, PID); const fk = Object.keys(bs2.findings).filter((k) => k.startsWith('finding:'));
check('choosing Shopify for that one finding saves it for that finding only: the project and the journey keep theirs', fk.length === 1 && bs2.findings[fk[0]] === 'shopify' && bs2.project === 'nextjs' && bs2.findings[`journey:${KEY}`] === 'cursor');
await C.page.reload(); await C.page.getByTestId('see-fix').first().waitFor({ timeout: 60000 }); const again = await openFix(C.page, 0);
check('after a reload that finding is still in Shopify', (await again.getAttribute('data-tool')) === 'shopify');
if ((await C.page.getByTestId('see-fix').count()) > 1) { const second = await openFix(C.page, 1); check('another finding of the same report still opens in the project’s tool', (await second.getAttribute('data-tool')) === 'nextjs'); }


// ================= 10. who may do what =================
const contact = ofPurpose(c2, 'contact');
const r409 = await api(C, 'POST', `/api/scans/${sc2}/journey-check/repair`, { journeyId: contact.id, tool: 'lovable' });
check('a journey that works cannot be "repaired" (409), and an unknown tool is refused (400)', r409.status === 409 && r409.body?.error === 'not_broken' && (await api(C, 'POST', `/api/scans/${sc2}/journey-check/repair`, { journeyId: P.id, tool: 'notepad' })).status === 400);
check('a saved flow that passed cannot be "repaired" (409)', (await api(C, 'POST', `/api/flows/${flowC.id}/repair`, { tool: 'lovable' })).status === 409);
check('builder choices are validated: bad tool, bad scope, bad subject are refused (400)', (await api(C, 'PUT', `/api/projects/${PID}/builder`, { scope: 'project', tool: 'notepad' })).status === 400 && (await api(C, 'PUT', `/api/projects/${PID}/builder`, { scope: 'galaxy', tool: 'lovable' })).status === 400 && (await api(C, 'PUT', `/api/projects/${PID}/builder`, { scope: 'finding', subject: 'x y', tool: 'lovable' })).status === 400 && (await api(C, 'PUT', `/api/projects/${PID}/builder`, { scope: 'project', tool: null })).status === 400);
check('a cross-site request is refused (403) and a signed-out one is 401', (await api(C, 'PUT', `/api/projects/${PID}/builder`, { scope: 'project', tool: 'lovable' }, { origin: 'http://evil.example' })).status === 403 && (await (async () => { const a = await b.newContext(); const r = await a.request.fetch(`${BASE}/api/projects/${PID}/builder`); const s = r.status(); await a.close(); return s; })()) === 401);
const F = await who(creds('.data/test-free.txt')); const FPID = snap.projects.free; const wf0 = await stats();
const fp = await api(F, 'PUT', `/api/projects/${FPID}/builder`, { scope: 'project', tool: 'bolt' });
check('Free can choose its builder (it is a preference, not a feature)', fp.status === 200 && fp.body?.project === 'bolt' && (await builders(F, FPID)).project === 'bolt');
check('only members see a project’s builder: the Creator user gets 404 for the Free project, and the Free user for the Creator project', (await api(C, 'GET', `/api/projects/${FPID}/builder`)).status === 404 && (await api(C, 'PUT', `/api/projects/${FPID}/builder`, { scope: 'project', tool: 'lovable' })).status === 404 && (await api(F, 'GET', `/api/projects/${PID}/builder`)).status === 404);
const fr = await api(F, 'POST', `/api/scans/${sc2}/journey-check/repair`, { journeyId: P.id, tool: 'lovable' }); await sleep(1500);
check('Free cannot verify a repair on someone else’s scan, and the worker does not move', fr.status === 404 && (await stats()).runs === wf0.runs);
check('another project’s choices never reach this one: the Creator project still has its own project tool (Next.js)', (await builders(C, PID)).project === 'nextjs');
await b.close(); stopAll();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
