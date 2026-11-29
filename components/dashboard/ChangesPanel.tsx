// "What changed since the last check" for one page of a project: New, Still present, Fixed, Could not verify. The first completed scan of a
// page is a baseline and shows no counts. Findings are only ever called Fixed when the check demonstrably ran again (lib/project-results.ts).
import { CheckCircle2, CircleAlert, CircleHelp, Flag, Sparkles } from 'lucide-react';
import { DayDate, IconBadge, Panel } from '@/components/dashboard/bits.tsx';
import type { Changes } from '@/lib/project-results.ts';

const SHOW = 5;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

function Group({ id, label, tone, icon: Icon, items, note }: { id: string; label: string; tone: string; icon: typeof Flag; items: { title: string; why?: string }[]; note: string }) {
  return (
    <section aria-labelledby={`chg-${id}`} data-testid={`changes-${id}`} data-count={items.length} className="rounded-xl border border-stone-line p-4">
      <h3 id={`chg-${id}`} className="flex items-center gap-2 text-base font-semibold text-ink"><span aria-hidden className={`grid size-7 place-items-center rounded-full ${tone}`}><Icon className="size-4" /></span>{label}<span className="ml-auto text-xl tabular-nums" data-testid={`changes-${id}-n`}>{items.length}</span></h3>
      <p className="mt-1 text-sm text-pine-600">{note}</p>
      {items.length > 0 && <ul className="mt-3 space-y-2 text-[15px] text-ink">{items.slice(0, SHOW).map((it, i) => <li key={i} data-testid={`changes-${id}-item`}>{it.title}{it.why && <span className="block text-sm text-pine-700">{it.why}</span>}</li>)}{items.length > SHOW && <li className="text-sm text-pine-700">and {items.length - SHOW} more</li>}</ul>}
    </section>
  );
}

export function ChangesPanel({ changes, pageLabel }: { changes: Changes | null; pageLabel: string }) {
  if (!changes) return null;
  return (
    <Panel aria-labelledby="chg-h" className="mt-6 p-5 sm:p-7" data-testid="changes" data-state={changes.state}>
      <h2 id="chg-h" className="flex items-center gap-3 text-[1.375rem] font-semibold tracking-tight text-ink"><IconBadge icon={Flag} tone="lilac" />{changes.state === 'baseline' ? 'Baseline created' : 'What changed since the last check'}</h2>
      {changes.state === 'baseline'
        ? <p className="mt-2 max-w-2xl text-pine-700" data-testid="baseline">This is the first completed scan of {pageLabel}. It is the baseline, so there is nothing to compare yet. Scan it again after you make a change and this shows what is new, still there and fixed.</p>
        : (<>
          <p className="mt-1 text-sm text-pine-600">Compared with the scan of {pageLabel}{changes.fromAt ? <> on <DayDate date={changes.fromAt} lower /></> : null}.</p>
          {!changes.comparable && (
            <div role="note" data-testid="changes-incomparable" className="mt-3 rounded-xl bg-[#ffecc7] px-4 py-3 text-[15px] text-[#6b3b00]">
              <p className="font-semibold">These two scans did not check the same things, so some differences could not be confirmed.</p>
              <ul className="mt-1 list-disc pl-5">{changes.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
            </div>)}
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Group id="new" label="New" tone="bg-[#fde7e1] text-[#7a1f0b]" icon={CircleAlert} items={changes.new} note="Found now, and the earlier scan could have found it." />
            <Group id="still" label="Still present" tone="bg-[#ffecc7] text-[#6b3b00]" icon={Sparkles} items={changes.still} note="Found in both scans." />
            <Group id="fixed" label="Fixed" tone="bg-[#dcf3e7] text-[#174a32]" icon={CheckCircle2} items={changes.fixed} note="The check ran again and no longer finds it." />
            <Group id="unverified" label="Could not verify" tone="bg-pine-100 text-pine-700" icon={CircleHelp} items={changes.unverified.map((u) => ({ title: u.finding.title, why: u.why }))} note="The checks were not the same, so it is not counted as new or fixed." />
          </div>
          <p className="sr-only">{plural(changes.new.length, 'new finding')}, {changes.still.length} still present, {changes.fixed.length} fixed, {changes.unverified.length} could not be verified.</p>
        </>)}
    </Panel>
  );
}
