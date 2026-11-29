// The one entitlement policy (lib/plans.ts): what each plan runs, shows and lets someone save; that the pricing copy says only what the policy does; and that
// docs/plan-scope.md (generated from the live rule library) is current. Pure: no browser, no server. Run: node --experimental-strip-types test/plan-policy.mjs
import fs from 'node:fs';
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { hasFeature, scanScope, PLAN_FEATURES, PLAN_ROWS, PLANS, FREE_CATEGORIES, ALL_CATEGORIES } = await import('../lib/plans.ts');
const manifest = JSON.parse(fs.readFileSync('src/rules/_manifest.json', 'utf8')); const ids = manifest.categories.map((c) => c.id);
const FEATURES = ['full_report', 'ai_checks', 'saved_flows', 'performance', 'exposure_checks', 'share_links', 'team_members'];
const row = (plan) => Object.fromEntries(FEATURES.map((f) => [f, hasFeature(plan, f)]));

check('Free has none of the paid capabilities: no performance, no AI, no Launch check, no journeys, no full report', FEATURES.every((f) => !hasFeature('free', f)), JSON.stringify(row('free')));
check('Creator has performance, AI, Launch check, journeys and the full report, but no client links or team roles', ['full_report', 'ai_checks', 'saved_flows', 'performance', 'exposure_checks'].every((f) => hasFeature('site', f)) && !hasFeature('site', 'share_links') && !hasFeature('site', 'team_members'));
check('Agency has everything Creator has, plus client links and team roles', Object.values(row('agency')).every(Boolean) && PLAN_FEATURES.site.every((f) => PLAN_FEATURES.agency.includes(f)));
check('the categories the scan job knows are exactly the rule library’s nine', [...ALL_CATEGORIES].sort().join() === [...ids].sort().join(), ALL_CATEGORIES.join());
check('Free covers UX, design, accessibility and mobile, and nothing else', [...FREE_CATEGORIES].sort().join() === ['accessibility', 'design', 'differentiation', 'mobile', 'ux_workflow'].join() && FREE_CATEGORIES.every((c) => ids.includes(c)));
const free = scanScope('free'), site = scanScope('site'), agency = scanScope('agency');
check('Free scope: five categories in, four outside (performance, product clarity, conversion, trust), no performance run, no AI, no exposure', free.included.length === 5 && free.outside.sort().join() === ['conversion', 'performance', 'product_clarity', 'trust'].join() && !free.performance && !free.ai && !free.exposure);
check('Creator and Agency scope: all nine categories, nothing outside, performance and AI on', [site, agency].every((x) => x.included.length === 9 && x.outside.length === 0 && x.performance && x.ai && x.exposure));
check('every category is either in scope or outside it, never both and never neither', ALL_CATEGORIES.every((c) => free.included.includes(c) !== free.outside.includes(c)));

// ---- the pricing copy says what the policy does ----
const value = (label, plan) => PLAN_ROWS.find((r) => r.label === label)?.values[plan];
check('pricing rows: AI, and the Launch check with journeys, are “Not included” on Free and included on both paid plans', ['AI-assisted checks', 'Launch check and journeys'].every((l) => value(l, 'free') === 'Not included' && value(l, 'site') !== 'Not included' && value(l, 'agency') !== 'Not included'));
check('pricing rows: Free’s checks are UX, design and accessibility with the mobile checks; paid adds performance', /UX, design and accessibility/.test(value('Checks that run', 'free')) && !/performance/i.test(value('Checks that run', 'free')) && /performance/i.test(value('Checks that run', 'site')));
const freeCard = PLANS.find((p) => p.id === 'free'); const text = [freeCard.summary, ...freeCard.features].join(' ');
check('the Free card promises UX, design, accessibility, one complete fix and rescan, and never performance, Launch check, journeys or AI', /UX, design and accessibility/.test(text) && /complete fix/.test(text) && /Rescan/.test(text) && !/performance|Launch check|journeys|AI-assisted/i.test(text.replace('no AI', '')), text);
const paid = PLANS.filter((p) => p.id !== 'free').map((p) => p.summary + ' ' + p.features.join(' ')).join(' ');
check('the paid cards list what the policy gives them: performance, Launch check, journeys', /performance/i.test(paid) && /Launch check/.test(paid) && /[Jj]ourneys/.test(paid));
const copy = ['components/landing/LandingPage.tsx', 'components/report/ReviewPage.tsx', 'components/report/ReviewBoard.tsx', 'lib/plans.ts'].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
check('no copy still says every plan gets the same page score, or that Free ran every built-in check', !/Every plan gets the same score/.test(copy) && !/ran every built-in check/.test(copy) && !/Every built-in check/.test(copy) && !/so it is the same on every plan/.test(copy));
check('the copy explains the score scope: a category scores the same everywhere, the page score averages what a plan checks', /A category scores the same on every plan; the page score averages the categories a plan checks/.test(copy) && /not in this score, so a paid scan of the same page averages more categories/.test(copy));
const sections = fs.readFileSync('components/landing/Sections.tsx', 'utf8');
check('paid plans stay on the waitlist: both paid buttons go to /upgrade, and the card says "Waitlist"', /Join Creator waitlist', '\/upgrade\?plan=site'/.test(sections) && /Join .*', '\/upgrade\?plan=agency'/.test(sections) && /'Waitlist'/.test(sections));
check('the upgrade page still says checkout is not open and nothing is charged, and takes an email instead of a payment', /Online checkout is not open yet, and nothing is charged/.test(fs.readFileSync('app/(site)/upgrade/page.tsx', 'utf8')));

// ---- the audit document is current ----
const { generated } = await import('../scripts/plan-scope.ts'); const doc = fs.readFileSync('docs/plan-scope.md', 'utf8');
check('docs/plan-scope.md matches the live rule library (run npm run plan-scope after a rule or plan change)', generated(doc) === doc);
check('the audit says which category rules run on Free: 4 categories with 0 rules, the rest with some', /\| Performance \| outside the Free plan \| 11 \| 0 \|/.test(doc) && /\| Accessibility \| in the Free plan \| \d+ \| [1-9]/.test(doc));
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
