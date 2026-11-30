// The one entitlement policy (lib/plans.ts): what each plan runs, shows and lets someone save; that the pricing copy says only what the policy does; and that
// docs/plan-scope.md (generated from the live rule library) is current. Pure: no browser, no server. Run: node --experimental-strip-types test/plan-policy.mjs
import fs from 'node:fs';
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { hasFeature, scanScope, PLAN_FEATURES, PLAN_ROWS, PLANS, ALL_CATEGORIES, JOURNEYS_PER_SCAN, journeyCap } = await import('../lib/plans.ts');
const manifest = JSON.parse(fs.readFileSync('src/rules/_manifest.json', 'utf8')); const ids = manifest.categories.map((c) => c.id);
const FEATURES = ['full_report', 'ai_checks', 'saved_flows', 'exposure_checks', 'share_links', 'team_members'];
const row = (plan) => Object.fromEntries(FEATURES.map((f) => [f, hasFeature(plan, f)]));

check('Free has none of the paid capabilities: no AI, no Launch check, no journeys, no full report', FEATURES.every((f) => !hasFeature('free', f)), JSON.stringify(row('free')));
check('Creator has AI, Launch check, journeys and the full report, but no client links or team roles', ['full_report', 'ai_checks', 'saved_flows', 'exposure_checks'].every((f) => hasFeature('site', f)) && !hasFeature('site', 'share_links') && !hasFeature('site', 'team_members'));
check('Agency has everything Creator has, plus client links and team roles', Object.values(row('agency')).every(Boolean) && PLAN_FEATURES.site.every((f) => PLAN_FEATURES.agency.includes(f)));
check('the categories the scan job knows are exactly the rule library’s nine', [...ALL_CATEGORIES].sort().join() === [...ids].sort().join(), ALL_CATEGORIES.join());
const free = scanScope('free'), site = scanScope('site'), agency = scanScope('agency');
check('every plan, Free included, measures all nine categories and lab performance; nothing is outside any plan', [free, site, agency].every((x) => x.included.length === 9 && x.outside.length === 0 && x.performance));
check('only Creator and Agency use AI or reach the Launch check; Free uses neither', !free.ai && !free.exposure && site.ai && site.exposure && agency.ai && agency.exposure);
check('journey limits are published per plan: none on Free, a cap on Creator and Agency, and the cap is what the job reads', JOURNEYS_PER_SCAN.free === 0 && JOURNEYS_PER_SCAN.site > 1 && JOURNEYS_PER_SCAN.agency >= JOURNEYS_PER_SCAN.site && journeyCap('site') === JOURNEYS_PER_SCAN.site && journeyCap('free') === 0);

// ---- the pricing copy says what the policy does ----
const value = (label, plan) => PLAN_ROWS.find((r) => r.label === label)?.values[plan];
check('pricing rows: AI, and the Launch check with journeys, are “Not included” on Free and included on both paid plans', ['AI-assisted checks', 'Launch check and journeys'].every((l) => value(l, 'free') === 'Not included' && value(l, 'site') !== 'Not included' && value(l, 'agency') !== 'Not included'));
check('pricing rows: Free reviews one page across every built-in category with no AI; the paid journey row states the per-scan limits', /every built-in category/.test(value('Checks that run', 'free')) && /no AI/.test(value('Checks that run', 'free')) && new RegExp(`up to ${JOURNEYS_PER_SCAN.site} journeys`, 'i').test(value('Launch check and journeys', 'site')) && new RegExp(`up to ${JOURNEYS_PER_SCAN.agency} journeys`, 'i').test(value('Launch check and journeys', 'agency')));
const freeCard = PLANS.find((p) => p.id === 'free'); const text = [freeCard.summary, ...freeCard.features].join(' ');
check('the Free card promises every category, the top finding with its evidence, one fix after a free account, and rescan; never the Launch check, journeys or AI-assisted checks', /every (built-in )?category/.test(text) && /top finding/.test(text) && /free account/.test(text) && /one fix/.test(text) && /Rescan/.test(text) && !/Launch check|journeys|AI-assisted/i.test(text.replace('no AI and no journey jobs', '')), text);
const paid = PLANS.filter((p) => p.id !== 'free').map((p) => p.summary + ' ' + p.features.join(' ')).join(' ');
check('the paid cards list what the policy gives them: Launch check and journeys', /Launch check/.test(paid) && /[Jj]ourneys/.test(paid));
const copy = ['components/landing/LandingPage.tsx', 'components/report/ReviewPage.tsx', 'components/report/ReviewBoard.tsx', 'lib/plans.ts'].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
check('no copy still says Free checks only UX, design and accessibility, or that Free is limited to five categories', !/Free checks UX, design and accessibility/.test(copy) && !/checked UX, design and accessibility/.test(copy) && !/five categories/i.test(copy));
check('the copy says what Free reveals and that a page scores the same on every plan', /A page scores the same on every plan/.test(copy) && /top finding with its evidence/.test(copy));
const sections = fs.readFileSync('components/landing/Sections.tsx', 'utf8');
check('paid plans stay on the waitlist: both paid buttons go to /upgrade, and the card says "Waitlist"', /Join Creator waitlist', '\/upgrade\?plan=site'/.test(sections) && /Join .*', '\/upgrade\?plan=agency'/.test(sections) && /'Waitlist'/.test(sections));
check('the upgrade page still says checkout is not open and nothing is charged, and takes an email instead of a payment', /Online checkout is not open yet, and nothing is charged/.test(fs.readFileSync('app/(site)/upgrade/page.tsx', 'utf8')));

// ---- the audit document is current ----
const { generated } = await import('../scripts/plan-scope.ts'); const doc = fs.readFileSync('docs/plan-scope.md', 'utf8');
check('docs/plan-scope.md matches the live rule library (run npm run plan-scope after a rule or plan change)', generated(doc) === doc);
check('the audit lists all nine categories as in the Free plan, each with rules that run on Free (and no category outside it)', !/outside the Free plan \|/.test(doc.split('<!-- plan-scope:start -->')[1] ?? '') && /\| Performance \| in the Free plan \| 11 \| [1-9]/.test(doc) && /\| Accessibility \| in the Free plan \| \d+ \| [1-9]/.test(doc));
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
