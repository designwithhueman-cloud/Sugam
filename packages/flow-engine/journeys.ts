// Pure rules for journey discovery (no browser, no I/O): which links may be followed, how paths are de-duplicated, what a journey is for, how to
// select a link, and what success could look like. The browser part is packages/flow-engine/discover.ts.
import { DESTRUCTIVE_PATH, DESTRUCTIVE_WORDS } from '../policy-engine/index.ts';
import type { Assertion, Journey, JourneyPurpose, Step } from '../contracts/index.ts';

export const LIMITS = { pages: 8, depth: 2, linksPerPage: 25, totalMs: 45_000, navMs: 8_000 } as const;

/** One address with the parts that do not identify a page removed: query, fragment, trailing slash, and id-like path segments. */
export function normKey(url: string): string {
  try {
    const u = new URL(url); const segs = u.pathname.toLowerCase().split('/').filter(Boolean).map((s) => (/^\d+$/.test(s) || /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(s) || /^[0-9a-f]{16,}$/.test(s) ? ':id' : s));
    return `${u.origin}/${segs.join('/')}`;
  } catch { return url; }
}
export const pathOf = (url: string) => { try { const u = new URL(url); return u.pathname || '/'; } catch { return '/'; } };

export type RawLink = { text: string; href: string; attrHref: string; id: string; testId: string; aria: string; targetBlank: boolean; visible: boolean; idCount: number; hrefCount: number; place?: 'header' | 'footer' | 'page' };
/** Why a link must not be followed, or null when it may be. Mirrors the safety rules a saved flow runs under. */
export function skipReason(l: RawLink, origin: string): string | null {
  if (!l.visible) return 'hidden link';
  let u: URL; try { u = new URL(l.href); } catch { return 'not a web address'; }
  if (!/^https?:$/.test(u.protocol)) return 'not a web page (mail, phone or script)';
  if (u.origin !== origin) return 'leaves the site';
  if (l.targetBlank) return 'opens a new tab';
  if (/^#/.test(l.attrHref) || (u.pathname === '/' && !u.search && l.attrHref.startsWith('#'))) return 'same-page anchor';
  if (DESTRUCTIVE_WORDS.test(l.text) || DESTRUCTIVE_WORDS.test(l.aria)) return 'looks like an action that changes something';
  if (DESTRUCTIVE_PATH.test(u.pathname + u.search)) return 'looks like a state-changing address';
  if (/\.(pdf|zip|docx?|xlsx?|png|jpe?g|gif|svg|mp4|mp3)$/i.test(u.pathname)) return 'a file, not a page';
  return null;
}

/** A CSS selector for a link, in order of stability: id, test id, aria-label, exact href. */
export function selectorFor(l: RawLink): string | null {
  const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  if (l.id && /^[A-Za-z][\w-]*$/.test(l.id) && l.idCount === 1) return `#${l.id}`;
  if (l.testId) return `a[data-testid="${esc(l.testId)}"]`;
  if (l.aria && !l.id) return `a[aria-label="${esc(l.aria)}"]`;
  if (l.attrHref && !/^javascript:/i.test(l.attrHref)) return `a[href="${esc(l.attrHref)}"]`;
  return null;
}

const RULES: [JourneyPurpose, RegExp][] = [
  ['booking', /\b(book(ing)?|schedule|appointment|reserve|reservation|calendar|demo|consult(ation)?|call)\b/i],
  ['signup', /\b(sign ?up|register|get started|create (an )?account|join|start (free|now)|free trial|trial)\b/i],
  ['pricing', /\b(pricing|plans?|prices?)\b/i],
  ['contact', /\b(contact( us)?|get in touch|talk to (us|sales|the team|an expert)|customer support|support (centre|center|team|desk|page))\b/i],   // a bare “support” inside a long card title (“…Reduce Support Volume”) is not a contact link
  ['login', /\b(log ?in|sign ?in)\b/i],
];
/** What a journey is for, from the link text and address first (the visitor's own words), then the page's title and heading. */
export function purposeOf(parts: { linkText: string; path: string; title: string; h1: string }): JourneyPurpose {
  // A short call to action (“Book a call”) says what the link is for. A long descriptive title (a project card, an article) says what it is ABOUT, so it does not decide the purpose.
  if (/^\s*(support|help)\s*$/i.test(parts.linkText)) return 'contact';   // the link is just “Support” or “Help”
  const cta = parts.linkText.trim().split(/\s+/).filter(Boolean).length <= 5 ? parts.linkText : '';
  for (const text of [`${cta} ${parts.path.replace(/[/_-]+/g, ' ')}`, `${parts.title} ${parts.h1}`]) for (const [p, re] of RULES) if (re.test(text)) return p;
  return 'other';
}

export type PageSnapshot = { url: string; title: string; h1: string; keyElement: { selector: string; label: string } | null;
  text?: string; keys?: string[] };   // text: the page's visible words (lower case); keys: every key element visible on it. Read in the browser, never stored.
const norm = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim();
/** Whether this page already says it: used to tell what a click CHANGED from what was simply there. Unknown (no text read) counts as "no". */
export const pageSays = (page: PageSnapshot | null | undefined, text: string) => !!page?.text && page.text.includes(norm(text));
/** Success conditions that come from the click itself: something the destination shows that the page before the click did not. A condition that was
 *  already true before the click proves nothing (a site-wide heading, footer or title), so it is never suggested. At most three. */
export function suggestSuccess(page: PageSnapshot, before: PageSnapshot | null): Assertion[] {
  const out: Assertion[] = []; const p = pathOf(page.url);
  if (p !== '/' && !(before && before.url.includes(p))) out.push({ type: 'url_contains', value: p.slice(0, 280) });
  if (page.h1 && before?.text && !pageSays(before, page.h1)) out.push({ type: 'text_contains', text: page.h1.slice(0, 120) });
  if (page.keyElement && before?.keys && !before.keys.includes(page.keyElement.selector)) out.push({ type: 'visible', selector: page.keyElement.selector.slice(0, 280) });
  if (page.title && before && page.title !== before.title && before.text && !pageSays(before, page.title)) out.push({ type: 'title_contains', value: page.title.slice(0, 120) });
  return out.slice(0, 3);
}
/** Whether a success condition is true of a page as read before or after the click (the parts a snapshot holds). */
export function holds(a: Assertion, page: PageSnapshot): boolean | null {
  if (a.type === 'url_contains') return page.url.includes(a.value);
  if (a.type === 'title_contains') return norm(page.title).includes(norm(a.value));
  if (a.type === 'text_contains' && !a.selector) return page.text === undefined ? null : page.text.includes(norm(a.text));
  if (a.type === 'visible') return page.keys === undefined ? null : page.keys.includes(a.selector);
  return null;
}

/** Plain-words description of one success condition, for the owner to read and edit. */
export function describeAssertion(a: Assertion): string {
  const nice = (s: string) => s.replace(/^[#.]|\[|\]|"|'|data-testid=|id\*?=|\*=/g, ' ').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const link = (sel: string) => /^a:is\(\[href="(.+?)"\]/.exec(sel)?.[1] ?? /^a\[href="(.+?)"\]/.exec(sel)?.[1];   // a link selected by its exact address
  if (a.type === 'visible' && link(a.selector)) return `The link to ${link(a.selector)} is on the page`;
  if (a.type === 'text_contains' && a.selector && link(a.selector)) return `The link says “${a.text}”`;
  if (a.type === 'visible') return `The ${nice(a.selector)} appears`;
  if (a.type === 'hidden') return `The ${nice(a.selector)} is gone`;
  if (a.type === 'text_contains') return `The page says “${a.text}”`;
  if (a.type === 'url_contains') return `The address contains “${a.value}”`;
  return `The page title contains “${a.value}”`;
}

export type FoundPage = { snapshot: PageSnapshot; from: PageSnapshot | null; linkText: string; steps: Step[]; depth: number };   // from: the page the last click started on
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };

// ---- calls to action that lead to another site ----
export type SourcePage = { url: string; steps: Step[]; links: RawLink[] };   // a page the browser looked at, and the clicks that reach it
const CTA_PURPOSES = new Set<JourneyPurpose>(['booking', 'signup', 'contact', 'pricing']);
const PLACES = ['header', 'page', 'footer'] as const;
/** What a call to action is called in the verification wording: “Booking link verified”, “Booking completion untested”. */
export const HANDOFF: Record<JourneyPurpose, string> = { booking: 'Booking', signup: 'Sign-up', pricing: 'Pricing', contact: 'Contact', login: 'Sign-in', other: 'Link' };
/** The wording for a saved journey, from its journey key (“booking|ext:…”): null when it is not a hand-off to another site. */
export const handoffNoun = (key: string | null | undefined): string | null => { const m = /^(booking|signup|pricing|contact|login|other)\|ext:/.exec(key ?? ''); return m ? HANDOFF[m[1] as JourneyPurpose] : null; };
const escSel = (v: string) => v.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
const clickWords = (steps: Step[]) => steps.map((s) => `Click ‘${(s.label ?? '').replace(/^Click ‘?|’$/g, '') || (s as { selector?: string }).selector}’`);
/** Primary calls to action found on the pages the browser looked at that lead to ANOTHER site (a booking scheduler, a checkout, a sign-up app). The other site is
 *  never opened: the journey checks the link where it was found (present, labelled, pointing where it did) and says what it did not check. The same destination
 *  linked from the header, the footer and the page body is one journey. Decided only from what a visitor reads: the link's words and the destination's path. */
export function externalJourneys(sources: SourcePage[], origin: string, startUrl: string): Journey[] {
  type Occ = { src: SourcePage; label: string; place: typeof PLACES[number]; dest: URL; attr: string; purpose: JourneyPurpose };
  const groups = new Map<string, Occ[]>();
  for (const src of sources) for (const l of src.links) {
    if (!l.visible || !l.attrHref || l.attrHref.length > 400) continue;
    let dest: URL; try { dest = new URL(l.href); } catch { continue; }
    if (!/^https?:$/.test(dest.protocol) || dest.origin === origin) continue;
    const label = (l.text || l.aria).replace(/\s+/g, ' ').trim().slice(0, 100); if (!label || DESTRUCTIVE_WORDS.test(label)) continue;
    const purpose = purposeOf({ linkText: label, path: dest.pathname, title: '', h1: '' }); if (!CTA_PURPOSES.has(purpose)) continue;
    const key = `ext:${dest.origin}${dest.pathname.replace(/\/+$/, '').toLowerCase()}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push({ src, label, place: l.place ?? 'page', dest, attr: l.attrHref, purpose });
  }
  const rank: Record<JourneyPurpose, number> = { booking: 0, signup: 1, pricing: 2, contact: 3, login: 4, other: 5 };
  const out: Journey[] = [];
  for (const [dkey, occs] of groups) {
    const best = [...occs].sort((a, b) => a.src.steps.length - b.src.steps.length || PLACES.indexOf(a.place) - PLACES.indexOf(b.place) || a.label.length - b.label.length)[0];
    const purpose = occs.map((o) => o.purpose).sort((a, b) => rank[a] - rank[b])[0];
    // The destination is the address without its query or fragment, so the same destination linked with different tracking parameters from the header, the page and the footer matches.
    const base = best.attr.split(/[?#]/)[0]; const sel = `a:is([href="${escSel(base)}"],[href^="${escSel(base)}?"],[href^="${escSel(base)}#"]):visible`; if (sel.length > 480) continue;
    const foundIn = PLACES.filter((p) => occs.some((o) => o.place === p)); const where = foundIn.length ? ` (${foundIn.length > 1 ? `${foundIn.slice(0, -1).join(', ')} and ${foundIn.at(-1)}` : foundIn[0]})` : '';
    const here = occs.filter((o) => o.src === best.src).length;   // links to it on the page it was found on: the same links repeated on every other page are not counted again
    const dest = best.dest.toString(); const host = best.dest.host;
    const wait = { id: `ext-${best.src.steps.length + 1}-1`, action: 'wait_for', selector: sel, timeoutMs: 5000, label: `Find the “${best.label}” link`, expect: [{ type: 'visible', selector: sel }, { type: 'text_contains', selector: sel, text: best.label }] } as Step;
    const key = `${purpose}|${dkey}`;
    out.push({ id: hash(key), key, purpose, title: `${best.label} (leads to another site)`.slice(0, 120), steps: [...best.src.steps, wait],
      observed: [`Open ${pathOf(startUrl) === '/' ? 'the home page' : pathOf(startUrl)}`, ...clickWords(best.src.steps), `Find the “${best.label}” link${where}`, `Its address is ${dest}`.slice(0, 190)].slice(0, 8),
      finalUrl: dest.slice(0, 2000), finalTitle: '',
      external: { destination: dest.slice(0, 2000), label: best.label, foundIn: [...foundIn], occurrences: here,
        verified: [`${HANDOFF[purpose]} link verified.`, `The “${best.label}” link is on the page${where}.`, `It points to ${dest}.`.slice(0, 290)],
        unverified: [`${HANDOFF[purpose]} completion untested.`, `What opens after the click is not checked: ${host} is a different site, so Avara does not open it.`, 'Whether a visitor can finish the task there is not checked.'] } });
  }
  return out;
}

/** Legal, policy and editorial pages: real pages, but never what a visitor came to do, so they rank last. */
export const LOW_VALUE = /\b(privacy|terms|conditions|cookies?|legal|polic(y|ies)|imprint|gdpr|licen[sc]e|blog|news|press|articles?|careers?|changelog)\b/i;

/** Turns the pages the browser reached into journeys: one per distinct final page, the shortest path kept, and a journey that is only the first
 *  part of a longer one with the same purpose dropped. Calls to action that lead to another site join them. Most useful purposes first; legal and blog pages last. */
export function buildJourneys(pages: FoundPage[], startUrl: string, external: Journey[] = []): Journey[] {
  const byKey = new Map<string, FoundPage>();
  for (const p of pages) { const k = normKey(p.snapshot.url); const have = byKey.get(k); if (!have || p.steps.length < have.steps.length) byKey.set(k, p); }
  const rows = [...byKey.values()].map((p) => ({ p, purpose: purposeOf({ linkText: p.linkText, path: pathOf(p.snapshot.url), title: p.snapshot.title, h1: p.snapshot.h1 }) }));
  const prefixOf = (a: typeof rows[number], b: typeof rows[number]) => a !== b && a.purpose === b.purpose && b.p.steps.length > a.p.steps.length && a.p.steps.every((s, i) => JSON.stringify([s.action, (s as { selector?: string }).selector]) === JSON.stringify([b.p.steps[i].action, (b.p.steps[i] as { selector?: string }).selector]));
  const kept = rows.filter((r) => !rows.some((o) => prefixOf(r, o)));
  const rank: Record<JourneyPurpose, number> = { booking: 0, signup: 1, pricing: 2, contact: 3, login: 4, other: 5 };
  const lowValue = (r: typeof rows[number]) => r.purpose === 'other' && LOW_VALUE.test(`${r.p.linkText} ${pathOf(r.p.snapshot.url).replace(/[/_-]+/g, ' ')}`);
  const ranked: { j: Journey; rank: number }[] = kept.map((r) => ({ r, ...{ } })).map(({ r }) => {
    const { p, purpose } = r;
    const suggested = suggestSuccess(p.snapshot, p.from);
    const steps = p.steps.map((s, i) => ({ ...s, expect: i === p.steps.length - 1 ? suggested : s.expect })) as Step[];
    const key = `${purpose}|${normKey(p.snapshot.url)}`;
    const newH1 = p.snapshot.h1 && !pageSays(p.from, p.snapshot.h1) ? p.snapshot.h1 : '';   // a heading the page before the click already had does not name this journey
    const title = purpose === 'other' ? (newH1 || p.linkText.trim() || p.snapshot.title || pathOf(p.snapshot.url)).slice(0, 80) : ({ booking: 'Book a call or appointment', signup: 'Sign up', pricing: 'See pricing', contact: 'Contact', login: 'Open the sign-in page', other: '' })[purpose];
    const observed = [`Open ${pathOf(startUrl) === '/' ? 'the home page' : pathOf(startUrl)}`, ...clickWords(p.steps)];
    const j: Journey = { id: hash(key), key, purpose, title, steps, observed: [...observed, `Land on ${pathOf(p.snapshot.url)}${newH1 ? ` (“${newH1.slice(0, 50)}”)` : ''}`], finalUrl: p.snapshot.url, finalTitle: p.snapshot.title };
    return { j, rank: lowValue(r) ? 6 : rank[purpose] };
  });
  for (const j of external) ranked.push({ j, rank: rank[j.purpose] });
  return ranked.map((x, i) => ({ ...x, i })).sort((a, b) => a.rank - b.rank || a.i - b.i).slice(0, 12).map((x) => x.j);
}

/** The click path of a journey, for deciding whether a rediscovered journey differs from the saved one. */
export const pathSignature = (steps: { action: string; selector?: string }[]) => steps.map((s) => `${s.action}:${s.selector ?? ''}`).join('>');

/** What counts as success, in words: the expectations on the last step of a saved flow. */
export const successOf = (def: { steps?: { expect?: Assertion[] }[] } | null | undefined): string[] => (def?.steps?.[def.steps.length - 1]?.expect ?? []).map((a) => describeAssertion(a));

/** A journey that only reaches a legal, policy or editorial page: real, but never the task a visitor came to do. */
export const isLowValue = (j: { purpose: string; title: string; finalUrl: string }) => j.purpose === 'other' && LOW_VALUE.test(`${j.title} ${pathOf(j.finalUrl).replace(/[/_-]+/g, ' ')}`);
