// M3, the pure parts: what a failed journey means (from the failed step and its condition), the fix written for each of the sixteen tools, the neighbour chosen to re-check, and how the two
// comparisons become one outcome. No browser, no server. Run: node --experimental-strip-types test/journey-fix.mjs
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { describeFailure, repairFor, changeFor, pickAdjacent, repairOutcome, OUTCOME_TEXT } = await import('../lib/flows/journey-fix.ts');
const { TOOLS } = await import('../lib/fix-tools.ts'); const { isTool, isSubject, resolveBuilder } = await import('../lib/builders.ts');

const journey = (over = {}) => ({ id: 'j1', key: 'pricing|/pricing', purpose: 'pricing', title: 'Pricing', observed: ['Open the home page', 'Click ‘Pricing’'], finalUrl: 'http://x.test/pricing', finalTitle: 'Pricing',
  steps: [{ id: 's1', action: 'click', selector: 'a[href="/pricing"]', label: 'Click ‘Pricing’', expect: [{ type: 'url_contains', value: '/pricing' }, { type: 'text_contains', text: 'Simple plans for every team.' }] }], ...over });
const step = (stepId, status, extra = {}) => ({ stepId, action: stepId === 'start' ? 'goto' : 'click', status, ms: 10, urlAfter: null, error: null, assertions: [], screenshot: null, ...extra });
const run = (steps, status = 'failed', extra = {}) => ({ flowId: 'f', status, startedAt: 'now', ms: 100, steps, attempts: 2, flaky: false, consoleErrors: [], failedRequests: [], ...extra });
const START = 'http://x.test/';
const failA = (assertion, observed) => run([step('start', 'passed'), step('s1', 'failed', { error: `Expected ${assertion.type} was not true: ${observed}`, assertions: [{ assertion, passed: false, observed }] })]);

// ---- reading the failure ----
const text = describeFailure(journey(), failA({ type: 'text_contains', text: 'Simple plans for every team.' }, 'Plans are coming soon.'), START);
check('a failed text condition: the page should have said X, and what it said instead', text?.kind === 'missing_text' && text.expectedText === 'Simple plans for every team.' && /should have said/.test(text.why) && text.observed === 'Plans are coming soon.' && text.label === 'Pricing' && text.step === 'Click ‘Pricing’', text?.why);
const url = describeFailure(journey(), failA({ type: 'url_contains', value: '/pricing' }, 'http://x.test/plans'), START);
check('a failed address condition: wrong page, with where it ended up', url?.kind === 'wrong_page' && url.expectedUrl === '/pricing' && /Today it ends up at http:\/\/x.test\/plans/.test(changeFor(url)));
const title = describeFailure(journey(), failA({ type: 'title_contains', value: 'Pricing' }, 'Oops'), START);
check('a failed title condition', title?.kind === 'missing_title' && /title/.test(changeFor(title)));
const gone = describeFailure(journey(), run([step('start', 'passed'), step('s1', 'failed', { error: 'Timeout 5000ms exceeded waiting for locator' })]), START);
check('a click that could not find its link: missing element, naming the link and where it should go', gone?.kind === 'missing_element' && gone.label === 'Pricing' && gone.href === '/pricing' && /Make sure “Pricing” is on \//.test(changeFor(gone)), gone && changeFor(gone));
const visible = describeFailure(journey(), failA({ type: 'visible', selector: 'a[href="/pricing"]' }, 'not visible or absent'), START);
check('a failed "is visible" condition on a link keeps the link’s address', visible?.kind === 'missing_element' && visible.href === '/pricing');
const err = describeFailure(journey(), run([step('start', 'failed', { error: 'The page answered 404.' })]), START);
check('the start page answering an error: page error with the status', err?.kind === 'page_error' && err.status === 404 && /404/.test(changeFor(err)));
const slow = describeFailure(journey(), run([step('start', 'passed'), step('s1', 'failed', { error: 'The flow ran past its time limit.' })]), START);
check('a run past its time limit', slow?.kind === 'too_slow');
const ext = describeFailure(journey({ external: { destination: 'https://cal.com/acme', label: 'Book a call', foundIn: ['header'], occurrences: 1, verified: [], unverified: [] } }), failA({ type: 'visible', selector: 'a[href="https://cal.com/acme"]' }, 'absent'), START);
check('a call to action that leaves the site: the link is missing, naming its destination', ext?.kind === 'missing_link' && ext.href === 'https://cal.com/acme' && /Book a call/.test(changeFor(ext)));
check('nothing to repair for a run that passed, was blocked, or has no result', describeFailure(journey(), run([step('start', 'passed')], 'passed'), START) === null && describeFailure(journey(), run([step('start', 'blocked')], 'blocked'), START) === null && describeFailure(journey(), null, START) === null);

// ---- a fix in each of the sixteen tools ----
const adjacent = 'Contact';
const all = TOOLS.map((t) => ({ t, fx: repairFor(text, t.id, adjacent) }));
check('every tool in the registry gets a fix for the same failure (sixteen of them)', all.length === 16 && all.every(({ fx }) => fx && fx.tool));
const ai = all.filter(({ t }) => t.group === 'ai'); const ed = all.filter(({ t }) => t.group === 'editor'); const code = all.filter(({ t }) => t.group === 'code');
check('AI builders: one prompt that states the failure, the change, "change nothing else" and how it is proved, naming the neighbour', ai.length === 7 && ai.every(({ fx }) => fx.text && fx.copyText === fx.text && fx.text.includes('Simple plans for every team.') && /Change nothing else/.test(fx.text) && /Check: Press Verify repair/.test(fx.text) && fx.text.includes('“Contact”')));
check('visual editors: numbered steps in that editor’s own words, ending in a preview and the proof', ed.length === 3 && ed.every(({ fx }) => fx.steps?.length >= 4 && fx.steps.some((s) => /Preview/.test(s)) && /Verify repair/.test(fx.steps.at(-1))) && ed.find(({ t }) => t.id === 'shopify').fx.steps[0].includes('Customize') && ed.find(({ t }) => t.id === 'webflow').fx.steps[0].includes('Designer') && ed.find(({ t }) => t.id === 'framer').fx.steps[0].includes('Pages list'));
check('Vercel: asks where the site is edited, then the same fix', repairFor(text, 'vercel').route.options.map((o) => o.to).join() === 'v0,nextjs');
check('code frameworks: the markup in each one’s syntax and the file it goes in', code.length === 5 && code.every(({ fx }) => fx.code && fx.where && fx.code.text.includes('Simple plans for every team.')) && code.find(({ t }) => t.id === 'nextjs').fx.where.includes('app/layout.tsx') && code.find(({ t }) => t.id === 'astro').fx.where.includes('.astro'));
const link = describeFailure(journey(), failA({ type: 'url_contains', value: '/pricing' }, 'http://x.test/plans'), START);
check('a link fix is written as a link in each syntax: <Link> for Next.js (with its import), className-safe for React, RouterLink for Vue', repairFor(link, 'nextjs').code.text.includes("import Link from 'next/link'") && repairFor(link, 'nextjs').code.text.includes('<Link href="/pricing">Pricing</Link>') && repairFor(link, 'vue').code.text.includes('<RouterLink to="/pricing">Pricing</RouterLink>') && repairFor(link, 'svelte').code.text === '<a href="/pricing">Pricing</a>');
check('the AI builders share one prompt, and the editors and frameworks each get their own text, never another tool’s steps', !all.find(({ t }) => t.id === 'lovable').fx.copyText.includes('Webflow') && new Set(all.filter(({ fx }) => fx.copyText).map(({ fx }) => fx.copyText)).size === 5 && new Set(code.map(({ fx }) => fx.where)).size === 5);   // one prompt for the seven AI builders, three editors, and one heading for the frameworks (each with its own place to put it)
check('with no neighbour that worked, the proof says nothing else could be re-checked', /No other journey worked in this check/.test(repairFor(text, 'lovable', null).text) && repairFor(text, 'nope') === null);
const needless = repairFor(describeFailure(journey(), failA({ type: 'visible', selector: '#x' }, 'absent'), START), 'nextjs');
check('a failure with no known markup still says exactly what to change and where to look', !needless.code && needless.copyLabel === 'change' && /Find “Pricing” in the component/.test(needless.where));

// ---- evidence, intended outcome and constraints survive in every tool ----
const { CONSTRAINTS } = await import('../lib/flows/journey-fix.ts');
check('every tool’s fix carries the evidence, the intended outcome and the constraints (16 of 16)', all.every(({ fx }) => fx.facts?.evidence.includes('Plans are coming soon') && fx.facts.expected.includes('Simple plans for every team.') && fx.facts.constraints.length === CONSTRAINTS.length && /weaken the success condition/.test(fx.facts.constraints.join(' '))));
check('AI prompts state Evidence, Expected and Constraints in the text that is copied', ai.every(({ fx }) => /Evidence: .*Plans are coming soon/.test(fx.text) && /Expected: The page says “Simple plans for every team\.”/.test(fx.text) && /Constraints: .*weaken the success condition/.test(fx.text)));
check('editor steps keep them too: the copied steps open with the evidence and the outcome and carry a Constraints step before the proof', ed.every(({ fx }) => /^Evidence: /.test(fx.copyText) && /\nExpected: /.test(fx.copyText) && fx.steps.some((x) => /^Constraints: /.test(x)) && /Verify repair/.test(fx.steps.at(-1))));
check('code options keep the constraints beside the snippet, and the snippet itself is unchanged', code.every(({ fx }) => /weaken the success condition/.test(fx.where) && fx.code.text.includes('<h1>Simple plans for every team.</h1>')));

// ---- the neighbour, and the outcome ----
const k = (key, position, verdict, status = 'done') => ({ key, position, status, verdict });
const kids = [k('a', 0, 'works'), k('b', 1, 'works'), k('target', 2, 'broken'), k('c', 3, 'works'), k('d', 4, 'works')];
check('the neighbour is the next journey that worked, after the broken one', pickAdjacent(kids, 'target').key === 'c');
check('when none follows it, the nearest one before; a broken, skipped or unreliable one is never chosen', pickAdjacent([k('a', 0, 'works'), k('b', 1, 'unreliable'), k('t', 2, 'broken'), k('c', 3, 'broken'), k('d', 4, 'works', 'skipped')], 't').key === 'a' && pickAdjacent([k('t', 0, 'broken'), k('x', 1, 'broken')], 't') === null && pickAdjacent(kids, 'missing') === null);
const out = (t, a) => repairOutcome(t, a);
check('the outcome: fixed and neighbour fine = clean; fixed but neighbour regressed; still failing (with or without a regression)', out('fixed', 'still_passing') === 'fixed_clean' && out('fixed', null) === 'fixed_clean' && out('fixed', 'regressed') === 'fixed_but_regressed' && out('still_failing', 'still_passing') === 'not_fixed' && out('still_failing', 'regressed') === 'not_fixed_and_regressed');
check('the outcome: an unreliable neighbour is not counted as broken; an unreliable or unverifiable target is not judged', out('fixed', 'unreliable') === 'fixed_clean' && out('unreliable', 'still_passing') === 'unreliable' && out('could_not_verify', null) === 'could_not_verify' && out('could_not_verify_after_failure', 'regressed') === 'could_not_verify');
check('every outcome has a sentence for the owner', ['fixed_clean', 'fixed_but_regressed', 'not_fixed', 'not_fixed_and_regressed', 'could_not_verify', 'unreliable'].every((o) => OUTCOME_TEXT[o]?.length > 20));

// ---- builder choices ----
check('tools and subjects are validated, and a finding’s own choice beats the project’s', isTool('lovable') && isTool('nextjs') && !isTool('notepad') && !isTool(null) && isSubject('journey:pricing|/pricing') && isSubject('finding:0f2c1a5e-1111-4222-8333-444455556666') && !isSubject('x y') && !isSubject('journey:') && !isSubject(42)
  && resolveBuilder({ project: 'framer', findings: { 'journey:a': 'cursor' } }, 'journey:a').tool === 'cursor' && resolveBuilder({ project: 'framer', findings: {} }, 'journey:a').source === 'project' && resolveBuilder({ project: null, findings: {} }, 'journey:a').tool === null);
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
