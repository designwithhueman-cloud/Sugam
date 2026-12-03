// Fixture for journey discovery: a small marketing site with a two-click booking journey (Home → Book a call → Choose a time → calendar), duplicate links to
// the same page, links discovery must never follow (delete, log out, an external site, mail, a file), and switchable states:
//   state.tweaks = harmless release changes that must NEVER change a verdict (reliability gate): 'banner' | 'footer-copy' | 'nav-reorder' | 'padding' | 'extra-text' (state.slowCalendarMs adds a slow-but-under-limit response)
//   state.mode = 'ok' | 'blocked-link' (the “Choose a time” link is worded “Buy now”, which a saved flow will not click) | 'broken-calendar' (the calendar is gone from the last page) | 'broken-link' (“Choose a time” leads to a missing page) | 'changed' (the home link is renamed and moved to /schedule) | 'calendar-fallback-200' (the calendar address answers 200 with the home page, as a single-page-app fallback does) | 'down-503' (every request answers 503)
// `server.hits` records every path requested, so a test can prove which pages were never visited.
import http from 'node:http';

const shell = (title, body, book = '/book', tw = []) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>${tw.includes('padding') ? '<style>main{padding:2rem 3rem}header nav a{padding:.5rem}.wrap{max-width:60rem}</style>' : ''}</head><body>${tw.includes('banner') ? '<div class="promo">Summer offer: a free audit this week.</div>' : ''}<header><nav>${tw.includes('nav-reorder') ? '<a href="/">Acme</a> NAV_BOOK <a href="/about">About</a> <a href="/pricing">Pricing</a>' : '<a href="/">Acme</a> <a href="/pricing">Pricing</a> <a href="/about">About</a> NAV_BOOK'}</nav></header><main${tw.includes('padding') ? ' class="wrap"' : ''}>${body}${tw.includes('extra-text') ? '<p>Trusted by 200+ teams in 14 countries.</p><p>Read our latest notes on the blog.</p>' : ''}</main>
<footer>${tw.includes('footer-copy') ? '<p>© 2026 Acme Studio. All rights reserved. Made in Lisbon.</p>' : ''}<a href="${book}/">Book a call</a> <a href="${book}?ref=footer">Book a call</a> <a href="/delete">Delete account</a> <a href="/logout">Log out</a> <a href="https://example.org/partner">Partner site</a> <a href="mailto:hi@acme.test">Email us</a> <a href="/brochure.pdf">Brochure</a></footer></body></html>`;

export function createJourneySite({ mode = 'ok' } = {}) {
  const state = { mode, slowCalendarMs: 0, tweaks: [] }; const hits = [];   // slowCalendarMs: the calendar page answers that many milliseconds late (to start a run, then approve a new version while it is in flight) const hits = [];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); const p = u.pathname; hits.push(p); if (state.mode === 'down-503') { res.writeHead(503, { 'content-type': 'text/html' }); return res.end('<h1>Service unavailable</h1>'); } const send = (code, html) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); };
    const changed = state.mode === 'changed'; const book = changed ? '/schedule' : '/book'; const bookText = changed ? 'Schedule a demo' : 'Book a call';
    const T = state.tweaks; const nav = (html) => html.replace('NAV_BOOK', `<a href="${book}">${bookText}</a>`);
    if (p === '/') return send(200, nav(shell('Acme Studio', '<h1>Acme Studio</h1><p>We make things.</p>', book, T)));
    if (p === '/pricing') return send(200, nav(shell('Pricing', '<h1>Pricing</h1><p>Simple plans.</p>', book, T)));
    if (p === '/about') return send(200, nav(shell('About', '<h1>About us</h1><p>A small team.</p>', book, T)));
    if (p === '/book' || p === '/book/' || p === '/schedule') return send(200, nav(shell(bookText, `<h1>${bookText}</h1><p>Pick a slot with our team.</p><a href="${p.startsWith('/sch') ? '/schedule' : '/book'}/${state.mode === 'broken-link' ? 'missing' : 'calendar'}">${state.mode === 'blocked-link' ? 'Buy now' : 'Choose a time'}</a>`, book, T)));
    if (state.mode === 'calendar-fallback-200' && (p === '/book/calendar' || p === '/schedule/calendar')) return send(200, nav(shell('Acme Studio', '<h1>Acme Studio</h1><p>We make things.</p>', book, T)));
    if (p === '/book/calendar' || p === '/schedule/calendar') return (state.slowCalendarMs ? (fn) => setTimeout(fn, state.slowCalendarMs) : (fn) => fn())(() => send(200, nav(shell('Pick a time', state.mode === 'broken-calendar' ? '<h1>Pick a time</h1><p>Sorry, no times are available.</p>' : '<h1>Pick a time</h1><div id="booking-calendar" role="grid" aria-label="Booking calendar"><button type="button">Mon 10:00</button><button type="button">Tue 14:00</button></div>', book, T))));
    if (p === '/delete' || p === '/logout' || p === '/brochure.pdf') return send(200, '<h1>Done</h1>');
    return send(404, '<h1>Not found</h1>');
  });
  server.state = state; server.hits = hits; return server;
}
