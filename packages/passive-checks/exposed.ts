// SEC-017 public source maps with source content, SEC-018 debug or admin pages open without sign-in, SEC-019 directory listings, API documentation and debug endpoints. Only addresses the
// page, robots.txt or the sitemap pointed to are looked at. (Fixed-path probes for files such as .env belong to the owner-verified tier and are not part of this.)
import { finding, result, pathOf, hostOf, type Check, type Finding } from './finding.ts';
import type { Route } from './observation.ts';

export const sec017: Check = (obs) => {
  const open = obs.sourceMaps.filter((m) => m.hasContent);
  const findings = open.length ? [finding({ checkId: 'SEC-017', title: 'Original source code is published in source maps', location: pathOf(open[0].url), evidence: open.map((m) => pathOf(m.url)), label: 'observed', severity: 'medium', severityRule: 'The original code can be read, which makes weaknesses easier to find.', impact: 'Anyone can read the original code, including comments and file names.', confidence: 'high', key: open.map((m) => pathOf(m.url).replace(/[-.][A-Za-z0-9_]{6,}(?=\.)/g, '')).sort().join() })] : [];
  return result('SEC-017', 'Source maps that publish the original code', findings, obs.scripts.some((s) => !s.inline) ? {} : { couldNot: true, why: 'No script files were seen.' });
};

const text = (b: string) => b.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi, ' ').replace(/\s+/g, ' ').trim();
const asksToSignIn = (b: string) => /type=["']?password|sign in|log in|login required|unauthori[sz]ed|forbidden|access denied/i.test(b.slice(0, 20_000));
const looksLike = (r: Route): 'listing' | 'api_docs' | 'debug' | null => {
  if (/<title>\s*Index of \/|<h1>\s*Index of \//i.test(r.body)) return 'listing';
  if (/swagger-ui|SwaggerUIBundle|redoc|graphiql|GraphQL Playground/i.test(r.body) || /^\s*\{\s*"(openapi|swagger)"\s*:/.test(r.body)) return 'api_docs';
  if (/phpinfo\(\)|<title>phpinfo|Apache Server Status|"_links"\s*:\s*\{[\s\S]*actuator|Traceback \(most recent call last\)|Whoops, looks like something went wrong/i.test(r.body)) return 'debug';
  return null;
};
/** A single-page app answers every address with the same shell: that says nothing about whether a page exists. */
const isFallback = (r: Route, homeHtml: string) => { const a = text(r.body), b = text(homeHtml); return /html/i.test(r.type) && (a === b || (a.length < 40 && /<div[^>]+id=["'](root|app|__next)["']/i.test(r.body))); };

export const sec018: Check = (obs) => {
  const home = obs.pages[0]?.html ?? ''; const routes = obs.routes.filter((r) => /\/(admin|administrator|debug|_debug|console)(\/|\.|$)/i.test(pathOf(r.url)));
  // a listing, console or trace is SEC-019's, reported once there
  const findings: Finding[] = routes.filter((r) => r.status === 200 && !looksLike(r) && !asksToSignIn(r.body) && !isFallback(r, home) && text(r.body).length > 0).map((r) => finding({
    checkId: 'SEC-018', title: 'An admin or debug page opens without signing in', location: pathOf(r.url), evidence: [`${pathOf(r.url)} answered 200 to a visitor who is not signed in (address found in ${r.foundIn === 'link' ? 'a link' : r.foundIn === 'robots' ? 'robots.txt' : 'the sitemap'})`],
    label: 'inferred', severity: 'high', severityRule: 'An admin or debug page that answers a stranger may expose controls or data.', impact: 'A stranger may be able to see or use an area meant for the owner.', confidence: 'medium', key: pathOf(r.url) }));
  const unclear = routes.filter((r) => r.status === 200 && isFallback(r, home));
  return result('SEC-018', 'Admin or debug pages open without sign-in', findings, unclear.length && !findings.length ? { couldNot: true, why: 'The site answers these addresses with the same app shell, so it cannot be told what a visitor would see.' } : {});
};

export const sec019: Check = (obs) => {
  const WHAT = { listing: ['A folder lists its files', 'high', 'Anyone can see and download the files in the folder.'], api_docs: ['API documentation or a query console is public', 'medium', 'It shows strangers how to call the application.'], debug: ['A debug page or error trace is public', 'high', 'It shows internal details that help an attacker.'] } as const;
  const findings: Finding[] = [];
  for (const r of obs.routes) { const k = r.status === 200 ? looksLike(r) : null; if (k) findings.push(finding({ checkId: 'SEC-019', title: WHAT[k][0], location: pathOf(r.url), evidence: [`${pathOf(r.url)} answered 200`], label: 'observed', severity: WHAT[k][1], severityRule: 'Internal material that answers anyone.', impact: WHAT[k][2], confidence: 'high', key: `${k}:${pathOf(r.url)}` })); }
  const called = [...new Set(obs.responses.filter((r) => r.status === 200 && hostOf(r.url) === hostOf(obs.origin) && /\/(swagger|api-docs|openapi\.json|graphiql|actuator|__debug__|_debugbar)(\/|\.|$)/i.test(pathOf(r.url))).map((r) => pathOf(r.url)))].filter((p) => !findings.some((f) => f.location === p));
  for (const p of called) findings.push(finding({ checkId: 'SEC-019', title: 'The page calls a documentation or debug address that answers', location: p, evidence: [`${p} answered 200 while the page loaded`], label: 'inferred', severity: 'medium', severityRule: 'Internal material that answers anyone.', impact: 'It may show strangers how the application works.', confidence: 'medium', key: `traffic:${p}` }));
  return result('SEC-019', 'Directory listings, API documentation and debug endpoints', findings);
};
