// SEC-020 plain HTTP redirects to HTTPS and the certificate, SEC-021 Permissions-Policy, SEC-022 cross-origin sharing headers. HTTPS itself, mixed content and the other hardening headers
// are the existing SEC-001 to SEC-007 (src/tracks/security.json) and are not repeated here.
import { finding, result, hostOf, pathOf, type Check, type Finding } from './finding.ts';

export const sec020: Check = (obs) => {
  const findings: Finding[] = []; const host = hostOf(obs.origin);
  if (obs.httpRedirect.checked && obs.httpRedirect.toHttps === false) findings.push(finding({ checkId: 'SEC-020', title: 'The plain HTTP address does not redirect to HTTPS', location: `http://${host}/`, evidence: [`http://${host}/ answered without redirecting to https`], label: 'observed', severity: 'medium', severityRule: 'A visitor can stay on an unencrypted connection.', impact: 'Someone on the same network could read or change what a visitor sees.', confidence: 'high', key: 'redirect' }));
  const c = obs.certificate;
  if (c.checked && c.valid === false) findings.push(finding({ checkId: 'SEC-020', title: 'The certificate is not accepted', location: host, evidence: [c.why ?? 'The certificate did not verify.'], label: 'observed', severity: 'high', severityRule: 'Browsers warn visitors away from an unverified certificate.', impact: 'Visitors see a warning and may leave.', confidence: 'high', key: 'certificate' }));
  else if (c.checked && c.expiresInDays != null && c.expiresInDays < 14) findings.push(finding({ checkId: 'SEC-020', title: 'The certificate expires soon', location: host, evidence: [`${c.expiresInDays} day(s) left`], label: 'observed', severity: c.expiresInDays < 3 ? 'high' : 'medium', severityRule: 'Under two weeks left.', impact: 'If it is not renewed, visitors will see a warning.', confidence: 'high', key: 'expiry' }));
  const unchecked = [!obs.httpRedirect.checked && `redirect: ${obs.httpRedirect.why ?? 'not checked'}`, !c.checked && `certificate: ${c.why ?? 'not checked'}`].filter(Boolean) as string[];
  return result('SEC-020', 'HTTPS redirect and certificate', findings, unchecked.length && !findings.length ? { couldNot: true, why: unchecked.join(' · ') } : unchecked.length ? { why: unchecked.join(' · ') } : {});
};

export const sec021: Check = (obs) => {
  const home = obs.pages[0]; if (!home) return result('SEC-021', 'Permissions-Policy header', [], { couldNot: true, why: 'The page was not read.' });
  const findings = home.headers['permissions-policy'] ? [] : [finding({ checkId: 'SEC-021', title: 'No Permissions-Policy header', location: pathOf(home.url), evidence: ['The response has no Permissions-Policy header.'], label: 'observed', severity: 'low', severityRule: 'A hardening suggestion, never above Low.', impact: 'The page does not limit which browser features embedded content may ask for.', confidence: 'high', key: 'permissions-policy' })];
  return result('SEC-021', 'Permissions-Policy header', findings);
};

export const sec022: Check = (obs) => {
  const findings: Finding[] = []; const seen = new Set<string>();
  for (const r of obs.responses) {
    const origin = r.headers['access-control-allow-origin']; const creds = /^true$/i.test(r.headers['access-control-allow-credentials'] ?? '');
    if (!origin || !creds || !(origin === '*' || origin === 'null')) continue;
    const at = `${hostOf(r.url)}${pathOf(r.url)}`; if (seen.has(at) || seen.size >= 10) continue; seen.add(at);
    findings.push(finding({ checkId: 'SEC-022', title: 'Cross-origin sharing allows any origin together with credentials', location: at, evidence: [`Access-Control-Allow-Origin: ${origin} with Access-Control-Allow-Credentials: true on ${at}`], label: 'observed', severity: 'medium', severityRule: 'The two headers together are a misconfiguration.', impact: 'Browsers refuse the wildcard form, but it shows the sharing rules were not set deliberately.', confidence: origin === 'null' ? 'high' : 'medium', key: at }));
  }
  return result('SEC-022', 'Cross-origin sharing headers', findings, { why: 'Only headers observed during an ordinary visit were read. Whether the server echoes any origin sent to it was not checked.' });
};
