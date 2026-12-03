// Fast checks for the reliability gate's scorer (the slow benchmark itself is `npm run reliability`, outside test:all).
// Run: node --experimental-strip-types test/reliability-score.mjs
const { score, why, resultsCsv, mismatchesCsv, reportMarkdown } = await import('../lib/reliability/score.ts');
let pass = 0, fail = 0; const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('FAIL', m, x); } };
const R = (caseId, kind, expected, actual, repeat = 1, of = 1) => ({ caseId, kind, label: caseId, repeat, of, expected, actual });
const good = () => [...Array.from({ length: 20 }, (_, i) => R(`h${i + 1}`, 'healthy', 'passed_both', 'passed_both')),
  ...['cal', 'link', 'moved', 'fallback'].flatMap((id) => [1, 2, 3].map((n) => R(id, 'planted', 'preview_regression', 'preview_regression', n, 3))),
  ...['down', 'blocked'].flatMap((id) => [1, 2, 3].map((n) => R(id, 'inconclusive', 'inconclusive', 'inconclusive', n, 3))), ...[1, 2, 3].map((n) => R('existing', 'existing', 'existing_failure_both', 'existing_failure_both', n, 3))];
const swap = (rs, id, n, actual) => rs.map((r) => (r.caseId === id && r.repeat === n ? { ...r, actual } : r));

{ const r = score(good(), { checkpointAfterHealthy: 10 }); ok(r.pass && r.failures.length === 0 && r.total === 41, 'a clean run passes', JSON.stringify(r.failures));
  ok(r.counts.falseRegressions === 0 && r.counts.missedBreaks === 0 && r.inconsistent.length === 0 && r.mismatches.length === 0, 'clean run: no false regressions, misses, inconsistencies or mismatches');
  ok(r.inconclusive.expectedAndGot === 6 && r.inconclusive.unexpected === 0 && r.inconclusive.expectedButNot === 0, 'expected inconclusive runs are counted apart (6) and none is unexpected');
  ok(r.checkpoint && r.checkpoint.afterHealthy === 10 && r.checkpoint.falseRegressions === 0, 'the checkpoint tallies the first 10 healthy releases');
  ok(r.plantedDetectedEveryRerun.every((p) => p.detected === 3 && p.of === 3) && r.matrix.preview_regression.preview_regression === 12, 'planted breaks: 3 of 3 detected each; matrix counts 12'); }
{ const r = score(swap(good(), 'h7', 1, 'preview_regression')); ok(!r.pass && r.counts.falseRegressions === 1 && r.mismatches.length === 1 && /false regression/.test(r.mismatches[0].reason), 'one false regression fails the gate and is named'); }
{ const r = score(swap(good(), 'h3', 1, 'inconclusive')); ok(!r.pass && r.counts.healthyInconclusive === 1 && r.counts.falseRegressions === 0 && r.inconclusive.unexpected === 1, 'a healthy release that is inconclusive fails the gate even with zero false regressions'); }
{ const r = score(swap(good(), 'h4', 1, 'existing_failure_both')); ok(!r.pass && r.counts.healthyOther === 1, 'any other wrong verdict on a healthy release fails'); }
{ const r = score(swap(good(), 'cal', 2, 'passed_both')); ok(!r.pass && r.counts.missedBreaks === 1 && r.inconsistent.length === 1 && r.inconsistent[0].caseId === 'cal' && r.plantedDetectedEveryRerun.find((p) => p.caseId === 'cal').detected === 2, 'a planted break missed once: missed break, inconsistent rerun, 2 of 3 detected'); }
{ const r = score(good().map((x) => (x.caseId === 'link' ? { ...x, actual: 'inconclusive' } : x))); ok(!r.pass && r.counts.plantedOther === 3 && r.counts.missedBreaks === 0 && r.inconsistent.length === 0, 'a break that is consistently called inconclusive is not "missed" but still fails'); }
{ const r = score(swap(good(), 'down', 1, 'preview_regression')); ok(!r.pass && r.inconclusive.expectedButNot === 1 && r.inconsistent.length === 1, 'an unavailable preview called a regression fails and is reported as expectedButNot'); }
{ const r = score(swap(good(), 'existing', 3, 'preview_regression')); ok(!r.pass && r.counts.existingMismatch === 1, 'an existing failure misreported fails'); }
{ const r = score(swap(good(), 'moved', 1, 'error')); ok(!r.pass && r.counts.errors === 1 && r.counts.missedBreaks === 0, 'a comparison that did not finish is an error, not a pass or a miss'); }
{ const r = score(good().filter((x) => !(x.caseId === 'cal' && x.repeat === 3))); ok(!r.pass && r.incomplete.length === 1 && r.incomplete[0].have === 2, 'a missing rerun is reported as incomplete and fails'); }
ok(!score([]).pass, 'no runs is not a pass');
ok(why(R('x', 'healthy', 'passed_both', 'passed_both')) === null && /did not finish/.test(why(R('x', 'planted', 'preview_regression', 'error'))), 'why(): null for a match, a reason for a mismatch');
{ const rs = swap(good(), 'h2', 1, 'preview_regression'); const r = score(rs); const csv = resultsCsv(rs).split('\n'), mm = mismatchesCsv(r.mismatches).split('\n');
  ok(csv.length === 43 && csv[0].startsWith('case,kind') && csv.filter((l) => l.includes(',false,')).length === 1, 'results.csv has a header, one row per run, one non-matching row');
  ok(mm.length === 3 && /false regression/.test(mm[1]), 'mismatches.csv lists just the mismatch with its reason');
  const md = reportMarkdown(r, { runId: 't', startedAt: 'now', minutes: 1.5 }); ok(/# Reliability gate: FAIL/.test(md) && /False regressions[^\n]*: 1/.test(md) && /counted apart/.test(md), 'the report states FAIL, the false-regression count and the separate inconclusive section'); }
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
