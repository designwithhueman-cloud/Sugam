// SEC-035 to SEC-041: what a first visit does with visitors' data. These are observations, not conclusions about any law. Policy, terms and contact pages are the existing TRUST-001 to TRUST-003.
import { finding, result, hostOf, pathOf, type Check, type Finding } from './finding.ts';
import { findEmails } from './mask.ts';
import { isLocal, bucket } from './account.ts';
import type { Observation, PageSeen } from './observation.ts';

type Kind = 'analytics' | 'advertising' | 'session replay' | 'chat';
const TRACKERS: [string, Kind, RegExp][] = [
  ['Google Analytics', 'analytics', /google-analytics\.com|googletagmanager\.com\/gtag|analytics\.google\.com/], ['Google Tag Manager', 'analytics', /googletagmanager\.com\/gtm/], ['Segment', 'analytics', /cdn\.segment\.(com|io)/], ['Mixpanel', 'analytics', /mixpanel\.com|cdn\.mxpnl\.com/], ['Amplitude', 'analytics', /amplitude\.com/], ['PostHog', 'analytics', /posthog\.com/], ['Heap', 'analytics', /heapanalytics\.com/],
  ['Meta Pixel', 'advertising', /connect\.facebook\.net\/.+fbevents|facebook\.com\/tr/], ['Google Ads', 'advertising', /googleadservices\.com|doubleclick\.net|googlesyndication/], ['TikTok Pixel', 'advertising', /analytics\.tiktok\.com/], ['LinkedIn Insight', 'advertising', /snap\.licdn\.com|px\.ads\.linkedin/], ['X Ads', 'advertising', /static\.ads-twitter\.com/],
  ['Hotjar', 'session replay', /hotjar\.(com|io)/], ['FullStory', 'session replay', /fullstory\.com/], ['LogRocket', 'session replay', /logrocket\.(com|io)|lr-ingest/], ['Microsoft Clarity', 'session replay', /clarity\.ms/], ['Smartlook', 'session replay', /smartlook\.com/], ['Mouseflow', 'session replay', /mouseflow\.com/],
  ['Intercom', 'chat', /intercom(cdn)?\.(io|com)/], ['Crisp', 'chat', /crisp\.chat/], ['Drift', 'chat', /drift\.com|driftt\.com/], ['Zendesk', 'chat', /zdassets\.com|zendesk\.com\/embeddable/], ['Tawk.to', 'chat', /tawk\.to/], ['HubSpot', 'chat', /hs-scripts\.com|usemessages\.com/],
];
const urlsOf = (p: PageSeen, o: Observation) => [...p.assets.map((a) => a.url), ...o.requests.filter((r) => r.page === p.url).map((r) => r.url)];
const trackersIn = (urls: string[]) => TRACKERS.filter(([, , re]) => urls.some((u) => re.test(u)));
const allUrls = (o: Observation) => [...o.requests.map((r) => r.url), ...o.pages.flatMap((p) => p.assets.map((a) => a.url))];
const note = (checkId: string, title: string, location: string, evidence: string[], impact: string, key: string, severity: Finding['severity'] = 'info', label: Finding['label'] = 'observed'): Finding => finding({ checkId, title, location, evidence, label, severity, severityRule: severity === 'info' ? 'Listed so you know; no judgement about any law.' : 'Observed on an ordinary visit; no judgement about any law.', impact, confidence: label === 'observed' ? 'high' : 'medium', key });

export const sec035: Check = (obs) => {
  const found = trackersIn(allUrls(obs));
  return result('SEC-035', 'Trackers, pixels, replay and chat loaded before any consent choice', found.map(([name, kind]) => note('SEC-035', `${name} (${kind}) loads before a visitor chooses anything`, 'first visit', [name], 'Visitor activity may be sent to this service before any choice is made.', name, kind === 'session replay' || kind === 'advertising' ? 'medium' : 'low')));
};
export const sec036: Check = (obs) => result('SEC-036', 'Cookies set before any consent choice', obs.cookies.map((c) => note('SEC-036', `Cookie “${c.name}”`, c.domain, [`${c.name} on ${c.domain}; HttpOnly ${c.httpOnly ? 'yes' : 'no'}; “Secure” ${c.secure ? 'yes' : 'no'}; SameSite ${c.sameSite}; ${c.lifetimeDays == null ? 'session cookie' : `lasts ${c.lifetimeDays} day(s)`}`], 'Set on the first visit.', `${c.name}@${c.domain}`)), { info: true });

const PERSONAL = /(e-?mail|phone|tel\b|name|address|city|zip|postal|birth|dob|ssn|message|company)/i;
const collects = (f: PageSeen['forms'][number]) => f.fields.filter((x) => x.type === 'email' || x.type === 'tel' || PERSONAL.test(x.name) || PERSONAL.test(x.autocomplete));
const KNOWN_FORM_HOSTS = /(formspree\.io|formsubmit\.co|getform\.io|typeform\.com|hsforms\.(com|net)|list-manage\.com|mailchimp\.com|netlify\.com|supabase\.co|tally\.so)$/i;
export const sec037: Check = (obs) => {
  const findings: Finding[] = []; const listed: string[] = [];
  for (const p of obs.pages) for (const f of p.forms) {
    const fields = collects(f); if (!fields.length || !f.action) continue; const to = hostOf(f.action); const own = to === hostOf(p.url);
    listed.push(`${pathOf(p.url)} → ${own ? 'the site itself' : to} (${fields.map((x) => x.name || x.type).slice(0, 5).join(', ')})`);
    if (f.action.startsWith('http:') && !isLocal(f.action)) findings.push(note('SEC-037', 'A form with personal data sends without HTTPS', pathOf(p.url), [`the form posts to an http address on ${to}`], 'The details can be read in transit.', `http:${pathOf(p.url)}`, 'high'));
    else if (!own) findings.push(note('SEC-037', `Personal data goes to ${to}`, pathOf(p.url), [`fields ${fields.map((x) => x.name || x.type).slice(0, 5).join(', ')} are sent to ${to}`], KNOWN_FORM_HOSTS.test(to) ? 'A form service receives these details.' : 'A different host from the site receives these details.', `to:${to}`, KNOWN_FORM_HOSTS.test(to) ? 'low' : 'medium'));
  }
  return result('SEC-037', 'Forms that collect personal data, and where they send it', findings, { why: listed.length ? `Forms collecting personal data: ${[...new Set(listed)].slice(0, 8).join('; ')}` : 'No form collecting personal data was seen.' });
};

export const sec038: Check = (obs) => {
  const findings: Finding[] = [];
  for (const p of obs.pages) {
    let inUrl = false; try { inUrl = findEmails(decodeURIComponent(p.url)).length > 0; } catch { /* odd encoding */ }
    if (inUrl) findings.push(note('SEC-038', 'A page address carries an email address', pathOf(p.url), ['an email address in the page address (not kept)'], 'It is saved in history and logs.', `url:${pathOf(p.url)}`, 'medium'));
    const emails = findEmails(p.text).length; const phones = new Set(p.text.match(/(?<![\w.])(?:\+?\d{1,3}[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]\d{3}[ .-]\d{4}(?![\w.])/g) ?? []).size;
    if (emails || phones) findings.push(note('SEC-038', 'Email addresses or phone numbers appear in the page text', pathOf(p.url), [[emails && `${bucket(emails)} email address(es)`, phones && `${bucket(phones)} phone number(s)`].filter(Boolean).join(', ') + ' (counted, not kept)'], 'Automated collectors can read them.', `text:${pathOf(p.url)}`));
  }
  return result('SEC-038', 'Personal data in addresses or page text', findings, { info: !findings.some((f) => f.severity !== 'info') && findings.length > 0 });
};

export const sec039: Check = (obs) => {
  const by = new Map<string, { kinds: Set<string>; total: number; pinned: number }>();
  for (const a of obs.pages.flatMap((p) => p.assets).filter((a) => a.thirdParty && a.kind !== 'frame')) { const e = by.get(hostOf(a.url)) ?? { kinds: new Set(), total: 0, pinned: 0 }; e.kinds.add(a.kind); e.total++; if (a.integrity) e.pinned++; by.set(hostOf(a.url), e); }
  return result('SEC-039', 'Third-party scripts, styles and fonts, and whether they are pinned', [...by].map(([host, e]) => note('SEC-039', `${host}`, host, [`${[...e.kinds].join(', ')}: ${e.pinned} of ${e.total} with an integrity check`], 'The site runs or shows what this host serves.', host)), { info: true });
};

export const sec040: Check = (obs) => {
  const findings: Finding[] = [];
  for (const p of obs.pages.filter((x) => x.forms.some((f) => f.fields.some((y) => y.type === 'password' || y.type === 'email' || /^cc-/.test(y.autocomplete))))) {
    const spies = trackersIn(urlsOf(p, obs)).filter(([, k]) => k === 'session replay' || k === 'analytics');
    for (const [name, kind] of spies) findings.push(note('SEC-040', `${name} (${kind}) runs on a page with a form`, pathOf(p.url), [`${name} on ${pathOf(p.url)}`], kind === 'session replay' ? 'What visitors type may be recorded unless the tool is set to hide it.' : 'Activity on a page with personal fields is sent to this service.', `${name}@${pathOf(p.url)}`, kind === 'session replay' ? 'medium' : 'low', 'inferred'));
  }
  return result('SEC-040', 'Replay or analytics scripts on pages with forms or payment fields', findings);
};

export const sec041: Check = (obs) => {
  const seen = obs.pages.some((p) => p.consent);
  return result('SEC-041', 'Consent control', [note('SEC-041', seen ? 'A consent control was detected' : 'No consent control was detected', 'first visit', [seen ? 'a cookie or consent element is on the page' : 'no cookie or consent element was found'], 'Whether it is adequate was not judged.', 'consent')], { info: true });
};
