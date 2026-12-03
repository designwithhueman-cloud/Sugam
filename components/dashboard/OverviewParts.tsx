// The project Overview's two fixed blocks: the page score with one line of what changed, and the nine categories (plus security) as one compact grid.
// Server-rendered. A category opens the report filtered to it; every finding and fix lives there, not here.
import Link from 'next/link';
import { Accessibility, ChevronRight, Filter, Gauge, Layers, Lock, MousePointer2, Package, Paintbrush, ShieldCheck, Smartphone, Zap } from 'lucide-react';
import { cn } from '@/lib/utils.ts';
import type { PageSummary } from '@/lib/page-summary.ts';
import type { Changes } from '@/lib/project-results.ts';

const ICON: Record<string, typeof Gauge> = { 'Product clarity': Package, 'UX and workflow': MousePointer2, Mobile: Smartphone, Accessibility, Trust: ShieldCheck, Design: Paintbrush, Conversion: Filter, Performance: Zap, Differentiation: Layers };
const tone = (n: number) => (n >= 75 ? { chip: 'bg-[#e8f7c9] text-[#33510a]', bar: '#69a80f' } : n >= 50 ? { chip: 'bg-[#ffecc7] text-[#6b3b00]', bar: '#e08a00' } : { chip: 'bg-[#fde0e0] text-[#8a1c14]', bar: '#e5484d' });

export function ScoreCard({ score, reason, delta, scopeChanged, contributing, changes, base, readiness, when }: { score: number | null; reason: string | null; delta: number | null; scopeChanged: boolean; contributing: number | null; changes: Changes | null; base: string; readiness: { headline: string } | null; when: React.ReactNode }) {
  const link = 'font-semibold text-ink underline underline-offset-4';
  return (
    <section aria-label="Page score" className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-stone-line bg-white p-4 sm:px-5" data-testid="score-card">
      <div className="flex items-center gap-4">
        <h2 className="text-lg font-semibold text-ink">Page score</h2>
        {score != null ? (<p className="flex items-center gap-1.5">
          <span className="grid size-16 place-items-center rounded-full" style={{ background: `conic-gradient(${tone(score).bar} ${score}%, #e7e4dc 0)` }}><span className="grid size-[3.25rem] place-items-center rounded-full bg-white text-2xl font-semibold tabular-nums text-ink">{score}</span></span>
          <span className="text-xl font-semibold text-ink">/100</span></p>) : <p className="text-lg font-semibold text-ink">Not scored</p>}
      </div>
      <div className="min-w-0 flex-1 basis-64 text-sm text-pine-700">
        <p>{score == null ? reason : <>{contributing ? `Average of ${contributing} scored categories` : 'Latest scan'}{delta != null ? delta === 0 ? ' · no change since the last scan' : ` · ${delta > 0 ? '+' : ''}${delta} since the last scan` : scopeChanged ? ' · not compared: the earlier scan covered different checks' : ''}</>} · {when}</p>
        {changes && (<p data-testid="changes" data-state={changes.state}>
          {changes.state === 'baseline' ? <span data-testid="baseline">First scan of this page: changes show after the next one.</span>
            : <><span data-testid="changes-new-n">{changes.new.length}</span> new · {changes.still.length} still there · <span data-testid="changes-fixed-n">{changes.fixed.length}</span> fixed{!changes.comparable && <span data-testid="changes-incomparable"> · some could not be compared</span>}. <Link href={`${base}/history`} className={link}>What changed</Link></>}
        </p>)}
        {readiness && <p data-testid="readiness-line">Ready to launch? <Link href={`${base}/ready`} className={link}>{readiness.headline}</Link></p>}
      </div>
    </section>
  );
}

const row = 'group flex min-h-16 items-center gap-3 rounded-xl border border-stone-line bg-white px-3 py-2 hover:border-pine-500';

export function Categories({ summary, scanId, base, security }: { summary: PageSummary; scanId: string; base: string; security: { state: string; action: string; tone: string; clear?: boolean } | null }) {
  const cats = [...summary.categories].sort((a, b) => Number(a.score == null) - Number(b.score == null) || (a.score ?? 0) - (b.score ?? 0) || b.fixes - a.fixes);
  // Only what needs a decision shows. A category with nothing to fix is one line away, and "not scored" is never counted as clean.
  const needs = cats.filter((c) => c.fixes > 0 || (c.score != null && c.score < 100)); const rest = cats.filter((c) => !needs.includes(c));
  const full = rest.filter((c) => c.score === 100).length; const unscored = rest.length - full;
  const tile = (c: (typeof cats)[number]) => { const Icon = ICON[c.boardLabel] ?? Gauge; const t = c.score != null ? tone(c.score) : null; return (
    <li key={c.code} data-testid="category" data-score={c.score ?? ''}>
      <Link href={`/scans/${scanId}?category=${encodeURIComponent(c.boardLabel)}`} className={row}>
        <Icon aria-hidden className="size-5 shrink-0 text-pine-600" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-x-3 gap-y-1 max-sm:flex-col max-sm:items-start">
            <span className="font-semibold text-ink">{c.boardLabel}</span>
            <span className="flex items-center gap-3">
              <span className={cn('rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums', t?.chip ?? 'bg-[#f1f0ec] text-ink')}>{c.score != null ? `${c.score}/100` : 'Not scored'}</span>
              <span className="w-14 text-sm text-pine-700">{c.fixes} fix{c.fixes === 1 ? '' : 'es'}</span>
            </span>
          </span>
          <span aria-hidden className="mt-1.5 block h-1.5 rounded-full bg-[#e7e4dc]">{t && <span className="block h-1.5 rounded-full" style={{ width: `${c.score}%`, background: t.bar }} />}</span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-pine-600" />
      </Link></li>); };
  const securityTile = security && (
    <li data-testid="category-security">
      <Link href={`${base}/page-security#security`} className={row}>
        <Lock aria-hidden className="size-5 shrink-0 text-pine-600" />
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2"><span className="font-semibold text-ink">Security checks</span><span className="flex items-center gap-3"><span className={cn('rounded-full px-2.5 py-0.5 text-sm font-semibold', security.tone)}>{security.state}</span><span className="text-sm text-pine-700">{security.action}</span></span></span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-pine-600" />
      </Link></li>);
  const showSecurity = !!security && !security.clear;
  return (
    <section aria-labelledby="cat-h" data-testid="categories" className="mt-4 rounded-2xl border border-stone-line bg-white p-3 sm:p-4">
      <h2 id="cat-h" className="mb-2 px-1 text-xl font-semibold tracking-tight text-ink">{needs.length ? 'Categories to fix' : 'Categories'}</h2>
      {(needs.length > 0 || showSecurity) && <ul className="grid gap-2 md:grid-cols-2">{needs.map(tile)}{showSecurity && securityTile}</ul>}
      {(rest.length > 0 || (security && !showSecurity)) && (
        <details className="group/c mt-1" data-testid="categories-rest">
          <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-2 px-1 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden className="size-4 shrink-0 text-pine-600 transition-transform group-open/c:rotate-90" />{rest.length} with nothing to fix
            <span className="font-normal text-pine-600">{[full && `${full} scored 100`, unscored && `${unscored} not scored`].filter(Boolean).join(' · ')}</span></summary>
          <ul className="grid gap-2 md:grid-cols-2">{rest.map(tile)}{security && !showSecurity && securityTile}</ul>
        </details>)}
    </section>
  );
}
