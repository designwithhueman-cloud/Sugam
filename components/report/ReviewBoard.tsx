'use client';
// The report in reading order, each thing said once: the score header, the one fix to make first, then three tabs (Fixes, Categories, Details). One client
// component so that choosing a category, an issue or a pin updates all of them together. Rows arrive already rendered by the server (so plan gating and redaction are untouched); this file
// only filters, numbers and positions them. Scores are the rule engine's own provisional numbers, shown with their coverage; nothing is calculated here.
import * as React from 'react';
import { MapPin, Lock, Sparkles } from 'lucide-react';
import type { Board, Level } from '@/lib/review-view.ts';
import type { ViewportId } from '@/lib/report-types.ts';
import type { PageSummary } from '@/lib/page-summary.ts';
import type { AiReview } from '@/lib/avara/ai-review.ts';
import { reasonLabel, remedyFor } from '@/lib/coverage-copy.ts';

export type BoardItem = {
  id: string; n: number; level: Level; categories: string[]; title: string;
  pin: { viewport: ViewportId; x: number; y: number; w: number; h: number } | null;
  /** Where it is, and the row body (why, where, fix). The lead issue has no body here: it lives above. */
  where: string; node: React.ReactNode;
};
type Shot = { viewport: ViewportId; src: string; w: number; h: number; vw: number };

export { LEVELS } from '@/lib/levels.ts';
import { LEVELS } from '@/lib/levels.ts';
const band = (n: number) => (n >= 80 ? { c: '#2f7d1f', t: 'text-[#245f17]' } : n >= 50 ? { c: '#c26a00', t: 'text-[#8a4b00]' } : { c: '#c2200c', t: 'text-[#9a1a09]' });

/** "No issues" only means something next to how many checks ran: a category where most checks did not run says so instead. */
function emptyLine(cat: Board['cats'][number] | undefined, cats: Board['cats'], filtered: boolean): string {
  if (filtered) return 'No issues at this level in what was checked.';
  const scope = cat ? [cat] : cats; const skipped = scope.reduce((n, c) => n + c.notRun.length, 0); const ran = scope.reduce((n, c) => n + c.ran, 0);
  if (!skipped) return `No issues in ${cat ? 'this category' : 'any category'} in what was checked.`;
  return `No issues found in the ${ran} check${ran === 1 ? '' : 's'} that ran. ${skipped} check${skipped === 1 ? '' : 's'} didn’t run, so this is not a clean result; see why under Details.`;
}

/** Each rule of the scan's snapshot that did not run: its id, the skip reason saved with the scan, and what would let it run. */
function WhyNotRun({ cats }: { cats: Board['cats'] }) {
  const rows = cats.flatMap((c) => c.notRun.map((r) => ({ ...r, cat: c.label })));
  if (!rows.length) return null;
  const many = cats.length > 1;
  return (
    <details className="mt-4 rounded-2xl ring-1 ring-black/10" data-testid="why-not-run">
      <summary className="min-h-11 cursor-pointer px-5 py-3 text-lg font-semibold text-ink">Why checks didn’t run ({rows.length})</summary>
      <div className="overflow-x-auto px-5 pb-5" tabIndex={0} role="region" aria-label="Checks that didn’t run, scrolls sideways on small screens">
        <table className="w-full min-w-[40rem] text-left text-base">
          <caption className="sr-only">Checks that didn’t run on this scan, with the saved reason and what would let each one run</caption>
          <thead><tr className="border-b border-black/10 text-sm text-neutral-600"><th scope="col" className="py-2 pr-3">Rule</th>{many && <th scope="col" className="py-2 pr-3">Category</th>}<th scope="col" className="py-2 pr-3">Saved reason</th><th scope="col" className="py-2">What would let it run</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} className="border-b border-black/5 align-top" data-testid="not-run-row" data-rule={r.id} data-reason={r.reason ?? 'unavailable'}>
              <th scope="row" className="py-2 pr-3 font-normal"><span className="font-mono text-sm font-semibold">{r.id}</span><span className="block text-neutral-700">{r.title}</span></th>
              {many && <td className="py-2 pr-3">{r.cat}</td>}
              <td className="py-2 pr-3">{reasonLabel(r.reason)}</td>
              <td className="py-2">{remedyFor(r.reason)}</td>
            </tr>))}</tbody>
        </table>
      </div>
    </details>
  );
}

function Num({ it }: { it: BoardItem }) {
  return <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold text-white" style={{ background: LEVELS[it.level].pin }} aria-label={`Issue ${it.n}`}>{it.n}</span>;
}
function Chip({ it }: { it: BoardItem }) {
  return <span className={`mb-1 inline-block rounded-full px-2.5 py-0.5 text-sm font-semibold ${LEVELS[it.level].chip}`}>{LEVELS[it.level].label}</span>;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** Why a category (or the whole page) has no number, in one short line. */
function unscoredLine(cat: Board['cats'][number] | undefined, ov: Board['overall']): string {
  if (cat) return cat.observationsOnly ? 'Observations only: this category is never scored.' : cat.unscored ? `${cat.unscored}.` : `No score: ${plural(cat.missing, 'required check')} didn’t run.`;
  return ov ? `No overall score: ${ov.total - ov.assessed} of ${ov.total} categories are missing required checks.` : 'No score for this scan.';
}

function Thumb({ it, shot }: { it: BoardItem; shot: Shot }) {
  const pin = it.pin!; const mob = shot.viewport === 'mobile';
  const ww = Math.min(shot.w, Math.max(mob ? 280 : 360, pin.w * 1.8)); const wh = Math.min(shot.h, ww * 0.62);
  const x = Math.min(Math.max(0, pin.x + pin.w / 2 - ww / 2), shot.w - ww); const y = Math.min(Math.max(0, pin.y + pin.h / 2 - wh / 2), shot.h - wh);
  const col = LEVELS[it.level].pin;
  return (
    <div aria-hidden className="relative w-full overflow-hidden rounded-xl border border-black/15 bg-[#f1f0ec] sm:w-44 sm:shrink-0" style={{ aspectRatio: `${ww} / ${wh}` }} data-testid="issue-thumb">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={shot.src} alt="" className="absolute max-w-none select-none" style={{ width: `${(shot.w / ww) * 100}%`, left: `-${(x / ww) * 100}%`, top: `-${(y / wh) * 100}%`, height: 'auto' }} />
      <span className="absolute rounded-[3px] border-2" style={{ left: `${((pin.x - x) / ww) * 100}%`, top: `${((pin.y - y) / wh) * 100}%`, width: `${(pin.w / ww) * 100}%`, height: `${(pin.h / wh) * 100}%`, borderColor: col, background: `${col}22` }} />
    </div>
  );
}

function Preview({ shots, items, activeId, onPick, locked }: { shots: Shot[]; items: BoardItem[]; activeId: string | null; onPick: (id: string) => void; locked: boolean }) {
  const have = shots.filter((s) => items.some((i) => i.pin?.viewport === s.viewport));
  const [vp, setVp] = React.useState<ViewportId>(have[0]?.viewport ?? 'desktop');
  const box = React.useRef<HTMLDivElement>(null); const [w, setW] = React.useState(520);
  React.useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(el); return () => ro.disconnect(); }, [have.length]);
  const active = items.find((i) => i.id === activeId);
  React.useEffect(() => { if (active?.pin && active.pin.viewport !== vp && have.some((s) => s.viewport === active.pin!.viewport)) setVp(active.pin.viewport); }, [activeId]); // eslint-disable-line react-hooks/exhaustive-deps
  const shot = shots.find((s) => s.viewport === vp) ?? have[0];
  const scale = shot ? Math.min(shot.viewport !== 'desktop' ? 1.1 : 1, Math.max(0.15, (w - 24) / shot.w)) : 1;
  React.useEffect(() => {
    if (!active?.pin || !shot || active.pin.viewport !== shot.viewport || !box.current) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.current.scrollTo({ top: Math.max(0, active.pin.y * scale - 120), behavior: reduce ? 'auto' : 'smooth' });
  }, [activeId, vp, scale]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shot) return (
    <div className="rounded-2xl border border-dashed border-black/20 bg-white p-5 text-base text-neutral-800" data-testid="preview-empty">
      <p className="font-semibold text-ink">Page preview</p>
      <p className="mt-1">{locked ? 'The screenshot with every issue pinned on it is part of a paid plan.' : 'None of these issues points at one spot on the page, so there is nothing to pin.'}</p>
    </div>);
  const pins = items.filter((i) => i.pin?.viewport === shot.viewport);
  return (
    <section aria-label="Page preview with issue pins" className="flex min-h-0 flex-col rounded-2xl border border-black/10 bg-white p-3" data-testid="preview">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-3">
        <p className="text-base font-semibold text-ink">Page preview <span className="font-normal text-neutral-700">· {pins.length} pinned</span></p>
        {have.length > 1 && (
          <div role="group" aria-label="Preview size" className="inline-flex rounded-full bg-[#f1f0ec] p-1 text-sm font-semibold">
            {have.map((s) => <button key={s.viewport} type="button" aria-pressed={s.viewport === shot.viewport} onClick={() => setVp(s.viewport)} className={`min-h-9 rounded-full px-4 ${s.viewport === shot.viewport ? 'bg-ink text-white' : 'text-ink'}`}>{s.viewport === 'desktop' ? 'Desktop' : `Phone ${s.vw}px`}</button>)}
          </div>)}
      </div>
      <div ref={box} tabIndex={0} role="region" aria-label={`Screenshot at ${shot.vw}px with numbered pins`} className="relative h-[22rem] overflow-auto sm:h-[26rem] rounded-xl bg-[#ece9e2] p-3 lg:h-[calc(100vh-13rem)]">
        <div className="relative mx-auto bg-white shadow" style={{ width: shot.w * scale, height: shot.h * scale }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shot.src} alt="" width={shot.w * scale} height={shot.h * scale} className="block select-none" draggable={false} />
          {pins.map((i) => {
            const p = i.pin!; const on = i.id === activeId; const col = LEVELS[i.level].pin;
            return (
              <button key={i.id} type="button" onClick={() => onPick(i.id)} aria-pressed={on} aria-label={`Issue ${i.n}: ${i.title}`}
                className={`absolute rounded-[3px] border-2 ${i.level === 'review' ? 'border-dashed' : ''} ${on ? 'z-20' : 'z-10'}`}
                style={{ left: p.x * scale, top: p.y * scale, width: Math.max(12, p.w * scale), height: Math.max(12, p.h * scale), borderColor: col, background: on ? `${col}33` : `${col}14`, boxShadow: on ? `0 0 0 4px ${col}40` : undefined }}>
                <span aria-hidden className={`absolute -left-3 -top-3 grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs font-bold text-white ring-2 ring-white ${on ? 'scale-125' : ''}`} style={{ background: col }}>{i.n}</span>
              </button>);
          })}
        </div>
      </div>
      <p className="px-1 pt-2 text-sm text-neutral-700">Numbers match the list. Select a pin to jump to its issue{items.some((i) => !i.pin) ? '; issues without a pin affect the whole page or have no single spot' : ''}.</p>
    </section>
  );
}

const STATUS: Record<string, string> = { insufficient: 'Couldn’t score', observation: 'Observation only', not_applicable: 'Outside your plan', unknown: 'Not reviewed' };
/** Free: the findings after the first fix, as locked rows. The server sent only each row's severity and category; there is no text to reveal. */
function LockedFindings({ summary }: { summary: PageSummary }) {
  const label = new Map(summary.categories.map((c) => [c.code, c.label]));
  const rows = summary.locked; if (!rows.length) return null;
  const groups = [...new Set(rows.map((r) => r.category))].map((c) => ({ c, items: rows.filter((r) => r.category === c) })).sort((a, b) => b.items.length - a.items.length);
  return (
    <section aria-labelledby="locked-h" data-testid="locked-findings">
      <h2 id="locked-h" className="flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight text-ink"><Lock aria-hidden className="size-6 text-[#432099]" />{rows.length} more finding{rows.length === 1 ? '' : 's'}, locked</h2>
      <p className="mt-1 max-w-3xl text-base text-neutral-700">Each one has its exact element, evidence and a complete fix in Creator and Agency. Your first fix above is free.</p>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        {groups.map((g) => (
          <div key={g.c || 'other'} className="rounded-[1.5rem] bg-white p-5 ring-1 ring-black/10">
            <p className="text-lg font-semibold text-ink">{label.get(g.c) ?? 'Other'} <span className="font-normal text-neutral-600">· {g.items.length}</span></p>
            <ul className="mt-3 space-y-2" aria-label={`Locked findings in ${label.get(g.c) ?? 'other categories'}`}>
              {g.items.map((r, i) => (
                <li key={i} className="flex items-center gap-3 rounded-xl bg-[#f6f5f1] px-3 py-2.5" data-testid="locked-row">
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm font-semibold ${LEVELS[r.level].chip}`}>{LEVELS[r.level].label}</span>
                  <span aria-hidden className="h-3 flex-1 rounded-full bg-neutral-300/80 blur-[3px]" style={{ maxWidth: `${55 + ((i * 37) % 40)}%` }} />
                  <Lock aria-hidden className="size-4 shrink-0 text-neutral-500" /><span className="sr-only">Locked finding</span>
                </li>))}
            </ul>
          </div>))}
      </div>
    </section>
  );
}

/** All nine categories by confirmed issues, highest first: score or scoring status, issues, and how many admitted rules were scored here. */
function CategorySummary({ summary, onPick, locked, aiReview, listed }: { summary: PageSummary; onPick: (boardLabel: string) => void; locked: boolean; aiReview?: AiReview | null; listed: (boardLabel: string) => boolean }) {
  const aiOf = new Map((aiReview?.categories ?? []).map((c) => [c.category, c]));
  return (
    <section aria-labelledby="catsum-h" data-testid="category-summary">
      <h2 id="catsum-h" className="text-2xl font-semibold tracking-tight text-ink">Categories by confirmed issues</h2>
      <p className="mt-1 text-base text-neutral-700">Highest first. Each category is scored from its built-in checks. Where the evidence is not enough, it says “Couldn’t score” and why.{aiReview ? ' The AI review rates each category separately and never changes the score.' : locked ? ' Creator and Agency add an AI-assisted review of every category.' : ''}</p>
      <div aria-hidden className="mt-5 hidden grid-cols-[2rem_minmax(0,1fr)_8rem_7rem_7rem] gap-x-3 px-5 pb-2 text-sm font-semibold uppercase tracking-[0.1em] text-neutral-600 sm:grid"><span /><span>Category</span><span className="text-right">Score</span><span className="text-right">Issues</span><span className="text-right">Scored rules</span></div>
      <ol className="mt-2 divide-y divide-black/10 overflow-hidden rounded-[1.5rem] bg-white ring-1 ring-black/10 sm:mt-0">
        {summary.categories.map((c, i) => (
          <li key={c.code} className={`grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 gap-y-2 p-4 sm:grid-cols-[2rem_minmax(0,1fr)_8rem_7rem_7rem] sm:items-center sm:p-5 ${c.firstFix ? 'bg-[#f3fbd9]' : ''}`} data-testid="catsum-row" data-code={c.code}>
            <span aria-hidden className="pt-0.5 text-lg font-semibold text-neutral-500">{i + 1}</span>
            <div className="min-w-0">
              <p className="text-lg font-semibold text-ink">{c.label}</p>
              {c.status !== 'scored' && <p className="text-sm text-neutral-700 [overflow-wrap:anywhere]" data-testid="catsum-reason">{c.note}</p>}
              {aiOf.get(c.label) && (() => { const a = aiOf.get(c.label)!; return <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-[#432099]" data-testid="catsum-ai"><Sparkles aria-hidden className="size-3.5" /><span className="font-semibold">AI review: {a.rating != null ? `${a.rating}/100` : 'not enough evidence'}</span><span className="text-neutral-700">{a.decided} criteria judged{a.insufficient ? `, ${a.insufficient} without enough evidence` : ''}. Separate from the score.</span></p>; })()}
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-base">
                {locked && (['critical', 'high', 'medium', 'review'] as Level[]).filter((k) => c.severity[k] > 0).map((k) => <span key={k} className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${LEVELS[k].chip}`}>{c.severity[k]} {LEVELS[k].label}</span>)}
                {!locked && listed(c.boardLabel) && <button type="button" onClick={() => onPick(c.boardLabel)} className="font-semibold text-[#5b2fd0] underline underline-offset-4 hover:text-[#432099]">Show {c.label} issues</button>}
                {c.firstFix && <a href="#first-h" className="font-semibold text-[#3b5b00] underline underline-offset-4" data-testid="catsum-first">Fix this first is in this category ↑</a>}
              </div>
            </div>
            <dl className="col-span-2 grid grid-cols-3 gap-2 sm:contents">
              <div className="sm:text-right"><dt className="text-sm text-neutral-600 sm:sr-only">Score</dt><dd className="text-lg font-semibold text-ink" data-testid="catsum-score">{c.score != null ? <>{c.score}<span className="text-neutral-500">/100</span></> : <span className="text-base text-neutral-700">{STATUS[c.status]}</span>}</dd></div>
              <div className="sm:text-right"><dt className="text-sm text-neutral-600 sm:sr-only">Confirmed issues</dt><dd className="text-lg font-semibold text-ink" data-testid="catsum-issues">{c.issues}<span className="hidden text-sm font-normal text-neutral-600 sm:inline"> issue{c.issues === 1 ? '' : 's'}</span></dd></div>
              <div className="sm:text-right"><dt className="text-sm text-neutral-600 sm:sr-only">Scored rules</dt><dd className="text-lg font-semibold text-ink" data-testid="catsum-rules">{c.status === 'scored' ? <>{c.scoredRules}<span className="hidden text-sm font-normal text-neutral-600 sm:inline"> scored rule{c.scoredRules === 1 ? '' : 's'}</span></> : <span className="text-base font-normal text-neutral-600">–</span>}</dd></div>
            </dl>
          </li>))}
      </ol>
    </section>
  );
}

type TabId = 'fixes' | 'categories' | 'details';
const TABS: [TabId, string][] = [['fixes', 'Fixes'], ['categories', 'Categories'], ['details', 'Details']];
const SHOWN = 2;   // fixes listed before "N more": the top one is already above

export function ReviewBoard({ board, meta, notices, primary, lead, items, shots, locked, summary, aiReview, domain, more, checked, extra, initialTab }: { board: Board; meta: React.ReactNode; notices: React.ReactNode; primary: React.ReactNode; lead: BoardItem | null; items: BoardItem[]; shots: Shot[]; locked: boolean; domain: string; summary?: PageSummary | null; aiReview?: AiReview | null; more?: React.ReactNode; checked?: React.ReactNode; extra?: React.ReactNode; initialTab?: TabId }) {
  const [tab, setTab] = React.useState<TabId>(initialTab ?? 'fixes');
  const [cat, setCat] = React.useState<string | null>(null); const [lvl, setLvl] = React.useState<Level | null>(null); const [activeId, setActive] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState<Set<string>>(new Set()); const [moreOpen, setMoreOpen] = React.useState(false); const [previewOpen, setPreviewOpen] = React.useState(false);
  const shown = items.filter((i) => (!cat || i.categories.includes(cat)) && (!lvl || i.level === lvl));
  const filtered = !!cat || !!lvl;
  // The first fix is already above; it only appears again, as one line, when a filter asks what belongs to a category or a severity.
  const leadRow = filtered && !!lead && (!cat || lead.categories.includes(cat)) && (!lvl || lead.level === lvl);
  const total = shown.length + (leadRow ? 1 : 0);
  const first = filtered ? shown : shown.slice(0, SHOWN); const rest = filtered ? [] : shown.slice(SHOWN);
  const toTabs = () => requestAnimationFrame(() => document.getElementById('report-tabs')?.scrollIntoView({ block: 'start' }));
  const pickCat = (label: string) => { setCat(label); setLvl(null); setTab('fixes'); toTabs(); };
  // A category on the project Overview links here with ?category=<its name>: open on that category's fixes.
  React.useEffect(() => { const want = new URLSearchParams(window.location.search).get('category'); if (want && board.cats.some((c) => c.label === want)) pickCat(want); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const showPreview = !locked && shots.length > 0;
  const ov = board.overall; const t = summary ? summary.severity : board.totals;   // the summary counts every item, also on Free where the items are withheld
  const curCat = board.cats.find((c) => c.label === cat);
  const verdict = t.critical ? `${t.critical} critical issue${t.critical === 1 ? '' : 's'} to fix before launch` : t.high ? `${t.high} issue${t.high === 1 ? '' : 's'} to fix before launch` : 'No blocking issues in what was checked';
  const smooth = (): ScrollBehavior => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
  const pick = (id: string) => { setActive(id); setOpen((o) => new Set(o).add(id)); if (rest.some((i) => i.id === id)) setMoreOpen(true); requestAnimationFrame(() => document.getElementById(`issue-${id}`)?.scrollIntoView({ block: 'center', behavior: smooth() })); };
  const showOn = (id: string) => { setActive(id); setPreviewOpen(true); requestAnimationFrame(() => document.getElementById('page-preview')?.scrollIntoView({ block: 'start', behavior: smooth() })); };
  const withPin = [...(lead?.pin ? [lead] : []), ...shown.filter((i) => i.pin)];
  const onTabKey = (e: React.KeyboardEvent) => { const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!k) return; e.preventDefault(); const order = TABS.map(([id]) => id); const nx = order[(order.indexOf(tab) + k + order.length) % order.length]; setTab(nx); document.getElementById(`tab-${nx}`)?.focus(); };
  const score = summary ? summary.score : ov?.score ?? null;
  const basis = summary ? (summary.score != null ? summary.outsidePlan?.length ? `${summary.contributing} of ${summary.scorable} categories scored: UX, design, accessibility and the mobile checks that measure them. The page score is their simple average, from built-in checks only (never AI). ${summary.outsidePlan.join(', ')} ${summary.outsidePlan.length === 1 ? 'is' : 'are'} outside the Free plan and not in this score, so a paid scan of the same page averages more categories and can score differently. Each category’s own score is the same on every plan.` : `${summary.contributing} of ${summary.scorable} categories scored` : summary.reason) : !ov ? 'No score could be calculated for this scan.' : ov.score != null ? `Every required check ran. ${ov.coveragePct}% of all checks reached a decision.` : `No score yet: ${ov.assessed} of ${ov.total} categories had every required check run. ${ov.why.join(' ')}`;
  const fixes = summary ? summary.fixes : board.totals.critical + board.totals.high + board.totals.medium; const observations = summary ? summary.observations : board.totals.review;
  const row = (i: BoardItem) => { const isOpen = open.has(i.id); const sh = i.pin ? shots.find((x) => x.viewport === i.pin!.viewport) : undefined; return (
    <li key={i.id} id={`issue-${i.id}`} className={`scroll-mt-24 ${i.id === activeId ? 'bg-[#f6f2ff]' : ''}`}>
      <button type="button" aria-expanded={isOpen} aria-controls={`body-${i.id}`} onClick={() => toggle(i.id)} className="flex w-full items-start gap-3 py-4 text-left hover:bg-black/[.02]">
        <Num it={i} />
        <span className="min-w-0 flex-1"><Chip it={i} /><span className="block text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{i.title}</span><span className="mt-0.5 block text-base text-neutral-700 [overflow-wrap:anywhere]">{i.where}</span></span>
        <span aria-hidden className={`mt-1 text-2xl leading-none text-neutral-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}>⌄</span>
      </button>
      <div id={`body-${i.id}`} hidden={!isOpen} className="pb-5 pl-10">
        {(sh || i.pin) && <div className="mb-4 flex flex-wrap items-center gap-3">{sh && <Thumb it={i} shot={sh} />}{i.pin && showPreview && <button type="button" onClick={() => showOn(i.id)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-black/25 px-4 text-base font-semibold text-ink hover:bg-black/5"><MapPin aria-hidden className="size-4" />Show on page</button>}</div>}
        {i.node}
      </div>
    </li>); };
  const list = 'divide-y divide-black/10 border-y border-black/10';
  return (
    <>
      <section aria-labelledby="score-h" className="mt-2 rounded-[1.75rem] bg-white p-5 ring-1 ring-black/10 sm:px-8 sm:py-6" data-testid="scorecard">
        {meta}
        <h1 id="score-h" className="mt-3 text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-4xl">{summary ? <>Page score: <span className={score == null ? 'text-neutral-600' : band(score).t} data-testid="overall-score">{score ?? 'couldn’t score'}</span>{score != null && <span className="text-neutral-500">/100</span>}</> : score == null ? `Review of ${domain}` : <>Launch readiness: <span className={band(score).t} data-testid="overall-score">{score}</span></>}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-lg font-semibold text-ink"><span data-testid="verdict">{verdict}</span>{!summary && ov?.score != null && ov.status !== 'final' && <span className="rounded-full bg-[#efe9ff] px-3 py-0.5 text-sm text-[#432099]">Provisional</span>}</p>
        <p className="mt-2 flex flex-wrap gap-x-3 text-base text-neutral-800" data-testid="page-totals">
          {summary && <><span><b data-testid="total-issues">{summary.issues}</b> confirmed issue{summary.issues === 1 ? '' : 's'}</span><span aria-hidden>·</span></>}
          <span><b data-testid="total-fixes">{fixes}</b> recommended fix{fixes === 1 ? '' : 'es'}</span><span aria-hidden>·</span><span><b>{observations}</b> observation{observations === 1 ? '' : 's'}</span>
        </p>
        <p className="mt-1 max-w-3xl text-sm text-neutral-700" data-testid="score-status">{basis}</p>
        <details data-testid="score-details">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink underline underline-offset-4">How the score is worked out</summary>
          <div className="max-w-3xl space-y-1 text-sm text-neutral-800">
            {summary?.score != null && <p>The page score is the simple average of the scored categories, from built-in checks only (never AI).</p>}
            {ov && <p>{ov.coveragePct}% of all checks reached a decision.</p>}
            {summary && summary.fixes !== summary.issues && <p>Confirmed issues are grouped into fixes: one change can resolve several.</p>}
          </div>
        </details>
      </section>

      {notices}

      <div className="mt-5">{primary}</div>

      <div id="report-tabs" role="tablist" aria-label="Report" className="mt-8 flex scroll-mt-4 gap-1 border-b border-black/10">
        {TABS.map(([id, label]) => <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)} onKeyDown={onTabKey} data-testid={`tab-${id}`}
          className={`-mb-px min-h-12 border-b-4 px-4 text-lg font-semibold ${tab === id ? 'border-[#5b2fd0] text-ink' : 'border-transparent text-neutral-700 hover:text-ink'}`}>{label}</button>)}
      </div>

      <div role="tabpanel" id="panel-fixes" aria-labelledby="tab-fixes" hidden={tab !== 'fixes'} className="pt-6">
        {locked && summary ? (
          <>
            <ul className="mb-5 flex flex-wrap gap-2" aria-label="Issues by severity" data-testid="severity-totals">
              {(['critical', 'high', 'medium', 'review'] as Level[]).filter((k) => t[k] > 0).map((k) => <li key={k} className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${LEVELS[k].chip}`}><b>{t[k]}</b>{LEVELS[k].label}</li>)}
            </ul>
            <LockedFindings summary={summary} />
          </>
        ) : (
          <section aria-label="Other fixes" data-testid="others">
            {cat && (
              <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-[#efe9ff] px-4 py-2" data-testid="cat-summary">
                <h2 className="text-lg font-semibold text-ink">{cat}</h2>
                {curCat?.score != null ? <p className="text-base font-semibold text-ink" data-testid="cat-score">{curCat.score}/100</p> : <p className="text-base text-neutral-800" data-testid="cat-unscored">{unscoredLine(curCat, ov)}</p>}
                <button type="button" onClick={() => setCat(null)} className="ml-auto min-h-11 rounded-full border border-black/25 bg-white px-4 text-base font-semibold text-ink hover:bg-black/5">Show all</button>
              </div>)}
            {(items.length > 0 || filtered) && (
              <ul className="mb-3 flex flex-wrap gap-2" aria-label="Filter by severity">
                {(['critical', 'high', 'medium', 'review'] as Level[]).filter((k) => t[k] > 0).map((k) => (
                  <li key={k}><button type="button" aria-pressed={lvl === k} onClick={() => setLvl(lvl === k ? null : k)} data-testid={`sev-${k}`}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${lvl === k ? 'ring-2 ring-ink ' : ''}${LEVELS[k].chip}`}><b>{t[k]}</b>{LEVELS[k].label}</button></li>))}
              </ul>)}
            {total === 0 && (filtered || !lead) && <p className="rounded-2xl bg-[#f3fbd9] p-5 text-lg text-ink" data-testid="cat-empty">{emptyLine(curCat, board.cats, !!lvl)}</p>}
            {total === 0 && !filtered && lead && <p className="text-base text-neutral-800">The fix above is the only one found.</p>}
            {(first.length > 0 || leadRow) && (
              <ol className={list} data-testid="issue-list">
                {leadRow && <li className="flex items-start gap-3 py-4" data-testid="lead-row">
                  <Num it={lead!} />
                  <a href="#first-h" className="text-base font-semibold text-[#5b2fd0] underline underline-offset-4 hover:text-[#432099]">Your first fix, shown at the top ↑</a>
                </li>}
                {first.map(row)}
              </ol>)}
            {rest.length > 0 && (
              <details data-testid="more-fixes" open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
                <summary className="min-h-11 cursor-pointer py-2 text-lg font-semibold text-ink">{rest.length} more</summary>
                <ol className={list} data-testid="issue-list">{rest.map(row)}</ol>
              </details>)}
            {showPreview && withPin.length > 0 && (
              <details id="page-preview" className="mt-3 scroll-mt-4" open={previewOpen} onToggle={(e) => setPreviewOpen(e.currentTarget.open)}>
                <summary className="min-h-11 cursor-pointer py-2 text-lg font-semibold text-ink">Page preview with pins</summary>
                <div className="max-w-xl"><Preview shots={shots} items={withPin} activeId={activeId} onPick={pick} locked={locked} /></div>
              </details>)}
          </section>)}
        {more}
      </div>

      <div role="tabpanel" id="panel-categories" aria-labelledby="tab-categories" hidden={tab !== 'categories'} className="pt-6">
        {summary ? <CategorySummary summary={summary} locked={locked} aiReview={aiReview} onPick={pickCat} listed={(label) => !!board.cats.find((c) => c.label === label && c.issues + c.review > 0)} />
          : <ul className={list}>{board.cats.map((c) => <li key={c.label} className="flex flex-wrap items-center justify-between gap-2 py-3"><span className="text-lg font-semibold text-ink">{c.label}</span><span className="text-base text-neutral-700">{c.score != null ? `${c.score}/100` : unscoredLine(c, ov)}</span>{c.issues + c.review > 0 && !locked && <button type="button" onClick={() => pickCat(c.label)} className="font-semibold text-[#5b2fd0] underline underline-offset-4">Show {c.label} issues</button>}</li>)}</ul>}
      </div>

      <div role="tabpanel" id="panel-details" aria-labelledby="tab-details" hidden={tab !== 'details'} className="pt-6">
        {extra}
        {checked}
        {!locked && <WhyNotRun cats={board.cats} />}
      </div>
    </>
  );
}
