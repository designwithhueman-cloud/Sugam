// Collects what the passive checks need, read-only: the page and up to a few pages it links to (sign-in, sign-up, reset, payment), in a guarded browser (GET, HEAD and OPTIONS only; nothing
// is clicked, typed or submitted), plus a handful of plain GETs that every visitor could make: robots.txt, the sitemap, source maps the page itself advertises, and debug or admin addresses
// found in links, robots.txt or the sitemap. No path is guessed. Every address passes the same public-address check as the scanner.
import tls from 'node:tls';
import dns from 'node:dns/promises';
import net from 'node:net';
import { chromium, type BrowserContext, type Page } from 'playwright';
import { checkUrl, isBlockedIp } from '../lib/net/guard.ts';
import { startEgressProxy } from './egress-proxy.ts';
import { BROWSER_ARGS, createGuard, guardContext } from './network-guard.ts';
import { guardedGet } from '../packages/security-exposure/index.ts';
import type { Observation, PageSeen, Route, Form } from '../packages/passive-checks/observation.ts';

export const OBSERVE_LIMITS = { pages: 5, scripts: 40, scriptBytes: 2_000_000, requests: 600, maps: 10, routes: 10, navMs: 20_000 } as const;
const ROLE: [PageSeen['role'], RegExp][] = [['reset', /(forgot|reset)[-_]?(password)?|password[-_]?reset/i], ['signup', /sign[-_]?up|register|create[-_]?account|join/i], ['login', /log[-_]?in|sign[-_]?in|auth(?!or)/i], ['payment', /checkout|pay(ment)?s?\b|billing|pricing|subscribe|cart/i]];
export const roleOf = (url: string): PageSeen['role'] => { const p = (() => { try { return new URL(url).pathname; } catch { return ''; } })(); return ROLE.find(([, re]) => re.test(p))?.[0] ?? 'other'; };
const DEBUG_ROUTE = /\/(admin|administrator|debug|_debug|phpinfo|server-status|actuator|swagger(-ui)?|api-docs|openapi(\.json)?|graphiql|graphql|_next\/data|console|dashboard\/admin)(\/|\.|$)/i;
const STATE_CHANGING = /\/(logout|signout|delete|remove|destroy|checkout|cart\/add|purchase|unsubscribe|cancel|close-account)(?:[/?#]|$)/i;

const IN_PAGE = `() => {
  const abs = (u) => { try { return new URL(u, location.href).href; } catch { return ''; } };
  const field = (i) => ({ type: (i.getAttribute('type') || i.tagName.toLowerCase()).toLowerCase(), name: (i.getAttribute('name') || i.id || i.getAttribute('placeholder') || '').slice(0, 60), autocomplete: (i.getAttribute('autocomplete') || '').toLowerCase() });
  const forms = [...document.querySelectorAll('form')].slice(0, 20).map((f) => ({ action: abs(f.getAttribute('action') || location.href), method: (f.getAttribute('method') || 'get').toLowerCase(), fields: [...f.querySelectorAll('input, select, textarea')].slice(0, 40).map(field), inFrame: false }));
  const loose = [...document.querySelectorAll('input[type=password], input[autocomplete^="cc-"], input[name*="card" i]')].filter((i) => !i.closest('form')).slice(0, 10);
  if (loose.length) forms.push({ action: '', method: '', fields: loose.map(field), inFrame: false });
  const assets = [
    ...[...document.querySelectorAll('script[src]')].map((s) => ({ url: s.src, kind: 'script', integrity: !!s.integrity })),
    ...[...document.querySelectorAll('link[rel~="stylesheet"][href]')].map((l) => ({ url: l.href, kind: /fonts?\\./.test(l.href) ? 'font' : 'style', integrity: !!l.integrity })),
    ...[...document.querySelectorAll('iframe[src]')].map((f) => ({ url: f.src, kind: 'frame', integrity: false })),
  ].slice(0, 100);
  const consent = !!document.querySelector('[id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [aria-label*="cookie" i]') || [...document.querySelectorAll('button, [role=button]')].some((b) => /^(accept( all)?( cookies)?|reject( all)?|allow( all)? cookies|manage (cookies|preferences))$/i.test((b.innerText || '').trim()));
  let storageKeys = []; try { storageKeys = [...Object.keys(localStorage), ...Object.keys(sessionStorage)].slice(0, 100); } catch (e) {}
  return { forms, assets, consent, storageKeys, text: (document.body ? document.body.innerText : '').slice(0, 200000), html: document.documentElement.outerHTML.slice(0, 1500000), links: [...document.querySelectorAll('a[href]')].map((a) => abs(a.getAttribute('href'))).filter((u) => u.startsWith('http')).slice(0, 300) };
}`;

async function certificateOf(origin: string): Promise<Observation['certificate']> {
  const u = new URL(origin); if (u.protocol !== 'https:') return { checked: false, valid: null, expiresInDays: null, why: 'The page is not served over HTTPS.' };
  const port = Number(u.port || 443);
  try {
    const addrs = net.isIP(u.hostname) ? [{ address: u.hostname }] : await dns.lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => isBlockedIp(a.address))) return { checked: false, valid: null, expiresInDays: null, why: 'The address is not a public one.' };
    return await new Promise((resolve) => {
      const s = tls.connect({ host: addrs[0].address, port, servername: net.isIP(u.hostname) ? undefined : u.hostname, rejectUnauthorized: false, timeout: 6000 }, () => {
        const c = s.getPeerCertificate(); const days = c?.valid_to ? Math.floor((Date.parse(c.valid_to) - Date.now()) / 86_400_000) : null;
        resolve({ checked: true, valid: s.authorized, expiresInDays: days, why: s.authorized ? undefined : String(s.authorizationError).slice(0, 80) }); s.destroy();
      });
      s.on('error', () => resolve({ checked: false, valid: null, expiresInDays: null, why: 'The secure connection could not be opened.' }));
      s.on('timeout', () => { s.destroy(); resolve({ checked: false, valid: null, expiresInDays: null, why: 'The secure connection timed out.' }); });
    });
  } catch { return { checked: false, valid: null, expiresInDays: null, why: 'The address could not be resolved.' }; }
}

/** `routes: false` reads no robots.txt, sitemap or debug/admin address: for a caller that runs no check that uses them, so those requests are never made. */
export async function observeSite(url: string, o: { maxPages?: number; routes?: boolean } = {}): Promise<Observation> {
  await checkUrl(url);
  const proxy = await startEgressProxy(); const browser = await chromium.launch({ channel: process.env.SUGAM_CHROME_CHANNEL ?? 'chrome', headless: true, args: ['--proxy-bypass-list=<-loopback>', '--disable-extensions', ...BROWSER_ARGS] });
  const obs: Observation = { url, finalUrl: url, origin: new URL(url).origin, pages: [], requests: [], responses: [], scripts: [], cookies: [], sourceMaps: [], routes: [], robots: { status: null }, sitemap: { status: null },
    httpRedirect: { checked: false, toHttps: null }, certificate: { checked: false, valid: null, expiresInDays: null }, limits: [] };
  const advertised = new Set<string>(); const pending: Promise<unknown>[] = [];
  let context: BrowserContext | null = null;
  try {
    context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', acceptDownloads: false, proxy: { server: proxy.url } });
    const guard = createGuard(); await guardContext(context, guard);
    let current = url;
    const third = (u: string) => { try { return new URL(u).origin !== obs.origin; } catch { return true; } };
    context.on('request', (r) => { if (obs.requests.length < OBSERVE_LIMITS.requests) obs.requests.push({ url: r.url(), method: r.method(), type: r.resourceType(), thirdParty: third(r.url()), headers: r.headers(), page: current }); });
    context.on('response', (r) => {
      const type = r.request().resourceType(); const headers = r.headers();
      if (obs.responses.length < OBSERVE_LIMITS.requests) obs.responses.push({ url: r.url(), status: r.status(), headers });
      const mapHeader = headers['sourcemap'] ?? headers['x-sourcemap']; if (mapHeader) { try { advertised.add(new URL(mapHeader, r.url()).href); } catch { /* not an address */ } }
      if ((type === 'script' || type === 'xhr' || type === 'fetch') && r.status() === 200 && obs.scripts.length < OBSERVE_LIMITS.scripts && /javascript|json|text/i.test(headers['content-type'] ?? 'javascript')) {
        pending.push(r.text().then((text) => {
          if (text.length > OBSERVE_LIMITS.scriptBytes) { obs.limits.push('A large script was not read in full.'); text = text.slice(0, OBSERVE_LIMITS.scriptBytes); }
          obs.scripts.push({ url: r.url(), inline: false, thirdParty: third(r.url()), text });
          const m = /\/[/*][#@]\s*sourceMappingURL=([^\s'"*]+)/.exec(text.slice(-2000)); if (m && !m[1].startsWith('data:')) { try { advertised.add(new URL(m[1], r.url()).href); } catch { /* not an address */ } }
        }).catch(() => {}));
      }
    });
    const visit = async (page: Page, target: string, role: PageSeen['role']) => {
      current = target;
      await checkUrl(target);
      const res = await page.goto(target, { waitUntil: 'load', timeout: OBSERVE_LIMITS.navMs });
      await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {}); await page.waitForTimeout(300);
      if (!res) throw new Error('no response');
      const seen = (await page.evaluate(`(${IN_PAGE})()`)) as { forms: Omit<Form, 'page'>[]; assets: { url: string; kind: PageSeen['assets'][number]['kind']; integrity: boolean }[]; consent: boolean; storageKeys: string[]; text: string; html: string; links: string[] };
      const landed = page.url();
      obs.pages.push({ url: landed, role, status: res.status(), headers: res.headers(), html: seen.html, text: seen.text, forms: seen.forms.map((f) => ({ ...f, page: landed })), storageKeys: seen.storageKeys, assets: seen.assets.map((a) => ({ ...a, thirdParty: third(a.url) })), consent: seen.consent, links: seen.links });
      // names and flags only: a cookie's value is never copied
      for (const c of await context!.cookies()) if (!obs.cookies.some((x) => x.name === c.name && x.domain === c.domain)) obs.cookies.push({ name: c.name, domain: c.domain, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite, lifetimeDays: c.expires > 0 ? Math.round((c.expires - Date.now() / 1000) / 86_400) : null, page: landed });
      return landed;
    };
    const page = await context.newPage(); page.setDefaultTimeout(OBSERVE_LIMITS.navMs);
    obs.finalUrl = await visit(page, url, 'home'); obs.origin = new URL(obs.finalUrl).origin;
    const home = obs.pages[0];
    const next = [...new Map(home.links.filter((l) => !third(l) && roleOf(l) !== 'other' && !STATE_CHANGING.test(new URL(l).pathname)).map((l) => [roleOf(l), l])).entries()];
    for (const [role, link] of next.slice(0, (o.maxPages ?? OBSERVE_LIMITS.pages) - 1)) { try { await visit(page, link, role); } catch { obs.limits.push(`The ${role} page could not be opened.`); } }
    await Promise.all(pending);
    for (const p of obs.pages) for (const m of p.html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) if (m[1].trim() && obs.scripts.length < OBSERVE_LIMITS.scripts + 20) obs.scripts.push({ url: p.url, inline: true, thirdParty: false, text: m[1] });
    if (guard.requests || guard.websockets) obs.limits.push(`${guard.requests} request(s) that would send data and ${guard.websockets} live connection(s) were refused, so parts of the site may not have loaded.`);
    if (proxy.stats.blocked.length) obs.limits.push('Some addresses on private networks were not opened.');

    // ---- plain reads any visitor could make ----
    const readRoutes = o.routes !== false;
    const robots = readRoutes ? await guardedGet(`${obs.origin}/robots.txt`) : null; obs.robots.status = robots?.status ?? null;
    const sitemap = readRoutes ? await guardedGet(`${obs.origin}/sitemap.xml`) : null; obs.sitemap.status = sitemap?.status ?? null;
    const isXml = sitemap && sitemap.status === 200 && /<(urlset|sitemapindex)\b/i.test(sitemap.body);
    const found: { url: string; foundIn: Route['foundIn'] }[] = [];
    const consider = (raw: string, foundIn: Route['foundIn']) => { try { const u = new URL(raw, obs.origin); if (u.origin === obs.origin && DEBUG_ROUTE.test(u.pathname) && !STATE_CHANGING.test(u.pathname) && !u.pathname.includes('*') && !found.some((f) => f.url === u.origin + u.pathname)) found.push({ url: u.origin + u.pathname, foundIn }); } catch { /* not an address */ } };
    for (const p of obs.pages) for (const l of p.links) consider(l, 'link');
    if (robots?.status === 200 && !/html/i.test(robots.type)) for (const m of robots.body.matchAll(/^\s*(?:dis)?allow\s*:\s*(\/\S*)/gim)) consider(m[1], 'robots');
    if (isXml) for (const m of sitemap!.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) consider(m[1], 'sitemap');
    for (const f of readRoutes ? found.slice(0, OBSERVE_LIMITS.routes) : []) { const r = await guardedGet(f.url); if (r) obs.routes.push({ ...f, status: r.status, type: r.type, body: r.body.slice(0, 200_000) }); }
    if (readRoutes && found.length > OBSERVE_LIMITS.routes) obs.limits.push(`Only the first ${OBSERVE_LIMITS.routes} debug or admin addresses were opened.`);
    for (const m of [...advertised].filter((u) => !third(u)).slice(0, OBSERVE_LIMITS.maps)) {
      const r = await guardedGet(m); if (!r || r.status !== 200) continue;
      let hasContent = false; try { const j = JSON.parse(r.body); hasContent = Array.isArray(j.sources) && Array.isArray(j.sourcesContent) && j.sourcesContent.some((x: unknown) => typeof x === 'string' && x.length > 0); } catch { continue; }
      obs.sourceMaps.push({ url: m, hasContent, text: r.body });
    }
    const o0 = new URL(obs.origin);
    if (o0.protocol === 'https:' && (!o0.port || o0.port === '443')) { const r = await guardedGet(`http://${o0.hostname}/`); obs.httpRedirect = r ? { checked: true, toHttps: r.url.startsWith('https:') } : { checked: false, toHttps: null, why: 'The plain HTTP address did not answer.' }; }
    else obs.httpRedirect = { checked: false, toHttps: null, why: o0.protocol === 'https:' ? 'The site uses a non-standard port.' : 'The page is not served over HTTPS.' };
    obs.certificate = await certificateOf(obs.origin);
    return obs;
  } finally { await context?.close().catch(() => {}); await browser.close().catch(() => {}); await proxy.close(); }
}
