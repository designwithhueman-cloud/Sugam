// A small site with MANY visitor journeys, for the multi-journey tests: booking, sign-up, pricing and contact, three plain pages (about, features, customers), a legal
// page (Privacy policy: a path that is found but never a task), and two links that change state (Log out, Delete account: never followed).
// Switches for the repair-loop test: state.removed (a nav link taken out), state.copy (a page's sentence changed), state.slowMs (/slow).
// The same "Book a call" call to action is in the header, the page body and the footer: one journey. `state.broken` lists paths that answer 404 (a journey that breaks).
import http from 'node:http';
const NAV = [['/book', 'Book a call'], ['/pricing', 'Pricing'], ['/signup', 'Sign up'], ['/contact', 'Contact'], ['/about', 'About'], ['/features', 'Features'], ['/customers', 'Customers']];
const PAGES = { '/book': ['Book a call', 'Pick a time that suits you.'], '/pricing': ['Pricing', 'Simple plans for every team.'], '/signup': ['Create your account', 'Start in a minute.'], '/contact': ['Contact us', 'Write to our team.'],
  '/about': ['About us', 'A small team.'], '/features': ['Features', 'What it does.'], '/customers': ['Customers', 'Who uses it.'], '/privacy': ['Privacy policy', 'How we handle data.'] };
const shell = (title, body, removed = new Set()) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>body{font:16px sans-serif;margin:0}nav a,footer a{margin-right:14px}main{padding:24px}</style></head><body>
<header><nav><a href="/">Acme</a>${NAV.filter(([h]) => !removed.has(h)).map(([h, t]) => `<a href="${h}">${t}</a>`).join('')}</nav></header><main>${body}</main>
<footer><a href="/book">Book a call</a><a href="/privacy">Privacy policy</a><a href="/logout">Log out</a><a href="/delete">Delete account</a></footer></body></html>`;
export function createMultiSite() {
  const state = { broken: new Set(), removed: new Set(), copy: {}, slowMs: 0 }; const hits = [];   // removed: paths whose navigation link is taken out of every page; copy: a path's sentence replaced; slowMs: how long /slow takes
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname; hits.push(p); const send = (c, h) => { res.writeHead(c, { 'content-type': 'text/html; charset=utf-8' }); res.end(h); };
    if (p === '/') return send(200, shell('Acme Studio', '<h1>Acme Studio</h1><p>We make things for teams.</p><p><a href="/book">Book a call</a></p>', state.removed));
    if (p === '/messy') return send(200, '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Acme Studio</title></head><body><header><nav><a href="/">Acme</a> <a href="/pricing">Pricing</a></nav></header><main><h1>Acme Studio</h1><p>We help teams ship better products.</p><img src="/x.png" width="300" height="120"><button id="b1"></button><a href="/pricing">click here</a><form><input type="text" placeholder="Email"><button type="submit">Go</button></form></main></body></html>');   // a page with plain, fixable problems, for the page-finding builder check
    if (p === '/slow') return void setTimeout(() => send(200, '<h1>Slow</h1>'), state.slowMs);
    if (state.broken.has(p)) return send(404, '<h1>Not found</h1>');
    if (PAGES[p]) return send(200, shell(PAGES[p][0], `<h1>${PAGES[p][0]}</h1><p>${state.copy[p] ?? PAGES[p][1]}</p>`, state.removed));
    if (p === '/logout' || p === '/delete') return send(200, '<h1>Done</h1>');
    return send(404, '<h1>Not found</h1>');
  });
  server.state = state; server.hits = hits; return server;
}
