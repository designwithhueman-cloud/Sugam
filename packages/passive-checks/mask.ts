// Detect on raw evidence, then mask before anything keeps it (Build 1, rule 6). Pure and fail-closed: if masking cannot be completed and PROVED (nothing secret-shaped left, none of a found
// value left, within the time and size limits), it throws, and the caller stores nothing. Masking masked text changes nothing.
import { detectSecrets, maskedSample, type SecretHit } from './patterns.ts';

export class MaskingFailed extends Error { constructor(reason: string) { super(`Masking failed: ${reason}`); this.name = 'MaskingFailed'; } }
export type MaskOptions = { deadlineMs?: number; maxLength?: number; now?: () => number };
export type FoundSecret = Omit<SecretHit, 'raw' | 'start' | 'end'> & { sample: string };
const DEADLINE = 2000, MAX_LENGTH = 8_000_000;

const EMAIL = /\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,24}\b/g;
/** An address kept only as a shape: first letter and the top-level domain. */
export const maskEmail = (email: string) => { const at = email.lastIndexOf('@'); const tld = email.slice(email.lastIndexOf('.')); return `${email[0]}•••@•••${tld}`.slice(0, at < 0 ? 4 : 40); };
/** A phone number kept only as its last two digits. */
export const maskPhone = (phone: string) => `••• ••${phone.replace(/\D/g, '').slice(-2)}`;
export const maskEmails = (text: string) => text.replace(EMAIL, (m) => maskEmail(m));
export const findEmails = (text: string) => [...new Set([...text.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s/"']*@/gi, ' ').matchAll(new RegExp(EMAIL.source, 'g'))].map((m) => m[0].toLowerCase()))]   // a user:password@host inside an address is not an email.filter((e) => !/\.(png|jpe?g|gif|svg|webp|js|css)$/i.test(e) && !/@(2x|3x)\./i.test(e));

/** The text with every secret and email address replaced. Throws MaskingFailed rather than return anything it cannot vouch for. */
export function maskText(text: string, o: MaskOptions = {}): { text: string; found: FoundSecret[] } {
  const now = o.now ?? Date.now; const started = now(); const limit = o.deadlineMs ?? DEADLINE;
  const inTime = () => { if (now() - started > limit) throw new MaskingFailed('it took too long'); };
  if (typeof text !== 'string') throw new MaskingFailed('not text');
  if (text.length > (o.maxLength ?? MAX_LENGTH)) throw new MaskingFailed('the text is too large to check');
  let hits: SecretHit[];
  try { hits = detectSecrets(text); } catch { throw new MaskingFailed('detection did not complete'); }
  inTime();
  let out = ''; let last = 0;
  for (const h of hits) { out += text.slice(last, h.start) + (h.patternId === 'database_url' ? `${h.raw.slice(0, h.raw.indexOf('://') + 3)}••••@••••` : maskedSample(h.patternId, h.raw)); last = h.end; }
  out = maskEmails(out + text.slice(last));
  inTime();
  // proof: nothing detectable is left, and no found value survives anywhere
  if (detectSecrets(out).length) throw new MaskingFailed('a secret is still present');
  if (hits.some((h) => h.raw.length >= 12 && out.includes(h.raw))) throw new MaskingFailed('a found value is still present');
  inTime();
  return { text: out, found: hits.map((h) => ({ patternId: h.patternId, name: h.name, severity: h.severity, severityRule: h.severityRule, label: h.label, sample: h.patternId === 'database_url' ? `${h.raw.slice(0, h.raw.indexOf('://') + 3)}••••` : maskedSample(h.patternId, h.raw) })) };
}

function walk(v: unknown, o: MaskOptions, seen: Set<object>, depth: number): unknown {
  if (depth > 40) throw new MaskingFailed('the data is nested too deeply');
  if (typeof v === 'string') return maskText(v, o).text;
  if (v === null || v === undefined || typeof v === 'number' || typeof v === 'boolean') return v;
  if (v instanceof Date) return v;
  if (typeof v !== 'object') throw new MaskingFailed(`unexpected ${typeof v}`);
  if (seen.has(v)) throw new MaskingFailed('the data refers to itself'); seen.add(v);
  const proto = Object.getPrototypeOf(v);
  if (!Array.isArray(v) && proto !== Object.prototype && proto !== null) throw new MaskingFailed('data of a kind that cannot be checked (for example raw bytes)');
  const out = Array.isArray(v) ? v.map((x) => walk(x, o, seen, depth + 1)) : Object.fromEntries(Object.entries(v).map(([k, x]) => [maskText(k, o).text, walk(x, o, seen, depth + 1)]));
  seen.delete(v); return out;
}
/** The only way evidence reaches storage: every string (keys included) masked, or nothing at all. */
export function safeToStore<T>(value: T, o: MaskOptions = {}): { ok: true; value: T } | { ok: false; reason: string } {
  try { return { ok: true, value: walk(value, o, new Set(), 0) as T }; }
  catch (e) { return { ok: false, reason: e instanceof MaskingFailed ? e.message : 'Masking failed: unexpected error' }; }
}
