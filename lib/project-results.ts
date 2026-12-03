// What a project's Results view needs beyond one report: what changed since the last check of the SAME page, and where the journeys stand.
//   - A finding is "Fixed" only when the check that would have found it demonstrably ran again: the two scans are of the same page and
//     environment, used the same standard and screen sizes, and no analyzer ran in one scan and not the other (or failed in either). A rescan's
//     own probe result (rescan_outcomes), which re-checks that very finding, takes precedence. Anything else is "Could not verify", never "Fixed".
//   - "New" follows the same rule: a finding that is new only counts as new when the earlier scan could have found it.
//   - The first completed scan of a page is a baseline: no change counts at all.
//   - Page scores and journey verdicts are separate things and are never merged here.
import { latestCheck, checkView } from './flows/auto.ts';
import { stateNow, type Now } from './journey-state.ts';
import { and, desc, eq, inArray, isNull, lt, ne } from 'drizzle-orm';
import { getDb, schema } from './db/index.ts';
import { listRuns } from './flows/service.ts';
import { strictScores } from './score-display.ts';

/** The same page: host, path, no query or hash, no trailing slash, no leading www. */
export function pageKey(u: string | null | undefined): string {
  try { const x = new URL(u ?? ''); return x.host.toLowerCase().replace(/^www\./, '') + (x.pathname.replace(/\/+$/, '') || '').toLowerCase(); } catch { return ''; }
}

export type Cov = { standard: string; viewports: string[]; analyzers: Record<string, string> | null };
export const coverageOf = (s: { standard: string; engine: { viewports: string[] } | null; analyzers: Record<string, { status: string }> | null }): Cov | null =>
  s.engine?.viewports ? { standard: s.standard, viewports: [...s.engine.viewports].sort(), analyzers: s.analyzers ? Object.fromEntries(Object.entries(s.analyzers).map(([k, v]) => [k, v.status])) : null } : null;

/** Whether two scans checked the same things, so a finding missing from one can be trusted as gone. `reasons` says why not, in plain words. */
export function comparable(a: Cov | null, b: Cov | null): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!a || !b) return { ok: false, reasons: ['What was checked was not recorded for one of the scans.'] };
  if (a.standard !== b.standard) reasons.push('The accessibility standard was different.');
  if (a.viewports.join('|') !== b.viewports.join('|')) reasons.push('The screen sizes checked were different.');
  if (!a.analyzers || !b.analyzers) reasons.push('Which checks ran was not recorded for one of the scans.');
  else for (const k of new Set([...Object.keys(a.analyzers), ...Object.keys(b.analyzers)])) {
    const x = a.analyzers[k] ?? 'missing', y = b.analyzers[k] ?? 'missing';
    if (x === 'failed' || y === 'failed') reasons.push(`The ${k} check did not finish in ${x === 'failed' && y === 'failed' ? 'either scan' : x === 'failed' ? 'the earlier scan' : 'the latest scan'}.`);
    else if ((x === 'ok') !== (y === 'ok')) reasons.push(`The ${k} check ran in ${x === 'ok' ? 'the earlier scan only' : 'the latest scan only'}.`);
  }
  return { ok: reasons.length === 0, reasons };
}

export type F = { id: string; fingerprint: string; title: string; severity: string; affects: string };
export type Outcome = 'fixed' | 'still_present' | 'could_not_verify';
export type Diff = { new: F[]; still: F[]; fixed: F[]; unverified: { finding: F; why: string }[] };

/** Pure: sorts findings of the earlier and the latest scan of one page into New, Still present, Fixed and Could not verify. */
export function diffFindings(prev: F[], next: F[], cmp: { ok: boolean; reasons: string[] }, outcomes: Map<string, Outcome> = new Map()): Diff {
  const uniq = (xs: F[]) => [...new Map(xs.map((f) => [f.fingerprint, f])).values()];
  const p = uniq(prev), n = uniq(next); const pf = new Set(p.map((f) => f.fingerprint)), nf = new Set(n.map((f) => f.fingerprint));
  const out: Diff = { new: [], still: [], fixed: [], unverified: [] }; const why = cmp.reasons[0] ?? 'The checks were not the same in both scans.';
  for (const f of n) { if (pf.has(f.fingerprint)) out.still.push(f); else if (cmp.ok) out.new.push(f); else out.unverified.push({ finding: f, why: `Could not tell whether this is new. ${why}` }); }
  for (const f of p) {
    if (nf.has(f.fingerprint)) continue;
    const o = outcomes.get(f.id);   // the rescan's own re-check of this very finding
    if (o === 'fixed') out.fixed.push(f); else if (o === 'still_present') out.still.push(f); else if (o === 'could_not_verify') out.unverified.push({ finding: f, why: 'The re-check could not confirm whether this is fixed.' });
    else if (cmp.ok) out.fixed.push(f); else out.unverified.push({ finding: f, why: `Could not confirm this is fixed. ${why}` });
  }
  return out;
}

export type Changes =
  | { state: 'baseline'; scanId: string }
  | ({ state: 'compared'; fromScanId: string; toScanId: string; fromAt: Date | null; comparable: boolean; reasons: string[] } & Diff);

/** What changed between this completed scan and the completed scan before it of the same page and environment. */
export async function projectChanges(scanId: string): Promise<Changes | null> {
  const db = await getDb();
  const [cur] = await db.select().from(schema.scans).where(eq(schema.scans.id, scanId)); if (!cur || cur.status !== 'completed' || !cur.projectId) return null;
  const key = pageKey(cur.finalUrl || cur.url);
  const earlier = await db.select().from(schema.scans).where(and(eq(schema.scans.projectId, cur.projectId), eq(schema.scans.status, 'completed'), eq(schema.scans.environment, cur.environment), ne(schema.scans.id, cur.id), lt(schema.scans.completedAt, cur.completedAt ?? new Date()))).orderBy(desc(schema.scans.completedAt)).limit(30);
  const prev = earlier.find((s) => pageKey(s.finalUrl || s.url) === key);
  if (!prev) return { state: 'baseline', scanId: cur.id };
  const load = async (id: string): Promise<F[]> => (await db.select().from(schema.findings).where(and(eq(schema.findings.scanId, id), ne(schema.findings.bucket, 'verified_pass')))).map((f) => ({ id: f.id, fingerprint: f.fingerprint, title: f.title, severity: f.severity, affects: f.affects }));
  const [a, b] = [await load(prev.id), await load(cur.id)];
  const outcomes = new Map<string, Outcome>();
  if (cur.rescanOf === prev.id) for (const o of await db.select().from(schema.rescanOutcomes).where(eq(schema.rescanOutcomes.scanId, cur.id))) outcomes.set(o.findingId, o.outcome as Outcome);
  const cmp = comparable(coverageOf(prev), coverageOf(cur));
  return { state: 'compared', fromScanId: prev.id, toScanId: cur.id, fromAt: prev.completedAt, comparable: cmp.ok, reasons: cmp.reasons, ...diffFindings(a, b, cmp, outcomes) };
}

/** What the latest scan's journey check says now (a verified fix counts), by saved journey and as the journeys still broken. */
export async function scanEvidence(projectId: string) {
  const byFlow = new Map<string, Now>(); const broken: { key: string; title: string; at: string | Date | null | undefined }[] = [];
  const row = await latestCheck(projectId); const view = row ? await checkView(row) : null;
  for (const j of view?.journeys ?? []) {
    if (j.status !== 'done') continue;
    const now = stateNow({ verdict: j.verdict, checkedAt: j.finishedAt ?? view!.at, repair: j.repair });
    if (j.savedFlow) byFlow.set(j.savedFlow.id, now);
    if (now.verdict === 'broken') broken.push({ key: j.key, title: j.journey.title, at: now.at });
  }
  return { byFlow, broken };
}

export type JourneyRow = { id: string; name: string; status: 'passed' | 'failed' | 'blocked' | 'error' | 'running' | 'never'; at: Date | null; newlyBroken: boolean };
/** Each saved journey's latest ordinary run. A comparison's two halves are not runs of the journey itself. */
export async function journeySummary(projectId: string): Promise<JourneyRow[]> {
  const db = await getDb(); const flows = await db.select().from(schema.flows).where(eq(schema.flows.projectId, projectId)); const out: JourneyRow[] = []; const scanned = await scanEvidence(projectId);
  for (const f of flows) {
    const runs = await listRuns(f.id); const last = runs[0]; const done = runs.filter((r) => r.status !== 'running');
    const st = (last?.status ?? 'never') as JourneyRow['status'];
    const before = done.length > 1 && last?.status !== 'running' ? done[1] : done.find((r) => r.id !== last?.id);
    const at = last ? last.finishedAt ?? last.startedAt : null; const own = ['passed', 'failed', 'blocked', 'error', 'running'].includes(st) ? st : 'never';
    // The latest page scan replays journeys too; when that (or a verified fix) is newer than the journey's own last run, it is what is true now.
    const ev = scanned.byFlow.get(f.id); const newer = !!ev && own !== 'running' && (!at || +new Date(ev.at!) > +new Date(at));
    const status = newer ? (ev!.verdict === 'works' ? 'passed' : ev!.verdict === 'broken' ? 'failed' : 'blocked') : own;
    out.push({ id: f.id, name: f.name, status, at: newer ? new Date(ev!.at!) : at, newlyBroken: !newer && (st === 'failed') && before?.status === 'passed' });
  }
  return out.sort((a, b) => Number(b.newlyBroken) - Number(a.newlyBroken) || a.name.localeCompare(b.name));
}

/** A scan still in flight for this project, and the most recent failed scan when it is newer than the latest completed one. */
export async function scanStates(projectId: string) {
  const db = await getDb();
  const [running] = await db.select().from(schema.scans).where(and(eq(schema.scans.projectId, projectId), inArray(schema.scans.status, ['queued', 'running']))).orderBy(desc(schema.scans.createdAt)).limit(1);
  const [lastDone] = await db.select({ at: schema.scans.completedAt }).from(schema.scans).where(and(eq(schema.scans.projectId, projectId), eq(schema.scans.status, 'completed'))).orderBy(desc(schema.scans.completedAt)).limit(1);
  const [failed] = await db.select().from(schema.scans).where(and(eq(schema.scans.projectId, projectId), eq(schema.scans.status, 'failed'))).orderBy(desc(schema.scans.createdAt)).limit(1);
  return { running: running ?? null, failed: failed && (!lastDone?.at || +(failed.completedAt ?? failed.createdAt) > +lastDone.at) ? failed : null };
}

export type HistoryEntry =
  | { kind: 'scan'; id: string; at: Date; status: string; environment: string; page: string; score: number | null; findings: number | null; error: string | null }
  | { kind: 'journey'; id: string; at: Date; flowId: string; flowName: string; status: string; version: number; error: string | null; result: unknown }
  | { kind: 'comparison'; id: string; at: Date; flowId: string; flowName: string; status: string; verdict: string | null; headline: string | null; detail: string | null; sides: { published: string | null; preview: string | null }; deploymentId: string | null };

/** Everything that happened to a project, newest first: scans, journey reruns and comparisons (manual or triggered by a deployment). A score and a journey verdict are separate entries. */
export async function projectHistory(projectId: string, limit = 60): Promise<HistoryEntry[]> {
  const db = await getDb(); const out: HistoryEntry[] = [];
  const scans = await db.select().from(schema.scans).where(eq(schema.scans.projectId, projectId)).orderBy(desc(schema.scans.createdAt)).limit(limit);
  const shown = await strictScores(scans.map((x) => ({ id: x.id, status: x.status })));   // the same score the overview shows, never a different number for the same scan
  for (const s of scans) out.push({ kind: 'scan', id: s.id, at: s.completedAt ?? s.createdAt, status: s.status, environment: s.environment, page: pageKey(s.finalUrl || s.url) || s.url, score: shown[s.id]?.score ?? null, findings: s.summary?.confirmedIssues ?? null, error: s.error?.message ?? null });
  const flows = await db.select({ id: schema.flows.id, name: schema.flows.name }).from(schema.flows).where(eq(schema.flows.projectId, projectId)); const name = new Map(flows.map((f) => [f.id, f.name]));
  if (flows.length) {
    const ids = flows.map((f) => f.id);
    for (const r of await db.select().from(schema.flowRuns).where(and(inArray(schema.flowRuns.flowId, ids), isNull(schema.flowRuns.environment))).orderBy(desc(schema.flowRuns.startedAt)).limit(limit))
      out.push({ kind: 'journey', id: r.id, at: r.finishedAt ?? r.startedAt, flowId: r.flowId, flowName: name.get(r.flowId) ?? 'Journey', status: r.status, version: r.version, error: r.error, result: r.result });
    for (const c of await db.select().from(schema.flowComparisons).where(inArray(schema.flowComparisons.flowId, ids)).orderBy(desc(schema.flowComparisons.createdAt)).limit(limit)) {
      let deploymentId: string | null = null; if (c.deploymentEventId) { const [e] = await db.select({ d: schema.deploymentEvents.deploymentId }).from(schema.deploymentEvents).where(eq(schema.deploymentEvents.id, c.deploymentEventId)); deploymentId = e?.d ?? null; }
      const d = c.detail as { headline?: string; detail?: string; published?: { failure?: string | null; inconclusive?: string | null }; preview?: { failure?: string | null; inconclusive?: string | null } } | null;
      out.push({ kind: 'comparison', id: c.id, at: c.finishedAt ?? c.createdAt, flowId: c.flowId, flowName: name.get(c.flowId) ?? 'Journey', status: c.status, verdict: c.verdict, headline: d?.headline ?? null, detail: d?.detail ?? null,
        sides: { published: d?.published?.inconclusive ?? d?.published?.failure ?? null, preview: d?.preview?.inconclusive ?? d?.preview?.failure ?? null }, deploymentId });
    }
  }
  return out.sort((a, b) => +b.at - +a.at).slice(0, limit);
}
