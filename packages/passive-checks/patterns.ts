// The versioned list of what counts as a secret for Build 1's passive checks (SEC-015, SEC-016). Pure: no I/O.
// Kept SEPARATE from packages/security-exposure/patterns.ts on purpose: that table decides what the paid Launch check (SEC-011) reports, and adding to it would change what an existing ID means.
// Rules: a recognisable prefix is "observed"; a random-looking value beside a word like secret, token or password is only "inferred". Public-by-design values are never flagged, and neither are
// placeholders. Changing a pattern id or prefix here fails test/pattern-list.mjs until that test is updated deliberately; bump PATTERNS_VERSION with it.
import { JWT, PRIVATE_KEY, jwtKind } from '../security-exposure/patterns.ts';

export const PATTERNS_VERSION = '2026-12-01.1';
export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type Label = 'observed' | 'inferred';
export type SecretPattern = { id: string; name: string; prefixes: string[]; re: RegExp; severity: Severity; severityRule: string; label: Label };

const LIVE = 'A live secret key that can act on the owner’s account.';
const TEST = 'A test-mode secret key: it cannot move real money, but it should not be public.';
const TOKEN = 'A credential that grants access to the owner’s account or data.';
export const PATTERNS: SecretPattern[] = [
  { id: 'stripe_secret_live', name: 'Stripe live secret key', prefixes: ['sk_live_'], re: /\bsk_live_[0-9a-zA-Z]{20,}\b/g, severity: 'critical', severityRule: LIVE, label: 'observed' },
  { id: 'stripe_restricted_live', name: 'Stripe live restricted key', prefixes: ['rk_live_'], re: /\brk_live_[0-9a-zA-Z]{20,}\b/g, severity: 'critical', severityRule: LIVE, label: 'observed' },
  { id: 'stripe_secret_test', name: 'Stripe test secret key', prefixes: ['sk_test_'], re: /\bsk_test_[0-9a-zA-Z]{20,}\b/g, severity: 'medium', severityRule: TEST, label: 'observed' },
  { id: 'stripe_restricted_test', name: 'Stripe test restricted key', prefixes: ['rk_test_'], re: /\brk_test_[0-9a-zA-Z]{20,}\b/g, severity: 'medium', severityRule: TEST, label: 'observed' },
  { id: 'anthropic', name: 'Anthropic API key', prefixes: ['sk-ant-'], re: /\bsk-ant-[A-Za-z0-9_-]{30,}/g, severity: 'critical', severityRule: LIVE, label: 'observed' },
  { id: 'openai', name: 'OpenAI API key', prefixes: ['sk-proj-', 'sk-svcacct-', 'sk-'], re: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{40,}/g, severity: 'critical', severityRule: LIVE, label: 'observed' },
  { id: 'aws_access_key', name: 'AWS access key ID', prefixes: ['AKIA', 'ASIA'], re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, severity: 'high', severityRule: 'An access key ID: dangerous together with its secret, which may sit nearby.', label: 'observed' },
  { id: 'github_token', name: 'GitHub token', prefixes: ['ghp_', 'gho_', 'ghu_', 'ghs_', 'ghr_'], re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g, severity: 'critical', severityRule: TOKEN, label: 'observed' },
  { id: 'github_pat', name: 'GitHub fine-grained token', prefixes: ['github_pat_'], re: /\bgithub_pat_[A-Za-z0-9_]{50,}/g, severity: 'critical', severityRule: TOKEN, label: 'observed' },
  { id: 'slack_token', name: 'Slack token', prefixes: ['xoxb-', 'xoxa-', 'xoxp-', 'xoxr-', 'xoxs-'], re: /\bxox[baprs]-[A-Za-z0-9-]{20,}/g, severity: 'high', severityRule: TOKEN, label: 'observed' },
  { id: 'supabase_secret', name: 'Supabase secret key', prefixes: ['sb_secret_'], re: /\bsb_secret_[A-Za-z0-9_-]{20,}/g, severity: 'critical', severityRule: 'A server key with full access to the database.', label: 'observed' },
  { id: 'supabase_service_role', name: 'Supabase service-role key', prefixes: ['eyJ'], re: new RegExp(JWT.source, JWT.flags), severity: 'critical', severityRule: 'A server key with full access to the database.', label: 'observed' },
  { id: 'private_key', name: 'Private key', prefixes: ['-----BEGIN'], re: new RegExp(PRIVATE_KEY.source, PRIVATE_KEY.flags), severity: 'critical', severityRule: 'A private key can impersonate the service it belongs to.', label: 'observed' },
  { id: 'database_url', name: 'Database connection string with a password', prefixes: ['postgres://', 'postgresql://', 'mysql://', 'mariadb://', 'mongodb://', 'mongodb+srv://', 'redis://', 'rediss://', 'amqp://', 'amqps://'], re: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?):\/\/[^\s:@/"'`<>\\]*:[^\s@/"'`<>\\]+@[^\s/"'`<>\\?#]+/g, severity: 'critical', severityRule: 'It holds the address and password of a database.', label: 'observed' },
];
export const ENTROPY_PATTERN = { id: 'high_entropy_value', name: 'Random-looking value beside a secret-like name', severity: 'medium' as Severity, severityRule: 'Only the name and the randomness suggest it is a secret.', label: 'inferred' as Label };

// ---- never flagged ----
export const NEVER_PREFIXES = ['pk_live_', 'pk_test_', 'sb_publishable_'];
const PLACEHOLDER_WORDS = /(x{4,}|\*{3,}|•{2,}|\.{3}|…|your|example|placeholder|change[_-]?me|redacted|dummy|sample|insert|replace[_-]?(?:this|me|with)|<[^>]*>|\$\{|\{\{|\[[A-Z_ -]+\])/i;
/** A value somebody typed to stand for a secret: filler words, repeated characters, or a template slot. */
export function isPlaceholder(value: string): boolean {
  const body = value.replace(/^(?:sk|rk)_(?:live|test)_|^sk-(?:proj-|svcacct-|ant-)?|^gh[pousr]_|^github_pat_|^sb_secret_|^(?:AKIA|ASIA)|^xox[baprs]-/, '');
  return PLACEHOLDER_WORDS.test(value) || /^(.)\1{7,}/.test(body) || new Set(body).size <= 3;
}
function placeholderDatabase(url: string): boolean {
  const m = /^[a-z+]+:\/\/([^:]*):([^@]+)@(.+)$/i.exec(url); if (!m) return true;
  const [, , pass, host] = m;
  return PLACEHOLDER_WORDS.test(url) || /^(password|pass|secret|postgres|root|admin|test|example|\$[A-Z_]+|%s|\*+)$/i.test(pass) || /^(localhost|127\.0\.0\.1|0\.0\.0\.0|host|db|database|example\.(com|org)|[a-z]*\.example)(:\d+)?$/i.test(host);
}

// ---- the entropy rule (inferred only) ----
const ASSIGNMENT = /([A-Za-z0-9_.-]{0,40}(?:secret|token|passw(?:or)?d|api[_-]?key|private[_-]?key|client[_-]?secret)[A-Za-z0-9_.-]{0,30})["'`]?\s*[:=]\s*["'`]([A-Za-z0-9+/_=.~-]{20,200})["'`]/gi;
const PUBLIC_NAMES = /(csrf|xsrf|public|publishable|anon|site[_-]?key|recaptcha|turnstile|captcha|next[_-]?(?:page)?token|page[_-]?token|continuation|nonce|integrity|design[_-]?token|token[_-]?(?:type|name|url|endpoint)|password[_-]?(?:field|input|label|placeholder|reset|pattern|rule))/i;
export function entropyOf(s: string): number {
  const n = new Map<string, number>(); for (const c of s) n.set(c, (n.get(c) ?? 0) + 1);
  return [...n.values()].reduce((h, k) => h - (k / s.length) * Math.log2(k / s.length), 0);
}
const looksRandom = (v: string) => entropyOf(v) >= 3.5 && /[A-Za-z]/.test(v) && /\d/.test(v) && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) && !/^(?:https?:|\/|\.\/)/.test(v) && !/\.(?:js|css|png|jpe?g|svg|json|html?)$/i.test(v) && !/^eyJ/.test(v);

export type SecretHit = { patternId: string; name: string; severity: Severity; severityRule: string; label: Label; start: number; end: number; raw: string };

/** Every secret in a text, in order, without overlaps. `raw` is for immediate classification and fingerprinting only: it is never stored, logged or returned to anyone. */
export function detectSecrets(text: string): SecretHit[] {
  const hits: SecretHit[] = [];
  const free = (a: number, b: number) => hits.every((h) => b <= h.start || a >= h.end);
  const add = (p: Omit<SecretHit, 'start' | 'end' | 'raw'>, start: number, raw: string) => { if (free(start, start + raw.length)) hits.push({ ...p, start, end: start + raw.length, raw }); };
  for (const p of PATTERNS) {
    for (const m of text.matchAll(new RegExp(p.re.source, p.re.flags))) {
      const raw = m[0];
      if (p.id === 'supabase_service_role' && jwtKind(raw).id !== 'jwt_service') continue;   // the anon key is public by design; other tokens are not claimed here
      if (p.id === 'database_url' ? placeholderDatabase(raw) : p.id !== 'supabase_service_role' && p.id !== 'private_key' && isPlaceholder(raw)) continue;
      add({ patternId: p.id, name: p.name, severity: p.severity, severityRule: p.severityRule, label: p.label }, m.index, raw);
    }
  }
  for (const m of text.matchAll(new RegExp(ASSIGNMENT.source, ASSIGNMENT.flags))) {
    const [all, name, value] = m;
    if (PUBLIC_NAMES.test(name) || NEVER_PREFIXES.some((x) => value.startsWith(x)) || isPlaceholder(value) || !looksRandom(value)) continue;
    add({ patternId: ENTROPY_PATTERN.id, name: ENTROPY_PATTERN.name, severity: ENTROPY_PATTERN.severity, severityRule: ENTROPY_PATTERN.severityRule, label: ENTROPY_PATTERN.label }, m.index + all.lastIndexOf(value), value);
  }
  return hits.sort((a, b) => a.start - b.start);
}

/** The only form of a secret that may be kept: its well-known prefix and nothing of the value. */
export function maskedSample(patternId: string, raw: string): string {
  if (patternId === 'private_key') return '[private key removed]';
  if (patternId === ENTROPY_PATTERN.id) return '••••';
  const p = PATTERNS.find((x) => x.id === patternId); const prefix = p?.prefixes.find((x) => raw.startsWith(x)) ?? '';
  return `${prefix}••••`;
}
