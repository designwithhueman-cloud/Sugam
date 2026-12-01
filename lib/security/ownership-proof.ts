// Reads the verification line from a live site. Pure apart from the guarded GET: the caller supplies the token.
// Proof must come from the site it claims to prove, and from a place only its owner writes:
//   - the meta tag, in the <head> of the home page of EXACTLY that origin, answering 200 (a redirect may stay on the origin, never leave it);
//   - or the file /avara-verification.txt at exactly that address (not wherever it redirects to).
// Anything else (another site after a redirect, some other page, the page body, a comment or script, an error page) proves nothing.
import { guardedGet } from '../../packages/security-exposure/index.ts';

export type Proof = { ok: true; method: 'meta' | 'file'; origin: string } | { ok: false; origin: string | null; message: string };
export const originOf = (url: string | null | undefined) => { try { return url ? new URL(url).origin : null; } catch { return null; } };
const NOT_FOUND = 'We did not find the verification line on your live site yet. Publish the change, wait a minute, and try again.';
export const FILE_PATH = '/avara-verification.txt';

/** The part of a page only its owner writes: the markup before </head> or <body>, without comments, scripts, styles, titles or templates. */
export function headMarkup(html: string): string {
  const clean = html.replace(/<!--[\s\S]*?(?:-->|$)/g, ' ').replace(/<(script|style|template|noscript|title|textarea)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, ' ');
  const end = /<\/head\s*>|<body[\s>/]/i.exec(clean);
  return end ? clean.slice(0, end.index) : '';
}
const attr = (tag: string, name: string) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(tag); return m ? (m[1] ?? m[2] ?? m[3] ?? '').trim() : null; };
const hasTag = (html: string, token: string) => [...headMarkup(html).matchAll(/<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)].some((m) => attr(m[0], 'name')?.toLowerCase() === 'avara-site-verification' && attr(m[0], 'content') === token);

export async function findProof(liveUrl: string, token: string): Promise<Proof> {
  const origin = originOf(liveUrl); if (!origin) return { ok: false, origin: null, message: 'Add your live address to the project first.' };
  const home = await guardedGet(`${origin}/`);   // the home page, whatever path the live address has
  if (!home) return { ok: false, origin, message: 'We could not reach your site to look for the verification line.' };
  const landed = originOf(home.url);
  if (landed === origin && home.status === 200 && hasTag(home.body, token)) return { ok: true, method: 'meta', origin };
  const file = await guardedGet(origin + FILE_PATH);
  if (file && file.url === origin + FILE_PATH && file.status === 200 && !/html/i.test(file.type) && file.body.trim() === token) return { ok: true, method: 'file', origin };
  if (landed && landed !== origin) return { ok: false, origin, message: `Your address now leads to ${landed}. Set that as the project’s live address, then verify again.` };
  return { ok: false, origin, message: NOT_FOUND };
}
