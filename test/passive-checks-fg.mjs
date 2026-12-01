// Build 1 checks F and G (SEC-035 to SEC-042): privacy observations and clickjacking, plus the whole set together. Acceptance: no cookie value is kept; the results carry no legal conclusion and
// no verdict word; every report lists what was not checked; the same observation gives the same results. Needs Chrome. Run: node --experimental-strip-types test/passive-checks-fg.mjs
import { rnd } from './support/canaries.mjs';
const PORT = 4467; process.env.ALLOW_PRIVATE_HOSTS = `127.0.0.1:${PORT}`; process.env.SUGAM_SECRET = 'passive-test-secret';
process.on('uncaughtException', (e) => { if (e?.syscall === 'setTypeOfService') return; console.error(e); process.exit(1); });
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { createPassiveSite } = await import('../fixture/apps/passive-site.mjs'); const { observeSite } = await import('../scanner/observe.ts');
const { runChecks, CHECKS, VERDICTS, ALWAYS_NOT_CHECKED } = await import('../packages/passive-checks/run.ts'); const { secretFingerprint } = await import('../lib/security/fingerprint.ts');
const ctx = { fingerprint: secretFingerprint }; const BASE = `http://127.0.0.1:${PORT}`;
const COOKIE = rnd(40), MAIL = `owner.${rnd(5).toLowerCase()}@shop-example.org`;
const site = createPassiveSite({ cookies: [`_visitor=${COOKIE}; Path=/; Max-Age=31536000`], home: `<p>Write to ${MAIL} or call (416) 555-0123</p><div id="cookie-banner"><button>Accept all</button></div><form method="post" action="https://collector.invalid/lead"><input type="email" name="email"><input name="full_name"></form>` });
await new Promise((r) => site.listen(PORT, '127.0.0.1', r)); const obs = await observeSite(`${BASE}/`); site.close(); site.closeAllConnections?.();
const { report: rep } = runChecks(obs, ctx); const by = (id) => rep.results.find((r) => r.checkId === id); const json = JSON.stringify(rep);
check('all 28 new checks run, SEC-015 to SEC-042, once each', CHECKS.length === 28 && rep.results.map((r) => r.checkId).join() === Array.from({ length: 28 }, (_, i) => `SEC-0${i + 15}`).join(), rep.results.length);
check('SEC-036: the cookie before consent is listed with flags and lifetime, never its value', by('SEC-036').status === 'info' && /_visitor on 127\.0\.0\.1.*lasts 36[45] day/.test(by('SEC-036').findings[0].evidence[0]) && !json.includes(COOKIE));
check('SEC-037: personal data posted to another host is flagged', by('SEC-037').findings.some((f) => /collector\.invalid/.test(f.title) && f.severity === 'medium'), JSON.stringify(by('SEC-037').findings.map((f) => f.title)));
check('SEC-038: an address and phone in the page text are counted, not kept', by('SEC-038').findings.some((f) => /1 or 2 email address\(es\), 1 or 2 phone number\(s\)/.test(f.evidence[0])) && !json.includes(MAIL) && !json.includes('555-0123'));
check('SEC-041 reports a consent control as detected, and does not judge it', /was detected/.test(by('SEC-041').findings[0].title) && /not judged/.test(by('SEC-041').findings[0].impact));
check('SEC-042: sign-in, sign-up and payment pages without framing protection', by('SEC-042').findings.length === 3);

// synthetic: trackers cannot be loaded from a local fixture without leaving the machine
const page = { ...obs.pages[0], url: 'https://shop.example/signup', role: 'signup', headers: { 'x-frame-options': 'DENY' }, consent: false, forms: [{ page: '', action: 'https://shop.example/a', method: 'post', fields: [{ type: 'email', name: 'email', autocomplete: 'email' }, { type: 'password', name: 'password', autocomplete: 'new-password' }], captcha: false, inFrame: false }],
  assets: [{ url: 'https://static.hotjar.com/c/h.js', kind: 'script', integrity: false, thirdParty: true }, { url: 'https://www.googletagmanager.com/gtag/js?id=G-1', kind: 'script', integrity: false, thirdParty: true }, { url: 'https://connect.facebook.net/en_US/fbevents.js', kind: 'script', integrity: false, thirdParty: true }, { url: 'https://cdn.jsdelivr.net/x.css', kind: 'style', integrity: true, thirdParty: true }] };
const syn = runChecks({ ...obs, origin: 'https://shop.example', pages: [page], requests: [], cookies: [] }, ctx).report; const s = (id) => syn.results.find((r) => r.checkId === id);
check('SEC-035: replay, analytics and advertising scripts before any choice, replay and advertising weighted higher', s('SEC-035').findings.length === 3 && s('SEC-035').findings.filter((f) => f.severity === 'medium').length === 2, s('SEC-035').findings.map((f) => f.title).join(' | '));
check('SEC-039: third-party files listed with how many carry an integrity check', s('SEC-039').status === 'info' && s('SEC-039').findings.some((f) => /1 of 1 with an integrity check/.test(f.evidence[0])) && s('SEC-039').findings.some((f) => /0 of 1/.test(f.evidence[0])));
check('SEC-040: replay and analytics on a page with a sign-up form, as inferred', s('SEC-040').findings.length === 2 && s('SEC-040').findings.every((f) => f.label === 'inferred'));
check('SEC-042: a page that refuses framing is not flagged', s('SEC-042').findings.length === 0);
const words = JSON.stringify(rep.results.concat(syn.results).flatMap((r) => [r.title, r.why ?? '', ...(r.verifyWithBuilder ?? []), ...r.findings.flatMap((f) => [f.title, f.impact, f.severityRule])])) + VERDICTS.join(' ');
const claims = words.replaceAll('“Secure”', '');   // the cookie attribute’s own name, quoted, is not a verdict
check('no verdict words and no legal conclusions anywhere', !/\b(secure|safe|compliant|protected)\b/i.test(claims) && !/\b(gdpr|ccpa|illegal|violat\w+|unlawful|non-?compliant)\b/i.test(claims), claims.match(/\b(secure|safe|compliant|protected|gdpr|illegal|violat\w+)\b/i)?.[0] ?? '');
check('every report lists what was not checked, the sign-in and payment questions included', ALWAYS_NOT_CHECKED.every((l) => rep.notChecked.includes(l)) && rep.notChecked.some((l) => /rate limiting/.test(l)) && rep.notChecked.some((l) => /webhook/.test(l)));
check('the same observation gives the same results twice', JSON.stringify(runChecks(obs, ctx).report) === JSON.stringify(rep));
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
