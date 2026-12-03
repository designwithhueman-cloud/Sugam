// The shape of a Build 1 result, and the one way a finding is made. Verdicts come from this deterministic code only. Fix text is not here yet (the fix-template commit adds it).
// Every string that leaves is masked and proved masked (mask.ts); if that fails, the whole run keeps nothing.
import crypto from 'node:crypto';
import type { Severity, Label } from './patterns.ts';
import type { Observation } from './observation.ts';

export type Status = 'found' | 'none' | 'could_not_check' | 'info';
export type Finding = {
  checkId: string; title: string; location: string; evidence: string[]; label: Label | 'not_checked';
  severity: Severity | 'info'; severityRule: string; impact: string; confidence: 'high' | 'medium' | 'low'; fingerprint: string;
};
export type CheckResult = { checkId: string; title: string; status: Status; why?: string; findings: Finding[]; verifyWithBuilder?: string[] };
/** `fingerprint` is the keyed HMAC for secret values; the caller supplies it so this package holds no key. */
export type Context = { fingerprint: (patternId: string, raw: string) => string };
export type Check = (obs: Observation, ctx: Context) => CheckResult;

export const stableId = (...parts: string[]) => `p1_${crypto.createHash('sha256').update(parts.join('\0')).digest('base64url').slice(0, 32)}`;
export const pathOf = (url: string) => { try { const u = new URL(url); return u.pathname || '/'; } catch { return url; } };
export const hostOf = (url: string) => { try { return new URL(url).host; } catch { return ''; } };
export function finding(f: Omit<Finding, 'fingerprint' | 'evidence'> & { evidence: string[]; fingerprint?: string; key?: string }): Finding {
  const { key, fingerprint, ...rest } = f;
  return { ...rest, evidence: [...new Set(f.evidence)].slice(0, 10), fingerprint: fingerprint ?? stableId(f.checkId, key ?? f.location) };
}
export const result = (checkId: string, title: string, findings: Finding[], o: { why?: string; couldNot?: boolean; info?: boolean; verifyWithBuilder?: string[] } = {}): CheckResult =>
  ({ checkId, title, status: o.couldNot ? 'could_not_check' : findings.length ? (o.info ? 'info' : 'found') : 'none', ...(o.why ? { why: o.why } : {}), findings, ...(o.verifyWithBuilder ? { verifyWithBuilder: o.verifyWithBuilder } : {}) });
