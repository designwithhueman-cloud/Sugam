'use client';
// Security on the report: what the automatic passive check found, beside the scan. It starts by itself when a link is pasted; this panel only reads. Three verdicts exist and no others:
// "Exposure found", "No exposure found in checks run", "Could not check". It never says "secure" or "safe", and it always lists what was not checked.
import * as React from 'react';
import type { SecurityView, SecurityCheck } from '@/lib/security/auto.ts';

const STATE: Record<SecurityCheck['state'], { text: string; cls: string }> = {
  exposure: { text: 'Exposure found', cls: 'bg-[#fde0e0] text-[#8a1c14]' },
  suggestion: { text: 'Suggestion', cls: 'bg-[#ffecc7] text-[#6b3b00]' },
  none_found: { text: 'None found', cls: 'bg-[#e8f7c9] text-[#33510a]' },
  not_checked: { text: 'Not checked', cls: 'bg-stone-200 text-ink' },
  could_not_check: { text: 'Could not check', cls: 'bg-stone-200 text-ink' },
};
const LABEL = { observed: 'Observed', inferred: 'Inferred', not_checked: 'Not checked' } as const;
const VERDICT_CLS = { 'Exposure found': 'bg-[#fde0e0] text-[#8a1c14]', 'No exposure found in checks run': 'bg-[#e8f7c9] text-[#33510a]', 'Could not check': 'bg-stone-200 text-ink' } as const;

export function SecurityPanel({ scanId }: { scanId: string }) {
  const [v, setV] = React.useState<SecurityView | null | undefined>(undefined);
  React.useEffect(() => {
    let stop = false; let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try { const r = await fetch(`/api/scans/${scanId}/security`, { cache: 'no-store' }); const j = r.ok ? await r.json() : null; if (stop) return; setV(j?.security ?? null);
        if (j?.security && j.security.status === 'checking' || (j?.security && !j.security.checks.some((c: SecurityCheck) => /^SEC-0(0[1-9]|10)$/.test(c.id)) && j.security.status === 'done')) timer = setTimeout(load, 3000);
      } catch { if (!stop) setV(null); }
    };
    void load(); return () => { stop = true; clearTimeout(timer); };
  }, [scanId]);
  if (!v) return null;   // no check on this scan (an older scan), or the viewer may not read it: show nothing
  const shown = v.checks.filter((c) => c.state !== 'not_checked');
  return (
    <section aria-labelledby="sec-panel-h" data-testid="security-panel" data-status={v.status} data-verdict={v.verdict?.label ?? ''} className="px-5 pb-10 sm:px-10"><div className="mx-auto max-w-7xl rounded-2xl border border-stone-line bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="sec-panel-h" className="text-xl font-semibold tracking-tight text-ink">Security</h2>
        {v.verdict ? <span data-testid="security-verdict" className={`rounded-full px-3 py-0.5 text-sm font-semibold ${VERDICT_CLS[v.verdict.label]}`}>{v.verdict.label}</span> : <span role="status" className="text-pine-700">Checking your page’s code…</span>}</div>
      {v.verdict && <p className="mt-1 text-[15px] text-pine-700">{v.verdict.detail}</p>}
      <ul className="mt-3 divide-y divide-stone-line border-y border-stone-line" data-testid="security-checks">
        {shown.map((c) => (
          <li key={c.id} data-testid="security-check" data-id={c.id} data-state={c.state} className="py-2.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${STATE[c.state].cls}`}>{STATE[c.state].text}</span>
              <span className="min-w-0 flex-1 basis-56 font-semibold text-ink [overflow-wrap:anywhere]">{c.title}</span><span className="text-sm text-pine-600">{LABEL[c.label]}</span></div>
            {c.state !== 'none_found' && c.plain && <p className="mt-1 text-[15px] text-pine-700 [overflow-wrap:anywhere]">{c.plain}</p>}
            {c.state === 'exposure' && c.evidence.length > 0 && <ul className="mt-1 list-disc pl-5 text-[15px] text-pine-700" data-testid="security-evidence">{c.evidence.map((e, i) => <li key={i} className="[overflow-wrap:anywhere]">{e}</li>)}</ul>}
            {c.fix && <p className="mt-1 text-[15px] text-pine-700"><span className="font-semibold text-ink">Tell your AI builder: </span>{c.fix}</p>}
            {c.yourself && <p className="mt-1 text-[15px] text-pine-700"><span className="font-semibold text-ink">Only you can do: </span>{c.yourself}</p>}
          </li>))}
      </ul>
      <details data-testid="security-not-checked" className="mt-2"><summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink underline underline-offset-4">Not checked, and why</summary>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[15px] text-pine-700">{v.notChecked.map((n, i) => <li key={i}>{n}</li>)}</ul>
        <p className="mt-2 text-sm text-pine-600">{v.active ? 'The ownership checks ran for this scan.' : 'These checks run only on a plan that includes them, and only for a site you have shown is yours.'}</p></details>
      {v.accessNote && <p className="mt-3 text-sm text-pine-600" data-testid="security-access-note">{v.accessNote}</p>}
      <p className="mt-3 text-sm text-pine-600">{v.footer}</p>
    </div></section>
  );
}
