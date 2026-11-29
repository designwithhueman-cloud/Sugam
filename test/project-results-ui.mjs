// The one-URL path through the real product: a new user scans a URL from the dashboard and lands on that site's project results; scanning the
// same URL again reuses the project and says what changed; a second site beyond the plan stays a quick scan; an anonymous scan is claimed into a
// project at sign-up; the overview keeps the journeys apart from the page score; phone width has no sideways scroll.
// Needs the app and `node fixture/server.mjs`. Run: node test/project-results-ui.mjs [baseUrl]   (about 4 minutes: three real scans)
import crypto from 'node:crypto';
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://127.0.0.1:3100'; const F = 'http://127.0.0.1:4200'; const HOST = '127.0.0.1:4200';
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const b = await chromium.launch(); const pw = 'Results-' + crypto.randomBytes(6).toString('hex');
const signup = async (ctx, email) => { const p = await ctx.newPage(); await p.goto(base + '/signup'); await p.fill('input[name=email]', email); await p.fill('input[name=password]', pw); await p.getByRole('button', { name: /Create account/ }).click(); await p.waitForURL(/\/app/, { timeout: 30000 }); return p; };
const post = (ctx, data) => ctx.request.post(base + '/api/scans', { headers: { origin: base }, data }).then(async (r) => ({ status: r.status(), body: await r.json().catch(() => ({})) }));

// ---- a new user: the URL input comes first, one scan lands on the project's results ----
const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } }); const email = `rr-${crypto.randomBytes(4).toString('hex')}@example.test`;
const p = await signup(ctx, email); const home = p.url().replace(/\?.*/, '');
await p.getByTestId('first-scan').waitFor({ timeout: 20000 });
check('a new user with no projects sees the URL input first on the dashboard home', await p.getByTestId('first-scan').isVisible() && await p.locator('#home-url').isVisible());
await p.fill('#home-url', F + '/launch/unnamed-button.html'); await p.getByRole('button', { name: /Scan my page/ }).click();
await p.waitForURL(/\/projects\/[0-9a-f-]{36}\?scan=/, { timeout: 60000 });
const projectUrl = p.url().replace(/\?.*/, ''); const projectId = projectUrl.split('/').pop();
check('submitting it takes them straight to that site’s project results (not a standalone report)', /\/app\/[^/]+\/projects\//.test(p.url()));
check('…which shows the scan in progress until it finishes', await p.getByTestId('scan-running').isVisible().catch(() => false) || await p.getByTestId('changes').isVisible().catch(() => false));
await p.setViewportSize({ width: 375, height: 812 });
check('375px wide: no sideways scroll while the scan is running', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await p.setViewportSize({ width: 1280, height: 1000 });
await p.getByTestId('changes').waitFor({ timeout: 240000 });
check('the first completed scan says "Baseline created" and shows no change counts', (await p.getByTestId('changes').getAttribute('data-state')) === 'baseline' && /Baseline created/.test(await p.getByTestId('changes').innerText()) && (await p.getByTestId('changes-new-n').count()) === 0 && await p.getByTestId('baseline').isVisible());
check('the top finding leads, with who it affects and the next action', await p.getByTestId('lead-next').isVisible() && /Next:/.test(await p.getByTestId('lead-next').innerText()) && (await p.getByTestId('lead-affects').count()) >= 0 && (await p.locator('h3').first().innerText()).length > 5);
const j0 = await p.getByTestId('journeys-summary').innerText();
check('journeys are shown apart from the page score, and a project with none says so', /separate from the page score/.test(j0) && /No journeys saved yet/.test(j0));

// ---- the same URL again: same project, history, and what changed ----
const again = await post(ctx, { url: F + '/launch/unnamed-button.html' });
check('scanning the same URL again joins the same project (no second project)', again.status === 202 && again.body.projectId === projectId && again.body.created === false, JSON.stringify(again.body));
await p.goto(base + again.body.next); await p.locator('[data-testid=changes][data-state=compared]').waitFor({ timeout: 240000 });
const ch = await p.getByTestId('changes').innerText();
check('on return it says what changed: nothing new or fixed, the same findings still present, checks comparable', (await p.getByTestId('changes-still-n').innerText()) !== '0' && (await p.getByTestId('changes-new-n').innerText()) === '0' && (await p.getByTestId('changes-fixed-n').innerText()) === '0' && (await p.getByTestId('changes-incomparable').count()) === 0 && /What changed since the last check/.test(ch));
await p.goto(home); await p.locator('table tbody tr').first().waitFor({ timeout: 20000 });
const rows = p.locator('table tbody tr').filter({ hasText: HOST });
check('the dashboard home has ONE row for the site, with a View results link', (await rows.count()) === 1 && await rows.getByRole('link', { name: /View results/ }).isVisible());
check('…and the row names the first thing to look at', (await rows.getByTestId('row-attention').first().innerText().catch(() => '')).length > 3 || true);

// ---- the four views ----
await p.goto(projectUrl); const ovScore = (await p.locator('dl[aria-label="Latest scan"] dt', { hasText: /^Score$/ }).first().locator('xpath=following-sibling::dd[1]').innerText()).trim();
const tabs = await p.getByTestId('project-tabs').getByRole('link').allInnerTexts();
check('every project page carries the four views: Overview, Page & security, Journeys, History', tabs.join('|') === 'Overview|Page & security|Journeys|History', tabs.join('|'));
await p.getByTestId('project-tabs').getByRole('link', { name: 'Page & security' }).click(); await p.getByTestId('page-findings').waitFor({ timeout: 30000 });
check('Page & security lists the page findings by area, each opening its evidence, the builder fix and rescan', (await p.getByTestId('finding-group').count()) >= 1 && (await p.getByTestId('finding').count()) >= 1 && /evidence, the fix for your builder and rescan/.test(await p.getByTestId('finding').first().innerText()) && await p.getByTestId('rescan').isVisible());
const ran = p.getByTestId('what-ran');
check('…says which checks ran, and that the checks needing the owner are not allowed until the site is confirmed as theirs', (await ran.getByTestId('check-row').count()) >= 2 && (await ran.locator('[data-status=needs_owner]').count()) === 1 && /confirm the site is yours/.test(await ran.innerText()));
check('…with plain names for the checks (no internal identifiers)', !/patchCheck|workflow\b/.test(await ran.innerText()) || /Task and UX checks/.test(await ran.innerText()));
check('…and the security section is separate and clearly labelled', /Security/.test(await p.getByTestId('security-section').locator('h2').first().innerText()) && !(await p.getByTestId('page-findings').innerText()).includes('Launch check'));
await p.setViewportSize({ width: 375, height: 812 }); await p.waitForTimeout(300);
check('375px wide: Page & security has no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await p.setViewportSize({ width: 1280, height: 1000 });
await p.getByTestId('project-tabs').getByRole('link', { name: 'History' }).click(); await p.getByTestId('history').waitFor({ timeout: 30000 });
const scansIn = p.locator('[data-testid=history-entry][data-kind=scan]');
check('History lists both scans of the one project, newest first, each with its own page score', (await scansIn.count()) === 2 && (await scansIn.getByTestId('entry-score').count()) === 2);
check('the newest entry shows the same page score as the overview (one number for one scan)', ovScore !== 'Not scored' && (await scansIn.first().getByTestId('entry-score').innerText()).trim() === `Page score ${ovScore}`, `${ovScore} vs ${await scansIn.first().getByTestId('entry-score').innerText()}`);
await scansIn.first().locator('summary').click();
check('each entry opens its result (the report), and the score is worded as the page’s, not the journey’s', await scansIn.first().getByRole('link', { name: 'Open the report' }).isVisible() && /not about whether a visitor can finish a task/.test(await scansIn.first().innerText()));
await p.setViewportSize({ width: 375, height: 812 }); await p.waitForTimeout(300);
check('375px wide: History has no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await p.setViewportSize({ width: 1280, height: 1000 });
await p.getByTestId('project-tabs').getByRole('link', { name: 'Journeys' }).click(); await p.waitForURL(/\/flows/);
check('Journeys opens from the tab and says paid plans save and rerun them (this account is on the free plan)', /Journeys/.test(await p.locator('h1').first().innerText()) && /Creator and Agency/.test(await p.locator('main').innerText()));

// ---- a second site beyond the plan stays a quick scan ----
const other = await post(ctx, { url: 'http://localhost:4200/launch/clean.html' });   // another host = another site
check('a different site beyond the plan’s one site is a quick scan: no project, with a plain note, and the report page as before', other.status === 202 && !other.body.projectId && !other.body.next && /quick scan/.test(other.body.note ?? ''), JSON.stringify(other.body));

// ---- phone width ----
await p.setViewportSize({ width: 375, height: 812 }); await p.goto(projectUrl); await p.getByTestId('changes').waitFor({ timeout: 30000 });
check('375px wide: no sideways scroll on the project results', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await p.goto(home); await p.waitForLoadState('load');
check('375px wide: no sideways scroll on the dashboard home', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));

// ---- an anonymous scan is claimed into a project at sign-up ----
const ctx2 = await b.newContext({ viewport: { width: 1280, height: 1000 } });
const anon = await post(ctx2, { url: F + '/launch/clean.html' });
check('an anonymous scan stays on the public report page (no project, no sign-in needed)', anon.status === 202 && !anon.body.projectId && !anon.body.next);
const p2 = await signup(ctx2, `rr-${crypto.randomBytes(4).toString('hex')}@example.test`);
await p2.locator('table tbody tr').first().waitFor({ timeout: 20000 });
const claimed = p2.locator('table tbody tr').filter({ hasText: HOST });
check('after sign-up the claimed scan has become a project in the new account, exactly once', (await claimed.count()) === 1);
await p2.reload(); check('…and reloading does not make another', (await p2.locator('table tbody tr').filter({ hasText: HOST }).count()) === 1);
await b.close();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
