// Anonymous, Free, Creator and Agency through the real product: direct APIs (what each plan may start, read and save) and the UI (what each sees). Free sees the
// simplified overview and no paid area; Creator and Agency keep journeys, the Launch check and the full report. Uses the seeded test accounts
// (.data/test-free.txt Free, .data/test-site.txt Creator, .data/test-account.txt Agency). Needs `node fixture/server.mjs`. Run: node test/plan-access.mjs [baseUrl]
import fs from 'node:fs';
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://127.0.0.1:3100'; const F = 'http://127.0.0.1:4200/';
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const snap = JSON.parse(fs.readFileSync('.data/test-snapshot.json', 'utf8')); const PJ = snap.projects, SLUG = snap.slugs;
const creds = (f) => { const t = fs.readFileSync(f, 'utf8'); return { email: t.match(/Email: (\S+)/)[1], pw: t.match(/Password: (\S+)/)[1] }; };
const b = await chromium.launch();
async function who(file) { const c = creds(file); const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } }); const page = await ctx.newPage(); await page.goto(base + '/login'); await page.fill('input[type=email]', c.email); await page.fill('input[type=password]', c.pw); await page.locator('input[type=password]').press('Enter'); await page.waitForURL(/\/app/, { timeout: 30000 }); return { ctx, page }; }
const call = async (u, method, path, data) => { const r = await u.ctx.request.fetch(base + path, { method, headers: { origin: base, 'content-type': 'application/json' }, ...(data !== undefined ? { data } : {}) }); return { status: r.status(), body: await r.json().catch(() => null) }; };
const anon = await b.newContext(); const acall = async (method, path, data) => { const r = await anon.request.fetch(base + path, { method, headers: { origin: base, 'content-type': 'application/json' }, ...(data !== undefined ? { data } : {}) }); return { status: r.status(), body: await r.json().catch(() => null) }; };
const free = await who('.data/test-free.txt'), site = await who('.data/test-site.txt'), agency = await who('.data/test-account.txt');
const plans = [['Free', free, PJ.free, SLUG.free], ['Creator', site, PJ.site, SLUG.site], ['Agency', agency, PJ.agency, SLUG.agency]];

// ---- one scan per plan, started through the real API, so the report and the overview have something to show ----
const start = async (u, projectId) => { const r = await call(u, 'POST', '/api/scans', { url: F + 'launch/unnamed-button.html', projectId }); if (r.status !== 202) throw new Error('scan ' + r.status + JSON.stringify(r.body)); return r.body.id; };
const done = async (u, id) => { for (let i = 0; i < 180; i++) { const r = await call(u, 'GET', `/api/scans/${id}`); if (r.body?.status === 'completed' || r.body?.status === 'failed') return r.body.status; await new Promise((x) => setTimeout(x, 1000)); } return 'timeout'; };
const ids = { Free: await start(free, PJ.free), Creator: await start(site, PJ.site), Agency: await start(agency, PJ.agency) };
const st = { Free: await done(free, ids.Free), Creator: await done(site, ids.Creator), Agency: await done(agency, ids.Agency) };
check('(setup) a scan on each plan’s project completed', Object.values(st).every((x) => x === 'completed'), JSON.stringify(st));

// ---- direct APIs ----
const A = await Promise.all([acall('GET', `/api/projects/${PJ.free}/launch-check`), acall('POST', `/api/projects/${PJ.free}/flows`, {}), acall('GET', `/api/projects/${PJ.free}/discoveries`), acall('POST', `/api/projects/${PJ.free}/deploy-token`)]);
check('anonymous: Launch check, flows, discoveries and the deploy token all refuse (401): they belong to a signed-in project', A.every((r) => r.status === 401), A.map((r) => r.status).join());
const gate = (r) => ({ s: r.status, e: r.body?.error });
const fr = { lc: await call(free, 'GET', `/api/projects/${PJ.free}/launch-check`), lcRun: await call(free, 'POST', `/api/projects/${PJ.free}/launch-check`), own: await call(free, 'POST', `/api/projects/${PJ.free}/launch-check/ownership`), flows: await call(free, 'GET', `/api/projects/${PJ.free}/flows`), mk: await call(free, 'POST', `/api/projects/${PJ.free}/flows`, { name: 'x', startUrl: F, steps: [{ id: 's', action: 'click', selector: 'a' }] }), disc: await call(free, 'POST', `/api/projects/${PJ.free}/discoveries`, {}), tok: await call(free, 'POST', `/api/projects/${PJ.free}/deploy-token`), dep: await call(free, 'GET', `/api/projects/${PJ.free}/deployments`) };
check('Free: the passive check can be read and run (SEC-011 is the same on every plan); the ownership checks stay out: confirming ownership is refused with 403 plan_required', fr.lc.status === 200 && fr.lc.body?.ownershipChecks === false && fr.lcRun.status === 200 && fr.lcRun.body?.run?.active === false && fr.own.status === 403 && fr.own.body?.error === 'plan_required', JSON.stringify([fr.lc, fr.lcRun, fr.own].map(gate)));
{ const rs = fr.lcRun.body?.run?.results ?? []; const by = (id) => rs.find((x) => x.id === id);
  check('Free run: SEC-011 has a result; SEC-012 to SEC-014 are "not checked" with the plan as the reason, never a pass', by('SEC-011') && ['SEC-012', 'SEC-013', 'SEC-014'].every((id) => by(id)?.status === 'unverified' && /Creator and Agency/.test(by(id).plain)), JSON.stringify(rs.map((x) => `${x.id}:${x.status}`)));
  check('Free run: the wording never says secure, safe, compliant or protected', !/\b(secure|safe|compliant|protected)\b/i.test(JSON.stringify([fr.lcRun.body?.verdict])), fr.lcRun.body?.verdict?.headline); }
{ const rc = await call(site, 'POST', `/api/projects/${PJ.site}/launch-check`), ra = await call(agency, 'POST', `/api/projects/${PJ.agency}/launch-check`);
  const key = (r) => { const x = (r.body?.run?.results ?? []).find((y) => y.id === 'SEC-011'); return x ? JSON.stringify({ status: x.status, severity: x.severity, title: x.title, plain: x.plain, fix: x.fix }) : 'none'; };
  check('SEC-011 is identical on Free, Creator and Agency: same status, severity, wording and fix for the same page', key(fr.lcRun) !== 'none' && key(fr.lcRun) === key(rc) && key(rc) === key(ra), [key(fr.lcRun), key(rc), key(ra)].map((k) => k.slice(0, 60)).join(' | '));
  check('the ownership checks run on neither Free nor a paid project that has not proved the site (SEC-012 to SEC-014 stay "not checked")', [fr.lcRun, rc, ra].every((r) => ['SEC-012', 'SEC-013', 'SEC-014'].every((id) => r.body?.run?.results?.find((x) => x.id === id)?.status === 'unverified'))); }
check('Free: journeys (list, save, discover), the deploy token and the deployment list are refused with 403 plan_required', [fr.flows, fr.mk, fr.disc, fr.tok, fr.dep].every((r) => r.status === 403 && r.body?.error === 'plan_required'), JSON.stringify([fr.flows, fr.mk, fr.disc, fr.tok, fr.dep].map(gate)));
const fexp = await call(free, 'GET', `/api/scans/${ids.Free}/export?format=summary`);
check('Free: exports are refused (402)', fexp.status === 402, String(fexp.status));
for (const [name, u, pid] of plans.slice(1)) {
  const r = { lc: await call(u, 'GET', `/api/projects/${pid}/launch-check`), flows: await call(u, 'GET', `/api/projects/${pid}/flows`), disc: await call(u, 'GET', `/api/projects/${pid}/discoveries`), dep: await call(u, 'GET', `/api/projects/${pid}/deployments`), exp: await call(u, 'GET', `/api/scans/${ids[name]}/export?format=summary`) };
  check(`${name}: the Launch check, journeys, discoveries, deployments and exports are allowed`, [r.lc, r.flows, r.disc, r.dep, r.exp].every((x) => x.status === 200), JSON.stringify(Object.values(r).map((x) => x.status)));
}
const made = await call(site, 'POST', `/api/projects/${PJ.site}/flows`, { name: 'Open pricing', startUrl: F, steps: [{ id: 'go', action: 'click', selector: 'a', expect: [] }] });
check('Creator: a journey can still be saved (201)', made.status === 201 && !!made.body?.id, JSON.stringify(gate(made)));
const cross = await call(site, 'GET', `/api/projects/${PJ.agency}/launch-check`);
check('a Creator cannot reach an Agency project (404, not 403)', cross.status === 404, String(cross.status));

// ---- what each plan is shown by the report API ----
const rev = {}; for (const [name, u] of plans) rev[name] = (await call(u, 'GET', `/api/scans/${ids[name]}/review`)).body;
const freeOut = rev.Free?.pageSummary?.outsidePlan ?? null;
check('Free report: all nine categories are in scope (none is outside the plan), as on the paid plans', freeOut?.length === 0 && rev.Free.pageSummary.categories.length === 9 && rev.Free.pageSummary.categories.every((c) => c.status !== 'not_applicable') && rev.Free.pageSummary.score === rev.Creator?.pageSummary?.score, JSON.stringify(freeOut));
check('Creator and Agency reports: nothing is outside the plan', rev.Creator?.pageSummary?.outsidePlan?.length === 0 && rev.Agency?.pageSummary?.outsidePlan?.length === 0);
check('the Free report still has its first finding with a complete fix, and the paid reports have the same one', !!rev.Free.pageSummary.firstFix?.title && rev.Free.pageSummary.firstFix.title === rev.Creator.pageSummary.firstFix?.title);

// ---- the UI ----
const o = (slug, pid, tail = '') => `${base}/app/${slug}/projects/${pid}${tail}`;
await free.page.goto(o(SLUG.free, PJ.free)); await free.page.getByTestId('free-overview').waitFor({ timeout: 30000 });
const fo = free.page.getByTestId('free-overview');
check('Free overview: the page score, the top confirmed issue, View fix and Rescan', await fo.getByTestId('free-score').isVisible() && await fo.getByTestId('free-top-issue').isVisible() && (await fo.getByTestId('free-top-title').innerText()).length > 3 && await fo.getByTestId('view-fix').isVisible() && await fo.getByTestId('rescan').isVisible());
const ftxt = await fo.innerText();
check('Free overview: nothing else (no changes panel, journeys, readiness banner or accessibility breakdown)', (await fo.getByTestId('changes').count()) === 0 && (await fo.getByTestId('journeys-summary').count()) === 0 && !/Ready to launch|Accessibility findings|Who it affects|Recommended fixes/.test(ftxt), ftxt.slice(0, 120));
const tabs = await free.page.getByTestId('project-tabs').getByRole('link').allInnerTexts();
check('Free tabs: Overview, Findings, History (no Journeys)', tabs.join('|') === 'Overview|Findings|History', tabs.join('|'));
check('Free sidebar: no Journeys link', (await free.page.locator('nav a', { hasText: /^Journeys$/ }).count()) === 0);
await free.page.getByTestId('view-fix').click(); await free.page.waitForURL(/\/scans\//, { timeout: 30000 });
check('View fix opens the report with the one complete fix', await free.page.getByText(/Buttons that have no name|no name/i).first().isVisible().catch(() => false));
await free.page.goto(o(SLUG.free, PJ.free, '/page-security')); await free.page.getByTestId('outside-plan').waitFor({ timeout: 30000 });
check('Free findings page: the security section is there (the passive check runs on every plan), and an "Outside your plan" list still names the ownership checks, journeys and AI', (await free.page.getByTestId('outside-item').count()) === 3 && (await free.page.getByTestId('security-section').count()) === 1);
await free.page.goto(o(SLUG.free, PJ.free, '/launch-check')); await free.page.locator('main').waitFor({ timeout: 30000 });
check('Free: the Launch check address runs the passive check, offers no ownership step and no plan wall', (await free.page.getByTestId('outside-plan').count()) === 0 && !/confirm (that )?(you|ownership)|verification line|Verify ownership/i.test(await free.page.locator('main').innerText()), (await free.page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 300));
await free.page.goto(o(SLUG.free, PJ.free, '/flows'));
check('Free: the journeys address is kept and says journeys are part of the paid plans', /Creator and Agency/.test(await free.page.locator('main').innerText()));
for (const [name, u, pid, slug] of plans.slice(1)) {
  await u.page.goto(o(slug, pid)); await u.page.getByTestId('journeys-summary').waitFor({ timeout: 30000 });
  const t = await u.page.getByTestId('project-tabs').getByRole('link').allInnerTexts();
  check(`${name} overview: the full overview with journeys, and the tabs Overview, Findings, Journeys, History`, t.join('|') === 'Overview|Findings|Journeys|History' && await u.page.getByTestId('journeys-summary').isVisible(), t.join('|'));
  await u.page.goto(o(slug, pid, '/page-security')); await u.page.getByTestId('security-section').waitFor({ timeout: 30000 });
  check(`${name}: the page and security findings include the Launch check`, (await u.page.getByTestId('outside-plan').count()) === 0);
  await u.page.goto(o(slug, pid, '/flows'));
  check(`${name}: journeys work (the Journeys page, not the paid-plan note)`, /Journeys/.test(await u.page.locator('h1').first().innerText()) && !/part of Creator and Agency/.test(await u.page.locator('main').innerText()));
}
// ---- pricing copy and the waitlist ----
const pg = await anon.newPage(); await pg.goto(base + '/'); const cards = pg.locator('[data-testid^=plan-rows-]'); await cards.first().waitFor({ timeout: 30000 });
const fc = pg.getByTestId('plan-rows-free');
check('pricing: the Free card says every built-in category, and "Not included" for AI and for the Launch check with journeys', /every built-in category/.test(await fc.innerText()) && (await fc.getByText('Not included', { exact: true }).count()) === 2);
check('pricing: Creator and Agency are on the waitlist (not purchasable)', (await pg.getByText('Waitlist', { exact: true }).count()) >= 2 && (await pg.getByRole('link', { name: /waitlist/i }).count()) >= 2);
await pg.goto(base + '/upgrade?plan=site'); check('the upgrade page takes an email, not a payment', /Online checkout is not open yet, and nothing is charged/.test(await pg.locator('main').innerText()) && (await pg.locator('input[type=email]').count()) >= 1);
await b.close();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
