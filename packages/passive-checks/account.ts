// SEC-023 to SEC-029: what a visitor who is not signed in can see of the sign-in surface. Nothing is typed or submitted. Cookie values are never available here; storage and cookies are names only.
import { finding, result, hostOf, pathOf, type Check, type Finding } from './finding.ts';
import { findEmails } from './mask.ts';
import type { Observation } from './observation.ts';

export const isLocal = (url: string) => /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/i.test(hostOf(url));
const AUTH = (o: Observation) => o.pages.filter((p) => p.role === 'login' || p.role === 'signup' || p.role === 'reset');
const NO_AUTH_PAGE = 'No sign-in, sign-up or password-reset page was linked from the page.';

export const sec023: Check = (obs) => {
  const pages = AUTH(obs); const title = 'Sign-in, sign-up and reset pages over HTTPS';
  if (!pages.length) return result('SEC-023', title, [], { couldNot: true, why: NO_AUTH_PAGE });
  const findings: Finding[] = [];
  for (const p of pages) {
    if (p.url.startsWith('http:') && !isLocal(p.url)) findings.push(finding({ checkId: 'SEC-023', title: `The ${p.role} page is served without HTTPS`, location: pathOf(p.url), evidence: [`${pathOf(p.url)} was served over http`], label: 'observed', severity: 'high', severityRule: 'Credentials travel unencrypted.', impact: 'Someone on the same network could read what a visitor types.', confidence: 'high', key: `page:${p.role}` }));
    for (const f of p.forms) if (f.action.startsWith('http:') && !isLocal(f.action) && f.fields.some((x) => x.type === 'password' || x.type === 'email')) findings.push(finding({ checkId: 'SEC-023', title: `The ${p.role} form sends without HTTPS`, location: pathOf(p.url), evidence: [`The form on ${pathOf(p.url)} posts to an http address on ${hostOf(f.action)}`], label: 'observed', severity: 'critical', severityRule: 'Credentials are sent unencrypted.', impact: 'Passwords or addresses can be read in transit.', confidence: 'high', key: `form:${p.role}` }));
  }
  return result('SEC-023', title, findings, !findings.length && pages.every((p) => isLocal(p.url)) ? { couldNot: true, why: 'A local address: HTTPS is not expected here.' } : {});
};

export const sec024: Check = (obs) => {
  const title = 'Password fields'; const findings: Finding[] = [];
  const forms = obs.pages.flatMap((p) => p.forms.map((f) => ({ p, f })));
  for (const { p, f } of forms) {
    const pw = f.fields.filter((x) => x.type === 'password'); const disguised = f.fields.filter((x) => /passw|\bpwd\b/i.test(x.name) && (x.type === 'text' || x.type === 'input'));
    if (disguised.length) findings.push(finding({ checkId: 'SEC-024', title: 'A password is typed into an ordinary text field', location: pathOf(p.url), evidence: [`field “${disguised[0].name}” has type ${disguised[0].type}`], label: 'inferred', severity: 'medium', severityRule: 'The password is shown on screen and may be saved by the browser as text.', impact: 'Someone nearby can read it.', confidence: 'medium', key: `text:${pathOf(p.url)}` }));
    if (pw.length && f.method === 'get') findings.push(finding({ checkId: 'SEC-024', title: 'A password form sends by address (GET)', location: pathOf(p.url), evidence: [`the form on ${pathOf(p.url)} uses method get`], label: 'observed', severity: 'high', severityRule: 'The password would appear in the address, history and server logs.', impact: 'Passwords can end up stored where they can be read.', confidence: 'high', key: `get:${pathOf(p.url)}` }));
    const wrong = pw.filter((x) => x.autocomplete === 'off' || !x.autocomplete);
    if (wrong.length && p.role !== 'other') findings.push(finding({ checkId: 'SEC-024', title: 'A password field does not say what it is for', location: pathOf(p.url), evidence: [`autocomplete is ${wrong[0].autocomplete ? `“${wrong[0].autocomplete}”` : 'missing'} (expected current-password or new-password)`], label: 'observed', severity: 'low', severityRule: 'Password managers work less well.', impact: 'Visitors are more likely to reuse weak passwords.', confidence: 'high', key: `autocomplete:${pathOf(p.url)}` }));
  }
  const inUrl = obs.requests.filter((r) => { try { return [...new URL(r.url).searchParams.keys()].some((k) => /^(password|passwd|pwd)$/i.test(k)); } catch { return false; } });
  if (inUrl.length) findings.push(finding({ checkId: 'SEC-024', title: 'A password appears in an address', location: pathOf(inUrl[0].url), evidence: [`a request to ${pathOf(inUrl[0].url)} carries a password parameter`], label: 'observed', severity: 'critical', severityRule: 'Addresses are logged.', impact: 'The password is likely stored in logs and history.', confidence: 'high', key: 'url' }));
  return result('SEC-024', title, findings, !findings.length && !forms.some(({ f }) => f.fields.some((x) => x.type === 'password')) ? { couldNot: true, why: 'No password field was seen on the pages read.' } : {});
};

const SESSIONISH = /(sess|^sid$|\.sid$|auth|token|jwt|next-auth|remember|login)/i; const NOT_SESSION = /(csrf|xsrf|consent|_ga|analytics|locale|lang|theme)/i;
export const sec025: Check = (obs) => {
  const findings: Finding[] = [];
  for (const c of obs.cookies) {
    if (!SESSIONISH.test(c.name) || NOT_SESSION.test(c.name)) continue;
    const missing = [!c.httpOnly && 'HttpOnly', !c.secure && !isLocal(obs.origin) && 'the “Secure” attribute', c.sameSite === 'None' && 'a restrictive SameSite'].filter(Boolean) as string[];
    if (missing.length) findings.push(finding({ checkId: 'SEC-025', title: 'A cookie that looks like a session lacks protective attributes', location: c.domain, evidence: [`cookie “${c.name}” on ${c.domain}: missing ${missing.join(', ')}`], label: 'inferred', severity: 'medium', severityRule: 'Only the name suggests it holds a session.', impact: 'If it holds a sign-in, scripts or other sites may be able to use it.', confidence: 'medium', key: `${c.name}@${c.domain}` }));
  }
  const list = obs.cookies.map((c) => `${c.name} (${c.domain}; HttpOnly ${c.httpOnly ? 'yes' : 'no'}, “Secure” ${c.secure ? 'yes' : 'no'}, SameSite ${c.sameSite})`);
  return result('SEC-025', 'Cookies set before sign-in', findings, { why: list.length ? `Cookies seen before sign-in (names and attributes only): ${list.slice(0, 15).join('; ')}` : 'No cookies were set during the visit.' });
};

const SENSITIVE_PARAM = /^(token|access_token|id_token|refresh_token|auth|api_?key|key|session|sessionid|sid|password|secret|email|e-mail|phone|ssn|user_?id|uid)$/i;
export const sec026: Check = (obs) => {
  const findings: Finding[] = []; const seen = new Set<string>();
  const urls = [...obs.requests.filter((r) => !r.thirdParty).map((r) => r.url), ...obs.requests.filter((r) => r.thirdParty).map((r) => r.url).filter((u) => /[?&](email|token|access_token)=/i.test(u)), ...obs.pages.flatMap((p) => [p.url, ...p.links])];
  for (const u of urls) {
    let parsed: URL; try { parsed = new URL(u); } catch { continue; }
    for (const [k, v] of parsed.searchParams) {
      const email = findEmails(v).length > 0; const jwtLike = /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(v);
      if (!(email || jwtLike || (SENSITIVE_PARAM.test(k) && v.length >= 8 && !/^(true|false|null|undefined)$/i.test(v)))) continue;
      const what = email ? 'an email address' : jwtLike ? 'a sign-in token' : `a “${k}” value`; const id = `${k}@${parsed.host}${parsed.pathname}`; if (seen.has(id) || seen.size >= 10) continue; seen.add(id);
      findings.push(finding({ checkId: 'SEC-026', title: `An address carries ${what}`, location: parsed.pathname, evidence: [`the “${k}” parameter of ${parsed.host}${parsed.pathname} (value not kept)`], label: email || jwtLike ? 'observed' : 'inferred', severity: jwtLike ? 'high' : 'medium', severityRule: 'Addresses are saved in history and logs and passed to other sites.', impact: 'The value may be seen by anyone who reads logs or follows the referrer.', confidence: email || jwtLike ? 'high' : 'medium', key: id }));
    }
  }
  const keys = [...new Set(obs.pages.flatMap((p) => p.storageKeys))];
  return result('SEC-026', 'Tokens, email addresses or IDs in addresses', findings, { why: keys.length ? `Browser storage key names visible on load (values not read): ${keys.slice(0, 20).join(', ')}` : 'No browser storage keys were set on load.' });
};

const OWN_ADDRESS = /^(info|hello|support|contact|sales|help|team|admin|press|privacy|legal|billing|careers|hi|office|enquiries|noreply|no-reply)@/i;
const PHONE = /(?<![\w.])(?:\+?\d{1,3}[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]\d{3}[ .-]\d{4}(?![\w.])/g; const NATIONAL_ID = /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g;
export const bucket = (n: number) => (n >= 100 ? '100 or more' : n >= 10 ? '10 to 99' : n >= 3 ? '3 to 9' : '1 or 2');
export const sec027: Check = (obs) => {
  const findings: Finding[] = []; const site = hostOf(obs.origin).replace(/^www\./, '').replace(/:\d+$/, '');
  const sources = [...obs.pages.map((p) => ({ where: pathOf(p.url), text: p.text, api: false })), ...obs.scripts.filter((s) => !s.inline && /^\s*[[{]/.test(s.text)).map((s) => ({ where: pathOf(s.url), text: s.text, api: true }))];
  for (const s of sources) {
    const emails = findEmails(s.text).filter((e) => !OWN_ADDRESS.test(e) && !e.endsWith(`@${site}`)); const phones = new Set(s.text.match(PHONE) ?? []); const ids = new Set(s.text.match(NATIONAL_ID) ?? []);
    const limit = s.api ? 3 : 5; const parts = [emails.length >= limit && `${bucket(emails.length)} email addresses`, phones.size >= limit && `${bucket(phones.size)} phone numbers`, ids.size >= 1 && `${bucket(ids.size)} values shaped like national ID numbers`].filter(Boolean) as string[];
    if (!parts.length) continue;
    findings.push(finding({ checkId: 'SEC-027', title: s.api ? 'A public data response lists personal details' : 'A public page lists many personal details', location: s.where, evidence: [`${parts.join(', ')} in ${s.where} (counted, not kept)`], label: 'inferred', severity: s.api || ids.size ? 'high' : 'medium', severityRule: 'They may belong to other people, and anyone can read them.', impact: 'Other people’s details may be readable by any visitor.', confidence: 'medium', key: `${s.api ? 'api' : 'page'}:${s.where}` }));
  }
  return result('SEC-027', 'Other people’s personal details in public pages or responses', findings);
};

const PROVIDERS: [string, RegExp][] = [['Google', /accounts\.google\.com|apis\.google\.com\/js\/(api|platform)/], ['Apple', /appleid\.cdn-apple\.com|appleid\.apple\.com/], ['Facebook', /connect\.facebook\.net/], ['Microsoft', /login\.microsoftonline\.com/], ['GitHub', /github\.com\/login\/oauth/], ['Auth0', /\.auth0\.com/], ['Clerk', /clerk\.(accounts\.dev|com)|\/clerk\.browser/], ['Supabase Auth', /\.supabase\.co\/auth\//], ['Firebase Auth', /identitytoolkit\.googleapis\.com|firebase-auth/], ['Okta', /\.okta\.com/]];
export const sec028: Check = (obs) => {
  const all = [...obs.requests.map((r) => r.url), ...obs.pages.flatMap((p) => p.assets.map((a) => a.url))];
  const found = PROVIDERS.filter(([, re]) => all.some((u) => re.test(u)));
  return result('SEC-028', 'Third-party sign-in scripts', found.map(([name]) => finding({ checkId: 'SEC-028', title: `${name} sign-in is loaded`, location: 'the pages read', evidence: [name], label: 'observed', severity: 'info', severityRule: 'Listed for review.', impact: 'Sign-in depends on this provider’s setup.', confidence: 'high', key: name })), { info: true });
};

const ACC7: [string, string][] = [['password rules', 'What password length and rules are enforced when an account is created?'], ['rate limiting', 'Are repeated sign-in attempts rate limited on the server?'], ['account lockout', 'What happens after many wrong passwords for one account?'], ['email verification', 'Must a new address be verified before the account can be used?'], ['session expiry', 'When does a signed-in session expire, and does signing out end it on the server?'], ['password reset', 'Are reset links single-use and short-lived, and tied to one account?'], ['account enumeration', 'Do sign-in, sign-up and reset answer the same whether or not an address has an account?'], ['multi-factor sign-in', 'Is a second factor available or required for owners and admins?']];
export const sec029: Check = () => ({ checkId: 'SEC-029', title: 'Sign-in rules a visit cannot show', status: 'could_not_check', why: ACC7.map(([n]) => n).join(', '), findings: [], verifyWithBuilder: ACC7.map(([n, q]) => `Verify with your builder (${n}): ${q}`) });
