// Build 1 checks A to C (SEC-015 to SEC-022) against a planted site, observed for real, plus synthetic observations for what a local fixture cannot serve (certificates, outside APIs).
// Acceptance: a live key is critical and appears nowhere raw; restricted keys are flagged; public keys, the anon key and placeholders are not; a service-role JWT and sb_secret are reported masked;
// .env is never requested; the same site gives the same results twice; a rotated key changes its fingerprint; no verdict wording promises anything. Needs Chrome. Run: node --experimental-strip-types test/passive-checks-ac.mjs
import { makeCanaries, rnd, RAW } from './support/canaries.mjs';
const PORT = 4465; process.env.ALLOW_PRIVATE_HOSTS = `127.0.0.1:${PORT}`; process.env.SUGAM_SECRET = globalThis.crypto.randomUUID();
process.on('uncaughtException', (e) => { if (e?.syscall === 'setTypeOfService') return; console.error(e); process.exit(1); });
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { createPassiveSite } = await import('../fixture/apps/passive-site.mjs'); const { observeSite } = await import('../scanner/observe.ts');
const { runChecks, VERDICTS, ALWAYS_NOT_CHECKED } = await import('../packages/passive-checks/run.ts'); const { secretFingerprint } = await import('../lib/security/fingerprint.ts');
const ctx = { fingerprint: secretFingerprint }; const BASE = `http://127.0.0.1:${PORT}`;
const C = makeCanaries(); const K = { live: C.stripe, restricted: C.restricted, service: C.serviceJwt, supa: C.supabaseSecret, header: C.openaiProject };
const publicStuff = `const pk = "pk_live_${rnd(30)}"; const sb = "sb_publishable_${rnd(30)}"; const anon = "${C.anonJwt}"; const url = "https://abcdefgh.supabase.co"; const eg = "sk_live_${'x'.repeat(30)}";`;
const planted = {
  home: `<script>window.billing = "${K.restricted}"; fetch('/api/ai', { headers: { authorization: 'Bearer ${K.header}' } }).catch(() => {});</script>`,
  js: `${publicStuff}\nconst stripe = "${K.live}"; const admin = "${K.service}";`, mapContent: `export const supabaseKey = "${K.supa}";`,
  robots: 'User-agent: *\nDisallow: /admin/users\nDisallow: /debug/files/\nDisallow: /admin/settings\n',
  routes: { '/admin/users': { body: '<h1>All users</h1><p>Rows of accounts</p>' }, '/admin/settings': { body: '<form><input type="password"><button>Sign in</button></form>' }, '/admin/panel': { status: 401, body: 'Unauthorized' },
    '/debug/files/': { body: '<html><head><title>Index of /debug/files</title></head><body><h1>Index of /debug/files</h1><a href="dump.txt">dump.txt</a></body></html>' }, '/swagger/index.html': { body: '<title>Swagger UI</title><div id="swagger-ui"></div>' },
    '/api/ai': { body: '{}', type: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-credentials': 'true' } } },
};
async function run(parts) { const site = createPassiveSite(parts); await new Promise((r) => site.listen(PORT, '127.0.0.1', r)); const obs = await observeSite(`${BASE}/`); await new Promise((r) => { site.close(r); site.closeAllConnections?.(); }); const out = runChecks(obs, ctx); return { out, site, obs }; }

const first = await run(planted); const rep = first.out.report; const by = (id) => rep.results.find((r) => r.checkId === id); const json = JSON.stringify(first.out);
const f15 = by('SEC-015').findings; const kinds = f15.map((f) => f.evidence[0].split(' ')[0]).sort();
check('verdict: Exposure found', rep.verdict === 'Exposure found');
check('SEC-015: the live key is Critical, observed, with its location and only its prefix', f15.some((f) => f.severity === 'critical' && f.label === 'observed' && /sk_live_•••• in \/app\.js/.test(f.evidence[0])), f15.map((f) => f.evidence[0]).join(' | '));
check('SEC-015: restricted key, service-role JWT and sb_secret are reported too (page, script and source map), and nothing public is', f15.length === 5 && kinds.join() === ['eyJ••••', 'rk_live_••••', 'sb_secret_••••', 'sk-proj-••••', 'sk_live_••••'].sort().join()   /* the header key is also readable in the page */ && f15.some((f) => /source map/.test(f.evidence[0])), kinds.join());
check('no raw value appears anywhere in the results', Object.values(K).every((v) => !json.includes(v)) && !json.includes(K.service.split('.')[2]));
const f16 = by('SEC-016').findings;
check('SEC-016: a key sent in a request header is found, masked', f16.length === 1 && /sk-proj-•••• in the authorization header/.test(f16[0].evidence[0]), JSON.stringify(f16.map((f) => f.evidence)));
check('SEC-017: the published source map', by('SEC-017').status === 'found' && /app\.js\.map/.test(by('SEC-017').findings[0].evidence[0]));
const f18 = by('SEC-018').findings;
check('SEC-018: only the admin page that opens to a stranger is flagged (not the sign-in form, not the 401)', f18.length === 1 && f18[0].location === '/admin/users' && f18[0].label === 'inferred', f18.map((f) => f.location).join());
const f19 = by('SEC-019').findings.map((f) => `${f.location}:${f.title.split(' ')[0]}`).sort();
check('SEC-019: the file listing and the public API documentation', f19.length === 2 && f19.some((x) => x.startsWith('/debug/files/:A')) && f19.some((x) => x.startsWith('/swagger/index.html:API')), f19.join(' '));
check('SEC-020 on a plain-HTTP site says it could not be checked, and why', by('SEC-020').status === 'could_not_check' && /HTTPS/.test(by('SEC-020').why));
check('SEC-021 is Low (a suggestion), SEC-022 found from the observed headers and says reflection was not checked', by('SEC-021').findings[0]?.severity === 'low' && by('SEC-022').findings.length === 1 && /not checked/.test(by('SEC-022').why));
check('every report lists what was not checked, database exposure and fixed private files included', ALWAYS_NOT_CHECKED.every((l) => rep.notChecked.includes(l)));
check('.env was never requested, and only reads arrived', !first.site.seen.some((x) => x.path.startsWith('/.')) && first.site.seen.every((x) => x.method === 'GET'));
check('no title, impact or verdict promises anything (no "secure", "safe", "compliant", "protected")', !/\b(secure|safe|compliant|protected)\b/i.test(JSON.stringify(rep.results.flatMap((r) => [r.title, r.why ?? '', ...r.findings.flatMap((f) => [f.title, f.impact, f.severityRule])])) + rep.verdict + VERDICTS.join(' ')));

const second = await run(planted);
const prints = (r) => r.results.flatMap((x) => x.findings.map((f) => `${f.checkId} ${f.fingerprint}`)).sort().join();
check('the same site twice gives identical results and fingerprints', JSON.stringify(second.out.report.results) === JSON.stringify(rep.results), prints(second.out.report) === prints(rep) ? '' : 'fingerprints differ');
const rotated = makeCanaries().stripe; const third = await run({ ...planted, js: planted.js.replace(K.live, rotated) });
const keyPrint = (r) => r.results.find((x) => x.checkId === 'SEC-015').findings.find((f) => f.evidence[0].startsWith('sk_live_'))?.fingerprint;
check('after the key is rotated its fingerprint changes and the others stay', keyPrint(third.out.report) !== keyPrint(rep) && third.out.report.results[0].findings.filter((f) => rep.results[0].findings.some((g) => g.fingerprint === f.fingerprint)).length === 4);

const tidy = await run({ js: publicStuff, headers: { '*': { 'permissions-policy': 'camera=()', 'x-frame-options': 'DENY' } }, robots: 'User-agent: *\nDisallow:\n', sitemap: '<urlset></urlset>', mapContent: 'export const a = 1;' });
check('a tidy site: public keys and placeholders are not flagged; only the source map is mentioned', tidy.out.report.results.find((r) => r.checkId === 'SEC-015').status === 'none' && tidy.out.report.results.filter((r) => r.status === 'found').map((r) => r.checkId).join() === 'SEC-017', tidy.out.report.results.filter((r) => r.status === 'found').map((r) => r.checkId).join());
const failed = runChecks(first.obs, ctx, { mask: { maxLength: 10 } });
check('if the results cannot be masked, there is no report at all', failed.ok === false && !('report' in failed) && Object.values(K).every((v) => !failed.reason.includes(v)), failed.reason);

// ---- synthetic: what a local fixture cannot serve ----
const base = { url: 'https://shop.example/', finalUrl: 'https://shop.example/', origin: 'https://shop.example', pages: [{ url: 'https://shop.example/', role: 'home', status: 200, headers: {}, html: '<div id="root"></div>', text: '', forms: [], storageKeys: [], assets: [], consent: false, links: [] }], requests: [], responses: [], scripts: [], cookies: [], sourceMaps: [], routes: [], robots: { status: 200 }, sitemap: { status: 200 }, httpRedirect: { checked: true, toHttps: false }, certificate: { checked: true, valid: true, expiresInDays: 2 }, limits: [] };
const syn = runChecks({ ...base, requests: [{ url: 'https://api.openai.com/v1/chat/completions', method: 'GET', type: 'fetch', thirdParty: true, headers: {}, page: base.url }], routes: [{ url: 'https://shop.example/admin', foundIn: 'link', status: 200, type: 'text/html', body: '<div id="root"></div>' }] }, ctx).report;
const s = (id) => syn.results.find((r) => r.checkId === id);
check('SEC-016: a direct browser call to a paid API is flagged as inferred', s('SEC-016').findings[0]?.label === 'inferred' && /OpenAI/.test(s('SEC-016').findings[0].title));
check('SEC-018: a single-page app shell at an admin address is "could not check", not a finding', s('SEC-018').status === 'could_not_check');
check('SEC-020: no redirect to HTTPS and a certificate with 2 days left', s('SEC-020').findings.length === 2 && s('SEC-020').findings.some((f) => f.severity === 'high'));
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
