// SEC-030 to SEC-034: payment safety that can be seen without paying. Payment logic is never probed.
import { finding, result, hostOf, pathOf, type Check, type Finding } from './finding.ts';
import { isLocal } from './account.ts';
import type { Observation, PageSeen } from './observation.ts';

const PROVIDER = /(^|\.)(js\.stripe\.com|checkout\.stripe\.com|stripe\.network|braintreegateway\.com|braintree-api\.com|paypal\.com|paypalobjects\.com|adyen\.com|squareup\.com|squarecdn\.com|paddle\.com|lemonsqueezy\.com|checkout\.com|razorpay\.com|mollie\.com)$/i;
const isCard = (f: { type: string; name: string; autocomplete: string }) => f.type !== 'hidden' && (/^cc-(number|csc|exp)/.test(f.autocomplete) || /card[-_ ]?(number|no\b|num)|\bcc[-_]?num|\bcvv\b|\bcvc\b/i.test(f.name));
const providerOn = (p: PageSeen) => p.assets.filter((a) => PROVIDER.test(hostOf(a.url))).map((a) => hostOf(a.url));
const paymentPages = (o: Observation) => o.pages.filter((p) => p.role === 'payment' || p.forms.some((f) => f.fields.some(isCard)) || p.assets.some((a) => a.kind === 'frame' && PROVIDER.test(hostOf(a.url))));
const code = (o: Observation) => [...o.pages.map((p) => ({ where: pathOf(p.url), text: p.html })), ...o.scripts.filter((s) => !s.thirdParty).map((s) => ({ where: pathOf(s.url), text: s.text }))];

export const sec030: Check = (obs) => {
  const all = code(obs).map((c) => c.text).join('\n'); const live = /\bpk_live_[0-9A-Za-z]{10,}/.test(all), test = /\bpk_test_[0-9A-Za-z]{10,}/.test(all); const findings: Finding[] = [];
  const looksLive = obs.origin.startsWith('https:') && !isLocal(obs.origin) && !/(\.vercel\.app|\.netlify\.app|\.lovable\.app|staging|preview|\bdev\b|test)/i.test(hostOf(obs.origin));
  if (live && test) findings.push(finding({ checkId: 'SEC-030', title: 'Live and test payment keys are both present', location: 'the site’s code', evidence: ['pk_live_•••• and pk_test_•••• both appear'], label: 'observed', severity: 'medium', severityRule: 'Mixed modes lead to payments that never arrive.', impact: 'Some checkouts may run in test mode without anyone noticing.', confidence: 'high', key: 'mixed' }));
  else if (test && looksLive) findings.push(finding({ checkId: 'SEC-030', title: 'A test payment key on a site that looks live', location: 'the site’s code', evidence: [`pk_test_•••• on ${hostOf(obs.origin)}`], label: 'inferred', severity: 'low', severityRule: 'Only the address suggests the site is live.', impact: 'Real customers may be unable to pay.', confidence: 'low', key: 'test-on-live' }));
  return result('SEC-030', 'Payment key modes', findings, live || test ? {} : { why: 'No publishable payment key was seen.' });
};

export const sec031: Check = (obs) => {
  const findings: Finding[] = [];
  for (const p of obs.pages) for (const f of p.forms) { const cards = f.fields.filter(isCard); if (cards.length) findings.push(finding({ checkId: 'SEC-031', title: 'Card details are typed into the site’s own fields', location: pathOf(p.url), evidence: [`card fields in the page itself: ${cards.map((c) => c.name || c.autocomplete).slice(0, 4).join(', ')}`], label: 'inferred', severity: 'high', severityRule: 'Card numbers pass through the site’s own code, which widens what card-industry rules cover.', impact: 'Card details can be exposed by any script on the page, and the compliance burden grows.', confidence: 'medium', key: `card:${pathOf(p.url)}` })); }
  const hosted = [...new Set(obs.pages.flatMap(providerOn))];
  return result('SEC-031', 'Where card details are typed', findings, !findings.length ? { why: hosted.length ? `A payment provider is loaded (${hosted.slice(0, 3).join(', ')}); no card fields in the site’s own page.` : 'No card fields and no payment provider were seen.' } : {});
};

export const sec032: Check = (obs) => {
  const pages = paymentPages(obs); const title = 'Payment pages: transport and third-party scripts';
  if (!pages.length) return result('SEC-032', title, [], { couldNot: true, why: 'No payment or pricing page was linked from the page.' });
  const findings: Finding[] = [];
  for (const p of pages) {
    if (p.url.startsWith('http:') && !isLocal(p.url)) findings.push(finding({ checkId: 'SEC-032', title: 'A payment page is served without HTTPS', location: pathOf(p.url), evidence: [`${pathOf(p.url)} was served over http`], label: 'observed', severity: 'critical', severityRule: 'Payment pages must be encrypted.', impact: 'Payment details can be read or altered in transit.', confidence: 'high', key: `http:${pathOf(p.url)}` }));
    const mixed = p.url.startsWith('https:') ? p.assets.filter((a) => a.url.startsWith('http:')) : [];
    if (mixed.length) findings.push(finding({ checkId: 'SEC-032', title: 'A payment page loads files without HTTPS', location: pathOf(p.url), evidence: mixed.slice(0, 3).map((a) => `${a.kind} from ${hostOf(a.url)}`), label: 'observed', severity: 'high', severityRule: 'Mixed content on a payment page.', impact: 'An attacker could replace the file and change the page.', confidence: 'high', key: `mixed:${pathOf(p.url)}` }));
  }
  const scripts = [...new Set(pages.flatMap((p) => p.assets.filter((a) => a.kind === 'script' && a.thirdParty).map((a) => hostOf(a.url))))];
  return result('SEC-032', title, findings, { why: scripts.length ? `Third-party scripts on payment pages: ${scripts.slice(0, 12).join(', ')}` : 'No third-party scripts on the payment pages read.' });
};

export const sec033: Check = (obs) => {
  const hits = code(obs).filter((c) => /\b(unit_amount|price_data)\b\s*["']?\s*:/.test(c.text) || /(checkout|payment|create-?session)[^;]{0,160}\bamount\s*:|\bamount\s*:[^;]{0,160}(checkout|payment|create-?session)/i.test(c.text));
  const findings = hits.slice(0, 3).map((c) => finding({ checkId: 'SEC-033', title: 'The browser code seems to set the price', location: c.where, evidence: [`price fields in ${c.where}`], label: 'inferred', severity: 'low', severityRule: 'Seen in code only; whether the server checks the price was not tested.', impact: 'If the server trusts it, a visitor could change what they pay.', confidence: 'low', key: c.where }));
  return result('SEC-033', 'Prices set by the browser', findings);
};

const PAY5: [string, string][] = [['webhook signatures', 'Does the server verify the signature of every payment webhook before acting on it?'], ['server-side price', 'Does the server decide the price from its own records, ignoring any amount sent by the browser?'], ['access after payment', 'Is access granted only after the provider confirms payment, not on the success page?'], ['refunds', 'Do refunds and cancellations remove access?'], ['duplicate charges', 'Can a double click or a retried request charge twice?']];
export const sec034: Check = () => ({ checkId: 'SEC-034', title: 'Payment rules a visit cannot show', status: 'could_not_check', why: PAY5.map(([n]) => n).join(', '), findings: [], verifyWithBuilder: PAY5.map(([n, q]) => `Verify with your builder (${n}): ${q}`) });
