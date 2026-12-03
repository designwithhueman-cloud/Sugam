// M3: from a failed journey to a fix written for the tool the person builds with. Pure functions (no browser, no database), shared by the server, the page and the tests.
//   describeFailure(journey, run) reads what actually failed (the step, and the assertion that was not true) and says what it means in plain words.
//   repairFor(failure, tool)      writes the fix for that failure in one tool: a prompt for an AI builder, the editor's own steps, or the change in the framework's syntax.
//   pickAdjacent(...)             chooses the one other journey that worked in the same check, to re-check after the repair so a fix that breaks something else is caught.
// Nothing here invents a cause: every sentence is built from the failed step, the success condition and what the run observed.
import type { FlowRun, Journey } from '../../packages/contracts/index.ts';
import { describeAssertion } from '../../packages/flow-engine/journeys.ts';
import { plainStep } from '../../packages/flow-engine/insights.ts';
import { toolById, type ToolFix } from '../fix-tools.ts';

export type FailureKind = 'missing_link' | 'missing_element' | 'wrong_page' | 'missing_text' | 'missing_title' | 'page_error' | 'too_slow' | 'unknown';
export type Failure = {
  kind: FailureKind; journeyTitle: string; purpose: string; startUrl: string; path: string;
  step: string | null;          // the step that failed, in words: Click ‘Pricing’
  label: string | null;         // the link or button text the visitor clicks
  href: string | null;          // where that link should go, when the journey knows
  expected: string;             // the success condition, in words
  observed: string | null;      // what the page actually showed
  expectedUrl?: string; expectedText?: string; expectedTitle?: string; status?: number;
  why: string;                  // what this means, in everyday words
  trail: string[];              // the journey in plain steps
};

const pathOf = (u: string) => { try { return new URL(u).pathname || '/'; } catch { return '/'; } };
const hrefIn = (sel: string | undefined) => (sel ? /\[href="([^"]+)"\]/.exec(sel)?.[1] ?? null : null);
const unlabel = (s: string | undefined | null) => (s ?? '').replace(/^Click ‘?|’$/g, '').trim() || null;

/** What failed in this run, or null when nothing did (the journey works, was blocked, or has no result yet). */
export function describeFailure(journey: Journey, run: FlowRun | null | undefined, startUrl?: string): Failure | null {
  if (!run || run.status !== 'failed') return null;
  const failed = run.steps.find((s) => s.status === 'failed'); if (!failed) return null;
  const start = startUrl ?? journey.finalUrl;
  const def = journey.steps.find((s) => s.id === failed.stepId); const bad = failed.assertions.find((a) => !a.passed);
  const label = journey.external?.label ?? unlabel(def?.label);
  const base = { journeyTitle: journey.title, purpose: journey.purpose, startUrl: String(start), path: pathOf(String(start)), step: def?.label ?? (failed.stepId === 'start' ? 'Open the page' : failed.stepId), label, href: null as string | null,
    expected: bad ? describeAssertion(bad.assertion) : journey.title, observed: bad?.observed ?? failed.error ?? null, why: plainStep(failed) ?? 'This step did not work.', trail: journey.observed };
  if (journey.external) return { ...base, kind: 'missing_link', href: journey.external.destination, expected: `The “${journey.external.label}” link is on the page and points to ${journey.external.destination}.` };
  if (bad) {
    const a = bad.assertion;
    if (a.type === 'url_contains') return { ...base, kind: 'wrong_page', expectedUrl: a.value, href: a.value };
    if (a.type === 'text_contains') return { ...base, kind: 'missing_text', expectedText: a.text };
    if (a.type === 'title_contains') return { ...base, kind: 'missing_title', expectedTitle: a.value };
    return { ...base, kind: 'missing_element', href: hrefIn(a.selector) };
  }
  const e = failed.error ?? '';
  if (failed.action === 'goto') { const st = /answered (\d{3})/.exec(e)?.[1]; return { ...base, kind: 'page_error', status: st ? Number(st) : undefined }; }
  if (/time limit/i.test(e)) return { ...base, kind: 'too_slow' };
  if (failed.action === 'click' || failed.action === 'wait_for') return { ...base, kind: 'missing_element', href: hrefIn((def as { selector?: string } | undefined)?.selector) ?? (journey.finalUrl ? pathOf(journey.finalUrl) : null) };
  return { ...base, kind: 'unknown' };
}

/** A saved flow read as a journey, so the same reading of a failure applies to it: its steps are the journey's steps, its name the journey's title. */
export function journeyOfFlow(f: { id: string; name: string; startUrl: string; steps: { id: string; action: string; label?: string; selector?: string; url?: string; expect?: unknown[] }[] }): Journey {
  const words = (s: (typeof f.steps)[number]) => s.label ?? (s.action === 'click' ? `Click ${s.selector}` : s.action === 'goto' ? `Open ${s.url}` : s.action === 'fill' ? `Fill ${s.selector}` : s.action === 'press' ? 'Press a key' : s.action === 'reload' ? 'Reload the page' : `Wait for ${s.selector}`);
  return { id: f.id, key: `flow:${f.id}`, purpose: 'other', title: f.name, steps: f.steps as unknown as Journey['steps'], observed: ['Open ' + f.startUrl, ...f.steps.map(words)], finalUrl: f.startUrl, finalTitle: f.name };
}

/** What has to change, in one sentence, for this failure. */
export function changeFor(f: Failure): string {
  const l = f.label ? `“${f.label}”` : 'the link or button this journey clicks';
  switch (f.kind) {
    case 'missing_link': return `Make sure a visible ${l} link is on ${f.path} and that it points to ${f.href}.`;
    case 'missing_element': return `Make sure ${l} is on ${f.path}, visible and clickable${f.href ? `, and that it goes to ${f.href}` : ''}. It may have been renamed, removed, hidden, or covered by another element.`;
    case 'wrong_page': return `Make ${l} open a page whose address contains “${f.expectedUrl}”. Today it ends up at ${f.observed ?? 'a different address'}.`;
    case 'missing_text': return `Make the page you land on say “${f.expectedText}” again. Today it says: “${(f.observed ?? '').slice(0, 80)}”.`;
    case 'missing_title': return `Make the page title contain “${f.expectedTitle}” again. Today it is “${(f.observed ?? '').slice(0, 80)}”.`;
    case 'page_error': return `Make ${f.path} load again${f.status ? `: it answers ${f.status}` : ''}. Check that the page exists, is published and is not behind a sign-in.`;
    case 'too_slow': return `Make ${f.path} respond faster: the journey did not finish within its time limit.`;
    default: return `Find what changed on ${f.path} for “${f.journeyTitle}” and restore it.`;
  }
}

/** How Avara proves it: the same journey, replayed, and one other journey that worked before. */
export const proofFor = (f: Failure, adjacent: string | null) =>
  `Press Verify repair. Avara replays “${f.journeyTitle}” and expects: ${f.expected.replace(/\.$/, '')}.${adjacent ? ` It also re-checks “${adjacent}”, which worked before, so a fix that breaks it is caught.` : ' No other journey worked in this check, so nothing else could be re-checked.'}`;

const q = (s: string) => s.replace(/"/g, '&quot;');
/** The markup that satisfies the failure, where it can be written without guessing. */
function markup(f: Failure): { html: string; before?: string } | null {
  const l = f.label ?? 'Link text';
  if (f.kind === 'missing_link' || f.kind === 'missing_element' || f.kind === 'wrong_page') { const to = f.kind === 'wrong_page' ? f.expectedUrl : f.href; return to ? { html: `<a href="${q(to)}">${l}</a>` } : null; }   // no address known: say what to change, never guess one
  if (f.kind === 'missing_text') return { html: `<h1>${f.expectedText}</h1>` };
  if (f.kind === 'missing_title') return { html: `<title>${f.expectedTitle}</title>` };
  return null;
}
const jsx = (h: string) => h.replace(/<a href="([^"]*)">/, (_m, u: string) => `<Link href="${u}">`).replace('</a>', '</Link>');

/** What every fix, in every tool, must carry: the evidence from the failed run, the outcome the journey is meant to deliver, and what the fix may not do. */
export const CONSTRAINTS = ['Change only what this journey needs: do not remove, rename or hide any other link, button or page.', 'Do not change or weaken the success condition: make the site satisfy it.', 'Do not add a redirect, script or hidden text only to satisfy the check: a visitor must really get this outcome.'];
export const evidenceOf = (f: Failure) => `${f.why}${f.observed ? ` Observed: ${f.observed.replace(/\s+/g, ' ').slice(0, 160)}` : ''}`;
export type RepairFix = ToolFix & { facts: { evidence: string; expected: string; constraints: string[] } };

/** The fix for this failure, in one tool. The shape is the same one a page finding's fix has, so the report and the journey card share one look. */
function build(f: Failure, toolId: string, adjacent: string | null): ToolFix | null {
  const tool = toolById(toolId); if (!tool) return null;
  const change = changeFor(f); const proof = proofFor(f, adjacent); const m = markup(f);
  const problem = `On ${f.startUrl}, the journey “${f.journeyTitle}” fails. ${f.why}`;
  if (tool.group === 'ai') {
    const text = [`${problem}`, `Journey: ${f.trail.join(' → ') || f.journeyTitle}.`, `Evidence: ${evidenceOf(f)}`, `Expected: ${f.expected.replace(/\.$/, '')}.`, `Change: ${change} Change nothing else, and do not remove or rename any other link, button or page.`, `Constraints: ${CONSTRAINTS.join(' ')}`, m ? `Markup it needs: ${m.html}` : '', `Check: ${proof}`].filter(Boolean).join('\n');
    return { tool, intro: `Paste this into ${tool.name}`, hint: tool.prefix!.replace(/:$/, '.'), copyLabel: 'prompt', copyText: text, text, change };
  }
  if (tool.group === 'route') return { tool, intro: 'Vercel hosts the site. Where do you edit it?', copyLabel: '', copyText: '', route: { question: 'Where do you edit this site?', options: [{ label: 'In v0', to: 'v0' }, { label: 'In the project’s source', to: 'nextjs' }] } };
  if (tool.group === 'editor') {
    const where = { shopify: ['In Shopify admin, go to Online Store, then Themes, and click Customize on your live theme.', `Open the page ${f.path}.`], webflow: ['In the Webflow Designer, open the Pages panel and select the page ' + f.path + '.'], framer: ['In Framer, open the page ' + f.path + ' from the Pages list.'] }[tool.id] ?? [`Open ${f.path} in ${tool.name}.`];
    const body = f.kind === 'missing_text' ? [`Select the heading or text block that used to say “${f.expectedText}” and type that text back.`]
      : f.kind === 'missing_title' ? [`Open the page’s SEO or title setting and make the title contain “${f.expectedTitle}”.`]
      : f.kind === 'page_error' ? [`Make sure the page is published and that its address is exactly ${f.path}.`, 'If it is behind a password or a draft setting, turn that off.']
      : f.kind === 'too_slow' ? ['Remove heavy embeds, videos or scripts from this page, or move them lower down.']
      : [`Select ${f.label ? `the “${f.label}” link or button` : 'the link or button this journey clicks'}; if it is missing, add it back, and make sure it is visible at desktop width.`, `In its link settings, point it to ${f.kind === 'wrong_page' ? f.expectedUrl : f.href ?? 'the right page'}.`];
    const steps = [...where, ...body, `Click Preview, repeat the journey yourself: ${f.trail.join(', then ') || f.journeyTitle}. Then publish.`, proof];
    return { tool, intro: `Follow these steps in ${tool.name}`, copyLabel: 'steps', copyText: steps.map((s, i) => `${i + 1}. ${s}`).join('\n'), steps, change };
  }
  // Code: the framework's own syntax and where it goes.
  const file = { nextjs: 'the component (.tsx) that renders this page or its navigation, for example app/layout.tsx or app/page.tsx', react: 'the component (.tsx or .jsx) that renders this page or its navigation', astro: 'the .astro layout or page that renders it', vue: 'the component’s <template> that renders it', svelte: 'the .svelte component that renders it' }[tool.id] ?? 'the file that renders it';
  const code = m ? (tool.id === 'nextjs' ? jsx(m.html) : tool.id === 'react' ? m.html.replace(/class=/g, 'className=') : tool.id === 'vue' && /<a /.test(m.html) ? m.html.replace(/^<a href="([^"]*)">(.*)<\/a>$/, '<RouterLink to="$1">$2</RouterLink>') : m.html) : null;
  const imp = tool.id === 'nextjs' && code?.includes('<Link') ? `import Link from 'next/link';\n\n` : '';
  return { tool, intro: 'Change this in your code', copyLabel: code ? 'patch' : 'change', copyText: code ? imp + code : change, change, where: `Find ${f.label ? `“${f.label}”` : 'the element'} in ${file}. ${proof}`, ...(code ? { code: { label: tool.name === 'Vue' && /RouterLink/.test(code) ? 'Vue (with Vue Router)' : `${tool.name} markup`, text: imp + code } } : {}), example: !!code };
}

/** The one other journey to re-check after a repair: one that finished and worked in the same check, the nearest after the broken one in the check's own order (then the nearest before). */
export function pickAdjacent<T extends { key: string; position: number; status: string; verdict: string | null }>(kids: T[], targetKey: string): T | null {
  const me = kids.find((k) => k.key === targetKey); if (!me) return null;
  const ok = kids.filter((k) => k.key !== targetKey && k.status === 'done' && k.verdict === 'works'); if (!ok.length) return null;
  const after = ok.filter((k) => k.position > me.position).sort((a, b) => a.position - b.position); const before = ok.filter((k) => k.position < me.position).sort((a, b) => b.position - a.position);
  return after[0] ?? before[0] ?? null;
}

/** The result of a repair, from the two comparisons. `target` and `adjacent` are runComparison results (see packages/flow-engine/insights.ts). */
export type RepairOutcome = 'fixed_clean' | 'fixed_but_regressed' | 'not_fixed' | 'not_fixed_and_regressed' | 'could_not_verify' | 'unreliable';
export function repairOutcome(target: string, adjacent: string | null): RepairOutcome {
  if (target === 'could_not_verify' || target === 'could_not_verify_after_failure') return 'could_not_verify';
  if (target === 'unreliable') return 'unreliable';
  const broke = adjacent === 'regressed';
  if (target === 'fixed') return broke ? 'fixed_but_regressed' : 'fixed_clean';
  return broke ? 'not_fixed_and_regressed' : 'not_fixed';
}
export const OUTCOME_TEXT: Record<RepairOutcome, string> = {
  fixed_clean: 'Fixed. The journey works again and the neighbouring journey still works.',
  fixed_but_regressed: 'The journey works again, but another journey that worked before is now failing. Fix that before you publish.',
  not_fixed: 'Not fixed yet. The journey still fails.',
  not_fixed_and_regressed: 'Not fixed, and another journey that worked before is now failing as well.',
  could_not_verify: 'Avara could not finish checking this. The journey browser was busy, a safety rule stopped it, or the page tried to send data, which Avara refuses. Your fix has not been judged either way.',
  unreliable: 'This journey gives different answers on repeat runs, so the result cannot be trusted yet. Run it again.',
};

/** The fix in the person's tool, with the evidence, the intended outcome and the constraints preserved in every form: in the prompt text for AI builders, in the copied steps and a closing step for editors, and beside the snippet for code. */
export function repairFor(f: Failure, toolId: string, adjacent: string | null = null): RepairFix | null {
  const fx = build(f, toolId, adjacent); if (!fx) return null;
  const facts = { evidence: evidenceOf(f), expected: f.expected.replace(/\.$/, '') + '.', constraints: CONSTRAINTS };
  if (fx.steps) { const steps = [...fx.steps.slice(0, -1), `Constraints: ${CONSTRAINTS.join(' ')}`, fx.steps.at(-1)!]; const head = `Evidence: ${facts.evidence}\nExpected: ${facts.expected}\n`; return { ...fx, steps, copyText: head + steps.map((x, i) => `${i + 1}. ${x}`).join('\n'), facts }; }
  if (fx.code || fx.where) return { ...fx, where: fx.where ? `${fx.where} ${CONSTRAINTS[0]} ${CONSTRAINTS[1]}` : fx.where, facts };
  return { ...fx, facts };
}
