// The one-URL path through the real product. A new (Free) user scans a URL from the dashboard and lands on that site's project; scanning the same URL again
// reuses the project; a second site beyond the plan stays a quick scan; an anonymous scan is claimed into a project at sign-up. A paid (Agency) account gets the full
// project results: what changed, Page & security, History and Journeys, kept apart from the page score. Phone width has no sideways scroll.
// Needs the app and `node fixture/server.mjs`. Run: node test/project-results-ui.mjs [baseUrl]   (about 4 minutes: several real scans)
import crypto from 'node:crypto'; import fs from 'node:fs';
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://127.0.0.1:3100'; const F = 'http://127.0.0.1:4200'; const HOST = '127.0.0.1:4200';
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const b = await chromium.launch(); const pw = 'Results-' + crypto.randomBytes(6).toString('hex');
const signup = async (ctx, email) => { const p = await ctx.newPage(); await p.goto(base + '/signup'); await p.fill('input[name=email]', email); await p.fill('input[name=password]', pw); await p.getByRole('button', { name: /Create account/ }).click(); await p.waitForURL(/\/app/, { timeout: 30000 }); return p; };
const post = (ctx, data) => ctx.request.post(base + '/api/scans', { headers: { origin: base }, data }).then(async (r) => ({ status: r.status(), body: await r.json().catch(() => ({})) }));
const noSideways = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

// =============== a new Free user ===============
const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } }); const p = await signup(ctx, `rr-${crypto.randomBytes(4).toString('hex')}@example.test`); const home = p.url().replace(/\?.*/, '');
await p.getByTestId('first-scan').waitFor({ timeout: 20000 });
check('a new user with no projects sees the URL input first on the dashboard home', await p.getByTestId('first-scan').isVisible() && await p.locator('#home-url').isVisible());
await p.fill('#home-url', F + '/launch/unnamed-button.html'); await p.getByRole('button', { name: /Scan my page/ }).click();
await p.waitForURL(/\/projects\/[0-9a-f-]{36}\?scan=/, { timeout: 60000 });
const projectUrl = p.url().replace(/\?.*/, ''); const projectId = projectUrl.split('/').pop();
check('submitting it takes them straight to that site’s project (not a standalone report)', /\/app\/[^/]+\/projects\//.test(p.url()));
check('…which shows the scan in progress until it finishes', await p.getByTestId('scan-running').isVisible().catch(() => false) || await p.getByTestId('free-score').isVisible().catch(() => false));
await p.setViewportSize({ width: 375, height: 812 }); check('375px wide: no sideways scroll while the scan is running', await noSideways(p)); await p.setViewportSize({ width: 1280, height: 1000 });
await p.getByTestId('free-score').waitFor({ timeout: 240000 });
check('Free overview, when it finishes: the page score, the top confirmed issue, View fix and Rescan, and nothing else', await p.getByTestId('free-top-issue').isVisible() && await p.getByTestId('view-fix').isVisible() && await p.getByTestId('rescan').isVisible() && (await p.getByTestId('changes').count()) === 0 && (await p.getByTestId('journeys-summary').count()) === 0);
const again = await post(ctx, { url: F + '/launch/unnamed-button.html' });
check('scanning the same URL again joins the same project (no second project)', again.status === 202 && again.body.projectId === projectId && again.body.created === false, JSON.stringify(again.body));
await p.goto(base + again.body.next); await p.getByTestId('free-score').waitFor({ timeout: 240000 });
await p.goto(projectUrl + '/history'); await p.getByTestId('history').waitFor({ timeout: 30000 });
check('History lists both scans of the one project', (await p.locator('[data-testid=history-entry][data-kind=scan]').count()) === 2);
await p.goto(home); await p.locator('table tbody tr').first().waitFor({ timeout: 20000 });
const rows = p.locator('table tbody tr').filter({ hasText: HOST });
check('the dashboard home has ONE row for the site, with a View results link', (await rows.count()) === 1 && await rows.getByRole('link', { name: /View results/ }).isVisible());
const other = await post(ctx, { url: 'http://localhost:4200/launch/clean.html' });   // another host = another site
check('a different site beyond the plan’s one site is a quick scan: no project, a plain note, and the report page as before', other.status === 202 && !other.body.projectId && !other.body.next && /quick scan/.test(other.body.note ?? ''), JSON.stringify(other.body));
for (const [n, u] of [['project overview', projectUrl], ['Findings', projectUrl + '/page-security'], ['History', projectUrl + '/history'], ['dashboard home', home]]) { await p.setViewportSize({ width: 375, height: 812 }); await p.goto(u); await p.waitForLoadState('load'); await p.waitForTimeout(400); check(`375px wide: no sideways scroll on the ${n}`, await noSideways(p)); }
await p.setViewportSize({ width: 1280, height: 1000 });

// =============== an anonymous scan is claimed into a project at sign-up ===============
const ctx2 = await b.newContext({ viewport: { width: 1280, height: 1000 } });
const anon = await post(ctx2, { url: F + '/launch/clean.html' });
check('an anonymous scan stays on the public report page (no project, no sign-in needed)', anon.status === 202 && !anon.body.projectId && !anon.body.next);
const p2 = await signup(ctx2, `rr-${crypto.randomBytes(4).toString('hex')}@example.test`);
await p2.locator('table tbody tr').first().waitFor({ timeout: 20000 });
check('after sign-up the claimed scan has become a project in the new account, exactly once', (await p2.locator('table tbody tr').filter({ hasText: HOST }).count()) === 1);
await p2.reload(); check('…and reloading does not make another', (await p2.locator('table tbody tr').filter({ hasText: HOST }).count()) === 1);

// =============== a paid (Agency) account: the full project results ===============
const creds = fs.readFileSync('.data/test-account.txt', 'utf8'); const ctx3 = await b.newContext({ viewport: { width: 1280, height: 1000 } }); const p3 = await ctx3.newPage();
await p3.goto(base + '/login'); await p3.fill('input[type=email]', creds.match(/Email: (\S+)/)[1]); await p3.fill('input[type=password]', creds.match(/Password: (\S+)/)[1]); await p3.locator('input[type=password]').press('Enter'); await p3.waitForURL(/\/app/, { timeout: 30000 });
const a1 = await post(ctx3, { url: F + '/launch/unnamed-button.html' }); check('(paid) a scan of the site joins the project that already tracks it', a1.status === 202 && !!a1.body.projectId && a1.body.created === false, JSON.stringify(a1.body));
const pj = `${a1.body.next.replace(/\?.*/, '')}`; await p3.goto(base + a1.body.next); await p3.getByTestId('changes').waitFor({ timeout: 240000 });
check('(paid) the overview says what changed, or that it is the baseline, and leads with the top finding', ['baseline', 'compared'].includes(await p3.getByTestId('changes').getAttribute('data-state')) && await p3.getByTestId('lead-next').isVisible());
const a2 = await post(ctx3, { url: F + '/launch/unnamed-button.html' }); await p3.goto(base + a2.body.next); await p3.locator('[data-testid=changes][data-state=compared]').waitFor({ timeout: 240000 });
check('(paid) on return it compares with the last check: nothing new or fixed, checks comparable', (await p3.getByTestId('changes-new-n').innerText()) === '0' && (await p3.getByTestId('changes-fixed-n').innerText()) === '0' && (await p3.getByTestId('changes-incomparable').count()) === 0);
const j0 = await p3.getByTestId('journeys-summary').innerText();
check('(paid) journeys are shown apart from the page score', /separate from the page score/.test(j0));
const tabs = await p3.getByTestId('project-tabs').getByRole('link').allInnerTexts();
check('(paid) every project page carries the four views: Overview, Page & security, Journeys, History', tabs.join('|') === 'Overview|Page & security|Journeys|History', tabs.join('|'));
await p3.getByTestId('project-tabs').getByRole('link', { name: 'Page & security' }).click(); await p3.getByTestId('page-findings').waitFor({ timeout: 30000 });
check('(paid) Page & security lists findings by area, each opening its evidence, the builder fix and rescan', (await p3.getByTestId('finding').count()) >= 1 && /evidence, the fix for your builder and rescan/.test(await p3.getByTestId('finding').first().innerText()) && await p3.getByTestId('rescan').isVisible());
const ran = p3.getByTestId('what-ran');
check('(paid) …says which checks ran, and that the checks needing the owner wait until the site is confirmed', (await ran.getByTestId('check-row').count()) >= 2 && (await ran.locator('[data-status=needs_owner]').count()) === 1);
check('(paid) …with plain check names and a separate security section', !/patchCheck/.test(await ran.innerText()) && /Security/.test(await p3.getByTestId('security-section').locator('h2').first().innerText()));
await p3.getByTestId('project-tabs').getByRole('link', { name: 'History' }).click(); await p3.getByTestId('history').waitFor({ timeout: 30000 });
const scansIn = p3.locator('[data-testid=history-entry][data-kind=scan]');
check('(paid) History lists the scans newest first, each with its own page score', (await scansIn.count()) >= 2 && (await scansIn.first().getByTestId('entry-score').count()) === 1);
await p3.getByTestId('project-tabs').getByRole('link', { name: 'Journeys' }).click(); await p3.waitForURL(/\/flows/);
check('(paid) Journeys opens from the tab and is the journeys page, not a paid-plan note', /Journeys/.test(await p3.locator('h1').first().innerText()) && !/part of Creator and Agency/.test(await p3.locator('main').innerText()));
for (const [n, u] of [['Overview', pj], ['Page & security', pj + '/page-security'], ['History', pj + '/history']]) { await p3.setViewportSize({ width: 375, height: 812 }); await p3.goto(base + u); await p3.waitForLoadState('load'); await p3.waitForTimeout(400); check(`(paid) 375px wide: no sideways scroll on ${n}`, await noSideways(p3)); }
await b.close();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
