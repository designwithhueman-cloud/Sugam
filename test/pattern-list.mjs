// SEC-3: the pattern list is versioned and pinned. Changing a pattern id or a prefix fails here until this file is updated on purpose (and PATTERNS_VERSION with it).
// Also: every pattern finds a synthetic secret of its kind, public keys, placeholders and ordinary strings are never flagged, and the only kept form holds none of the value.
// Run: node --experimental-strip-types test/pattern-list.mjs
import { makeCanaries, jwt, rnd } from './support/canaries.mjs';
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { PATTERNS, PATTERNS_VERSION, ENTROPY_PATTERN, NEVER_PREFIXES, detectSecrets, maskedSample } = await import('../packages/passive-checks/patterns.ts');
const launch = await import('../packages/security-exposure/patterns.ts');

const EXPECTED_VERSION = '2026-12-01.1';
const EXPECTED = [
  ['stripe_secret_live', ['sk_live_']], ['stripe_restricted_live', ['rk_live_']], ['stripe_secret_test', ['sk_test_']], ['stripe_restricted_test', ['rk_test_']], ['anthropic', ['sk-ant-']],
  ['openai', ['sk-proj-', 'sk-svcacct-', 'sk-']], ['aws_access_key', ['AKIA', 'ASIA']], ['github_token', ['ghp_', 'gho_', 'ghu_', 'ghs_', 'ghr_']], ['github_pat', ['github_pat_']],
  ['slack_token', ['xoxb-', 'xoxa-', 'xoxp-', 'xoxr-', 'xoxs-']], ['supabase_secret', ['sb_secret_']], ['supabase_service_role', ['eyJ']], ['private_key', ['-----BEGIN']],
  ['database_url', ['postgres://', 'postgresql://', 'mysql://', 'mariadb://', 'mongodb://', 'mongodb+srv://', 'redis://', 'rediss://', 'amqp://', 'amqps://']],
];
check('the pattern ids and prefixes are exactly the pinned ones (update this test and the version together)', JSON.stringify(PATTERNS.map((p) => [p.id, p.prefixes])) === JSON.stringify(EXPECTED) && PATTERNS_VERSION === EXPECTED_VERSION, `${PATTERNS_VERSION}: ${PATTERNS.map((p) => p.id).join()}`);
check('the never-flag prefixes are pinned too', JSON.stringify(NEVER_PREFIXES) === JSON.stringify(['pk_live_', 'pk_test_', 'sb_publishable_']));
check('the Launch check’s own table is untouched by this list (SEC-011 keeps its meaning)', launch.KINDS.map((k) => k.id).join() === 'stripe_live,stripe_restricted,stripe_test,anthropic,openai,aws,github,slack,supabase_secret,google_api');

// ---- positives, with values assembled at run time ----
const c = makeCanaries(); const pass = rnd(18);
const SAMPLES = {
  stripe_secret_live: c.stripe, stripe_restricted_live: c.restricted, stripe_secret_test: c.stripeTest, stripe_restricted_test: ['rk', 'test', rnd(24)].join('_'), anthropic: c.anthropic, openai: c.openaiProject,
  aws_access_key: c.aws, github_token: c.github, github_pat: 'github_' + 'pat_' + rnd(60), slack_token: c.slack, supabase_secret: c.supabaseSecret, supabase_service_role: c.serviceJwt, private_key: c.privateKey,
  database_url: `postgres://appuser:${pass}@db.internal-prod.io:5432/app`,
};
const misses = Object.entries(SAMPLES).filter(([id, v]) => { const h = detectSecrets(`const x = "${v}";`); return !(h.length === 1 && h[0].patternId === id && h[0].raw.length >= 12); }).map(([id]) => id);
check('every listed pattern finds a synthetic secret of its kind, once', misses.length === 0 && Object.keys(SAMPLES).length === PATTERNS.length, misses.join());
const sev = (v) => detectSecrets(v)[0]?.severity;
check('live keys are critical and test keys are lower', sev(c.stripe) === 'critical' && sev(c.restricted) === 'critical' && sev(c.stripeTest) === 'medium' && sev(SAMPLES.stripe_restricted_test) === 'medium');
const ent = detectSecrets(`window.cfg = { api_secret: "${rnd(40)}" }; var authToken="${rnd(32)}";`);
check('a random value beside a secret-like name is found, as inferred only', ent.length === 2 && ent.every((h) => h.patternId === ENTROPY_PATTERN.id && h.label === 'inferred' && h.severity === 'medium'), JSON.stringify(ent.map((h) => h.patternId)));

// ---- negatives ----
const NEVER = {
  'Stripe publishable keys': `pk_live_${rnd(40)} pk_test_${rnd(40)}`, 'Supabase publishable key': `sb_publishable_${rnd(32)}`, 'legacy anon JWT': c.anonJwt, 'a signed-in user JWT': jwt({ sub: rnd(10), role: 'authenticated' }),
  'Supabase project URL': 'https://abcdefghijklm.supabase.co', 'placeholders': ['sk_live_' + 'x'.repeat(30), 'sk_test_your_key_here_1234567890', 'sk_live_' + '0'.repeat(24), 'ghp_' + 'X'.repeat(36), 'postgres://user:password@localhost:5432/db', 'postgresql://postgres:[YOUR-PASSWORD]@db.abc.supabase.co:5432/postgres', 'mongodb://<user>:<password>@cluster0.example.net'].join(' '),
  'a UUID beside "token"': 'token: "550e8400-e29b-41d4-a716-446655440000"', 'public-by-name tokens': `csrfToken="${rnd(32)}" nextPageToken="${rnd(32)}" recaptcha_site_key="${rnd(40)}" public_token="${rnd(30)}"`,
  'a hash, a UUID and a path': `sha256="${rnd(64)}" id="550e8400-e29b-41d4-a716-446655440000" tokenUrl="/oauth/token/v2/authorize1234"`, 'ordinary text': 'Your password must have 8 characters. Reset your secret token in settings.',
  'a connection string without a password': 'postgres://db.example.io:5432/app and redis://cache:6379',
};
for (const [name, text] of Object.entries(NEVER)) { const h = detectSecrets(text); check(`never flagged: ${name}`, h.length === 0, h.map((x) => x.patternId).join()); }

// ---- what may be kept ----
const kept = Object.entries(SAMPLES).map(([id, v]) => [id, v, maskedSample(id, v)]);
check('the only kept form holds none of the value', kept.every(([, v, m]) => !v.split(/\n/).slice(1, 2).some((l) => m.includes(l)) && !m.includes(v.slice(-8)) && m.length < 30), kept.map((k) => k[2]).join(' '));
check('masked forms are not found again (masking twice changes nothing)', kept.every(([, , m]) => detectSecrets(m).length === 0) && detectSecrets(maskedSample(ENTROPY_PATTERN.id, 'abc')).length === 0);
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
