// Reads the verification line from a live site. Pure apart from the guarded GET: the caller supplies the token.
// Proof must come from the site it claims to prove, and from a place only its owner writes:
//   - the meta tag, a real child of <head> (read with an HTML parser) on the home page of EXACTLY that origin, answering 200 (a redirect may stay on the origin, never leave it);
//   - or the file /avara-verification.txt at exactly that address (not wherever it redirects to).
// Anything else (another site after a redirect, some other page, the page body, a comment or script, an error page) proves nothing.
import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import { guardedGet } from '../../packages/security-exposure/index.ts';

export type Proof = { ok: true; method: 'meta' | 'file'; origin: string } | { ok: false; origin: string | null; message: string };
export const originOf = (url: string | null | undefined) => { try { return url ? new URL(url).origin : null; } catch { return null; } };
const NOT_FOUND = 'We did not find the verification line on your live site yet. Publish the change, wait a minute, and try again.';
export const FILE_PATH = '/avara-verification.txt';

/** The meta elements that are really direct children of <head>, read by an HTML parser the way a browser reads the page. A tag written inside another element's attribute, inside <svg>,
 *  <template>, <noscript>, <script> or a comment, or in the body, is not one of them. */
function headMetas(html: string): DefaultTreeAdapterTypes.Element[] {
  const under = (n: { childNodes?: DefaultTreeAdapterTypes.ChildNode[] } | undefined, name: string) => n?.childNodes?.find((c): c is DefaultTreeAdapterTypes.Element => c.nodeName === name);
  const head = under(under(parse(html), 'html'), 'head');
  return (head?.childNodes ?? []).filter((c): c is DefaultTreeAdapterTypes.Element => c.nodeName === 'meta');
}
const attr = (el: DefaultTreeAdapterTypes.Element, name: string) => el.attrs.find((x) => x.name === name)?.value.trim() ?? null;
const hasTag = (html: string, token: string) => headMetas(html).some((m) => attr(m, 'name')?.toLowerCase() === 'avara-site-verification' && attr(m, 'content') === token);

/** The whole check, both requests included, never takes longer than this: it runs before every Launch check. */
export const DEADLINE_MS = 8000;

export async function findProof(liveUrl: string, token: string, o: { deadlineMs?: number } = {}): Promise<Proof> {
  const origin = originOf(liveUrl); if (!origin) return { ok: false, origin: null, message: 'Add your live address to the project first.' };
  let timer: ReturnType<typeof setTimeout> | undefined; const ms = o.deadlineMs ?? DEADLINE_MS;
  const late = new Promise<Proof>((done) => { timer = setTimeout(() => done({ ok: false, origin, message: 'Your site took too long to answer, so the verification line could not be checked.' }), ms); });
  try { return await Promise.race([look(origin, token, ms), late]); } finally { clearTimeout(timer); }
}

async function look(origin: string, token: string, ms: number): Promise<Proof> {
  const home = await guardedGet(`${origin}/`, { timeoutMs: Math.min(ms, 6000) });   // the home page, whatever path the live address has
  if (!home) return { ok: false, origin, message: 'We could not reach your site to look for the verification line.' };
  const landed = originOf(home.url);
  if (landed === origin && home.status === 200 && hasTag(home.body, token)) return { ok: true, method: 'meta', origin };
  const file = await guardedGet(origin + FILE_PATH, { timeoutMs: Math.min(ms, 6000) });
  if (file && file.url === origin + FILE_PATH && file.status === 200 && !/html/i.test(file.type) && file.body.trim() === token) return { ok: true, method: 'file', origin };
  if (landed && landed !== origin) return { ok: false, origin, message: `Your address now leads to ${landed}. Set that as the project’s live address, then verify again.` };
  return { ok: false, origin, message: NOT_FOUND };
}
