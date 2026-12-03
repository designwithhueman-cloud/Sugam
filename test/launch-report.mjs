// Launch report release check, through the browser and the API of a running server: one score result on every surface, Free/Paid parity,
// issues counted once across widths, the phone layout, two concurrent scans with interrupted polling, and a reload that resumes the same scan.
// Signs in with the local test accounts (.data/test-account.txt = Agency Pro, .data/test-free.txt = Free); passwords are read, never printed.
// Needs `node fixture/server.mjs` and a server started with ALLOW_PRIVATE_HOSTS=127.0.0.1:4200. Run: node test/launch-report.mjs http://localhost:3100
import { chromium } from 'playwright'; import { openDetails } from './support/open-details.mjs';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:3100'; const F = 'http://127.0.0.1:4200/';
const results = []; const check = (n, ok, x = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const creds = (f) => { const t = fs.readFileSync(f, 'utf8'); return { email: t.match(/Email: (\S+)/)[1], pw: t.match(/Password: (\S+)/)[1], slug: t.match(/Slug: (\S+)/)?.[1] ?? (f.includes('free') ? 'free-test' : 'test-agency') }; };
const b = await chromium.launch({ channel: 'chrome' });
async function signIn(file) {
  const c = creds(file); const ctx = await b.newContext(); const page = await ctx.newPage();
  await page.goto(base + '/login'); await page.fill('input[type=email]', c.email); await page.fill('input[type=password]', c.pw);
  await page.locator('input[type=password]').evaluate((e) => e.form.requestSubmit()); await page.waitForURL('**/app**', { timeout: 30000 });
  return { ctx, page, slug: c.slug };
}
const retry = async (fn, n = 4) => { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (i >= n) throw e; await new Promise((r) => setTimeout(r, 800)); } } };
const start = (ctx, url) => retry(async () => { const r = await ctx.request.post(base + '/api/scans', { data: { url, standard: 'wcag22aa' } }); if (r.status() !== 202) throw new Error(`POST /api/scans ${r.status()} ${await r.text()}`); return (await r.json()).id; });
const json = (ctx, id) => retry(async () => (await ctx.request.get(`${base}/api/scans/${id}`)).json());
async function done(ctx, id, ms = 240000) { const t = Date.now(); for (;;) { const r = await json(ctx, id); if (r.status === 'completed' || r.status === 'failed') return { ...(await retry(async () => (await ctx.request.get(`${base}/api/scans/${id}/review`)).json())), status: r.status }; if (Date.now() - t > ms) throw new Error(`scan ${id} still ${r.status}`); await new Promise((x) => setTimeout(x, 1500)); } }
const strip = (ps) => JSON.parse(JSON.stringify(ps, (k, v) => (k === 'id' ? undefined : v)));
// What Free and Paid must share: score, category rows, totals and which fix comes first. The AI writer may still be rewording the first fix's
// Change line, and AI observations can arrive at different times on two separate scans, so those two are reported, not compared.
const core = (ps) => ps && { score: ps.score, contributing: ps.contributing, scorable: ps.scorable, issues: ps.issues, fixes: ps.fixes, severity: ps.severity, locked: ps.locked, categories: ps.categories, first: ps.firstFix && { title: ps.firstFix.title, category: ps.firstFix.category, level: ps.firstFix.level } };

const paid = await signIn('.data/test-account.txt'); const free = await signIn('.data/test-free.txt');

// ---- two concurrent scans, one with polling interrupted, one reloaded mid-scan ----
const posts = []; paid.ctx.on('request', (r) => { if (r.method() === 'POST' && /\/api\/scans$/.test(r.url())) posts.push(r.url()); });
const t0 = Date.now();
const [idA, idB] = await Promise.all([start(paid.ctx, F + 'admission/A11Y-001-fail.html'), start(paid.ctx, F + 'continuity/bad.html')]);
const before = posts.length;
await openDetails(paid.ctx); const pa = await paid.ctx.newPage(); const pb = await paid.ctx.newPage();
await Promise.all([pa.goto(`${base}/scans/${idA}`), pb.goto(`${base}/scans/${idB}`)]);
await pa.waitForTimeout(2500);
const midA = (await json(paid.ctx, idA)).status;
await paid.ctx.setOffline(true); await pa.waitForTimeout(5000); await paid.ctx.setOffline(false);   // polling fails for 5 s on both tabs
await pb.reload();                                                                                  // and one tab is reloaded mid-scan
await Promise.all([pa.waitForSelector('[data-testid="scorecard"]', { timeout: 240000 }), pb.waitForSelector('[data-testid="scorecard"]', { timeout: 240000 })]);
const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
check('two concurrent scans both complete after polling was cut for 5 s and one tab was reloaded', pa.url().endsWith(idA) && pb.url().endsWith(idB), `${elapsed}s wall time, A was “${midA}” when the network dropped`);
check('…the retry resumed the same scans: no page posted a new scan', posts.length === before, `${posts.length - before} extra POST /api/scans`);
const A = await done(paid.ctx, idA), Bj = await done(paid.ctx, idB);
check('…and each scan id kept its own page (no cross-over)', A.url?.includes('A11Y-001-fail') && Bj.url?.includes('continuity/bad'), `${A.url} | ${Bj.url}`);

// ---- one scoring result: report API, report page, export, dashboard ----
const ps = A.pageSummary; const acc = ps?.categories.find((c) => c.code === 'accessibility');
const N = ps?.score; const scored = ps?.categories.filter((c) => c.status === 'scored') ?? [];
check('API: the page score is the simple average of the scored categories, with "N of 9 categories scored"', N != null && ps.scorable === 9 && ps.contributing === scored.length && ps.contributing >= 5 && Math.abs(N - scored.reduce((n, c) => n + (c.score ?? 0), 0) / scored.length) <= 1 && acc?.status === 'scored' && acc.score < 100, `${N} from ${ps?.contributing} of 9; accessibility ${acc?.score} (${acc?.scoredRules} checks)`);
check('API: the nine categories are ordered by confirmed issues, highest first', ps.categories.length === 9 && ps.categories.every((c, i, a) => i === 0 || a[i - 1].issues >= c.issues), ps.categories.map((c) => `${c.code}:${c.issues}`).join(' '));
check('API: every unscored category says “Couldn’t score” and why; Differentiation is scored like the others', ps.categories.filter((c) => c.status !== 'scored').every((c) => /^Couldn't score: /.test(c.note)) && ['scored', 'insufficient'].includes(ps.categories.find((c) => c.code === 'differentiation').status), ps.categories.map((c) => `${c.code}:${c.score ?? 'x'}`).join(' '));
check('API: “Fix this first” is the rank-1 fix and its category row is marked', !!ps.firstFix && ps.firstFix.id === A.recommendations[0]?.id && ps.categories.filter((c) => c.firstFix).length === 1 && ps.categories.find((c) => c.firstFix).code === ps.firstFix.category, `${ps.firstFix?.title} (${ps.firstFix?.category})`);
check('API: every failed check that lowers a category score is listed among that category’s issues', ps.categories.every((c) => c.issues >= c.failedChecks), ps.categories.filter((c) => c.failedChecks).map((c) => `${c.code}: ${c.failedChecks} failed, ${c.issues} issues`).join('; '));
check('API: issues and grouped fixes are counted separately', Number.isInteger(ps.issues) && Number.isInteger(ps.fixes) && ps.issues >= ps.fixes && ps.fixes >= 1, `${ps.issues} issues, ${ps.fixes} fixes`);
const ui = await pa.locator('[data-testid="scorecard"]').innerText();
check('report page: the same page score, “N of 9 categories scored”, and the same issue total', new RegExp(`Page score: ${N}\\s*/100`).test(ui) && new RegExp(`${ps.contributing} of 9 categories scored`).test(ui) && (await pa.locator('[data-testid="total-issues"]').innerText()).trim() === String(ps.issues), ui.split('\n').slice(0, 4).join(' | '));
const rows = await pa.locator('[data-testid="catsum-row"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-code')));
check('report page: nine category rows in the API order, with the first fix linked from its category', JSON.stringify(rows) === JSON.stringify(ps.categories.map((c) => c.code)) && (await pa.locator(`[data-testid="catsum-row"][data-code="${ps.firstFix.category}"] [data-testid="catsum-first"]`).count()) === 1);
// Each thing is said once, and the first fix with its button is on the first screen. Judged as a person first sees it: a fresh sign-in with nothing opened.
const asOpened = await signIn('.data/test-account.txt'); const q = await asOpened.ctx.newPage(); await q.setViewportSize({ width: 1440, height: 900 });
await q.goto(`${base}/scans/${idA}`); await q.waitForSelector('[data-testid="scorecard"]');
const once = await q.evaluate(() => { const main = document.querySelector('main'), vis = main.innerText; const title = document.querySelector('[data-testid="headline"]')?.textContent ?? '';
  return { scores: document.querySelectorAll('[data-testid="overall-score"]').length, pageScore: (vis.match(/Page score:/g) ?? []).length, title: title ? vis.split(title).length - 1 : -1, totals: (vis.match(/confirmed issues?\b/gi) ?? []).length }; });
check('report page, nothing opened: the score, the first fix’s title and the issue count are each shown once', once.scores === 1 && once.pageScore === 1 && once.title === 1 && once.totals === 1, JSON.stringify(once));
const fold = await q.getByTestId('see-fix').first().boundingBox();
check('report page (1440x900): “See fix” for the first problem is on the first screen', !!fold && fold.y + fold.height <= 900, JSON.stringify(fold));
await asOpened.ctx.close();
await pa.getByTestId('tab-categories').click();
await pa.locator('[data-testid="catsum-first"]').click(); await pa.waitForTimeout(400);
check('…the link lands on the first fix', await pa.evaluate(() => { const r = document.getElementById('first-h')?.getBoundingClientRect(); return !!r && r.top >= -5 && r.top < innerHeight; }));
const csv = await (await paid.ctx.request.get(`${base}/api/scans/${idA}/export?format=summary`)).text();
check('export: the summary CSV carries the same page score and nine rows', new RegExp(`^Page,scored,${N},`, 'm').test(csv) && csv.trim().split('\n').length === 11, csv.split('\n')[1]);
const sarif = await (await paid.ctx.request.get(`${base}/api/scans/${idA}/export?format=sarif`)).json();
check('export: SARIF carries the same page summary', sarif.runs[0].properties.avaraPageSummary?.score === N && JSON.stringify(strip(sarif.runs[0].properties.avaraPageSummary)) === JSON.stringify(strip(ps)));
// A signed-in scan of a site joins that site's project (so its history and "what changed" stay in one place); it is no longer a loose quick scan.
// The dashboard surface that shows its score is the project's History.
await paid.page.goto(`${base}/app/${paid.slug}`); const row = paid.page.locator('table tbody tr').filter({ hasText: '127.0.0.1:4200' }).first();
const hrefP = await row.getByRole('link', { name: /View results|Run first scan/ }).getAttribute('href');
await paid.page.goto(`${base}${hrefP.replace(/\/$/, '')}/history`); const hist = await paid.page.locator('main').innerText();
check('dashboard: the project history shows the same page score for this scan', new RegExp(`Page score ${N}\\b`).test(hist), hist.match(/.{0,40}Page score.{0,40}/)?.[0] ?? '');

// ---- Free/Paid parity ----
const idF = await start(free.ctx, F + 'admission/A11Y-001-fail.html'); const Fj = await done(free.ctx, idF);
const diff = (x, y) => Object.keys({ ...x, ...y }).filter((k) => JSON.stringify(x?.[k]) !== JSON.stringify(y?.[k]));
{ const inS = (p) => p.categories.filter((c) => !Fj.pageSummary.outsidePlan.includes(c.label)).map((c) => [c.code, c.score, c.status, c.issues, c.fixes]);
  check('Free vs Paid: every category in the Free plan scores and counts the same, the first fix is the same, no category is outside the Free plan, and its page score averages all nine', JSON.stringify(inS(Fj.pageSummary)) === JSON.stringify(inS(ps)) && JSON.stringify(core(Fj.pageSummary).first) === JSON.stringify(core(ps).first) && Fj.pageSummary.outsidePlan.length === 0 && (ps.outsidePlan?.length ?? 0) === 0 && Fj.pageSummary.scorable === 9 && ps.scorable === 9, `free ${Fj.pageSummary?.score} / paid ${ps.score}`); }
const fr = Fj.recommendations; const fixParts = (r) => (r.fixes ?? []).map((x) => x.content).join('\n');
check('Free: only the first fix reaches the browser, complete (Element / Change / Verify); no other finding, rule or fix is sent', Fj.locked === true && fr.length === 1 && /Element:[\s\S]*Change:[\s\S]*Verify:/.test(fixParts(fr[0])) && Fj.categories.every((c) => !c.findings.length) && Fj.pageSummary.locked.length <= ps.locked.length, `${fr.length} fix sent, ${Fj.pageSummary.locked.length} locked rows`);
check('Free: zero AI calls; the review says AI-assisted checks are not part of the Free plan', Fj.ai?.used === false && /Not part of the Free plan/.test(Fj.ai?.reason ?? '') && !/Not part of the Free plan/.test(A.ai?.reason ?? ''), Fj.ai?.reason);
check('Paid: every fix is open', !A.locked && A.recommendations.every((r) => !r.fixLocked && r.fixes?.length));
check('Free: exports stay a paid feature (402)', (await free.ctx.request.get(`${base}/api/scans/${idF}/export?format=summary`)).status() === 402);
const pf = await free.ctx.newPage(); await pf.goto(`${base}/scans/${idF}`); await pf.waitForSelector('[data-testid="category-summary"]', { state: 'attached' });
const fpText = await pf.locator('main').innerText();
{ const want = Object.values(Fj.pageSummary.severity).filter((n) => n > 0); const got = (await pf.locator('[data-testid="severity-totals"] li b').allTextContents()).map(Number);
  check('Free report page: the issue totals by severity are shown, matching the API', want.length > 0 && JSON.stringify([...got].sort()) === JSON.stringify([...want].sort()), `${JSON.stringify(got)} vs ${JSON.stringify(want)}`); }
check('Free report page: its own score, nine rows, locked rows by severity, waitlist buttons, and none of the hidden finding titles', new RegExp(`Page score: ${Fj.pageSummary.score}\\s*/100`).test(await pf.locator('[data-testid="scorecard"]').innerText()) && (await pf.locator('[data-testid="catsum-row"]').count()) === 9 && (await pf.locator('[data-testid="locked-row"]').count()) === Fj.pageSummary.locked.length && /Join Creator waitlist/.test(fpText) && /Join Agency waitlist/.test(fpText) && A.recommendations.slice(1).every((r) => !fpText.includes(r.title)), `${await pf.locator('[data-testid="locked-row"]').count()} locked rows`);

// ---- the same issue at two widths counts once ----
const idD = await start(paid.ctx, F + 'avara/book-call-both.html'); const D = await done(paid.ctx, idD); const dps = D.pageSummary;
const sticky = D.findings.filter((f) => f.ruleId === 'mobile/sticky-ui-interference');
const confirmed = D.findings.filter((f) => f.bucket === 'confirmed_failure');
check('a banner covering “Book a call” at 390px and 320px is one finding with evidence from both widths', sticky.length === 1 && ['mobile', 'narrow'].every((v) => sticky[0].viewports?.includes(v)), JSON.stringify(sticky.map((f) => f.viewports)));
check('…and the page total counts it once: category rows add up to the total, and no finding is counted twice', dps.categories.reduce((n, c) => n + c.issues, 0) === dps.issues && dps.issues >= 1, `${dps.issues} issues in ${dps.fixes} fixes; ${confirmed.length} confirmed findings`);

const [idMP, idMF] = await Promise.all([start(paid.ctx, F + 'index.html'), start(free.ctx, F + 'index.html')]); const [MP, MF] = await Promise.all([done(paid.ctx, idMP), done(free.ctx, idMF)]);
const inSc = (ps) => ps.categories.filter((c) => !ps.outsidePlan.includes(c.label)).map((c) => [c.code, c.score, c.status, c.issues, c.fixes]);
check('Free/Paid on a page with many fixes: every category in the Free plan scores and counts the same; no category is outside the Free plan', JSON.stringify(inSc(MF.pageSummary)) === JSON.stringify(MP.pageSummary.categories.filter((c) => !MF.pageSummary.outsidePlan.includes(c.label)).map((c) => [c.code, c.score, c.status, c.issues, c.fixes])) && MF.pageSummary.outsidePlan.length === 0 && MP.pageSummary.outsidePlan.length === 0 && MF.pageSummary.scorable === 9 && MP.pageSummary.scorable === 9 && MF.pageSummary.issues <= MP.pageSummary.issues, `${MF.pageSummary.issues}/${MP.pageSummary.issues} issues, ${MF.pageSummary.fixes} fixes, score ${MF.pageSummary.score}/${MP.pageSummary.score}`);
check('many-issue page: every failed scored check is listed among its category’s issues', MP.pageSummary.categories.every((c) => c.issues >= c.failedChecks), MP.pageSummary.categories.filter((c) => c.failedChecks).map((c) => `${c.code}: ${c.failedChecks}/${c.issues}`).join('; '));
const mfr = MF.recommendations;
const freeHtml = await (async () => { const pg = await free.ctx.newPage(); await pg.goto(`${base}/scans/${idMF}`); await pg.waitForSelector('[data-testid="category-summary"]', { state: 'attached' }); return pg.content(); })();
check('…Free gets only the rank-1 fix, complete; the other fixes and their titles never reach the browser; Paid gets all', mfr.length === 1 && /Element:[\s\S]*Change:[\s\S]*Verify:/.test(fixParts(mfr[0])) && MP.recommendations.length >= 2 && MP.recommendations.slice(1).every((r) => !freeHtml.includes(r.title)) && MP.recommendations.every((r) => !r.fixLocked && r.fixes?.length), `free ${mfr.length} fix, paid ${MP.recommendations.length}; ${MF.pageSummary.locked.length} locked rows`);

// ---- phone layout ----
const pm = await paid.ctx.newPage(); await pm.setViewportSize({ width: 390, height: 844 }); await pm.goto(`${base}/scans/${idA}`); await pm.getByTestId('tab-categories').click(); await pm.waitForSelector('[data-testid="category-summary"]');
const lay = await pm.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth, rows: [...document.querySelectorAll('[data-testid="catsum-row"]')].map((r) => r.getBoundingClientRect()).filter((r) => r.right > innerWidth + 1 || r.left < -1).length }));
check('phone (390px): the report, scorecard and category rows fit without sideways scrolling', lay.sw <= lay.w && lay.rows === 0, JSON.stringify(lay));
await pm.screenshot({ path: process.env.SHOT_DIR ? `${process.env.SHOT_DIR}/report-390.png` : '/dev/null', fullPage: false }).catch(() => {});

await b.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`); process.exit(failed ? 1 : 0);
