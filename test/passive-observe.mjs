// The passive observation: reads only (no send ever arrives, nothing is clicked or submitted), opens only linked sign-in, sign-up, reset and payment pages, reads robots.txt, the sitemap,
// advertised source maps and debug addresses it was pointed to, never guesses a path, and never copies a cookie value. Needs Chrome. Run: node --experimental-strip-types test/passive-observe.mjs
import { rnd } from './support/canaries.mjs';
const PORT = 4462; process.env.ALLOW_PRIVATE_HOSTS = `127.0.0.1:${PORT}`;
process.on('uncaughtException', (e) => { if (e?.syscall === 'setTypeOfService') return; console.error(e); process.exit(1); });
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { createPassiveSite } = await import('../fixture/apps/passive-site.mjs');
const { observeSite, roleOf } = await import('../scanner/observe.ts');
const COOKIE_VALUE = rnd(40); const TOKEN_VALUE = rnd(40);
const site = createPassiveSite({ cookies: [`session=${COOKIE_VALUE}; Path=/`], home: `<script>localStorage.setItem('auth_token', '${TOKEN_VALUE}'); fetch('/track', { method: 'POST', body: 'x' }).catch(() => {});</script>`,
  routes: { '/admin/panel': { body: '<h1>Admin</h1>' }, '/debug/info': { body: '{"debug":true}', type: 'application/json' }, '/swagger/index.html': { body: '<title>Swagger UI</title>' } } });
await new Promise((r) => site.listen(PORT, '127.0.0.1', r)); const BASE = `http://127.0.0.1:${PORT}`;

const t = Date.now(); const obs = await observeSite(`${BASE}/`); const secs = Math.round((Date.now() - t) / 1000);
const asked = site.seen.map((x) => x.path);
check('only GET requests arrive: no login, signup, reset or tracking send', site.seen.every((x) => x.method === 'GET') && !asked.includes('/session') && !asked.includes('/accounts') && !asked.includes('/reset') && !asked.includes('/track'), [...new Set(site.seen.map((x) => x.method))].join());
check('the home, sign-in, sign-up, reset and payment pages were read, once each', obs.pages.map((p) => p.role).sort().join() === 'home,login,payment,reset,signup', obs.pages.map((p) => p.role).join());
check('page roles come from the address only', roleOf(`${BASE}/auth/sign-in`) === 'login' && roleOf(`${BASE}/create-account`) === 'signup' && roleOf(`${BASE}/forgot`) === 'reset' && roleOf(`${BASE}/checkout`) === 'payment' && roleOf(`${BASE}/authors`) === 'other');
check('forms are read with their method, target and field types, and nothing was filled in', obs.pages.find((p) => p.role === 'login').forms[0].method === 'post' && obs.pages.find((p) => p.role === 'login').forms[0].fields.some((f) => f.type === 'password' && f.autocomplete === 'current-password'));
check('no address nobody pointed to was asked for (.env exists and is never requested), and "log out" is never opened', !asked.includes('/.env') && !asked.includes('/logout') && !asked.includes('/.git/config'));
check('debug and admin addresses found in links, robots.txt and the sitemap were read, and say where they were found', obs.routes.map((r) => r.foundIn).sort().join() === 'link,robots,sitemap' && obs.routes.every((r) => r.status === 200), obs.routes.map((r) => `${r.foundIn}:${new URL(r.url).pathname}`).join(' '));
check('the advertised source map was read and holds source', obs.sourceMaps.length === 1 && obs.sourceMaps[0].hasContent);
check('a cookie is kept as a name and flags: its value is nowhere in the cookie list', obs.cookies.some((c) => c.name === 'session' && c.httpOnly === false) && !JSON.stringify(obs.cookies).includes(COOKIE_VALUE));
check('browser storage is kept as key names only', obs.pages[0].storageKeys.includes('auth_token') && !JSON.stringify(obs.pages.map((p) => p.storageKeys)).includes(TOKEN_VALUE));
check('refused sends are said as a limit, and a plain-HTTP site’s redirect and certificate are "not checked" with the reason', obs.limits.some((l) => /would send data/.test(l)) && !obs.httpRedirect.checked && !obs.certificate.checked && !!obs.certificate.why, obs.limits.join(' | '));
check('it stays small: bounded requests and time', site.seen.length < 40 && secs < 90, `${site.seen.length} requests in ${secs}s`);
let refused = false; delete process.env.ALLOW_PRIVATE_HOSTS; try { await observeSite(`${BASE}/`); } catch { refused = true; }
check('a private address is refused', refused);
site.close();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
