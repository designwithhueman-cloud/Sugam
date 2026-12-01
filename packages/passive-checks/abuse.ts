// SEC-042 clickjacking exposure on sign-in and payment pages. (The scanned page itself is the existing SEC-005.)
import { finding, result, pathOf, type Check, type Finding } from './finding.ts';

export const sec042: Check = (obs) => {
  const title = 'Sign-in and payment pages can be framed by other sites'; const pages = obs.pages.filter((p) => p.role === 'login' || p.role === 'signup' || p.role === 'payment');
  if (!pages.length) return result('SEC-042', title, [], { couldNot: true, why: 'No sign-in or payment page was linked from the page.' });
  const findings: Finding[] = pages.filter((p) => !p.headers['x-frame-options'] && !/frame-ancestors/i.test(p.headers['content-security-policy'] ?? '')).map((p) => finding({ checkId: 'SEC-042', title: `The ${p.role} page can be shown inside another site`, location: pathOf(p.url), evidence: [`no X-Frame-Options and no frame-ancestors on ${pathOf(p.url)}`], label: 'observed', severity: 'medium', severityRule: 'A framed sign-in or payment page can be used to trick a click.', impact: 'Another site could overlay it and capture clicks.', confidence: 'high', key: `${p.role}:${pathOf(p.url)}` }));
  return result('SEC-042', title, findings);
};
