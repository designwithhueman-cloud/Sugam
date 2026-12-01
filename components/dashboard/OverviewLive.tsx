'use client';
// The part of the project Overview that can change while it is open: the one thing to fix now (what is wrong, why it matters, how many are left, one
// button), and the journeys, showing only those that need attention with the working ones one line away.
// A broken journey outranks a page finding, because visitors cannot finish the task. Details, the fix and Verify repair live on Journeys.
import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, ChevronRight, XCircle } from 'lucide-react';
import { btnPrimary } from '@/components/dashboard/bits.tsx';
import { cn } from '@/lib/utils.ts';
import { stateNow } from '@/lib/journey-state.ts';
import { Coverage, isWorking, journeysOf, pendingLabel, PENDING, useCheck, VERDICT, type CheckView } from '@/components/dashboard/journey-check.ts';

export type Finding = { title: string; where: string; level: string; why: string; href: string };
export type Saved = { id: string; name: string; status: string; newlyBroken: boolean; at: string | null };

export function OverviewLive({ base, initial, saved, finding, fixCount, observations, scanned, head, children }: { base: string; initial: CheckView | null; saved: Saved[]; finding: Finding | null; fixCount: number; observations: number; scanned: boolean; head: React.ReactNode; children: React.ReactNode }) {
  const { check } = useCheck(initial); const list = check ? journeysOf(check) : [];
  // What is true now: a verified fix, or a later run of the saved journey, replaces the scan's verdict.
  const nowOf = (x: (typeof list)[number]) => { const s = x.savedFlow ? saved.find((y) => y.id === x.savedFlow!.id) : null; return stateNow({ verdict: x.verdict, checkedAt: x.finishedAt ?? check?.at, repair: x.repair, run: s ? { status: s.status, at: s.at } : null }); };
  const broken = list.find((x) => x.status === 'done' && nowOf(x).verdict === 'broken');
  const inCheck = new Set(list.map((x) => x.savedFlow?.id).filter(Boolean));
  const savedBroken = saved.find((x) => x.status === 'failed' && !inCheck.has(x.id)) ?? null;
  const problem = broken ? { title: `Visitors can’t finish “${broken.journey.title}”`, sub: broken.failedStep ? `Failed at: ${broken.failedStep}` : null, href: `${base}/flows?journey=${encodeURIComponent(broken.key)}`, cta: 'View failed step' }
    : savedBroken ? { title: `“${savedBroken.name}” is ${savedBroken.newlyBroken ? 'newly broken' : 'failing'}`, sub: null, href: `${base}/flows?flow=${savedBroken.id}`, cta: 'View failed step' }
    : finding ? { title: finding.title, sub: [finding.level, finding.where].filter(Boolean).join(' · '), href: finding.href, cta: 'View fix' } : null;
  const extra = saved.filter((x) => !inCheck.has(x.id));
  // Why it matters to a visitor, and how much is left after this one: from the same results, nothing estimated.
  const why = broken || savedBroken ? 'Anyone trying this stops here. Fix it, then verify it in the same place.' : finding?.why ?? '';
  const brokenCount = list.filter((x) => x.status === 'done' && nowOf(x).verdict === 'broken').length + extra.filter((x) => x.status === 'failed').length;
  const more = Math.max(0, fixCount + brokenCount - 1);
  const sorted = [...list].sort((a, b) => Number(nowOf(b).verdict === 'broken') - Number(nowOf(a).verdict === 'broken'));
  const attention = sorted.filter((x) => !(x.status === 'done' && nowOf(x).verdict === 'works')); const working = sorted.filter((x) => x.status === 'done' && nowOf(x).verdict === 'works');
  const total = list.length || saved.length; const passing = list.length ? working.length : saved.filter((x) => x.status === 'passed').length;
  const journeyRow = (x: (typeof list)[number]) => { const now = nowOf(x); const v = now.verdict ? VERDICT[now.verdict] : null; const done = x.status === 'done'; return (
    <li key={x.key} data-testid="aj-journey" data-key={x.key} data-status={x.status} data-verdict={x.verdict ?? ''}>
      <Link href={`${base}/flows?journey=${encodeURIComponent(x.key)}`} className="group flex min-h-12 items-center gap-3 py-1.5">
        <span className="min-w-0 flex-1 font-medium text-ink [overflow-wrap:anywhere] group-hover:underline" data-testid="aj-goal">{x.journey.title}</span>
        <span data-testid={done ? 'aj-verdict' : undefined} className={cn('shrink-0 rounded-full px-3 py-0.5 text-sm font-semibold', done ? v?.cls : PENDING)}>{done ? (now.fixed ? 'Fixed since the scan' : v?.label ?? now.verdict) : pendingLabel(x.status)}</span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-pine-600" />
      </Link></li>); };
  return (<>
    {head}
    {problem ? (
      <section aria-label="Most important problem" data-testid="top-problem" className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-[#f4c4c0] bg-[#fdebec] p-4 sm:px-5">
        <XCircle aria-hidden className="size-7 shrink-0 text-[#c0261c] max-sm:hidden" />
        <div className="min-w-0 flex-1 basis-60"><h2 className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere] sm:text-xl">{problem.title}</h2>{problem.sub && <p className="text-sm text-[#6e2b27] [overflow-wrap:anywhere]">{problem.sub}</p>}
          {why && <p className="mt-1 max-w-2xl text-[15px] text-ink [overflow-wrap:anywhere]" data-testid="top-why">{why}</p>}
          {more > 0 && <p className="mt-1 text-sm"><Link href={fixCount ? `${base}/page-security` : `${base}/flows`} className="font-semibold text-ink underline underline-offset-4" data-testid="more-to-fix">{more} more to fix after this</Link></p>}</div>
        <div data-testid="lead-next"><Link href={problem.href} className={btnPrimary} data-testid="view-fix">{problem.cta}<ArrowRight aria-hidden className="size-4" /></Link></div>
      </section>
    ) : scanned && !(check && isWorking(check)) ? (
      <section aria-label="Most important problem" data-testid="top-problem" className="mt-4 flex items-center gap-3 rounded-2xl border border-[#bfe6d1] bg-[#eaf7f0] p-4 sm:px-5">
        <CheckCircle2 aria-hidden className="size-6 shrink-0 text-[#174a32]" />
        <p className="font-semibold text-ink" data-testid="lead-next">No confirmed problems in what was checked.{observations ? <> <Link href={`${base}/page-security`} className="underline underline-offset-4">{observations} worth a look</Link></> : null}</p>
      </section>
    ) : null}
    {children}
    <section aria-labelledby="jr-h" data-testid="journeys-summary" className="mt-4 rounded-2xl border border-stone-line bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="jr-h" className="text-xl font-semibold tracking-tight text-ink">Journeys{total > 0 && !(check && isWorking(check)) && <span className="ml-3 text-base font-semibold text-pine-700" data-testid="journeys-line">{passing} of {total} work</span>}</h2>
        <p className="text-sm text-pine-600">Not part of the page score.</p>
      </div>
      {check && (
        <div data-testid="auto-journey" data-status={check.status} data-verdict={check.verdict ?? ''} data-journeys={list.length}>
          <Coverage c={check} />
          {isWorking(check) && <p role="status" data-testid="aj-progress" className="mt-2 text-pine-700">{check.status === 'running' && list.length ? `Checking ${list.length} journey${list.length === 1 ? '' : 's'}…` : 'Finding what visitors do on your site…'}</p>}
          {check.status === 'skipped' && <p data-testid="aj-skipped" data-reason={check.reason ?? ''} className="mt-2 text-pine-700"><span className="font-semibold text-ink">Not checked.</span> {check.message}</p>}
          {attention.length > 0 && <ul className="mt-2 divide-y divide-stone-line border-t border-stone-line">{attention.map(journeyRow)}</ul>}
          {working.length > 0 && <details className="group/w mt-2 border-t border-stone-line"><summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden"><ChevronRight aria-hidden className="size-4 shrink-0 text-pine-600 transition-transform group-open/w:rotate-90" />{working.length === 1 ? '1 journey works' : `${working.length} journeys work`}</summary>
            <ul className="divide-y divide-stone-line border-t border-stone-line">{working.map(journeyRow)}</ul></details>}
        </div>)}
      {!check && saved.length === 0 && <p className="mt-2 text-pine-700">No journeys saved yet. <Link href={`${base}/flows`} className="font-semibold text-ink underline underline-offset-4">Find the journeys on this site</Link>.</p>}
      {(check ? extra : saved).length > 0 && <ul className="mt-2 divide-y divide-stone-line border-t border-stone-line">{(check ? extra : saved).slice(0, 5).map((j) => (
        <li key={j.id} data-testid="journey-row" data-status={j.status}><Link href={`${base}/flows?flow=${j.id}`} className="group flex min-h-12 items-center gap-3 py-1.5"><span className="min-w-0 flex-1 font-medium text-ink [overflow-wrap:anywhere] group-hover:underline">{j.name}</span><span className="text-sm font-semibold text-pine-700">{j.newlyBroken ? 'newly broken' : j.status === 'never' ? 'not run yet' : j.status}</span><ChevronRight aria-hidden className="size-4 shrink-0 text-pine-600" /></Link></li>))}</ul>}
    </section>
  </>);
}
