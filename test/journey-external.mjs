// Primary calls to action that lead to another site, on a generic fixture: header, page and footer links to ONE external scheduler, plus internal legal and
// blog pages. Discovery must keep the call to action (label and destination exactly as written, repeats merged), rank it above the legal and blog pages,
// keep crawling the same origin only, never open the other site, and say exactly what is verified and what is not. No site- or provider-specific rules.
// Run: node --experimental-strip-types test/journey-external.mjs
import http from 'node:http';
const PORT = 4374, SCHED = 4375; process.env.ALLOW_PRIVATE_HOSTS = `127.0.0.1:${PORT},127.0.0.1:${SCHED}`;   // the scheduler IS reachable, so opening it would show up in `hits`
const J = await import('../packages/flow-engine/journeys.ts'); const { discover } = await import('../packages/flow-engine/discover.ts'); const { runFlow } = await import('../packages/flow-engine/index.ts'); const { parseFlow } = await import('../packages/contracts/index.ts');
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };

// ---- pure: which external links count, and how they are merged ----
const L = (text, href, place = 'page', o = {}) => ({ text, href, attrHref: href, id: '', testId: '', aria: '', targetBlank: false, visible: true, idCount: 0, hrefCount: 1, place, ...o });
const O = 'https://acme.test'; const src = (links, steps = []) => ({ url: `${O}/`, steps, links });
{ const book = (host) => J.externalJourneys([src([L('Book a call', `https://${host}/team/intro-call?ref=header`, 'header'), L('Book a call', `https://${host}/team/intro-call?ref=footer`, 'footer'), L('Book a call', `https://${host}/team/intro-call`, 'page')])], O, `${O}/`);
  const a = book('scheduler.example.net'), b = book('calendly.com'), c = book('x9.invalid');
  check('three links to one destination (header, page, footer) are one journey, with where they were found', a.length === 1 && a[0].external.occurrences === 3 && a[0].external.foundIn.join() === 'header,page,footer');
  check('its label and destination are kept exactly as written on the page (the header link wins, query included)', a[0].external.label === 'Book a call' && a[0].external.destination === 'https://scheduler.example.net/team/intro-call?ref=header' && a[0].finalUrl === a[0].external.destination);
  check('no site- or provider-specific rules: the same page with a different host gives the same journey', [b, c].every((x) => x.length === 1 && x[0].purpose === a[0].purpose && x[0].external.occurrences === 3 && x[0].steps.length === a[0].steps.length));
  check('the step only looks: it waits for a visible link to that destination (any tracking parameters) with its label, it never clicks or opens the other site', a[0].steps.length === 1 && a[0].steps[0].action === 'wait_for' && /^a:is\(\[href="https:\/\/scheduler\.example\.net\/team\/intro-call"\],\[href\^="https:\/\/scheduler\.example\.net\/team\/intro-call\?"\],\[href\^="https:\/\/scheduler\.example\.net\/team\/intro-call#"\]\):visible$/.test(a[0].steps[0].selector) && a[0].steps[0].expect.map((e) => e.type).join() === 'visible,text_contains');
  const e0 = a[0].external;
  check('it says "Booking link verified" and "Booking completion untested", then what exactly was and was not checked', e0.verified[0] === 'Booking link verified.' && /on the page/.test(e0.verified[1]) && e0.verified[2].includes('scheduler.example.net') && e0.unverified[0] === 'Booking completion untested.' && /different site/.test(e0.unverified[1]) && /finish the task/.test(e0.unverified[2]), JSON.stringify(e0));
  const noun = (label, path) => J.externalJourneys([src([L(label, `https://s.example.net/${path}`, 'header')])], O, `${O}/`)[0].external.verified[0];
  check('the wording follows the journey type: sign-up, pricing and contact', noun('Sign up', 'signup') === 'Sign-up link verified.' && noun('See pricing', 'pricing') === 'Pricing link verified.' && noun('Talk to sales', 'sales') === 'Contact link verified.');
  check('a saved journey knows it is a hand-off from its key, and an ordinary journey does not', J.handoffNoun('booking|ext:https://s.example.net/call') === 'Booking' && J.handoffNoun('signup|ext:https://x.test/a') === 'Sign-up' && J.handoffNoun('booking|http://a.test/book') === null && J.handoffNoun(null) === null);
  check('the saved condition reads in plain words', J.describeAssertion(a[0].steps[0].expect[0]) === 'The link to https://scheduler.example.net/team/intro-call is on the page' && J.describeAssertion(a[0].steps[0].expect[1]) === 'The link says “Book a call”'); }
{ const js = J.externalJourneys([src([L('Follow us', 'https://social.example.net/acme', 'footer'), L('Privacy policy', 'https://docs.example.net/privacy', 'footer'), L('Delete account', 'https://app.example.net/delete', 'header'), L('Email us', 'mailto:hi@acme.test', 'footer'),
    L('Book a call', 'https://s.example.net/hidden', 'header', { visible: false }), L('Book a call', 'https://acme.test/book', 'header'), L('Sign up', 'https://app.example.net/signup', 'header'), L('Book a call', 'https://s.example.net/team/call', 'header', { attrHref: '' })])], O, `${O}/`);
  check('only visible, off-site, web calls to action count: not social, legal, destructive, mail, hidden, same-site or unselectable links', js.length === 1 && js[0].purpose === 'signup' && js[0].external.destination === 'https://app.example.net/signup', JSON.stringify(js.map((j) => j.key))); }
{ const js = J.externalJourneys([src([L('Pricing', `${O}/pricing`)]), { url: `${O}/about`, steps: [{ id: 'step-1-2', action: 'click', selector: 'a[href="/about"]', label: 'About', expect: [] }], links: [L('Talk to sales', 'https://forms.example.net/sales', 'page')] }], O, `${O}/`);
  check('a call to action found on a page reached by a click keeps the clicks that lead there', js.length === 1 && js[0].steps.length === 2 && js[0].steps[0].selector === 'a[href="/about"]' && js[0].steps[1].action === 'wait_for' && js[0].observed.some((o) => o.includes('Click ‘About’'))); }
{ const pg = (path, text, purposeText) => ({ snapshot: { url: `${O}${path}`, title: text, h1: text, keyElement: null }, from: null, linkText: purposeText ?? text, steps: [{ id: 'p' + path, action: 'click', selector: `a[href="${path}"]`, label: text, expect: [] }], depth: 1 });
  const ext = J.externalJourneys([src([L('Book a call', 'https://s.example.net/call', 'header')])], O, `${O}/`);
  const js = J.buildJourneys([pg('/privacy', 'Privacy policy'), pg('/blog', 'Blog'), pg('/team', 'Our team'), pg('/terms', 'Terms of service'), pg('/pricing', 'Pricing')], `${O}/`, ext);
  check('ranking: the booking call to action, then pricing, then other pages, then legal and blog pages last', js[0].external && js[1].purpose === 'pricing' && js[2].title === 'Our team' && js.slice(3).map((j) => j.title).sort().join() === 'Blog,Privacy policy,Terms of service', JSON.stringify(js.map((j) => j.title))); }

// ---- a generic site: header, page and footer links to one external scheduler, internal legal and blog pages ----
const state = { dest: '/team/intro-call', label: 'Book a call', hidden: false }; const hits = [];
const sched = http.createServer((req, res) => { hits.push(req.url); res.writeHead(200, { 'content-type': 'text/html' }); res.end('<h1>Scheduler</h1>'); });
const S = `http://127.0.0.1:${SCHED}`;
const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body>
<header><nav><a href="/">Acme</a> <a href="/pricing">Pricing</a> <a href="${S}${state.dest}?ref=header"${state.hidden ? ' style="display:none"' : ''}>${state.label}</a></nav></header>
<main><h1>${title}</h1>${body}</main>
<footer><a href="${S}${state.dest}?ref=footer">${state.label}</a> <a href="/privacy">Privacy policy</a> <a href="/terms">Terms of service</a> <a href="/blog">Blog</a> <a href="https://social.example.net/acme">Follow us</a> <a href="mailto:hi@acme.test">Email us</a></footer></body></html>`;
const site = http.createServer((req, res) => { const p = new URL(req.url, 'http://x').pathname; const t = { '/': 'Acme Studio', '/pricing': 'Pricing', '/privacy': 'Privacy policy', '/terms': 'Terms of service', '/blog': 'Blog' }[p];
  if (!t) { res.writeHead(404); return res.end('no'); } res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page(t, p === '/' ? `<a class="cta" href="${S}${state.dest}?ref=hero">${state.label}</a>` : `<p>${t}.</p>`)); });
await new Promise((r) => sched.listen(SCHED, '127.0.0.1', r)); await new Promise((r) => site.listen(PORT, '127.0.0.1', r));
const START = `http://127.0.0.1:${PORT}/`;
try {
  const d = await discover(START); const js = d.journeys; const ext = js.filter((j) => j.external);
  check('one external call to action is found, although three links point to it (header, page body, footer)', ext.length === 1 && ext[0].external.occurrences === 3 && ext[0].external.foundIn.join() === 'header,page,footer', JSON.stringify(ext.map((j) => j.external)));
  check('its label and destination are preserved exactly (the header link’s address, query included)', ext[0].external.label === 'Book a call' && ext[0].external.destination === `${S}/team/intro-call?ref=header`);
  check('it is a booking journey and ranks first, above every legal and blog page', ext[0].purpose === 'booking' && js[0] === ext[0]);
  const idx = (p) => js.findIndex((j) => j.finalUrl.endsWith(p)); const low = ['/privacy', '/terms', '/blog'].map(idx);
  check('legal and blog pages are still found (same-origin crawling is unchanged) but rank last', low.every((i) => i >= 0) && Math.min(...low) > idx('/pricing') && idx('/pricing') > 0, JSON.stringify(js.map((j) => [j.purpose, j.title])));
  check('links to other sites that are not calls to action (social, mail) are not journeys', !js.some((j) => /social|mailto/.test(j.finalUrl)));
  check('the external site is not followed or crawled: it still counts under "leaves the site", and was never requested', (d.skipped.find((s) => s.reason === 'leaves the site')?.count ?? 0) >= 1 && hits.length === 0, `hits ${hits.length}`);
  check('the journey says what was verified and what was not', ext[0].external.verified[0] === 'Booking link verified.' && ext[0].external.unverified[0] === 'Booking completion untested.' && /127\.0\.0\.1:4375 is a different site, so Avara does not open it/.test(ext[0].external.unverified[1]), JSON.stringify(ext[0].external.unverified));

  const flow = (steps) => { const r = parseFlow({ id: 'x', name: 'x', startUrl: START, steps }); if (!r.ok) throw new Error(r.error); return r.flow; };
  const run = await runFlow(flow(ext[0].steps));
  check('saved and run, it passes: the link is present with its label and the expected destination, and the other site is still never opened', run.status === 'passed' && hits.length === 0, JSON.stringify(run.steps.map((s) => [s.stepId, s.status, s.error])));
  state.dest = '/team/other-call'; const moved = await runFlow(flow(ext[0].steps));
  check('if the destination changes, the run fails: the expected destination no longer matches', moved.status === 'failed' && moved.steps.at(-1).status === 'failed');
  state.dest = '/team/intro-call'; state.label = 'Schedule'; const relabelled = await runFlow(flow(ext[0].steps));
  check('if the label changes, the run fails', relabelled.status === 'failed');
  state.label = 'Book a call'; state.hidden = true; const hidden = await runFlow(flow(ext[0].steps));
  check('the footer and page links still satisfy it when the header link is hidden (it needs a visible link, not a particular one)', hidden.status === 'passed' && hits.length === 0);
  check('the other site was never requested at any point', hits.length === 0, `hits ${hits.length}`);
} finally { site.close(); sched.close(); }
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
