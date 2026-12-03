// Before/after measurement of the read-only network guard on the real-site audit list (test/audit-real-sites.mjs).
//   before: the page loads as it did before the guard; data-sending requests are refused only while Avara activates something, and the click denylist applies, so no site ever receives
//           a send caused by our click.
//   after:  the guard as shipped.
// A site whose results differ is scanned once more each way, and only differences seen both times are reported (live sites change between visits). Raw results go to <outDir> only;
// the summary holds rule ids, outcomes and counts, never page content. Each scan is a page view of someone's site: run it sparingly.
// Run: node --experimental-strip-types scripts/guard-diff.ts <outDir>
import fs from 'node:fs';
import { scanUrl } from '../scanner/scanner.ts';
import { analyze } from '../analysis/analyze.ts';

const OUT = process.argv[2]; if (!OUT) { console.error('usage: guard-diff.ts <outDir>'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
process.on('uncaughtException', (e) => { if ((e as { syscall?: string }).syscall === 'setTypeOfService') return; console.error(e); process.exit(1); });
const SITES = [...fs.readFileSync('test/audit-real-sites.mjs', 'utf8').split('const SITES = [')[1].split('];')[0].matchAll(/'([^']+)'/g)].map((m) => m[1]);

type Run = { ok: boolean; error?: string; score: number | null; failures: string[]; review: string[]; actions: string[]; perf: string; lcp: number | null; refused: { requests: number; websockets: number } | null };
async function once(url: string, guardLoad: boolean): Promise<Run> {
  try {
    const out = await scanUrl(url, 'wcag22aa', undefined, { guardLoad, perf: true }); const a = analyze(out);
    const ids = (bucket: string) => [...new Set(a.issues.filter((i) => i.bucket === bucket).map((i) => i.ruleId))].sort();
    return { ok: true, score: a.score ?? null, failures: ids('confirmed_failure'), review: ids('needs_review'), actions: out.viewports.map((v) => `${v.name}:${v.avara?.workflow?.outcome ?? '-'}`),
      perf: out.analyzers.performance?.status ?? '-', lcp: out.perf?.median.lcp != null ? Math.round(out.perf.median.lcp) : null, refused: out.guard ? { requests: out.guard.requests, websockets: out.guard.websockets } : null };
  } catch (e) { return { ok: false, error: String((e as Error).message).split('\n')[0].slice(0, 140), score: null, failures: [], review: [], actions: [], perf: '-', lcp: null, refused: null }; }
}
const minus = (a: string[], b: string[]) => a.filter((x) => !b.includes(x));
function diff(b: Run, a: Run): string[] {
  const d: string[] = [];
  if (b.ok !== a.ok) return [`scan ${b.ok ? 'completed' : 'failed'} before, ${a.ok ? 'completed' : 'failed'} after${a.error ? ` (${a.error})` : ''}`];
  if (!a.ok) return [];
  if (b.score !== a.score) d.push(`accessibility score ${b.score} → ${a.score}`);
  for (const [name, x, y] of [['confirmed failure', b.failures, a.failures], ['needs review', b.review, a.review]] as const) {
    for (const id of minus([...y], [...x])) d.push(`+ ${name} ${id}`); for (const id of minus([...x], [...y])) d.push(`- ${name} ${id}`);
  }
  if (b.actions.join() !== a.actions.join()) d.push(`main action ${b.actions.join(' ')} → ${a.actions.join(' ')}`);
  if (b.perf !== a.perf) d.push(`performance check ${b.perf} → ${a.perf}`);
  return d;
}

const rows: { url: string; before: Run; after: Run; first: string[]; confirmed: string[] }[] = [];
for (const url of SITES) {
  const t = Date.now(); const before = await once(url, false); const after = await once(url, true); const first = diff(before, after); let confirmed = first;
  if (first.length) { const again = diff(await once(url, false), await once(url, true)); confirmed = first.filter((x) => again.includes(x)); }
  rows.push({ url, before, after, first, confirmed }); fs.writeFileSync(`${OUT}/rows.json`, JSON.stringify(rows, null, 1));
  console.log(`${url}  ${Math.round((Date.now() - t) / 1000)}s  before ${before.ok ? 'ok' : 'failed'}  after ${after.ok ? 'ok' : 'failed'}  refused ${after.refused?.requests ?? '-'}/${after.refused?.websockets ?? '-'}  differences ${first.length} (repeated ${confirmed.length})`);
}
const med = (a: number[]) => { const v = a.sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] : null; };
const both = rows.filter((r) => r.before.ok && r.after.ok);
console.log('\nSUMMARY', JSON.stringify({ sites: rows.length, completedBefore: rows.filter((r) => r.before.ok).length, completedAfter: rows.filter((r) => r.after.ok).length, sitesWithRefusals: rows.filter((r) => (r.after.refused?.requests ?? 0) + (r.after.refused?.websockets ?? 0) > 0).length,
  sitesWithRepeatedDifferences: rows.filter((r) => r.confirmed.length).length, medianLcpBeforeMs: med(both.map((r) => r.before.lcp).filter((x): x is number => x != null)), medianLcpAfterMs: med(both.map((r) => r.after.lcp).filter((x): x is number => x != null)),
  notClicked: rows.filter((r) => r.after.actions.some((x) => x.endsWith(':not_activated'))).length }));
for (const r of rows.filter((x) => x.confirmed.length)) console.log(`\n${r.url}\n  ${r.confirmed.join('\n  ')}`);
process.exit(0);
