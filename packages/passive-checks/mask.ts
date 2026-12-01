// Detect on raw evidence, then mask before anything keeps it (Build 1, rule 6). Pure and fail-closed: if masking cannot be completed and PROVED (nothing secret-shaped left, none of a found
// value left, within the time and size limits), it throws, and the caller stores nothing. Masking masked text changes nothing.
import { detectSecrets, maskedSample, isPlaceholder, NEVER_PREFIXES, type SecretHit } from './patterns.ts';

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

// ---- masking only ----
// A random-looking value beside a word like secret, token or password is hidden but never reported: it is only a guess, too often wrong to be a finding, and too risky to keep readable.
const ASSIGNMENT = /([A-Za-z0-9_.-]{0,40}(?:secret|token|passw(?:or)?d|api[_-]?key|private[_-]?key|client[_-]?secret)[A-Za-z0-9_.-]{0,30})["'`]?\s*[:=]\s*["'`]([A-Za-z0-9+/_=.~-]{20,200})["'`]/gi;
const PUBLIC_NAMES = /(csrf|xsrf|public|publishable|anon|site[_-]?key|recaptcha|turnstile|captcha|next[_-]?(?:page)?token|page[_-]?token|continuation|nonce|integrity|design[_-]?token|token[_-]?(?:type|name|url|endpoint)|password[_-]?(?:field|input|label|placeholder|reset|pattern|rule))/i;
function entropyOf(s: string): number {
  const n = new Map<string, number>(); for (const c of s) n.set(c, (n.get(c) ?? 0) + 1);
  return [...n.values()].reduce((h, k) => h - (k / s.length) * Math.log2(k / s.length), 0);
}
const looksRandom = (v: string) => entropyOf(v) >= 3.5 && /[A-Za-z]/.test(v) && /\d/.test(v) && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) && !/^(?:https?:|\/|\.\/)/.test(v) && !/\.(?:js|css|png|jpe?g|svg|json|html?)$/i.test(v) && !/^eyJ/.test(v);

type Span = { start: number; end: number; raw: string };
/** The random-looking values in a text that no listed pattern already covers. */
function randomValues(text: string, taken: Span[]): Span[] {
  const spans: Span[] = [];
  for (const m of text.matchAll(new RegExp(ASSIGNMENT.source, ASSIGNMENT.flags))) {
    const [all, name, value] = m;
    if (PUBLIC_NAMES.test(name) || NEVER_PREFIXES.some((x) => value.startsWith(x)) || isPlaceholder(value) || !looksRandom(value)) continue;
    const start = m.index + all.lastIndexOf(value), end = start + value.length;
    if ([...taken, ...spans].every((h) => end <= h.start || start >= h.end)) spans.push({ start, end, raw: value });
  }
  return spans;
}

/** The text with every secret and email address replaced. Throws MaskingFailed rather than return anything it cannot vouch for. */
export function maskText(text: string, o: MaskOptions = {}): { text: string; found: FoundSecret[] } {
  const now = o.now ?? Date.now; const started = now(); const limit = o.deadlineMs ?? DEADLINE;
  const inTime = () => { if (now() - started > limit) throw new MaskingFailed('it took too long'); };
  if (typeof text !== 'string') throw new MaskingFailed('not text');
  if (text.length > (o.maxLength ?? MAX_LENGTH)) throw new MaskingFailed('the text is too large to check');
  let hits: SecretHit[]; let guessed: Span[];
  try { hits = detectSecrets(text); guessed = randomValues(text, hits); } catch { throw new MaskingFailed('detection did not complete'); }
  inTime();
  let out = ''; let last = 0;
  const spans = [...hits.map((h) => ({ ...h, hidden: h.patternId === 'database_url' ? `${h.raw.slice(0, h.raw.indexOf('://') + 3)}••••@••••` : maskedSample(h.patternId, h.raw) })), ...guessed.map((g) => ({ ...g, hidden: '••••' }))].sort((a, b) => a.start - b.start);
  for (const s of spans) { out += text.slice(last, s.start) + s.hidden; last = s.end; }
  out = maskEmails(out + text.slice(last));
  inTime();
  // proof: nothing detectable is left, and no found value survives anywhere
  if (detectSecrets(out).length || randomValues(out, []).length) throw new MaskingFailed('a secret is still present');
  if (spans.some((h) => h.raw.length >= 12 && out.includes(h.raw))) throw new MaskingFailed('a found value is still present');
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
