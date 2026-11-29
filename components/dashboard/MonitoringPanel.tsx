'use client';
// Release monitoring on the Journeys page: the watched journeys (last verdict, next check, Pause/Resume), the incidents with their alerts, and the one alert address.
import * as React from 'react';

type Watch = { flowId: string; name: string; version: number | null; status: string; nextCheckAt: string | null; lastOutcome: string | null; lastCheckedAt: string | null };
type Alert = { kind: string; status: string; attempts: number; sentAt: string | null; lastError: string | null };
type Incident = { id: string; flowId: string; journey: string; version: number; environment: string; status: string; kind: string; kindLabel: string; releaseId: string | null; openedAt: string; failedStep: string | null; expected: string | null; observed: string | null; failures: number; inconclusiveRuns: number; recoveredAt: string | null; recoveryReleaseId: string | null; alerts: Alert[] };
export type Monitoring = { alertAddress: string | null; watches: Watch[]; unwatched: { id: string; name: string }[]; incidents: Incident[] };
const VERDICT: Record<string, string> = { pass: 'Works', fail: 'Failing', inconclusive: 'Could not verify' };
const when = (s: string | null) => (s ? new Date(s).toLocaleString() : '–');
const alertText = (a: Alert) => `${a.kind === 'failure' ? 'Failure alert' : 'Recovery alert'}: ${a.status === 'sent' ? `sent ${when(a.sentAt)}` : a.status === 'failed' ? 'could not be delivered' : a.status === 'retry' ? `retrying (attempt ${a.attempts + 1})` : a.status === 'no_channel' ? 'waiting for an alert address' : 'sending'}`;

export function MonitoringPanel({ projectId, initial, canManage }: { projectId: string; initial: Monitoring; canManage: boolean }) {
  const [m, setM] = React.useState<Monitoring>(initial); const [url, setUrl] = React.useState(''); const [msg, setMsg] = React.useState('');
  const load = React.useCallback(async () => { const r = await fetch(`/api/projects/${projectId}/monitoring`).then((x) => x.json()).catch(() => null); if (r?.watches) setM(r); }, [projectId]);
  React.useEffect(() => { const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);
  async function act(flowId: string, action: string) { await fetch(`/api/flows/${flowId}/watch`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) }); await load(); }
  async function save() { setMsg(''); const r = await fetch(`/api/projects/${projectId}/alerts`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: url.trim() || null }) }); const j = await r.json().catch(() => ({})); setMsg(r.ok ? (j.alertAddress ? 'Saved.' : 'Alert address removed.') : j.message ?? 'Could not save.'); if (r.ok) { setUrl(''); await load(); } }
  if (!m.watches.length && !m.incidents.length && !m.unwatched.length) return null;
  const open = m.incidents.filter((i) => i.status === 'open');
  return (
    <section aria-labelledby="mon-h" data-testid="monitoring" className="mb-6 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 id="mon-h" className="text-lg font-semibold text-ink">Release monitoring</h2>
      <p className="mt-1 text-sm text-slate-600">Watched journeys are checked on your live site on a schedule, each run pinned to the approved version. You get one alert when one fails and one when it works again.</p>
      {open.length > 0 && <p role="status" data-testid="open-incidents" className="mt-3 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-900">{open.length} open incident{open.length === 1 ? '' : 's'}.</p>}
      <div className="mt-3" data-testid="alert-address">
        <p className="text-sm text-slate-800"><span className="font-medium">Alert address:</span> {m.alertAddress ?? 'not set. Alerts wait until you set one.'}</p>
        {canManage && <div className="mt-1 flex flex-wrap items-center gap-2"><label className="sr-only" htmlFor="alert-url">Alert webhook address</label><input id="alert-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://hooks.example.com/…" className="min-h-10 w-72 max-w-full rounded border border-slate-300 px-2 text-sm" />
          <button type="button" onClick={save} className="min-h-10 rounded-full border border-ink px-4 text-sm font-semibold text-ink hover:bg-black/5">Save</button>{msg && <span role="status" className="text-sm text-slate-700">{msg}</span>}</div>}
      </div>
      {m.watches.length > 0 && <ul className="mt-3 space-y-2" aria-label="Watched journeys">{m.watches.map((w) => (
        <li key={w.flowId} data-testid="watch" data-status={w.status} data-outcome={w.lastOutcome ?? ''} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm">
          <div className="min-w-0"><p className="font-semibold text-ink">{w.name}{w.version ? <span className="ml-2 text-xs font-normal text-slate-600">version {w.version}</span> : null}</p>
            <p className="text-slate-700" data-testid="watch-line">Last: {w.lastOutcome ? VERDICT[w.lastOutcome] ?? w.lastOutcome : 'not run yet'} · {w.status === 'paused' ? 'Paused' : `Next check ${when(w.nextCheckAt)}`}</p></div>
          <button type="button" data-testid={w.status === 'paused' ? 'resume' : 'pause'} onClick={() => act(w.flowId, w.status === 'paused' ? 'resume' : 'pause')} className="min-h-10 rounded-full border border-ink px-4 font-semibold text-ink hover:bg-black/5">{w.status === 'paused' ? 'Resume' : 'Pause'}</button>
        </li>))}</ul>}
      {m.unwatched.length > 0 && <ul className="mt-2 flex flex-wrap gap-2" aria-label="Journeys not watched">{m.unwatched.map((u) => <li key={u.id}><button type="button" data-testid="watch-start" onClick={() => act(u.id, 'start')} className="min-h-10 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-neutral-800">Watch “{u.name}”</button></li>)}</ul>}
      {m.incidents.length > 0 && <ol className="mt-4 space-y-3" aria-label="Incidents">{m.incidents.map((i) => (
        <li key={i.id} data-testid="incident" data-status={i.status} data-kind={i.kind} data-environment={i.environment} className="rounded-lg border border-slate-200 p-3 text-sm">
          <p className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${i.status === 'open' ? 'bg-red-100 text-red-900' : 'bg-emerald-100 text-emerald-900'}`}>{i.status === 'open' ? i.kindLabel : 'Recovered'}</span>
            <span className="font-semibold text-ink">{i.journey}</span><span className="text-slate-600">{i.environment}, version {i.version}{i.releaseId ? `, release ${i.releaseId}` : ''}</span></p>
          <p className="mt-1 text-slate-800">Failed step: {i.failedStep ?? 'unknown'}. Expected: {i.expected ?? 'unknown'}. Observed: {i.observed ?? 'unknown'}.</p>
          <p className="mt-1 text-slate-600" data-testid="incident-counts">Opened {when(i.openedAt)} as a {i.kindLabel.toLowerCase()} · failed {i.failures} time{i.failures === 1 ? '' : 's'}{i.inconclusiveRuns ? ` · ${i.inconclusiveRuns} inconclusive run${i.inconclusiveRuns === 1 ? '' : 's'} (the incident stays open)` : ''}{i.recoveredAt ? ` · recovered ${when(i.recoveredAt)}${i.recoveryReleaseId ? ` (release ${i.recoveryReleaseId})` : ''}` : ''}</p>
          <ul className="mt-1 text-slate-600" data-testid="incident-alerts">{i.alerts.map((a) => <li key={a.kind}>{alertText(a)}</li>)}</ul>
        </li>))}</ol>}
    </section>
  );
}
