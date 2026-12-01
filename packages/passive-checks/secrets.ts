// SEC-015 secret values anyone can read (page HTML, scripts, inline JSON, advertised source maps) and SEC-016 paid-API credentials sent by the browser or direct browser calls to those APIs.
import { detectSecrets, maskedSample, ENTROPY_PATTERN, type SecretHit } from './patterns.ts';
import { finding, result, pathOf, hostOf, type Check, type Finding } from './finding.ts';

const IMPACT = 'Anyone who opens the site can read this value and use it as the owner would.';
export const sec015: Check = (obs, ctx) => {
  const sources: { where: string; text: string }[] = [
    ...obs.pages.map((p) => ({ where: `the HTML of ${pathOf(p.url)}`, text: p.html })),
    ...obs.scripts.map((s) => ({ where: s.inline ? `a script inside ${pathOf(s.url)}` : s.thirdParty ? `a response from ${hostOf(s.url)}${pathOf(s.url)}` : pathOf(s.url), text: s.text })),
    ...obs.sourceMaps.map((m) => ({ where: `the source map ${pathOf(m.url)}`, text: m.text })),
  ];
  const byValue = new Map<string, { hit: SecretHit; where: string[] }>();
  for (const s of sources) for (const hit of detectSecrets(s.text)) { const e = byValue.get(`${hit.patternId}\0${hit.raw}`) ?? { hit, where: [] }; if (!e.where.includes(s.where)) e.where.push(s.where); byValue.set(`${hit.patternId}\0${hit.raw}`, e); }
  const findings: Finding[] = [...byValue.values()].map(({ hit, where }) => finding({
    checkId: 'SEC-015', title: hit.patternId === ENTROPY_PATTERN.id ? 'A value that looks like a secret is readable' : `${hit.name} is readable`, location: where[0],
    evidence: [`${maskedSample(hit.patternId, hit.raw)} in ${where.slice(0, 3).join('; ')}`], label: hit.label, severity: hit.severity, severityRule: hit.severityRule,
    impact: hit.label === 'inferred' ? 'If this is a real secret, anyone who opens the site can use it.' : IMPACT, confidence: hit.label === 'inferred' ? 'low' : 'high', fingerprint: ctx.fingerprint(hit.patternId, hit.raw),
  }));
  const none = !sources.length;
  return result('SEC-015', 'Secret keys readable in the site’s code', findings, none ? { couldNot: true, why: 'No page content could be read.' } : {});
};

const PAID_APIS: [string, RegExp][] = [['OpenAI', /^api\.openai\.com$/], ['Anthropic', /^api\.anthropic\.com$/], ['Google Gemini', /^generativelanguage\.googleapis\.com$/], ['Stripe', /^api\.stripe\.com$/], ['SendGrid', /^api\.sendgrid\.com$/], ['Resend', /^api\.resend\.com$/], ['Replicate', /^api\.replicate\.com$/], ['OpenRouter', /^openrouter\.ai$/], ['Mistral', /^api\.mistral\.ai$/], ['Twilio', /^api\.twilio\.com$/]];
export const sec016: Check = (obs, ctx) => {
  const findings: Finding[] = []; const seen = new Set<string>();
  for (const r of obs.requests) {
    const host = hostOf(r.url).replace(/:\d+$/, ''); const api = PAID_APIS.find(([, re]) => re.test(host))?.[0];
    const values = [...Object.entries(r.headers).filter(([k]) => /^(authorization|x-api-key|api-key|x-goog-api-key)$/i.test(k)).map(([k, v]) => ({ at: `the ${k} header`, v: v.replace(/^(Bearer|Basic|Token)\s+/i, '') })), ...(() => { try { return [...new URL(r.url).searchParams].map(([k, v]) => ({ at: `the “${k}” address parameter`, v })); } catch { return []; } })()];
    let sentKey = false;
    for (const { at, v } of values) for (const hit of detectSecrets(v)) {
      if (hit.label !== 'observed') continue; sentKey = true; const id = `${hit.patternId}\0${hit.raw}\0${host}`; if (seen.has(id)) continue; seen.add(id);
      findings.push(finding({ checkId: 'SEC-016', title: `The browser sends ${/^[AEIOU]/.test(hit.name) ? 'an' : 'a'} ${hit.name}`, location: `a request to ${host}`, evidence: [`${maskedSample(hit.patternId, hit.raw)} in ${at} of a ${r.method} request to ${host} from ${pathOf(r.page)}`], label: 'observed', severity: hit.severity, severityRule: hit.severityRule, impact: IMPACT, confidence: 'high', fingerprint: ctx.fingerprint(hit.patternId, hit.raw) }));
    }
    if (api && api !== 'Stripe' && !sentKey && !seen.has(`api\0${host}`)) { seen.add(`api\0${host}`); findings.push(finding({ checkId: 'SEC-016', title: `The browser calls the ${api} API directly`, location: `a request to ${host}`, evidence: [`${r.method} ${host}${pathOf(r.url)} from ${pathOf(r.page)}`], label: 'inferred', severity: 'high', severityRule: 'A paid API called from the browser usually needs its key in the browser.', impact: 'Visitors may be able to make calls the owner pays for.', confidence: 'medium', key: host })); }
  }
  return result('SEC-016', 'Paid-API credentials sent from the browser', findings, obs.requests.length ? {} : { couldNot: true, why: 'No requests were observed.' });
};
