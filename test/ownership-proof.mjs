// Ownership proof must come from the site it claims to prove: the home page of exactly that origin, or the verification file at exactly that address. A redirect to another site, a tag on some
// other page, or a tag a visitor could have written into the page body, comment or script must never count. Run: node --experimental-strip-types test/ownership-proof.mjs
import http from 'node:http';
const A = 4471, B = 4472; process.env.ALLOW_PRIVATE_HOSTS = `127.0.0.1:${A},127.0.0.1:${B}`;
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { findProof } = await import('../lib/security/ownership-proof.ts');
const TOKEN = 'avara-verify-attacker-or-owner-token'; const TAG = `<meta name="avara-site-verification" content="${TOKEN}">`;
const page = (head = '', body = '') => `<!doctype html><html><head><meta charset="utf-8"><title>t</title>${head}</head><body>${body}</body></html>`;
const site = { a: {}, b: {} };
const serve = (name, port) => new Promise((r) => { const s = http.createServer((q, res) => { const u = new URL(q.url, 'http://x'); const hit = site[name][u.pathname];
  if (hit?.hang) return;
  if (u.pathname === '/redirect') { res.writeHead(302, { location: u.searchParams.get('to') }); return res.end(); }
  if (!hit) { res.writeHead(404, { 'content-type': 'text/html' }); return res.end(page(site[name].notFoundHead ?? '')); }
  if (hit.to) { res.writeHead(hit.status ?? 302, { location: hit.to }); return res.end(); }
  res.writeHead(hit.status ?? 200, { 'content-type': hit.type ?? 'text/html; charset=utf-8' }); res.end(hit.body); }); s.listen(port, '127.0.0.1', () => r(s)); });
const servers = [await serve('a', A), await serve('b', B)];
const VICTIM = `http://127.0.0.1:${A}`, OTHER = `http://127.0.0.1:${B}`;
const reset = () => { site.a = { '/': { body: page() } }; site.b = { '/': { body: page(TAG) }, '/avara-verification.txt': { body: TOKEN, type: 'text/plain' } }; };
const refused = async (url) => { const r = await findProof(url, TOKEN); return { refused: r.ok === false, r }; };
const expectRefused = async (name, url, setup) => { reset(); setup?.(); const x = await refused(url); check(name, x.refused, x.refused ? '' : `ACCEPTED as ${x.r.method} for ${x.r.origin}`); };

await expectRefused('an open redirect on the victim to another site’s tag does not prove the victim', `${VICTIM}/redirect?to=${encodeURIComponent(OTHER + '/')}`);
await expectRefused('a home page that redirects to another site does not prove this one', `${VICTIM}/`, () => { site.a['/'] = { to: `${OTHER}/` }; });
await expectRefused('a verification file that redirects to another site does not count', `${VICTIM}/`, () => { site.a['/avara-verification.txt'] = { to: `${OTHER}/avara-verification.txt` }; });
await expectRefused('a verification file that redirects to another path on the same site does not count', `${VICTIM}/`, () => { site.a['/avara-verification.txt'] = { to: '/uploads/mine.txt' }; site.a['/uploads/mine.txt'] = { body: TOKEN, type: 'text/plain' }; });
await expectRefused('a tag on some other page (a user page on a shared host) does not prove the whole site', `${VICTIM}/users/someone`, () => { site.a['/users/someone'] = { body: page(TAG) }; });
await expectRefused('a tag in the page body (visitor-written content) does not count', `${VICTIM}/`, () => { site.a['/'] = { body: page('', `<div class="comment">${TAG}</div>`) }; });
await expectRefused('a tag inside a comment or a script in the head does not count', `${VICTIM}/`, () => { site.a['/'] = { body: page(`<!-- ${TAG} --><script>var s = '${TAG}';</script>`) }; });
await expectRefused('a tag on an error page does not count', `${VICTIM}/`, () => { site.a['/'] = { body: page(TAG), status: 404 }; });
await expectRefused('another person’s token does not count', `${VICTIM}/`, () => { site.a['/'] = { body: page('<meta name="avara-site-verification" content="avara-verify-someone-else">') }; });

// ---- tags a text search would accept but a browser does not read as the page's own <meta> ----
await expectRefused('a tag written inside another element’s attribute does not count', `${VICTIM}/`, () => { site.a['/'] = { body: page(`<link rel="x" title='${TAG}'>`) }; });
await expectRefused('a tag inside <svg> does not count', `${VICTIM}/`, () => { site.a['/'] = { body: page(`<svg><desc>${TAG}</desc></svg>`) }; });
await expectRefused('a tag inside <template> or <noscript> does not count', `${VICTIM}/`, () => { site.a['/'] = { body: page(`<template>${TAG}</template><noscript>${TAG}</noscript>`) }; });
{ reset(); site.a['/'] = { hang: true }; site.a['/avara-verification.txt'] = { hang: true }; const t0 = Date.now(); const slow = await findProof(`${VICTIM}/`, TOKEN, { deadlineMs: 1500 }); const ms = Date.now() - t0;
  check('a site that never answers is given up on at the deadline, with a plain reason, and proves nothing', slow.ok === false && ms < 4000 && /too long|could not reach/i.test(slow.message), `${ms} ms: ${slow.message}`); }

reset(); site.a['/'] = { body: page(TAG) }; let r = await findProof(`${VICTIM}/`, TOKEN);
check('the tag in the home page’s head proves that origin', r.ok && r.method === 'meta' && r.origin === VICTIM, JSON.stringify(r));
r = await findProof(`${VICTIM}/pricing?x=1`, TOKEN); check('a live address with a path still reads the home page', r.ok && r.origin === VICTIM);
reset(); site.a['/'] = { to: '/en/' }; site.a['/en/'] = { body: page(`<meta content='${TOKEN}' name='avara-site-verification' />`) }; r = await findProof(`${VICTIM}/`, TOKEN);
check('a home page that redirects within the same site still counts, attributes in either order and quoting', r.ok && r.method === 'meta', JSON.stringify(r));
reset(); site.a['/avara-verification.txt'] = { body: `${TOKEN}\n`, type: 'text/plain' }; r = await findProof(`${VICTIM}/`, TOKEN);
check('the verification file at exactly that address proves the origin', r.ok && r.method === 'file' && r.origin === VICTIM, JSON.stringify(r));
reset(); site.a['/'] = { to: `${OTHER}/` }; r = await findProof(`${VICTIM}/`, TOKEN);
check('when the address moves elsewhere, the message says where, so the owner can use that address', r.ok === false && r.message.includes(OTHER), r.message);
for (const s of servers) { s.closeAllConnections?.(); s.close(); }
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
