// Build 1 checks D and E (SEC-023 to SEC-034). Acceptance: cookie values are never kept and tokens in addresses are masked; raw card fields are flagged and a provider's frame is not; nothing is
// ever posted to sign-in or sign-up and no account is made; the sign-in and payment rules a visit cannot show are always listed. Needs Chrome. Run: node --experimental-strip-types test/passive-checks-de.mjs
import { rnd, jwt } from './support/canaries.mjs';
const PORT = 4466; process.env.ALLOW_PRIVATE_HOSTS = `127.0.0.1:${PORT}`; process.env.SUGAM_SECRET = 'passive-test-secret';
process.on('uncaughtException', (e) => { if (e?.syscall === 'setTypeOfService') return; console.error(e); process.exit(1); });
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { createPassiveSite } = await import('../fixture/apps/passive-site.mjs'); const { observeSite } = await import('../scanner/observe.ts');
const { runChecks } = await import('../packages/passive-checks/run.ts'); const { secretFingerprint } = await import('../lib/security/fingerprint.ts');
const ctx = { fingerprint: secretFingerprint }; const BASE = `http://127.0.0.1:${PORT}`;
async function run(parts) { const site = createPassiveSite(parts); await new Promise((r) => site.listen(PORT, '127.0.0.1', r)); const obs = await observeSite(`${BASE}/`); await new Promise((r) => { site.close(r); site.closeAllConnections?.(); }); return { site, obs, out: runChecks(obs, ctx) }; }

const COOKIE = rnd(40), TOKEN = jwt({ sub: rnd(8) }), RESET = rnd(24), MAIL = `ann.${rnd(5).toLowerCase()}@customer.example.org`;
const people = Array.from({ length: 12 }, (_, i) => ({ id: i, email: `user${i}.${rnd(4).toLowerCase()}@gmail.com`, phone: `(416) 555-0${100 + i}` }));
const planted = {
  cookies: [`session=${COOKIE}; Path=/; SameSite=Lax`, `theme=dark; Path=/`],
  home: `<a href="/reset-link?token=${RESET}&email=${MAIL}">Continue</a><a href="/cb?access_token=${TOKEN}">cb</a><script>localStorage.setItem('sb-auth-token', '${rnd(30)}'); fetch('/api/members').catch(() => {});</script><script src="https://accounts.google.invalid/gsi.js" async></script>`,
  js: `const pkA = "pk_live_${rnd(24)}", pkB = "pk_test_${rnd(24)}"; fetch; const line = { price_data: { unit_amount: 500 } };`,
  login: '<form method="get" action="/session"><input type="email" name="email"><input type="password" name="password"><button>Log in</button></form>',
  signup: '<form method="post" action="/accounts"><input type="email" name="email"><input type="text" name="password"><button>Create account</button></form>',
  pricing: '<form method="post" action="/pay"><input name="cardnumber" autocomplete="cc-number"><input name="cvc" autocomplete="cc-csc"><button>Pay</button></form>',
  routes: { '/api/members': { body: JSON.stringify(people), type: 'application/json' } },
};
const { site, out } = await run(planted); const rep = out.report; const by = (id) => rep.results.find((r) => r.checkId === id); const json = JSON.stringify(rep);
check('only reads arrived: nothing was posted to sign-in, sign-up or payment, and no account was made', site.seen.every((x) => x.method === 'GET') && !site.seen.some((x) => ['/session', '/accounts', '/pay'].includes(x.path)));
check('no cookie value, token, email, phone or reset value is anywhere in the results', [COOKIE, TOKEN, TOKEN.split('.')[2], RESET, MAIL, people[0].email, people[3].phone].every((v) => !json.includes(v)), [COOKIE, TOKEN, RESET, MAIL, people[0].email, people[3].phone].filter((v) => json.includes(v)).join(' '));
check('SEC-023 on a local address says it could not be checked', by('SEC-023').status === 'could_not_check');
const f24 = by('SEC-024').findings.map((f) => f.title);
check('SEC-024: a password sent by address, a password in a text field, and fields that do not say what they are', f24.some((t) => /by address/.test(t)) && f24.some((t) => /ordinary text field/.test(t)) && f24.some((t) => /does not say/.test(t)), f24.join(' | '));
check('SEC-025: the session-like cookie is inferred, by name and attributes only; the theme cookie is not', by('SEC-025').findings.length === 1 && by('SEC-025').findings[0].label === 'inferred' && /“session”.*HttpOnly/.test(by('SEC-025').findings[0].evidence[0]) && /theme/.test(by('SEC-025').why));
const f26 = by('SEC-026').findings;
check('SEC-026: tokens and an email in addresses, by parameter name only; storage keys by name', f26.length >= 3 && f26.every((f) => /value not kept/.test(f.evidence[0])) && /sb-auth-token/.test(by('SEC-026').why), f26.map((f) => f.evidence[0]).join(' | '));
check('SEC-027: the public member list is counted in ranges, never listed', by('SEC-027').findings.some((f) => /10 to 99 email addresses/.test(f.evidence[0]) && f.severity === 'high'), JSON.stringify(by('SEC-027').findings.map((f) => f.evidence[0])));
check('SEC-030: live and test publishable keys together', by('SEC-030').findings.length === 1 && /Live and test/.test(by('SEC-030').findings[0].title));
check('SEC-031: card fields in the site’s own page are High, inferred', by('SEC-031').findings[0]?.severity === 'high' && by('SEC-031').findings[0]?.label === 'inferred');
check('SEC-033: a price set in browser code is low, inferred', by('SEC-033').findings[0]?.severity === 'low' && by('SEC-033').findings[0]?.confidence === 'low');
check('SEC-029 and SEC-034 are always not checked, each with questions for the builder, and listed in every report', ['SEC-029', 'SEC-034'].every((id) => by(id).status === 'could_not_check' && by(id).verifyWithBuilder.length >= 5) && rep.notChecked.filter((l) => /^Verify with your builder/.test(l)).length === 13);

const provider = await run({ pricing: '<p>Pay below</p><iframe title="card" src="https://js.stripe.invalid/frame"></iframe>' });
const synthetic = { ...provider.obs, origin: 'https://shop.example', finalUrl: 'https://shop.example/', pages: [
  { ...provider.obs.pages[0], url: 'https://shop.example/pricing', role: 'payment', forms: [], assets: [{ url: 'https://js.stripe.com/v3', kind: 'script', integrity: false, thirdParty: true }, { url: 'https://js.stripe.com/elements', kind: 'frame', integrity: false, thirdParty: true }, { url: 'http://cdn.example.net/a.js', kind: 'script', integrity: false, thirdParty: true }] },
  { ...provider.obs.pages[0], url: 'http://shop.example/login', role: 'login', forms: [{ page: '', action: 'http://shop.example/session', method: 'post', fields: [{ type: 'password', name: 'password', autocomplete: 'current-password' }], captcha: false, inFrame: false }], assets: [] },
] };
const syn = runChecks(synthetic, ctx).report; const s = (id) => syn.results.find((r) => r.checkId === id);
check('SEC-031: a payment provider’s frame and no card fields: not flagged', s('SEC-031').findings.length === 0 && /js\.stripe\.com/.test(s('SEC-031').why));
check('SEC-032: a payment page loading a file without HTTPS is flagged, and its third-party scripts are listed', s('SEC-032').findings.length === 1 && /cdn\.example\.net/.test(s('SEC-032').why));
check('SEC-023: a sign-in page and form without HTTPS on a public address', s('SEC-023').findings.length === 2 && s('SEC-023').findings.some((f) => f.severity === 'critical'));
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
