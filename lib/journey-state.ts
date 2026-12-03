// What is true about a journey now. A scan's verdict is history once something newer was proven: a verified fix, or a later run of the saved journey.
// Every screen that says "broken" or "works" (Overview, Journeys, workspace home, Ready to launch) asks this, so they cannot disagree. Pure: no database.
type When = string | Date | null | undefined;
export type Now = { verdict: string | null; fixed: boolean; source: 'scan' | 'fix' | 'run'; at: When };
const t = (d: When) => (d ? +new Date(d) : 0);

export function stateNow(o: { verdict: string | null; checkedAt: When; repair?: { outcome: string | null; finishedAt?: When; startedAt?: When } | null; run?: { status: string; at: When } | null }): Now {
  let out: Now = { verdict: o.verdict, fixed: false, source: 'scan', at: o.checkedAt };
  const proven = o.repair?.finishedAt ?? o.repair?.startedAt;
  if (o.repair?.outcome === 'fixed_clean' && t(proven) >= t(out.at)) out = { verdict: 'works', fixed: false, source: 'fix', at: proven };   // only a clean verification: the target works and the neighbour still does
  if (o.run && (o.run.status === 'passed' || o.run.status === 'failed') && t(o.run.at) > t(out.at)) out = { verdict: o.run.status === 'passed' ? 'works' : 'broken', fixed: false, source: 'run', at: o.run.at };
  return { ...out, fixed: o.verdict === 'broken' && out.verdict === 'works' };
}
