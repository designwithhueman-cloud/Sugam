// Scores the preview-comparison reliability gate. Pure: records in, counts and a pass/fail out, so the arithmetic is tested without a browser.
// Four kinds of case: healthy (a harmless release: must say passed_both), planted (a real break: must say preview_regression every time),
// inconclusive (an unusable preview: must say inconclusive, and is counted apart so it can never hide inside "no false alarms"), existing (the
// same failure on both sides: must say existing_failure_both). A healthy release that comes back inconclusive FAILS the gate: zero false alarms
// is worthless if the answers are unusable.
export type Verdict = 'passed_both' | 'preview_regression' | 'existing_failure_both' | 'failed_differently' | 'passing_on_preview' | 'inconclusive';
export type Kind = 'healthy' | 'planted' | 'inconclusive' | 'existing';
export type Actual = Verdict | 'error';   // 'error': the comparison never finished (timeout, runner crash)
export type RunRecord = { caseId: string; kind: Kind; label: string; repeat: number; of: number; expected: Verdict; actual: Actual; comparisonId?: string; ms?: number };
export type Mismatch = RunRecord & { reason: string };
export type Counts = { runs: number; falseRegressions: number; healthyInconclusive: number; healthyOther: number; missedBreaks: number; plantedOther: number; existingMismatch: number; errors: number };
export type Report = {
  total: number; byKind: Record<Kind, number>;
  matrix: Record<string, Record<string, number>>;          // expected -> actual -> runs
  counts: Counts;
  inconclusive: { expectedAndGot: number; expectedButNot: number; unexpected: number };   // listed separately from regressions and passes
  inconsistent: { caseId: string; actuals: string[] }[];   // the same case gave different verdicts on rerun
  incomplete: { caseId: string; have: number; of: number }[];
  plantedDetectedEveryRerun: { caseId: string; detected: number; of: number }[];
  checkpoint: { afterHealthy: number; falseRegressions: number; inconclusive: number; other: number } | null;
  mismatches: Mismatch[];
  pass: boolean; failures: string[];
};

const BAD_MISS: Verdict[] = ['passed_both', 'passing_on_preview'];   // a planted break the comparison called fine

export function why(r: RunRecord): string | null {
  if (r.actual === r.expected) return null;
  if (r.actual === 'error') return 'the comparison did not finish';
  if (r.kind === 'healthy') return r.actual === 'preview_regression' ? 'false regression on a healthy release' : r.actual === 'inconclusive' ? 'healthy release came back inconclusive (unusable result)' : `healthy release gave ${r.actual}`;
  if (r.kind === 'planted') return BAD_MISS.includes(r.actual as Verdict) ? 'missed break: the planted regression was reported as fine' : r.actual === 'inconclusive' ? 'planted break came back inconclusive instead of detected' : `planted break gave ${r.actual}`;
  if (r.kind === 'inconclusive') return `expected inconclusive but got ${r.actual}`;
  return `expected existing failure on both but got ${r.actual}`;
}

export function score(records: RunRecord[], o: { checkpointAfterHealthy?: number } = {}): Report {
  const kinds: Kind[] = ['healthy', 'planted', 'inconclusive', 'existing']; const byKind = Object.fromEntries(kinds.map((k) => [k, records.filter((r) => r.kind === k).length])) as Record<Kind, number>;
  const matrix: Report['matrix'] = {}; for (const r of records) { (matrix[r.expected] ??= {})[r.actual] = (matrix[r.expected][r.actual] ?? 0) + 1; }
  const mismatches: Mismatch[] = []; for (const r of records) { const reason = why(r); if (reason) mismatches.push({ ...r, reason }); }
  const c: Counts = { runs: records.length, falseRegressions: 0, healthyInconclusive: 0, healthyOther: 0, missedBreaks: 0, plantedOther: 0, existingMismatch: 0, errors: 0 };
  for (const m of mismatches) {
    if (m.actual === 'error') c.errors++;
    else if (m.kind === 'healthy') { if (m.actual === 'preview_regression') c.falseRegressions++; else if (m.actual === 'inconclusive') c.healthyInconclusive++; else c.healthyOther++; }
    else if (m.kind === 'planted') { if (BAD_MISS.includes(m.actual as Verdict)) c.missedBreaks++; else c.plantedOther++; }
    else if (m.kind === 'existing') c.existingMismatch++;
  }
  const inconclusive = { expectedAndGot: records.filter((r) => r.expected === 'inconclusive' && r.actual === 'inconclusive').length, expectedButNot: records.filter((r) => r.expected === 'inconclusive' && r.actual !== 'inconclusive').length, unexpected: records.filter((r) => r.expected !== 'inconclusive' && r.actual === 'inconclusive').length };
  const ids = [...new Set(records.map((r) => r.caseId))];
  const inconsistent = ids.map((id) => ({ caseId: id, actuals: [...new Set(records.filter((r) => r.caseId === id).map((r) => r.actual))] })).filter((x) => x.actuals.length > 1);
  const incomplete = ids.map((id) => { const rs = records.filter((r) => r.caseId === id); return { caseId: id, have: rs.length, of: rs[0].of }; }).filter((x) => x.have !== x.of);
  const plantedDetectedEveryRerun = ids.filter((id) => records.find((r) => r.caseId === id)!.kind === 'planted').map((id) => { const rs = records.filter((r) => r.caseId === id); return { caseId: id, detected: rs.filter((r) => r.actual === 'preview_regression').length, of: rs[0].of }; });
  let checkpoint: Report['checkpoint'] = null;
  if (o.checkpointAfterHealthy) { const h = records.filter((r) => r.kind === 'healthy').slice(0, o.checkpointAfterHealthy); checkpoint = { afterHealthy: h.length, falseRegressions: h.filter((r) => r.actual === 'preview_regression').length, inconclusive: h.filter((r) => r.actual === 'inconclusive').length, other: h.filter((r) => r.actual !== 'passed_both' && r.actual !== 'preview_regression' && r.actual !== 'inconclusive').length }; }
  const failures: string[] = [];
  if (c.falseRegressions) failures.push(`${c.falseRegressions} false regression(s) on healthy releases`);
  if (c.healthyInconclusive) failures.push(`${c.healthyInconclusive} healthy release(s) came back inconclusive (unusable)`);
  if (c.healthyOther) failures.push(`${c.healthyOther} healthy release(s) gave another wrong verdict`);
  if (c.missedBreaks) failures.push(`${c.missedBreaks} planted break(s) missed`);
  if (c.plantedOther) failures.push(`${c.plantedOther} planted break(s) not reported as a regression`);
  if (inconclusive.expectedButNot) failures.push(`${inconclusive.expectedButNot} unavailable/blocked run(s) did not come back inconclusive`);
  if (c.existingMismatch) failures.push(`${c.existingMismatch} existing-failure run(s) misreported`);
  if (c.errors) failures.push(`${c.errors} comparison(s) did not finish`);
  if (inconsistent.length) failures.push(`${inconsistent.length} case(s) gave different verdicts on rerun`);
  if (incomplete.length) failures.push(`${incomplete.length} case(s) have fewer runs than planned`);
  if (!records.length) failures.push('no runs recorded');
  return { total: records.length, byKind, matrix, counts: c, inconclusive, inconsistent, incomplete, plantedDetectedEveryRerun, checkpoint, mismatches, pass: failures.length === 0, failures };
}

const q = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const resultsCsv = (rs: RunRecord[]) => ['case,kind,label,repeat,of,expected,actual,match,comparison_id,ms', ...rs.map((r) => [r.caseId, r.kind, r.label, r.repeat, r.of, r.expected, r.actual, r.actual === r.expected, r.comparisonId ?? '', r.ms ?? ''].map(q).join(','))].join('\n') + '\n';
export const mismatchesCsv = (ms: Mismatch[]) => ['case,kind,repeat,expected,actual,reason,comparison_id', ...ms.map((m) => [m.caseId, m.kind, m.repeat, m.expected, m.actual, m.reason, m.comparisonId ?? ''].map(q).join(','))].join('\n') + '\n';

export type Extras = { pass: boolean; alertFailures: string[];
  alerts: { healthyPhaseAlerts: number; failureAlerts: number; recoveryAlerts: number; duplicates: number; incidentsOpened: number; recovered: number; stillOpen: number; deliveries: number; attempts: number };
  inconclusiveRuns: { caseId: string; repeat: number; expected: string; comparisonId: string; reason: string }[] };
export function reportMarkdown(rep: Report, meta: { runId: string; startedAt: string; minutes: number }, extras?: Extras): string {
  const L: string[] = []; const c = rep.counts;
  L.push(`# Reliability gate: ${(extras ? extras.pass : rep.pass) ? 'PASS' : 'FAIL'}`, '', `Run ${meta.runId}, started ${meta.startedAt}, ${meta.minutes.toFixed(1)} minutes. Fixture sites only, a disposable database, no real site touched.`, '');
  L.push(`Runs: ${rep.total} (healthy ${rep.byKind.healthy}, planted ${rep.byKind.planted}, unavailable/blocked ${rep.byKind.inconclusive}, existing failure ${rep.byKind.existing}).`, '');
  if (rep.failures.length) L.push('## Why it failed', '', ...rep.failures.map((f) => `- ${f}`), '');
  L.push('## Expected vs actual (runs)', '', '| expected \\ actual | ' + ['passed_both', 'preview_regression', 'existing_failure_both', 'failed_differently', 'passing_on_preview', 'inconclusive', 'error'].join(' | ') + ' |', '|---|' + '---|'.repeat(7));
  for (const e of Object.keys(rep.matrix)) L.push(`| ${e} | ` + ['passed_both', 'preview_regression', 'existing_failure_both', 'failed_differently', 'passing_on_preview', 'inconclusive', 'error'].map((a) => rep.matrix[e][a] ?? 0).join(' | ') + ' |');
  L.push('', '## Counts', '', `- False regressions (healthy release called a regression): ${c.falseRegressions}`, `- Healthy releases that came back inconclusive (unusable): ${c.healthyInconclusive}`, `- Healthy releases with another wrong verdict: ${c.healthyOther}`, `- Missed breaks (planted regression reported as fine): ${c.missedBreaks}`, `- Planted breaks not reported as a regression, other: ${c.plantedOther}`, `- Inconsistent cases (different verdict on rerun): ${rep.inconsistent.length}`, `- Comparisons that did not finish: ${c.errors}`, '');
  L.push('## Inconclusive runs (counted apart)', '', `- Expected inconclusive and got it: ${rep.inconclusive.expectedAndGot}`, `- Expected inconclusive but got something else: ${rep.inconclusive.expectedButNot}`, `- Inconclusive where a verdict was expected (healthy, planted or existing): ${rep.inconclusive.unexpected}`, '');
  if (rep.checkpoint) L.push('## Checkpoint', '', `After healthy release ${rep.checkpoint.afterHealthy}: false regressions ${rep.checkpoint.falseRegressions}, inconclusive ${rep.checkpoint.inconclusive}, other wrong ${rep.checkpoint.other}.`, '');
  L.push('## Planted breaks, detected on every rerun', '', ...rep.plantedDetectedEveryRerun.map((p) => `- ${p.caseId}: ${p.detected} of ${p.of}`), '');
  L.push('## Mismatches', '', ...(rep.mismatches.length ? rep.mismatches.map((m) => `- ${m.caseId} (repeat ${m.repeat}/${m.of}): expected ${m.expected}, got ${m.actual}. ${m.reason}.`) : ['None.']), '');
  if (extras) {
    const a = extras.alerts;
    L.push('## Every inconclusive run', '', ...(extras.inconclusiveRuns.length ? [`${extras.inconclusiveRuns.length} runs, listed once each (a healthy release that is inconclusive fails the gate):`, ...extras.inconclusiveRuns.map((x) => `- ${x.caseId} (repeat ${x.repeat}): expected ${x.expected}. ${x.reason} Comparison ${x.comparisonId}.`)] : ['None.']), '');
    L.push('## Alert delivery (the incident engine, one webhook channel, a local receiver)', '', `- Alerts during the 20 healthy releases (false alerts): ${a.healthyPhaseAlerts}`, `- Incidents opened: ${a.incidentsOpened}; recovered: ${a.recovered}; still open: ${a.stillOpen}`, `- Failure alerts received: ${a.failureAlerts}; recovery alerts received: ${a.recoveryAlerts}; delivered: ${a.deliveries} (${a.attempts} attempts); received more than once: ${a.duplicates}`, ...(extras.alertFailures.length ? ['', 'Problems:', ...extras.alertFailures.map((f) => `- ${f}`)] : ['- Every incident opened with exactly one failure alert and recovered with exactly one recovery alert.']), '');
    L.push('## Evidence', '', '- **Fixture evidence:** everything above: fixture sites, a disposable database, a local receiver.', '- **Real-release evidence:** none. No real deployment has been run through the gate.', '- **Full test suite:** reported separately, on the commit this gate ran on.', '');
  }
  return L.join('\n');
}
