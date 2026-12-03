'use client';
// M3 on a broken journey: find the problem (what failed and why, from the failed step and its success condition), fix it in the tool the person builds with, prove it is fixed,
// and prove nothing else broke. The tool is remembered for this journey and, on request, for the whole project. "Verify repair" replays the same journey and one neighbouring journey that
// worked, then says "Target fixed" or "Target still failing" and whether the neighbour is newly failing. It never edits the site.
import * as React from 'react';
import { CopyButton } from '@/components/CopyButton.tsx';
import { TOOLS, GROUP_LABEL, toolById, type ToolGroup } from '@/lib/fix-tools.ts';
import { repairFor, type Failure } from '@/lib/flows/journey-fix.ts';

export type RepairView = { startedAt?: string | Date | null; id: string; status: string; tool: string; outcome: string | null; message: string | null; flowVersion: number | null; assertionChanged: { from: number; to: number } | null; targetResult: string | null;
  adjacent: { key: string; title: string | null; result: string | null; checked: boolean } | null; targetSummary: string | null; adjacentSummary: string | null; newErrors: string[]; newFailedRequests: string[] };
export type RepairJourney = { id: string; key: string; runId: string; journey: { title: string }; failure: Failure | null; adjacent: { key: string; title: string } | null; repair: RepairView | null; builder: { tool: string | null; source: 'finding' | 'project' | null }; observed: string | null; expected: string[] };
const KEY = 'sugam:builder'; const wrap = '[overflow-wrap:anywhere]';
const pre = `whitespace-pre-wrap rounded-xl bg-white p-3 font-mono text-sm leading-relaxed sm:p-4 sm:text-[15px] ${wrap}`;
const TARGET: Record<string, { label: string; cls: string }> = {
  fixed: { label: 'Target fixed', cls: 'bg-[#dcf3e7] text-[#174a32]' }, still_failing: { label: 'Target still failing', cls: 'bg-[#fde7e1] text-[#7a1f0b]' },
  unreliable: { label: 'Target inconclusive: unreliable', cls: 'bg-[#ffecc7] text-[#6b3b00]' }, could_not_verify: { label: 'Target inconclusive: not verified', cls: 'bg-[#ffecc7] text-[#6b3b00]' }, could_not_verify_after_failure: { label: 'Target inconclusive: not verified', cls: 'bg-[#ffecc7] text-[#6b3b00]' },
};
const NEIGHBOUR = (r: string | null, checked: boolean) => !checked ? { label: 'Adjacent journey inconclusive: not re-checked', cls: 'bg-[#ffecc7] text-[#6b3b00]' } : r === 'regressed' ? { label: 'Adjacent journey newly failing', cls: 'bg-[#fde7e1] text-[#7a1f0b]' } : r === 'unreliable' ? { label: 'Adjacent journey inconclusive: unreliable', cls: 'bg-[#ffecc7] text-[#6b3b00]' } : { label: 'Adjacent journey still works', cls: 'bg-[#dcf3e7] text-[#174a32]' };

export function JourneyRepair({ scanId, projectId, j, projectTool, onChange, verifyUrl }: { scanId?: string; projectId: string; j: RepairJourney; projectTool: string | null; onChange: () => void; verifyUrl?: string }) {   // verifyUrl: a saved flow verifies at its own address
  const [tool, setTool] = React.useState(j.builder.tool ?? 'lovable'); const [source, setSource] = React.useState(j.builder.source); const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState(''); const [saved, setSaved] = React.useState('');
  React.useEffect(() => { if (j.builder.tool) return; try { const s = localStorage.getItem(KEY); if (s && TOOLS.some((x) => x.id === s)) setTool(s); } catch { /* optional */ } }, [j.builder.tool]);
  const f = j.failure; const fx = f ? repairFor(f, tool, j.adjacent?.title ?? null) : null; const r = j.repair; const running = r?.status === 'running';
  const put = (body: Record<string, unknown>) => fetch(`/api/projects/${projectId}/builder`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  async function pick(t: string) {
    setTool(t); setErr(''); try { localStorage.setItem(KEY, t); } catch { /* optional */ }
    const res = await put({ scope: 'finding', subject: `journey:${j.key}`, tool: t }); if (res.ok) { setSource('finding'); setSaved(`Saved for this journey: ${toolById(t)?.name}.`); } else setErr('Could not save your tool.');
  }
  async function useForProject() { setErr(''); const res = await put({ scope: 'project', tool }); if (res.ok) { setSaved(`${toolById(tool)?.name} is now the default for every fix in this project.`); onChange(); } else setErr('Could not save your tool.'); }
  async function verify() {
    setBusy(true); setErr('');
    try { const res = await fetch(verifyUrl ?? `/api/scans/${scanId}/journey-check/repair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(verifyUrl ? { tool } : { journeyId: j.id, tool }) }); const b = await res.json(); if (!res.ok) throw new Error(b.message || 'Could not start the check.'); onChange(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  if (!f || !fx) return null;
  const groups = (['ai', 'editor', 'route', 'code'] as ToolGroup[]).map((g) => ({ g, tools: TOOLS.filter((t) => t.group === g) }));
  const tgt = r?.targetResult ? TARGET[r.targetResult] : null; const nb = r?.adjacent ? NEIGHBOUR(r.adjacent.result, r.adjacent.checked) : null;
  return (
    <div className="mt-4 space-y-4 rounded-2xl bg-[#f3fbd9] p-4 sm:p-5" data-testid="aj-repair" data-tool={tool} data-kind={f.kind}>
      <div data-testid="aj-why"><h3 className="text-base font-semibold text-ink">Why it broke</h3>
        <p className={`mt-1 text-base text-neutral-800 ${wrap}`} data-testid="aj-why-text">{f.why}</p></div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label htmlFor={`jb-${j.key}`} className="text-base font-semibold text-ink">Your tool</label>
        <select id={`jb-${j.key}`} data-testid="aj-builder" value={tool} onChange={(e) => void pick(e.target.value)} className="min-h-11 rounded-xl border border-ink bg-white px-3 text-base text-ink">
          {groups.map(({ g, tools }) => <optgroup key={g} label={GROUP_LABEL[g]}>{tools.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>)}
        </select>
        <span data-testid="aj-builder-source" data-source={source ?? ''} className="text-sm text-neutral-700">{source === 'finding' ? 'Chosen for this journey' : source === 'project' ? 'Your project’s tool' : 'Not saved yet'}</span>
        {projectTool !== tool && <button type="button" onClick={() => void useForProject()} data-testid="aj-builder-project" className="min-h-11 text-sm font-semibold text-ink underline underline-offset-4">Use {toolById(tool)?.name} for every fix in this project</button>}
      </div>
      {saved && <p role="status" data-testid="aj-builder-saved" className="text-sm font-semibold text-ink">{saved}</p>}

      {fx.route ? (
        <div className="space-y-3" data-testid="aj-route"><p className="text-lg font-semibold text-ink">{fx.route.question}</p>
          <div className="flex flex-wrap gap-2">{fx.route.options.map((o) => <button key={o.to} type="button" onClick={() => void pick(o.to)} className="inline-flex min-h-12 items-center rounded-full border-2 border-ink bg-white px-5 text-base font-semibold text-ink hover:bg-black/5">{o.label}</button>)}</div></div>
      ) : (<div className="space-y-3" data-testid="aj-fix">
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-lg font-semibold text-ink">{fx.intro}{fx.example && <span className="ml-2 rounded-full bg-white px-2.5 py-0.5 align-middle text-sm font-semibold text-[#432099]">Example</span>}</p>
          <CopyButton text={fx.copyText} label={fx.copyLabel} className="min-h-12 rounded-full border-0 bg-ink px-5 text-white hover:bg-neutral-800" /></div>
        {fx.hint && <p className={`text-base text-neutral-700 ${wrap}`}>{fx.hint}</p>}
        {fx.text && <pre tabIndex={0} role="region" aria-label={`Prompt for ${fx.tool.name}`} data-testid="aj-fix-text" className={`max-h-40 overflow-y-auto ${pre}`}>{fx.text}</pre>}
        {fx.steps && <ol className="list-decimal space-y-1.5 rounded-xl bg-white p-4 pl-9 text-base" data-testid="aj-fix-steps">{fx.steps.map((l, i) => <li key={i} className={wrap}>{l}</li>)}</ol>}
        {fx.change && !fx.text && !fx.steps && <p className={`text-base text-neutral-800 ${wrap}`} data-testid="aj-fix-change">{fx.change}</p>}
        {fx.where && <p className={`text-base text-neutral-800 ${wrap}`} data-testid="aj-fix-where">{fx.where}</p>}
        {fx.code && <pre tabIndex={0} role="region" aria-label={fx.code.label} data-testid="aj-fix-code" className={`max-h-60 overflow-y-auto ${pre}`}>{fx.code.text}</pre>}
      </div>)}

      <details>
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink underline underline-offset-4">Evidence and limits for the fix</summary>
        <p className={`mb-2 mt-1 text-sm text-neutral-700 ${wrap}`}>Step: {f.step}. Expected: {f.expected.replace(/\.$/, '')}.{f.observed ? ` Observed: ${f.observed.slice(0, 160)}` : ''}</p>
      <dl className="grid gap-2 rounded-xl bg-white/70 p-3 text-sm text-neutral-800" data-testid="aj-facts">
        <div><dt className="font-semibold text-ink">Evidence from the failed run</dt><dd className={wrap} data-testid="aj-fact-evidence">{fx.facts.evidence}</dd></div>
        <div><dt className="font-semibold text-ink">What should happen</dt><dd className={wrap} data-testid="aj-fact-expected">{fx.facts.expected}</dd></div>
        <div><dt className="font-semibold text-ink">What the fix must not do</dt><dd><ul className="list-disc pl-5" data-testid="aj-fact-constraints">{fx.facts.constraints.map((c, i) => <li key={i} className={wrap}>{c}</li>)}</ul></dd></div>
      </dl>
      </details>

      <div className="space-y-2 border-t border-black/10 pt-3" data-testid="aj-verify-box">
        <p className={`text-base text-neutral-800 ${wrap}`}>Apply the change and publish it. Then Avara replays “{f.journeyTitle}”{j.adjacent ? <> and re-checks “{j.adjacent.title}”, which worked in this check,</> : null} to prove it.</p>
        <button type="button" onClick={() => void verify()} disabled={busy || running} data-testid="aj-verify" className="inline-flex min-h-12 items-center rounded-full border-2 border-ink bg-white px-6 text-base font-semibold text-ink hover:bg-black/5 disabled:opacity-70">{running ? 'Verifying…' : r ? 'Verify repair again' : 'Verify repair'}</button>
        {err && <p role="alert" className="text-[15px] font-semibold text-[#7a1f0b]">{err}</p>}
        {running && <p role="status" data-testid="aj-verifying" className="text-[15px] text-neutral-800">Replaying the journey{j.adjacent ? ` and “${j.adjacent.title}”` : ''}. Your site is not changed.</p>}
        {r && !running && (
          <div data-testid="aj-repair-result" data-outcome={r.outcome ?? ''} data-target={r.targetResult ?? ''} data-adjacent={r.adjacent?.result ?? ''} className={`space-y-2 rounded-xl p-4 ${r.outcome === 'fixed_clean' ? 'border-2 border-[#2f9e6a] bg-[#eaf7f0]' : 'bg-white'}`}>
            <div className="flex flex-wrap gap-2">
              {tgt && <span data-testid="aj-target-result" className={`rounded-full px-3 py-0.5 text-sm font-semibold ${tgt.cls}`}>{tgt.label}</span>}
              {nb && <span data-testid="aj-adjacent-result" className={`rounded-full px-3 py-0.5 text-sm font-semibold ${nb.cls}`}>{nb.label}{r.adjacent?.title ? `: ${r.adjacent.title}` : ''}</span>}
            </div>
            <p className="text-base font-semibold text-ink" data-testid="aj-repair-message">{r.message}</p>
            {r.flowVersion != null && <p className="text-sm text-neutral-700">Replayed approved version {r.flowVersion}, the version that failed.</p>}
            {r.assertionChanged && <p data-testid="aj-assertion-changed" className="rounded-lg bg-[#ffecc7] p-2 text-sm font-semibold text-[#6b3b00]">What success means was changed after this failed (version {r.assertionChanged.from} → {r.assertionChanged.to}). Verify repair judges the original condition, so loosening it cannot count as a fix. To check the new condition, run the journey again.</p>}
            {r.targetSummary && <p className="text-sm text-neutral-700">{r.targetSummary}</p>}
            {r.adjacentSummary && <p className="text-sm text-neutral-700">{r.adjacent?.title}: {r.adjacentSummary}</p>}
            {r.newFailedRequests.length > 0 && <p className="text-sm text-neutral-700">New failed requests: {r.newFailedRequests.join(', ')}</p>}
          </div>)}
      </div>
    </div>
  );
}
