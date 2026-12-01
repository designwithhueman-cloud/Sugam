'use client';
// Journeys page: what the latest scan found and replayed on its own, one closed row per journey. Opening a row shows what happened; a broken one
// shows why, the fix for the person's tool and Verify repair. The long lists (what was verified, steps, paths left out) stay one more click away.
import * as React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { StepList, type Step } from '@/components/dashboard/flow-steps.tsx';
import { cn } from '@/lib/utils.ts';
import { stateNow } from '@/lib/journey-state.ts';
import { JourneyRepair, type RepairJourney } from '@/components/dashboard/JourneyRepair.tsx';
import { Coverage, isWorking, journeysOf, pendingLabel, PENDING, VERDICT, type CheckView } from '@/components/dashboard/journey-check.ts';

export type { CheckView, JourneyView } from '@/components/dashboard/journey-check.ts';
const PLACE = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0] ?? '');
const sub = 'inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink underline underline-offset-4';

/** A saved journey is one row, not two: `renderSaved` puts its schedule, runs and history inside it. `repairInSaved`: those whose newer saved run holds the fix. */
export function AutoJourney({ check: c, refresh, openKey, renderSaved, savedRun, repairInSaved, onWatched }: { check: CheckView; refresh: () => Promise<void> | void; openKey?: string | null; renderSaved?: (flowId: string) => React.ReactNode; savedRun?: (flowId: string) => { status: string; at: string } | null; repairInSaved?: Set<string>; onWatched?: () => void }) {
  const [busy, setBusy] = React.useState<string | null>(null); const [err, setErr] = React.useState('');
  const list = journeysOf(c); const cov = c.coverage; const working = isWorking(c);
  async function watch(journeyId: string) {
    setBusy(journeyId); setErr('');
    try { const r = await fetch(`/api/scans/${c.scanId}/journey-check/watch`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ journeyId }) }); const j = await r.json(); if (!r.ok) throw new Error(j.message || 'Could not save the journey.'); await refresh(); onWatched?.(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  }
  const skipped = cov ? [...(cov.skippedPaths ?? []).filter((p) => p.reason !== 'over_limit' || !(cov.notRun ?? []).some((n) => n.title === p.title)), ...(cov.notRun ?? [])] : [];
  return (
    <section aria-labelledby="aj-h" data-testid="auto-journey" data-status={c.status} data-verdict={c.verdict ?? ''} data-journeys={list.length} className="mb-6 rounded-2xl border border-stone-line bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="aj-h" className="text-xl font-semibold tracking-tight text-ink">Latest scan</h2><Coverage c={c} /></div>
      {working && <p role="status" data-testid="aj-progress" className="mt-2 text-pine-700">{c.status === 'running' && list.length ? `Checking ${list.length} journey${list.length === 1 ? '' : 's'}: ${list.filter((x) => x.status === 'done' || x.status === 'skipped').length} done…` : 'Finding what visitors do on your site…'}{c.busyRetries > 0 && ` The journey browser was busy; trying again (${c.busyRetries}).`}</p>}
      {c.status === 'skipped' && <><p data-testid="aj-skipped" data-reason={c.reason ?? ''} className="mt-2 text-pine-700"><span className="font-semibold text-ink">Not checked.</span> {c.message}</p>
        {c.candidates.length > 0 && <p className="mt-1 text-sm text-pine-600">Found: {c.candidates.map((x) => x.title).join(', ')}.</p>}</>}
      {list.length > 0 && (
        <ul className="mt-3 divide-y divide-stone-line border-y border-stone-line" data-testid="aj-list">
          {[...list].sort((a, b) => Number(b.verdict === 'broken') - Number(a.verdict === 'broken')).map((x) => {
            const now = stateNow({ verdict: x.verdict, checkedAt: x.finishedAt ?? c.at, repair: x.repair, run: x.savedFlow ? savedRun?.(x.savedFlow.id) : null }); const v = now.verdict ? VERDICT[now.verdict] : null; const done = x.status === 'done'; const ext = x.journey.external; const elsewhere = !!x.savedFlow && !!repairInSaved?.has(x.savedFlow.id); const saved = x.savedFlow ? renderSaved?.(x.savedFlow.id) : null;
            return (
              <li key={x.key} data-testid="aj-journey" data-key={x.key} data-status={x.status} data-verdict={x.verdict ?? ''}>
                <details className="group" {...(openKey === x.key ? { open: true } : {})}>
                  <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 [&::-webkit-details-marker]:hidden">
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-pine-600 transition-transform group-open:rotate-90" />
                    <span className="min-w-0 flex-1 font-semibold text-ink [overflow-wrap:anywhere]" data-testid="aj-goal">{x.journey.title}</span>
                    {x.savedFlow && <span className="text-sm text-pine-600 max-sm:hidden">Saved</span>}
                    <span data-testid={done ? 'aj-verdict' : undefined} className={cn('shrink-0 rounded-full px-3 py-0.5 text-sm font-semibold', done ? v?.cls : PENDING)}>{done ? (now.fixed ? 'Fixed since the scan' : v?.label ?? now.verdict) : pendingLabel(x.status)}</span>
                  </summary>
                  <div className="space-y-3 pb-4 sm:pl-7">
                    {!done ? <p className="text-[15px] text-pine-700" data-testid="aj-pending" data-reason={x.reason ?? ''}>{x.status === 'skipped' ? <>Not checked. {x.message}</> : x.status === 'running' ? 'Checking now…' : 'Waiting for its turn.'}</p> : (<>
                      {x.verdict !== 'works' && !(x.verdict === 'broken' && x.failure && x.runId && c.projectId && !elsewhere) && <p className="text-[15px] text-pine-700 [overflow-wrap:anywhere]"><span className="font-semibold text-ink">What happened: </span><span data-testid="aj-observed">{x.observed ?? 'No detail was recorded.'}</span>{x.failedStep && <span className="block text-sm">At: {x.failedStep}</span>}</p>}
                      {x.verdict === 'broken' && x.failure && x.runId && c.projectId && !elsewhere && (<JourneyRepair scanId={c.scanId} projectId={c.projectId} j={x as unknown as RepairJourney} projectTool={c.builders?.project ?? null} onChange={() => void refresh()} />)}
                      <div className="flex flex-wrap items-center gap-3">
                        {x.savedFlow ? <p data-testid="aj-watching" className="text-[15px] text-pine-700">Watching as “{x.savedFlow.name}”{x.approvedVersion != null && <span data-testid="aj-approved"> · Approved version {x.approvedVersion}</span>}</p>
                          : <button type="button" disabled={busy === x.id} onClick={() => watch(x.id)} data-testid="aj-watch" className="inline-flex min-h-11 items-center rounded-full border border-ink px-5 text-[15px] font-semibold text-ink hover:bg-black/5 disabled:opacity-70">{busy === x.id ? 'Saving…' : 'Watch this journey'}</button>}
                      </div>
                      {saved}
                      <details data-testid="aj-detail"><summary className={sub}>What we checked</summary>
                        <div className="mt-2 grid gap-3 text-[15px] text-pine-700 sm:grid-cols-2" data-testid="aj-expected-observed">
                          <div><h3 className="font-semibold text-ink">Expected</h3>{x.expected.length ? x.expected.map((e, i) => <p key={i}>{e}</p>) : <p>The page opens.</p>}</div>
                          <div><h3 className="font-semibold text-ink">Observed</h3><p>{x.verdict === 'works' ? 'As expected.' : x.observed ?? 'No detail was recorded.'}</p></div>
                          <div data-testid="aj-verified"><h3 className="font-semibold text-ink">What was verified</h3><ul className="list-disc pl-5">{x.verified.length ? x.verified.map((t, i) => <li key={i}>{t}</li>) : <li>Nothing could be confirmed.</li>}</ul></div>
                          <div data-testid="aj-untested"><h3 className="font-semibold text-ink">What is not tested</h3><ul className="list-disc pl-5">{x.untested.map((t, i) => <li key={i}>{t}</li>)}</ul></div>
                        </div>
                        {ext && (ext.foundIn.length > 1 || ext.occurrences > 1) && <p data-testid="aj-merged" className="mt-2 text-sm text-pine-600">Linked from the {PLACE(ext.foundIn)}: counted as one journey.</p>}
                        <ol className="mt-2 list-decimal pl-5 text-[15px] text-pine-700">{x.journey.observed.map((o, i) => <li key={i}>{o}</li>)}</ol>
                        {x.steps.length > 0 && <div className="mt-2"><StepList steps={x.steps as Step[]} /></div>}
                      </details>
                    </>)}
                  </div>
                </details>
              </li>);
          })}
        </ul>)}
      {err && <p role="alert" className="mt-2 text-[15px] font-semibold text-[#7a1f0b]">{err}</p>}
      {!working && skipped.length > 0 && (
        <details data-testid="aj-not-checked" className="mt-2"><summary className={sub}>{skipped.length} path{skipped.length === 1 ? '' : 's'} not checked, and why</summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[15px] text-pine-700">{skipped.map((p, i) => <li key={i} data-reason={p.reason ?? ''}><span className="font-semibold text-ink">{p.title}</span>: {p.text}</li>)}</ul>
          {cov && cov.found > cov.eligible && <p className="mt-2 text-sm text-pine-600">{cov.found} paths were found; {cov.found - cov.eligible} {cov.found - cov.eligible === 1 ? 'is' : 'are'} not a task a visitor came to do.</p>}
          {c.skippedLinks?.skipped.length ? <p className="mt-1 text-sm text-pine-600">Links the browser did not follow: {c.skippedLinks.skipped.map((s) => `${s.count} ${s.reason}`).join(', ')}{c.skippedLinks.limits.length ? `. Stopped at: ${c.skippedLinks.limits.join(', ')}` : ''}.</p> : null}
        </details>)}
    </section>
  );
}
