// A small site for the passive checks. `parts` switches planted problems on; with none it is an ordinary, tidy site. Secret-shaped values are passed in by the test (assembled at run time).
// Every request the server receives is recorded, so a test can assert that only reads arrived and that no unlinked path was ever asked for.
import http from 'node:http';

const html = (title, body, head = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>${head}</head><body><header><a href="/">Home</a> <a href="/login">Log in</a> <a href="/signup">Sign up</a> <a href="/pricing">Pricing</a> <a href="/forgot-password">Forgot password</a> <a href="/logout">Log out</a></header><main><h1>${title}</h1>${body}</main></body></html>`;

export function createPassiveSite(parts = {}) {
  const seen = [];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); const p = u.pathname; seen.push({ method: req.method, path: p, search: u.search, origin: req.headers.origin ?? null });
    const send = (code, body, type = 'text/html; charset=utf-8', extra = {}) => { res.writeHead(code, { 'content-type': type, ...(parts.headers?.[p] ?? parts.headers?.['*'] ?? {}), ...extra }); res.end(body); };
    if (parts.routes?.[p]) { const r = parts.routes[p]; return send(r.status ?? 200, r.body, r.type ?? 'text/html; charset=utf-8', r.headers ?? {}); }
    if (p === '/') return send(200, html('Passive Shop', `<p>We sell things.</p><p><a href="/about">About</a> <a href="/admin/panel">Staff</a></p>${parts.home ?? ''}`, `<script src="/app.js"></script>${parts.head ?? ''}`), undefined, parts.cookies ? { 'set-cookie': parts.cookies } : {});
    if (p === '/app.js') return send(200, `${parts.js ?? 'window.ready = true;'}\n//# sourceMappingURL=app.js.map`, 'text/javascript');
    if (p === '/app.js.map') return send(200, JSON.stringify({ version: 3, sources: ['src/app.ts'], sourcesContent: [parts.mapContent ?? 'export const ready = true;'], mappings: '' }), 'application/json');
    if (p === '/login') return send(200, html('Log in', parts.login ?? '<form method="post" action="/session"><input type="email" name="email" autocomplete="username"><input type="password" name="password" autocomplete="current-password"><button>Log in</button></form>'));
    if (p === '/signup') return send(200, html('Sign up', parts.signup ?? '<form method="post" action="/accounts"><input type="email" name="email" autocomplete="email"><input type="password" name="password" autocomplete="new-password"><button>Create account</button></form>'));
    if (p === '/forgot-password') return send(200, html('Reset password', '<form method="post" action="/reset"><input type="email" name="email" autocomplete="email"><button>Send link</button></form>'));
    if (p === '/pricing') return send(200, html('Pricing', parts.pricing ?? '<p>$10 a month.</p>'));
    if (p === '/about') return send(200, html('About', '<p>A small team.</p>'));
    if (p === '/robots.txt') return send(200, parts.robots ?? 'User-agent: *\nDisallow: /debug/info\n', 'text/plain');
    if (p === '/sitemap.xml') return send(200, parts.sitemap ?? '<?xml version="1.0"?><urlset><url><loc>/about</loc></url><url><loc>/swagger/index.html</loc></url></urlset>', 'application/xml');
    if (p === '/.env') return send(200, 'SECRET=1', 'text/plain');   // exists, and must never be asked for: nothing links to it
    return send(404, html('Not found', '<p>No such page.</p>'));
  });
  server.seen = seen;
  return server;
}
