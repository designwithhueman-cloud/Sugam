// The Build 1 masking module and fingerprint: nothing raw survives, a failure keeps nothing (fail closed), masking twice is the same as once, and the keyed fingerprint is stable per key
// and changes when the secret or the app secret changes. Run: node --experimental-strip-types test/passive-masking.mjs
import { makeCanaries, rnd, RAW } from './support/canaries.mjs';
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { maskText, safeToStore, MaskingFailed, findEmails, maskEmail, maskPhone } = await import('../packages/passive-checks/mask.ts');
const { secretFingerprint, deriveFingerprintKey, fingerprintWith } = await import('../lib/security/fingerprint.ts');

const c = makeCanaries(); const dbpass = rnd(20); const dbUrl = `postgres://svc:${dbpass}@db.internal-prod.io:5432/app`; const email = `jane.${rnd(6).toLowerCase()}@customer-corp.com`;
const text = `a="${c.stripe}" b='${c.openaiProject}' ${c.serviceJwt} ${c.supabaseSecret}\n${c.privateKey}\nDATABASE_URL=${dbUrl}\napi_secret: "${rnd(40)}" contact ${email} pk_live_${rnd(30)} ${c.anonJwt}`;
const m = maskText(text);
const raws = [c.stripe, c.openaiProject, c.serviceJwt, c.supabaseSecret, c.privateKey.split('\n')[1], dbpass, email];
check('no raw secret, password or address survives', raws.every((r) => !m.text.includes(r)), m.text.slice(0, 120));
check('what was found is described without the value', m.found.length === 6 && m.found.every((f) => raws.every((r) => !JSON.stringify(f).includes(r))), m.found.map((f) => `${f.patternId}:${f.sample}`).join(' '));
check('public values are left readable', m.text.includes('pk_live_') && m.text.includes(c.anonJwt));
check('masking twice gives the same result as once', maskText(m.text).text === m.text && maskText(m.text).found.length === 0);
check('emails and phones are kept only as shapes', findEmails(text).length === 1 && maskEmail(email) === 'j•••@•••.com' && maskPhone('+1 (416) 555-0173') === '••• ••73');

// ---- random-looking values: hidden, never a finding ----
const v = ['Zq8', 'Lm2Xv9Tr4Bn7Ks1Wp6Yd3Hf5Gj0'].join('');
const FORMS = { 'JSON client_secret': `{"client_secret":"${v}"}`, 'a script apiKey': `const apiKey = "${v}";`, 'password:': `password: "${v}"`, 'a token name': `my_service_token_v2 = "${v}"` };
for (const [name, s] of Object.entries(FORMS)) { const one = maskText(s); check(`hidden, and not reported: ${name}`, !one.text.includes(v) && one.text.includes('••••') && one.found.length === 0 && maskText(one.text).text === one.text, one.text); }
const { sec015 } = await import('../packages/passive-checks/secrets.ts');
const clean = sec015({ pages: [{ url: 'https://x.test/', html: Object.values(FORMS).join('\n') }], scripts: [], sourceMaps: [], requests: [] }, { fingerprint: () => 'fp1_x' });
check('SEC-015 reports nothing for them', clean.findings.length === 0, clean.status);

// ---- fail closed ----
const stored = safeToStore({ evidence: [{ line: `key ${c.stripe}` }], [`key ${c.github}`]: 'v', n: 3, when: null });
check('nested data and its keys are masked', stored.ok && !JSON.stringify(stored.value).includes(c.stripe) && !JSON.stringify(stored.value).includes(c.github) && stored.value.n === 3);
let t = 0; const slow = safeToStore({ a: `key ${c.stripe}` }, { now: () => (t += 5000) });
const big = safeToStore({ a: 'x'.repeat(100) }, { maxLength: 50 }); const bytes = safeToStore({ shot: Buffer.from(c.stripe) }); const loop = {}; loop.self = loop; const cyc = safeToStore(loop);
check('too slow, too large, raw bytes or self-referring data: nothing is returned to store', [slow, big, bytes, cyc].every((r) => r.ok === false && !('value' in r) && /Masking failed/.test(r.reason)), [slow, big, bytes, cyc].map((r) => r.reason).join(' | '));
check('a failure message never carries the value', [slow, big, bytes, cyc].every((r) => RAW(c).every((raw) => !r.reason.includes(raw))));
let threw = false; try { maskText('x'.repeat(10), { maxLength: 5 }); } catch (e) { threw = e instanceof MaskingFailed; }
check('maskText throws rather than return unchecked text', threw);

// ---- fingerprint ----
const a = secretFingerprint('stripe_secret_live', c.stripe), b = secretFingerprint('stripe_secret_live', c.stripe);
check('the same key gives the same fingerprint, and it holds none of the key', a === b && a.startsWith('fp1_') && !a.includes(c.stripe.slice(8, 20)) && a.length < 60, a);
check('a rotated key gives a different fingerprint, and so does the same text under another pattern', secretFingerprint('stripe_secret_live', makeCanaries().stripe) !== a && secretFingerprint('openai', c.stripe) !== a);
check('without the app secret the fingerprint cannot be reproduced (a different secret gives a different value)', fingerprintWith(deriveFingerprintKey('another-app-secret'), 'stripe_secret_live', c.stripe) !== a);
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
