// Reads the proof of ownership from a live site. Pure apart from the guarded GET and a DNS lookup: the caller supplies the token.
// Proof must come from the site it claims to prove, and from a place only its owner writes. Any one of:
//   - the meta tag, a real child of <head> (read with an HTML parser) on the ROOT document of exactly that origin, answering 200;
//   - the file /.well-known/avara-verification.txt at exactly that address (not wherever it redirects to);
//   - a DNS TXT record on exactly that host name (https on the default port only).
// Anything else (another site or another path after a redirect, some other page, the page body, a comment or script, an error page, a parent or child domain) proves nothing.
import net from 'node:net';
import { resolveTxt as systemResolveTxt } from 'node:dns/promises';
import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import { guardedGet } from '../../packages/security-exposure/index.ts';

export type Method = 'meta' | 'file' | 'dns';
export type Proof = { ok: true; method: Method; origin: string } | { ok: false; origin: string | null; message: string };
export const originOf = (url: string | null | undefined) => { try { return url ? new URL(url).origin : null; } catch { return null; } };
const NOT_FOUND = 'We did not find your verification line, file or DNS record yet. Publish the change, wait a minute, and try again.';
export const FILE_PATH = '/.well-known/avara-verification.txt';
export const dnsValue = (token: string) => `avara-site-verification=${token}`;
/** The host a DNS record may prove, or null: https on the default port, and a real domain name. */
export function dnsHost(origin: string): string | null {
  const u = new URL(origin); return u.protocol === 'https:' && !u.port && !net.isIP(u.hostname.replace(/^\[|\]$/g, '')) && u.hostname.includes('.') ? u.hostname : null;
}

/** The meta elements that are really direct children of <head>, read by an HTML parser the way a browser reads the page. A tag written inside another element's attribute, inside <svg>,
 *  <template>, <noscript>, <script> or a comment, or in the body, is not one of them. */
function headMetas(html: string): DefaultTreeAdapterTypes.Element[] {
  const under = (n: { childNodes?: DefaultTreeAdapterTypes.ChildNode[] } | undefined, name: string) => n?.childNodes?.find((c): c is DefaultTreeAdapterTypes.Element => c.nodeName === name);
  const head = under(under(parse(html), 'html'), 'head');
  return (head?.childNodes ?? []).filter((c): c is DefaultTreeAdapterTypes.Element => c.nodeName === 'meta');
}
const attr = (el: DefaultTreeAdapterTypes.Element, name: string) => el.attrs.find((x) => x.name === name)?.value.trim() ?? null;
const hasTag = (html: string, token: string) => headMetas(html).some((m) => attr(m, 'name')?.toLowerCase() === 'avara-site-verification' && attr(m, 'content') === token);

/** The whole check, every request included, never takes longer than this: it runs before every Launch check. */
export const DEADLINE_MS = 8000;
export type ProofOptions = { deadlineMs?: number; resolveTxt?: (name: string) => Promise<string[][]> };

export async function findProof(liveUrl: string, token: string, o: ProofOptions = {}): Promise<Proof> {
  const origin = originOf(liveUrl); if (!origin) return { ok: false, origin: null, message: 'Add your live address to the project first.' };
  let timer: ReturnType<typeof setTimeout> | undefined; const ms = o.deadlineMs ?? DEADLINE_MS;
  const late = new Promise<Proof>((done) => { timer = setTimeout(() => done({ ok: false, origin, message: 'Your site took too long to answer, so your verification could not be checked.' }), ms); });
  try { return await Promise.race([look(origin, token, ms, o.resolveTxt ?? systemResolveTxt), late]); } finally { clearTimeout(timer); }
}

async function look(origin: string, token: string, ms: number, resolveTxt: NonNullable<ProofOptions['resolveTxt']>): Promise<Proof> {
  if (!token) return { ok: false, origin, message: NOT_FOUND };
  const root = `${origin}/`;
  const home = await guardedGet(root, { timeoutMs: Math.min(ms, 6000) });   // the root document, whatever path the live address has
  const landed = home ? originOf(home.url) : null;
  if (home && home.url === root && home.status === 200 && hasTag(home.body, token)) return { ok: true, method: 'meta', origin };
  const file = home ? await guardedGet(origin + FILE_PATH, { timeoutMs: Math.min(ms, 6000) }) : null;
  if (file && file.url === origin + FILE_PATH && file.status === 200 && !/html/i.test(file.type) && file.body.trim() === token) return { ok: true, method: 'file', origin };
  const host = dnsHost(origin);
  if (host && (await resolveTxt(host).catch(() => [] as string[][])).some((parts) => parts.join('').trim() === dnsValue(token))) return { ok: true, method: 'dns', origin };
  if (!home) return { ok: false, origin, message: 'We could not reach your site to check your verification.' };
  if (landed && landed !== origin) return { ok: false, origin, message: `Your address now leads to ${landed}. Set that as the project’s live address, then verify again.` };
  if (home.url !== root) return { ok: false, origin, message: `Your home page redirects to ${new URL(home.url).pathname}, so a tag there does not count. Use the verification file or a DNS record instead.` };
  return { ok: false, origin, message: NOT_FOUND };
}
