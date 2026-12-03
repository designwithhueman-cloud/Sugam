'use client';
// Release monitoring on Journeys. Each watched journey's own row carries its last verdict, next check and Pause/Resume; this file holds that line,
// the data both read, and the one place for incidents, their alerts and the alert address.
import * as React from 'react';
import { Badge } from './flow-steps.tsx';

type Watch = { flowId: string; name: string; version: number | null; status: string; nextCheckAt: string | null; lastOutcome: string | null; lastCheckedAt: string | null };
type Alert = { kind: string; status: string; attempts: number; sentAt: string | null; lastError: string | null };
type Incident = { id: string; flowId: string; journey: string; version: number; environment: string; status: string; kind: string; kindLabel: string; releaseId: string | null; openedAt: string; failedStep: string | null; expected: string | null; observed: string | null; failures: number; inconclusiveRuns: number; recoveredAt: string | null; recoveryReleaseId: string | null; alerts: Alert[] };
export type Monitoring = { alertAddress: string | null; watches: Watch[]; unwatched: { id: string; name: string }[]; incidents: Incident[] };
const when = (s: string | null) => (s ? new Date(s).toLocaleString('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '–');
const alertText = (a: Alert) => `${a.kind === 'failure' ? 'Failure alert' : 'Recovery alert'}: ${a.status === 'sent' ? `sent ${when(a.sentAt)}` : a.status === 'failed' ? 'could not be delivered' : a.status === 'retry' ? `retrying (attempt ${a.attempts + 1})` : a.status === 'no_channel' ? 'waiting for an alert address' : 'sending'}`;
const btn = 'min-h-10 rounded-full border border-ink px-4 text-sm font-semibold text-ink hover:bg-black/5';

export function useMonitoring(projectId: string, initial: Monitoring) {
  const [m, setM] = React.useState<Monitoring>(initial);
  const load = React.useCallback(async () => { const r = await fetch(`/api/projects/${projectId}/monitoring`).then((x) => x.json()).catch(() => null); if (r?.watches) setM(r); }, [projectId]);
  React.useEffect(() => { const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);
  const [failed, setFailed] = React.useState<{ flowId: string; message: string } | null>(null);
  const act = async (flowId: string, action: string) => {
    setFailed(null);
    const r = await fetch(`/api/flows/${flowId}/watch`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) }).catch(() => null);
    if (!r?.ok) { const j = (await r?.json().catch(() => null)) as { message?: string } | null; setFailed({ flowId, message: j?.message ?? `Could not ${action === 'start' ? 'start watching' : action} this journey. Nothing changed; try again.` }); }
    await load();
  };
  return { m, load, act, failed };
}

/** Who ran it, from the run itself: the monitor (production), a release comparison (published or preview), or a person pressing Run or Verify repair. */
const SOURCE = (env: string | null | undefined) => (env === 'production' ? 'a scheduled check' : env === 'published' || env === 'preview' ? 'a release comparison' : 'a manual run');

/** One saved journey's status line: the result of its latest run (one status, one source, one time), then its schedule with Pause or Resume,
 *  or a button to start watching. The schedule never states a result of its own, so the row cannot contradict itself. */
export function WatchLine({ flowId, lastRun, fromScan, m, act, failed }: { failed?: { flowId: string; message: string } | null; flowId: string; lastRun: { status: string; at: string; environment?: string | null } | null; fromScan?: { verdict: string | null; source: string; at: string } | null; m: Monitoring; act: (flowId: string, action: string) => Promise<void> }) {
  const w = m.watches.find((x) => x.flowId === flowId); const u = m.unwatched.find((x) => x.id === flowId);
  // Whichever is newer: the journey's own run, or the page scan that replayed it.
  const scanNewer = !!fromScan && lastRun?.status !== 'running' && (!lastRun || +new Date(fromScan.at) > +new Date(lastRun.at));
  const result = scanNewer ? <span><Badge s={fromScan!.verdict === 'works' ? 'passed' : fromScan!.verdict === 'broken' ? 'failed' : 'blocked'} /> in {fromScan!.source === 'fix' ? 'a verified fix' : 'a page scan'}, {when(fromScan!.at)}</span> : !lastRun ? <span>Not run yet</span> : lastRun.status === 'running' ? <Badge s="running" /> : <span><Badge s={lastRun.status} /> in {SOURCE(lastRun.environment)}, {when(lastRun.at)}</span>;
  return (
    <div {...(w ? { 'data-testid': 'watch', 'data-status': w.status, 'data-outcome': w.lastOutcome ?? '' } : {})} className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <p className="text-pine-700" data-testid={w ? 'watch-line' : 'run-line'}>{result}{w && <> · {w.status === 'paused' ? 'Paused' : `${w.lastCheckedAt ? 'Next check' : 'First scheduled check'} ${when(w.nextCheckAt)}`}</>}</p>
      {w && <button type="button" data-testid={w.status === 'paused' ? 'resume' : 'pause'} onClick={() => act(w.flowId, w.status === 'paused' ? 'resume' : 'pause')} className="min-h-10 font-semibold text-ink underline underline-offset-4">{w.status === 'paused' ? 'Resume' : 'Pause'}</button>}
      {u && <button type="button" data-testid="watch-start" onClick={() => act(u.id, 'start')} className="min-h-10 font-semibold text-ink underline underline-offset-4">Watch “{u.name}”</button>}
      {failed && [flowId, w?.flowId, u?.id].includes(failed.flowId) && <p role="alert" data-testid="watch-failed" className="w-full font-semibold text-[#7a1f0b]">{failed.message}</p>}
    </div>);
}

export function AlertsPanel({ projectId, m, load, canManage }: { projectId: string; m: Monitoring; load: () => Promise<void>; canManage: boolean }) {
  const [url, setUrl] = React.useState(''); const [msg, setMsg] = React.useState('');
  async function save() { setMsg(''); const r = await fetch(`/api/projects/${projectId}/alerts`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: url.trim() || null }) }); const j = await r.json().catch(() => ({})); setMsg(r.ok ? (j.alertAddress ? 'Saved.' : 'Alert address removed.') : j.message ?? 'Could not save.'); if (r.ok) { setUrl(''); await load(); } }
  if (!m.watches.length && !m.incidents.length && !m.unwatched.length) return null;
  return (
    <details data-testid="monitoring" className="rounded-2xl border border-stone-line bg-white px-4 sm:px-6">
      <summary className="flex min-h-14 cursor-pointer flex-wrap items-center justify-between gap-2 font-semibold text-ink">Alerts and incidents<span className="text-sm font-normal text-pine-600">{m.alertAddress ? 'Alerts on' : 'No alert address'} · {m.incidents.length} incident{m.incidents.length === 1 ? '' : 's'}</span></summary>
      <div className="pb-4">
        <p className="text-sm text-pine-600">Watched journeys run on your live site on a schedule. One alert when one fails, one when it works again.</p>
        <div className="mt-3" data-testid="alert-address">
          <p className="break-words text-sm text-ink"><span className="font-medium">Alert address:</span> {m.alertAddress ?? 'not set. Alerts wait until you set one.'}</p>
          {canManage && <div className="mt-1 flex flex-wrap items-center gap-2"><label className="sr-only" htmlFor="alert-url">Alert webhook address</label><input id="alert-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://hooks.example.com/…" className="min-h-10 w-72 max-w-full rounded-lg border border-pine-300 px-2 text-sm" />
            <button type="button" onClick={save} className={btn}>Save</button>{msg && <span role="status" className="text-sm text-pine-700">{msg}</span>}</div>}
        </div>
        {m.incidents.length > 0 && <ol className="mt-4 space-y-3" aria-label="Incidents">{m.incidents.map((i) => (
          <li key={i.id} data-testid="incident" data-status={i.status} data-kind={i.kind} data-environment={i.environment} className="rounded-xl border border-stone-line p-3 text-sm [overflow-wrap:anywhere]">
            <p className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${i.status === 'open' ? 'bg-red-100 text-red-900' : 'bg-emerald-100 text-emerald-900'}`}>{i.status === 'open' ? i.kindLabel : 'Recovered'}</span>
              <span className="font-semibold text-ink">{i.journey}</span><span className="text-pine-600">{i.environment}, version {i.version}{i.releaseId ? `, release ${i.releaseId}` : ''}</span></p>
            <p className="mt-1 text-pine-600" data-testid="incident-counts">Opened {when(i.openedAt)} as a {i.kindLabel.toLowerCase()} · failed {i.failures} time{i.failures === 1 ? '' : 's'}{i.inconclusiveRuns ? ` · ${i.inconclusiveRuns} inconclusive run${i.inconclusiveRuns === 1 ? '' : 's'} (the incident stays open)` : ''}{i.recoveredAt ? ` · recovered ${when(i.recoveredAt)}${i.recoveryReleaseId ? ` (release ${i.recoveryReleaseId})` : ''}` : ''}</p>
            <ul className="mt-1 text-pine-600" data-testid="incident-alerts">{i.alerts.map((a) => <li key={a.kind}>{alertText(a)}</li>)}</ul>
            <details className="mt-1"><summary className="min-h-10 cursor-pointer text-sm font-semibold text-ink underline underline-offset-4">What failed</summary><p className="text-pine-700">Failed step: {i.failedStep ?? 'unknown'}. Expected: {i.expected ?? 'unknown'}. Observed: {i.observed ?? 'unknown'}.</p></details>
          </li>))}</ol>}
      </div>
    </details>
  );
}
