'use client';
// The automatic journey check of a scan, shown on the project Overview (the verdicts) and on Journeys (the detail). One URL submission finds the site's journeys and
// replays every distinct eligible one within the plan's limit, on its own: nothing to click. It polls while the check is still working and never starts anything; the page
// report does not wait for it. Each journey has its own verdict; what was left out is named with the reason, and coverage says plainly when it is partial.
import * as React from 'react';
import Link from 'next/link';
import { StepList, type Step } from '@/components/dashboard/flow-steps.tsx';
import { cn } from '@/lib/utils.ts';
import { JourneyRepair, type RepairJourney } from '@/components/dashboard/JourneyRepair.tsx';

type Watch = { status: string; nextCheckAt: string | Date | null; lastOutcome: string | null } | null;
export type JourneyView = {
  id: string; key: string; position: number; status: string; reason: string | null; message: string | null; verdict: string | null; verified: string[]; untested: string[];
  journey: { id: string; title: string; purpose: string; observed: string[]; external: { label: string; destination: string; foundIn: string[]; occurrences: number } | null };
  expected: string[]; observed: string | null; failedStep: string | null; steps: unknown[]; savedFlow: { id: string; name: string } | null; approvedVersion: number | null; watch: Watch;
} & Partial<Pick<RepairJourney, 'runId' | 'failure' | 'adjacent' | 'repair' | 'builder'>>;
export type CheckView = {
  id: string; scanId: string; status: string; reason: string | null; message: string | null; busyRetries: number; verdict: string | null; verified: string[]; untested: string[];
  journey: { id: string; title: string; purpose: string; observed: string[]; external: { label: string; destination: string; foundIn: string[]; occurrences: number } | null } | null;
  candidates: { id: string; title: string; purpose: string; external: boolean }[]; skippedLinks: { skipped: { reason: string; count: number }[]; limits: string[] } | null;
  coverage: { found: number; eligible: number; checked: number; cap: number; partial: boolean; skippedPaths: { title: string; reason: string; text: string }[]; notRun?: { title: string; reason: string | null; text: string | null }[] } | null;
  journeys: JourneyView[]; projectId?: string | null; builders?: { project: string | null; findings: Record<string, string> };
  expected: string[]; observed: string | null; failedStep: string | null; steps: unknown[]; savedFlow: { id: string; name: string } | null; watch?: Watch;
};
const VERDICT: Record<string, { label: string; cls: string }> = {
  works: { label: 'Works', cls: 'bg-[#dcf3e7] text-[#174a32]' }, broken: { label: 'Broken', cls: 'bg-[#fde7e1] text-[#7a1f0b]' },
  could_not_verify: { label: 'Could not verify', cls: 'bg-[#ffecc7] text-[#6b3b00]' }, unreliable: { label: 'Unreliable: different answers each time', cls: 'bg-[#ffecc7] text-[#6b3b00]' },
};
const WORKING = ['queued', 'discovering', 'running'];
const PLACE = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0] ?? '');

export function AutoJourney({ scanId, base, initial, detail = false }: { scanId: string; base: string; initial: CheckView | null; detail?: boolean }) {
  const [c, setC] = React.useState<CheckView | null>(initial); const [busy, setBusy] = React.useState<string | null>(null); const [err, setErr] = React.useState('');
  const repairing = !!c?.journeys?.some((x) => x.repair?.status === 'running');
  const refresh = React.useCallback(async () => { const r = await fetch(`/api/scans/${scanId}/journey-check`).then((x) => x.json()).catch(() => null); if (r?.check) setC(r.check); }, [scanId]);
  React.useEffect(() => { if (!repairing) return; const t = setInterval(() => { void refresh(); }, 2000); return () => clearInterval(t); }, [repairing, refresh]);
  React.useEffect(() => {
    if (!c || !WORKING.includes(c.status)) return; let live = true; let t: ReturnType<typeof setTimeout>;
    const poll = async () => { const r = await fetch(`/api/scans/${scanId}/journey-check`).then((x) => x.json()).catch(() => null); if (!live) return; if (r?.check) setC(r.check); if (!r?.check || WORKING.includes(r.check.status)) t = setTimeout(poll, 2500); };
    t = setTimeout(poll, 1500); return () => { live = false; clearTimeout(t); };
  }, [scanId, c?.status]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!c) return null;
  async function watch(journeyId: string) {
    setBusy(journeyId); setErr('');
    try { const r = await fetch(`/api/scans/${scanId}/journey-check/watch`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ journeyId }) }); const j = await r.json(); if (!r.ok) throw new Error(j.message || 'Could not save the journey.');
      const g = await fetch(`/api/scans/${scanId}/journey-check`).then((x) => x.json()); if (g.check) setC(g.check); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  }
  // A check made before several journeys were stored has none of its own: show its single journey the same way.
  const list: JourneyView[] = c.journeys?.length ? c.journeys : c.journey && c.status === 'done' ? [{ id: c.journey.id, key: c.journey.id, position: 0, status: 'done', reason: null, message: null, verdict: c.verdict, verified: c.verified, untested: c.untested, journey: c.journey, expected: c.expected, observed: c.observed, failedStep: c.failedStep, steps: c.steps, savedFlow: c.savedFlow, approvedVersion: null, watch: c.watch ?? null }] : [];
  const cov = c.coverage; const working = WORKING.includes(c.status); const ran = list.filter((x) => x.status === 'done');
  return (
    <section aria-labelledby="aj-h" data-testid="auto-journey" data-status={c.status} data-verdict={c.verdict ?? ''} data-journeys={list.length} className="mt-6 rounded-2xl border border-stone-line bg-white p-5 sm:p-7">
      <h2 id="aj-h" className="text-[1.375rem] font-semibold tracking-tight text-ink">Journey checks</h2>
      {working && (
        <p role="status" data-testid="aj-progress" className="mt-2 max-w-2xl text-pine-700">{c.status === 'running' && list.length ? <>Checking {list.length} journey{list.length === 1 ? '' : 's'}: {list.filter((x) => x.status === 'done' || x.status === 'skipped').length} done…</> : <>Finding what visitors do on your site…</>} Your page report does not wait for this.{c.busyRetries > 0 && ` The journey browser was busy; trying again (${c.busyRetries}).`}</p>)}
      {c.status === 'skipped' && (<>
        <p data-testid="aj-skipped" data-reason={c.reason ?? ''} className="mt-2 max-w-2xl text-pine-700"><span className="font-semibold text-ink">Not checked.</span> {c.message}</p>
        {c.candidates.length > 0 && <p className="mt-1 text-sm text-pine-600">Found: {c.candidates.map((x) => x.title).join(', ')}.</p>}
      </>)}
      {cov && (c.status === 'done' || working) && cov.eligible > 0 && (
        <p data-testid="aj-coverage" data-partial={cov.partial ? 'true' : 'false'} className="mt-2 max-w-3xl text-[15px] text-pine-700">
          <span className="font-semibold text-ink">{working ? `Found ${cov.eligible} journey${cov.eligible === 1 ? '' : 's'} to check.` : `Checked ${ran.length} of ${cov.eligible} journey${cov.eligible === 1 ? '' : 's'}.`}</span>{!working && cov.found > cov.eligible && <> {cov.found} paths were found; {cov.found - cov.eligible} {cov.found - cov.eligible === 1 ? 'is' : 'are'} not a task a visitor came to do (see below).</>}
          {cov.partial && !working && <> <span data-testid="aj-partial" className="font-semibold text-[#6b3b00]">Partial coverage:</span> not every journey was checked (up to {cov.cap} per scan on your plan, and some could not run).</>}
        </p>)}
      {list.length > 0 && (
        <ul className="mt-4 space-y-4" data-testid="aj-list">
          {list.map((x) => {
            const v = x.verdict ? VERDICT[x.verdict] : null; const ext = x.journey.external;
            return (
              <li key={x.key} data-testid="aj-journey" data-key={x.key} data-status={x.status} data-verdict={x.verdict ?? ''} className="rounded-xl border border-stone-line p-4">
                {x.status === 'done' ? (<>
                  <p className="flex flex-wrap items-center gap-2 text-lg text-ink">
                    <span data-testid="aj-verdict" className={cn('rounded-full px-3 py-0.5 text-sm font-semibold', v?.cls)}>{v?.label ?? x.verdict}</span>
                    <span className="font-semibold" data-testid="aj-goal">{x.journey.title}</span>
                    {x.approvedVersion != null && <span className="rounded-full bg-[#f1f0ec] px-2.5 py-0.5 text-xs font-semibold text-ink" data-testid="aj-approved">Approved version {x.approvedVersion}</span>}</p>
                  {ext && (ext.foundIn.length > 1 || ext.occurrences > 1) && <p data-testid="aj-merged" className="mt-1 text-sm text-pine-600">Linked from the {PLACE(ext.foundIn)}: counted as one journey.</p>}
                  <dl className="mt-3 grid gap-3 text-[15px] sm:grid-cols-2" data-testid="aj-expected-observed">
                    <div><dt className="font-semibold text-ink">Expected</dt><dd className="text-pine-700">{x.expected.length ? x.expected.map((e, i) => <span key={i} className="block">{e}</span>) : 'The page opens.'}</dd></div>
                    <div><dt className="font-semibold text-ink">Observed</dt><dd className="text-pine-700" data-testid="aj-observed">{x.verdict === 'works' ? 'As expected.' : x.observed ?? 'No detail was recorded.'}{x.failedStep && x.verdict !== 'works' && <span className="block text-sm">At: {x.failedStep}</span>}</dd></div>
                  </dl>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div data-testid="aj-verified"><h3 className="text-sm font-semibold text-ink">What was verified</h3><ul className="mt-1 list-disc pl-5 text-[15px] text-pine-700">{x.verified.length ? x.verified.map((t, i) => <li key={i}>{t}</li>) : <li>Nothing could be confirmed.</li>}</ul></div>
                    <div data-testid="aj-untested"><h3 className="text-sm font-semibold text-ink">What is not tested</h3><ul className="mt-1 list-disc pl-5 text-[15px] text-pine-700">{x.untested.map((t, i) => <li key={i}>{t}</li>)}</ul></div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    {x.savedFlow ? <p data-testid="aj-watching" className="text-[15px] font-semibold text-ink">Watching as “{x.savedFlow.name}”{x.watch?.status === 'paused' ? ' (paused)' : x.watch?.nextCheckAt ? `. Next check ${new Date(x.watch.nextCheckAt).toLocaleString()}` : ''}. <Link href={`${base}/flows`} className="underline underline-offset-4">Open in Journeys</Link></p>
                      : <button type="button" disabled={busy === x.id} onClick={() => watch(x.id)} data-testid="aj-watch" className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-[15px] font-semibold text-white hover:bg-neutral-800 disabled:opacity-70">{busy === x.id ? 'Saving…' : 'Watch this journey'}</button>}
                  </div>
                  {x.verdict === 'broken' && x.failure && x.runId && c.projectId && <JourneyRepair scanId={scanId} projectId={c.projectId} j={x as unknown as RepairJourney} projectTool={c.builders?.project ?? null} onChange={() => void refresh()} />}
                  {detail && (<div className="mt-4 space-y-3 border-t border-stone-line pt-3" data-testid="aj-detail">
                    <ol className="list-decimal pl-5 text-[15px] text-pine-700">{x.journey.observed.map((o, i) => <li key={i}>{o}</li>)}</ol>
                    {x.steps.length > 0 && <StepList steps={x.steps as Step[]} />}
                  </div>)}
                </>) : (
                  <p className="text-[15px] text-pine-700" data-testid="aj-pending" data-reason={x.reason ?? ''}><span className="font-semibold text-ink">{x.journey.title}</span>: {x.status === 'skipped' ? <>not checked. {x.message}</> : x.status === 'running' ? 'checking now…' : 'waiting for its turn.'}</p>)}
              </li>);
          })}
        </ul>)}
      {err && <p role="alert" className="mt-2 text-[15px] font-semibold text-[#7a1f0b]">{err}</p>}
      {!working && cov && ((cov.skippedPaths?.length ?? 0) > 0 || (cov.notRun?.length ?? 0) > 0) && (
        <div data-testid="aj-not-checked" className="mt-4 rounded-xl bg-[#f6f5f1] p-4">
          <h3 className="text-sm font-semibold text-ink">Paths that were not checked, and why</h3>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[15px] text-pine-700">
            {cov.skippedPaths.filter((p) => p.reason !== 'over_limit' || !(cov.notRun ?? []).some((n) => n.title === p.title)).map((p, i) => <li key={`s${i}`} data-reason={p.reason}><span className="font-semibold text-ink">{p.title}</span>: {p.text}</li>)}
            {(cov.notRun ?? []).map((p, i) => <li key={`n${i}`} data-reason={p.reason ?? ''}><span className="font-semibold text-ink">{p.title}</span>: {p.text}</li>)}
          </ul>
          {c.skippedLinks?.skipped.length ? <p className="mt-2 text-sm text-pine-600">Links the browser did not follow: {c.skippedLinks.skipped.map((s) => `${s.count} ${s.reason}`).join(', ')}{c.skippedLinks.limits.length ? `. Stopped at: ${c.skippedLinks.limits.join(', ')}` : ''}.</p> : null}
        </div>)}
      {!detail && ran.length > 0 && <p className="mt-4"><Link href={`${base}/flows`} className="inline-flex min-h-11 items-center text-[15px] font-semibold text-ink underline underline-offset-4">Details in Journeys</Link></p>}
    </section>
  );
}
