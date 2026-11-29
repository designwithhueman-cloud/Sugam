'use client';
// The first journey check of a scan, shown on the project Overview (the verdict) and on Journeys (the detail). It finds and replays one journey on its own, so there is
// nothing to click to get it. It polls while the check is still working and never starts anything; the page report does not wait for it.
import * as React from 'react';
import Link from 'next/link';
import { StepList, type Step } from '@/components/dashboard/flow-steps.tsx';
import { cn } from '@/lib/utils.ts';

export type CheckView = {
  id: string; scanId: string; status: string; reason: string | null; message: string | null; busyRetries: number; verdict: string | null; verified: string[]; untested: string[];
  journey: { id: string; title: string; purpose: string; observed: string[]; external: { label: string; destination: string; foundIn: string[]; occurrences: number } | null } | null;
  candidates: { id: string; title: string; purpose: string; external: boolean }[]; skippedLinks: { skipped: { reason: string; count: number }[]; limits: string[] } | null;
  expected: string[]; observed: string | null; failedStep: string | null; steps: unknown[]; savedFlow: { id: string; name: string } | null; watch?: { status: string; nextCheckAt: string | Date | null; lastOutcome: string | null } | null;
};
const VERDICT: Record<string, { label: string; cls: string }> = {
  works: { label: 'Works', cls: 'bg-[#dcf3e7] text-[#174a32]' }, broken: { label: 'Broken', cls: 'bg-[#fde7e1] text-[#7a1f0b]' },
  could_not_verify: { label: 'Could not verify', cls: 'bg-[#ffecc7] text-[#6b3b00]' }, unreliable: { label: 'Unreliable: different answers each time', cls: 'bg-[#ffecc7] text-[#6b3b00]' },
};
const WORKING = ['queued', 'discovering', 'running'];

export function AutoJourney({ scanId, base, initial, detail = false }: { scanId: string; base: string; initial: CheckView | null; detail?: boolean }) {
  const [c, setC] = React.useState<CheckView | null>(initial); const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState('');
  React.useEffect(() => {
    if (!c || !WORKING.includes(c.status)) return; let live = true; let t: ReturnType<typeof setTimeout>;
    const poll = async () => { const r = await fetch(`/api/scans/${scanId}/journey-check`).then((x) => x.json()).catch(() => null); if (!live) return; if (r?.check) setC(r.check); if (!r?.check || WORKING.includes(r.check.status)) t = setTimeout(poll, 2500); };
    t = setTimeout(poll, 1500); return () => { live = false; clearTimeout(t); };
  }, [scanId, c?.status]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!c) return null;
  async function watch() {
    setBusy(true); setErr('');
    try { const r = await fetch(`/api/scans/${scanId}/journey-check/watch`, { method: 'POST', headers: { 'content-type': 'application/json' } }); const j = await r.json(); if (!r.ok) throw new Error(j.message || 'Could not save the journey.');
      const g = await fetch(`/api/scans/${scanId}/journey-check`).then((x) => x.json()); if (g.check) setC(g.check); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  const v = c.verdict ? VERDICT[c.verdict] : null; const title = c.journey?.title ?? 'a visitor task';
  return (
    <section aria-labelledby="aj-h" data-testid="auto-journey" data-status={c.status} data-verdict={c.verdict ?? ''} className="mt-6 rounded-2xl border border-stone-line bg-white p-5 sm:p-7">
      <h2 id="aj-h" className="text-[1.375rem] font-semibold tracking-tight text-ink">First journey check</h2>
      {WORKING.includes(c.status) && (
        <p role="status" data-testid="aj-progress" className="mt-2 max-w-2xl text-pine-700">{c.status === 'running' ? <>Checking “{title}”…</> : <>Finding what visitors do on your site…</>} Your page report does not wait for this.{c.busyRetries > 0 && ` The journey browser was busy; trying again (${c.busyRetries}).`}</p>)}
      {c.status === 'skipped' && (<>
        <p data-testid="aj-skipped" data-reason={c.reason ?? ''} className="mt-2 max-w-2xl text-pine-700"><span className="font-semibold text-ink">Not checked.</span> {c.message}</p>
        {c.candidates.length > 0 && <p className="mt-1 text-sm text-pine-600">Found: {c.candidates.map((x) => x.title).join(', ')}.</p>}
        {c.journey && <p className="mt-1 text-sm text-pine-600">Chosen: “{c.journey.title}”.</p>}
      </>)}
      {c.status === 'done' && c.journey && (<>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-lg text-ink">
          <span data-testid="aj-verdict" className={cn('rounded-full px-3 py-0.5 text-sm font-semibold', v?.cls)}>{v?.label ?? c.verdict}</span>
          <span className="font-semibold" data-testid="aj-goal">{c.journey.title}</span></p>
        <dl className="mt-3 grid gap-3 text-[15px] sm:grid-cols-2" data-testid="aj-expected-observed">
          <div><dt className="font-semibold text-ink">Expected</dt><dd className="text-pine-700">{c.expected.length ? c.expected.map((e, i) => <span key={i} className="block">{e}</span>) : 'The page opens.'}</dd></div>
          <div><dt className="font-semibold text-ink">Observed</dt><dd className="text-pine-700" data-testid="aj-observed">{c.verdict === 'works' ? 'As expected.' : c.observed ?? 'No detail was recorded.'}{c.failedStep && c.verdict !== 'works' && <span className="block text-sm">At: {c.failedStep}</span>}</dd></div>
        </dl>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div data-testid="aj-verified"><h3 className="text-sm font-semibold text-ink">What was verified</h3><ul className="mt-1 list-disc pl-5 text-[15px] text-pine-700">{c.verified.length ? c.verified.map((x, i) => <li key={i}>{x}</li>) : <li>Nothing could be confirmed.</li>}</ul></div>
          <div data-testid="aj-untested"><h3 className="text-sm font-semibold text-ink">What is not tested</h3><ul className="mt-1 list-disc pl-5 text-[15px] text-pine-700">{c.untested.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {c.savedFlow ? <p data-testid="aj-watching" className="text-[15px] font-semibold text-ink">Watching as “{c.savedFlow.name}”{c.watch?.status === 'paused' ? ' (paused)' : c.watch?.nextCheckAt ? `. Next check ${new Date(c.watch.nextCheckAt).toLocaleString()}` : ''}. <Link href={`${base}/flows`} className="underline underline-offset-4">Connect a deployment</Link> to check it on every release.</p>
            : <button type="button" disabled={busy} onClick={watch} data-testid="aj-watch" className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-[15px] font-semibold text-white hover:bg-neutral-800 disabled:opacity-70">{busy ? 'Saving…' : 'Watch this journey'}</button>}
          {!detail && <Link href={`${base}/flows`} className="inline-flex min-h-11 items-center text-[15px] font-semibold text-ink underline underline-offset-4">Details in Journeys</Link>}
        </div>
        {err && <p role="alert" className="mt-2 text-[15px] font-semibold text-[#7a1f0b]">{err}</p>}
        {detail && (<div className="mt-5 space-y-3 border-t border-stone-line pt-4" data-testid="aj-detail">
          <ol className="list-decimal pl-5 text-[15px] text-pine-700">{c.journey.observed.map((o, i) => <li key={i}>{o}</li>)}</ol>
          {c.steps.length > 0 && <StepList steps={c.steps as Step[]} />}
          {c.candidates.length > 0 && <p className="text-sm text-pine-600">Candidates, best first: {c.candidates.map((x) => `${x.title}${x.external ? ' (another site)' : ''}`).join(' · ')}</p>}
          {c.skippedLinks?.skipped.length ? <p className="text-sm text-pine-600">Links not followed: {c.skippedLinks.skipped.map((s) => `${s.count} ${s.reason}`).join(', ')}{c.skippedLinks.limits.length ? `. Stopped at: ${c.skippedLinks.limits.join(', ')}` : ''}.</p> : null}
        </div>)}
      </>)}
    </section>
  );
}
