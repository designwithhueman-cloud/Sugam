// M3 "Verify repair": after a person applies the fix for a broken journey, replay the SAME journey (the same approved version, or the discovered path when none is approved) and one
// ADJACENT journey that worked in the same check. The comparison says whether the target is fixed and whether the neighbour is newly failing, so a fix that mends one journey and
// breaks another is caught before it is published.
//   One verification runs at a time per journey result (a unique partial index), so a double click, a refresh or a second tab returns the running one. A busy worker is waited for with
//   the same bounded retry the automatic check uses; if the wait runs out the repair ends as "could not verify" and is never judged. A restart marks a running one interrupted: pressing
//   the button again starts one new verification, never a duplicate.
import { setTimeout as sleep } from 'node:timers/promises';
import { and, asc, desc, eq, inArray, isNull, lt, or } from 'drizzle-orm';
import { getDb, schema } from '../db/index.ts';
import { parseFlow, type Flow, type FlowRun, type Journey } from '../../packages/contracts/index.ts';
import { compareRuns, settleRun } from '../../packages/flow-engine/insights.ts';
import { runOnWorker, WorkerError } from './worker.ts';
import { savedJourneys, definitionFor } from './discovery.ts';
import { takeRunSlot } from './service.ts';
import { pickAdjacent, repairOutcome, OUTCOME_TEXT, describeFailure, journeyOfFlow } from './journey-fix.ts';
import { isTool } from '../builders.ts';
import { logError, redactDeep } from '../security/redact.ts';

export const REPAIR_BUSY_TEXT = 'Worker busy — verification could not finish.';
const busyTries = () => Number(process.env.AUTO_BUSY_TRIES) || 6; const busyWait = () => Number(process.env.AUTO_BUSY_WAIT_MS) || 10_000;
type Fail = { ok: false; status: number; error: string; message: string };
const fail = (status: number, error: string, message: string): Fail => ({ ok: false, status, error, message });
export type RepairRow = typeof schema.journeyRepairs.$inferSelect;

async function whenFree<T>(call: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) { try { return await call(); } catch (e) { if (!(e instanceof WorkerError) || e.code !== 'busy' || i >= busyTries() - 1) throw e; await sleep(busyWait()); } }
}

/** A flow definition exactly as a given approved version held it. A repair is judged against the version that failed, never the newest: loosening what success means after a failure must not turn the failure into a pass. */
async function versionDef(flowId: string, version: number): Promise<Flow | null> {
  const db = await getDb(); const [v] = await db.select({ d: schema.flowVersions.definition }).from(schema.flowVersions).where(and(eq(schema.flowVersions.flowId, flowId), eq(schema.flowVersions.version, version)));
  const p = v ? parseFlow({ ...(v.d as object), id: 'repair' }) : null; return p?.ok ? p.flow : null;
}
const currentVersion = async (flowId: string | null | undefined) => { if (!flowId) return null; const db = await getDb(); const [f] = await db.select({ v: schema.flows.version }).from(schema.flows).where(eq(schema.flows.id, flowId)); return f?.v ?? null; };

/** Starts a verification for one broken journey result, or returns the one already running. */
export async function startRepair(projectId: string, journeyRunId: string, userId: string, tool: string): Promise<{ ok: true; repairId: string; already: boolean } | Fail> {
  if (!/^[0-9a-f-]{36}$/i.test(journeyRunId)) return fail(404, 'not_found', 'Journey not found.');
  if (!isTool(tool)) return fail(400, 'unknown_tool', 'Pick the tool you fixed this in.');
  const db = await getDb(); const [kid] = await db.select().from(schema.scanJourneyRuns).where(eq(schema.scanJourneyRuns.id, journeyRunId));
  const [check] = kid ? await db.select().from(schema.scanJourneyChecks).where(eq(schema.scanJourneyChecks.id, kid.checkId)) : [];
  if (!kid || !check || check.projectId !== projectId) return fail(404, 'not_found', 'Journey not found.');
  if (kid.status !== 'done' || kid.verdict !== 'broken') return fail(409, 'not_broken', 'Only a journey that failed can be verified after a repair.');
  const [running] = await db.select({ id: schema.journeyRepairs.id }).from(schema.journeyRepairs).where(and(eq(schema.journeyRepairs.journeyRunId, kid.id), eq(schema.journeyRepairs.status, 'running')));
  if (running) return { ok: true, repairId: running.id, already: true };
  if (!takeRunSlot(userId) || !takeRunSlot(userId)) return fail(429, 'rate_limited', 'Too many journey runs. Please wait a few minutes.');   // a verification is two replays
  const ins = await db.insert(schema.journeyRepairs).values({ projectId, journeyRunId: kid.id, journeyKey: kid.journeyKey, tool, createdBy: userId }).onConflictDoNothing().returning({ id: schema.journeyRepairs.id });
  if (!ins.length) { const [r] = await db.select({ id: schema.journeyRepairs.id }).from(schema.journeyRepairs).where(and(eq(schema.journeyRepairs.journeyRunId, kid.id), eq(schema.journeyRepairs.status, 'running'))); return r ? { ok: true, repairId: r.id, already: true } : fail(409, 'conflict', 'Try again.'); }
  void finishRepair(ins[0].id);
  return { ok: true, repairId: ins[0].id, already: false };
}

/** What a verification replays and compares against, whichever way it was started (a scan's journey result, or a saved flow). */
type Plan = { judged: { version: number | null; current: number | null }; extra?: Record<string, unknown>; recordRunFor?: { userId: string | null }; before: FlowRun; target: { flow: Flow; flowId: string | null; version: number | null }; adj: { key: string; title: string; before: FlowRun; flow: Flow } | null };

async function finishRepair(id: string): Promise<void> {
  const db = await getDb(); const t = schema.journeyRepairs;
  try {
    const [row] = await db.select().from(t).where(eq(t.id, id));
    const plan = row.journeyRunId ? await planForScanJourney(row) : await planForFlow(row);
    if (!plan) return void (await db.update(t).set({ status: 'done', finishedAt: new Date(), outcome: 'could_not_verify', message: 'This journey can no longer be replayed.' }).where(eq(t.id, id)));
    await execute(id, plan);
  } catch (e) { logError(`journey repair failed ${id}`, e); await db.update(t).set({ status: 'error', outcome: 'could_not_verify', message: 'The verification could not be completed.', finishedAt: new Date() }).where(eq(t.id, id)).catch(() => {}); }
}

async function planForScanJourney(row: RepairRow): Promise<Plan | null> {
  const db = await getDb(); const [kid] = await db.select().from(schema.scanJourneyRuns).where(eq(schema.scanJourneyRuns.id, row.journeyRunId!));
  const [check] = await db.select().from(schema.scanJourneyChecks).where(eq(schema.scanJourneyChecks.id, kid.checkId)); const [scan] = await db.select({ url: schema.scans.url }).from(schema.scans).where(eq(schema.scans.id, check.scanId));
  const startUrl = check.startUrl ?? scan?.url ?? ''; const kids = await db.select().from(schema.scanJourneyRuns).where(eq(schema.scanJourneyRuns.checkId, check.id)).orderBy(asc(schema.scanJourneyRuns.position));
  // The journey as it was replayed (its stored steps carry the success conditions that failed), not the newest approved version.
  const own = (k: typeof kid) => { const j = k.journey as unknown as Journey; const d = parseFlow({ ...definitionFor({ startUrl }, j, j.title), id: 'repair' }); return d.ok ? d.flow : null; };
  const flow = own(kid); if (!flow) return null;
  const adjRow = pickAdjacent(kids.map((k) => ({ key: k.journeyKey, position: k.position, status: k.status, verdict: k.verdict, row: k })), kid.journeyKey)?.row ?? null; const af = adjRow ? own(adjRow) : null;
  const approved = (await savedJourneys(row.projectId))[(kid.journey as unknown as Journey).key];
  return { judged: { version: kid.flowVersion, current: await currentVersion(approved?.flowId) }, before: kid.result as unknown as FlowRun, target: { flow, flowId: kid.savedFlowId ?? approved?.flowId ?? null, version: kid.flowVersion },
    adj: adjRow && af ? { key: adjRow.journeyKey, title: (adjRow.journey as unknown as Journey).title, before: adjRow.result as unknown as FlowRun, flow: af } : null };
}

/** A saved flow: its newest approved version is replayed and compared with its last failed run; the neighbour is another saved flow of the project whose last run passed. */
async function planForFlow(row: RepairRow): Promise<Plan | null> {
  const info = await flowRepairContext(row.projectId, row.flowId!); if (!info) return null;
  const flow = (await versionDef(info.flow.id, info.version)) ?? (parseFlow({ ...(info.flow.definition as object), id: 'repair' }) as { ok: true; flow: Flow }).flow; if (!flow) return null;
  const adjFlow = info.adjacent ? ((await versionDef(info.adjacent.flowId, info.adjacent.version)) ?? info.adjacent.def) : null;   // the neighbour is replayed as the version it passed at
  const adj = info.adjacent && adjFlow ? { key: `flow:${info.adjacent.flowId}`, title: info.adjacent.title, before: info.adjacent.run, flow: adjFlow } : null;
  const failure = describeFailure(journeyOfFlow(flow as never), info.run, flow.startUrl);
  return { judged: { version: info.version, current: info.flow.version }, extra: { failure, beforeRun: info.run, version: info.version }, recordRunFor: { userId: row.createdBy }, before: info.run, target: { flow, flowId: info.flow.id, version: info.version }, adj };
}

async function execute(id: string, plan: Plan): Promise<void> {
  const db = await getDb(); const t = schema.journeyRepairs; const end = (patch: Partial<RepairRow>) => db.update(t).set({ status: 'done', finishedAt: new Date(), ...patch }).where(eq(t.id, id));
  await db.update(t).set({ flowId: plan.target.flowId, flowVersion: plan.target.version, ...(plan.adj ? { adjacentKey: plan.adj.key, adjacentTitle: plan.adj.title } : {}), detail: { ...plan.extra, judged: plan.judged } }).where(eq(t.id, id));   // the baseline is stored first, so the page keeps showing the failure while the verification runs
  let after: FlowRun;
  try { after = redactDeep(await settleRun(() => whenFree(() => runOnWorker(plan.target.flow)))); }
  catch (e) { if (!(e instanceof WorkerError)) throw e; return void (await end({ outcome: 'could_not_verify', message: e.code === 'busy' ? REPAIR_BUSY_TEXT : `${e.message}`, detail: { ...plan.extra, judged: plan.judged } })); }   // nothing is judged
  // A saved flow's verification is also a run of that flow: its history and last status show what was proved.
  let afterRunId: string | null = null; if (plan.recordRunFor && plan.target.flowId) { const [r] = await db.insert(schema.flowRuns).values({ flowId: plan.target.flowId, createdBy: plan.recordRunFor.userId, status: after.status, version: plan.target.version ?? 1, result: after as unknown as Record<string, unknown>, finishedAt: new Date() }).returning({ id: schema.flowRuns.id }); afterRunId = r?.id ?? null; }
  const cmpT = compareRuns(plan.before, after);
  let cmpA: ReturnType<typeof compareRuns> | null = null; let adjAfter: FlowRun | null = null; let adjMsg: string | null = null;
  if (plan.adj && cmpT.result !== 'could_not_verify' && cmpT.result !== 'could_not_verify_after_failure') {
    const af = plan.adj.flow; try { adjAfter = redactDeep(await settleRun(() => whenFree(() => runOnWorker(af)))); cmpA = compareRuns(plan.adj.before, adjAfter); } catch (e) { if (!(e instanceof WorkerError)) throw e; adjMsg = e.code === 'busy' ? REPAIR_BUSY_TEXT : e.message; }
  }
  const outcome = adjMsg && repairOutcome(cmpT.result, null) === 'fixed_clean' ? 'could_not_verify' : repairOutcome(cmpT.result, cmpA?.result ?? null);   // a fix is "clean" only when the neighbour was actually re-checked
  const message = outcome === 'could_not_verify' && adjMsg ? `The journey works again, but the neighbouring journey could not be re-checked. ${adjMsg}` : OUTCOME_TEXT[outcome];
  await end({ outcome, message, target: after as unknown as Record<string, unknown>, targetResult: cmpT.result, adjacent: adjAfter as unknown as Record<string, unknown> | null, adjacentResult: cmpA?.result ?? null, detail: { ...plan.extra, judged: plan.judged, afterRunId, target: cmpT, adjacent: cmpA, adjacentChecked: !!cmpA } });
}

// ---- saved flows ----
const ownRun = or(isNull(schema.flowRuns.environment), eq(schema.flowRuns.environment, 'production'));   // a manual run or a scheduled check of the live site; never one half of a comparison
/** The flow's newest run that finished, as a FlowRun, when it failed; and the neighbour (another saved flow whose newest finished run passed). Null when there is nothing to repair. */
export async function flowRepairContext(projectId: string, flowId: string) {
  const db = await getDb(); const [flow] = await db.select().from(schema.flows).where(and(eq(schema.flows.id, flowId), eq(schema.flows.projectId, projectId))); if (!flow) return null;
  const newest = async (fid: string) => { const [r] = await db.select().from(schema.flowRuns).where(and(eq(schema.flowRuns.flowId, fid), ownRun, inArray(schema.flowRuns.status, ['passed', 'failed', 'blocked']))).orderBy(desc(schema.flowRuns.startedAt)).limit(1); return r ?? null; };
  const last = await newest(flow.id); if (!last) return null;
  // The baseline is the failed run. When the newest run is the one a verification just made, the baseline stays the failure that verification started from, so a second press (for example after the neighbour is fixed) still compares with the original failure.
  let before: FlowRun | null = last.status === 'failed' && last.result ? (last.result as unknown as FlowRun) : null; let version = last.version;
  if (!before) {   // the newest verification that carries a baseline (a verification that has only just started is the newest row, and may not have one yet)
    const reps = await db.select().from(schema.journeyRepairs).where(and(eq(schema.journeyRepairs.flowId, flow.id), isNull(schema.journeyRepairs.journeyRunId))).orderBy(desc(schema.journeyRepairs.createdAt)).limit(5);
    for (const rep of reps) { const d = (rep.detail ?? {}) as { afterRunId?: string | null; beforeRun?: FlowRun; version?: number }; if (d.beforeRun && (rep.status === 'running' || d.afterRunId === last.id)) { before = d.beforeRun; version = d.version ?? version; break; } }
  }
  if (!before) return null;
  const all = await db.select().from(schema.flows).where(eq(schema.flows.projectId, projectId)).orderBy(asc(schema.flows.createdAt));
  const cands: { f: typeof all[number]; run: typeof last; position: number }[] = [];
  for (const [i, f] of all.entries()) { if (f.id === flow.id) continue; const r = await newest(f.id); if (r?.status === 'passed' && r.result) cands.push({ f, run: r, position: i }); }
  const me = all.findIndex((f) => f.id === flow.id); const nb = pickAdjacent([{ key: flow.id, position: me, status: 'done', verdict: 'broken' }, ...cands.map((c) => ({ key: c.f.id, position: c.position, status: 'done', verdict: 'works', c }))], flow.id) as { key: string; c: typeof cands[number] } | null;
  const def = nb ? parseFlow({ ...(nb.c.f.definition as object), id: 'repair' }) : null;
  return { flow, run: before, version, runId: last.id, adjacent: nb && def?.ok ? { flowId: nb.c.f.id, title: nb.c.f.name, version: nb.c.run.version, run: nb.c.run.result as unknown as FlowRun, def: def.flow } : null };
}

/** Starts a verification for a saved flow whose latest run failed, or returns the one already running. */
export async function startFlowRepair(projectId: string, flowId: string, userId: string, tool: string): Promise<{ ok: true; repairId: string; already: boolean } | Fail> {
  if (!isTool(tool)) return fail(400, 'unknown_tool', 'Pick the tool you fixed this in.');
  const db = await getDb(); const ctx = await flowRepairContext(projectId, flowId); if (!ctx) return fail(409, 'not_broken', 'Only a flow whose last run failed can be verified after a repair.');
  const running = async () => (await db.select({ id: schema.journeyRepairs.id }).from(schema.journeyRepairs).where(and(eq(schema.journeyRepairs.flowId, flowId), isNull(schema.journeyRepairs.journeyRunId), eq(schema.journeyRepairs.status, 'running'))))[0];
  const was = await running(); if (was) return { ok: true, repairId: was.id, already: true };
  if (!takeRunSlot(userId) || !takeRunSlot(userId)) return fail(429, 'rate_limited', 'Too many journey runs. Please wait a few minutes.');
  const ins = await db.insert(schema.journeyRepairs).values({ projectId, journeyRunId: null, flowId, journeyKey: `flow:${flowId}`, tool, createdBy: userId }).onConflictDoNothing().returning({ id: schema.journeyRepairs.id });
  if (!ins.length) { const r = await running(); return r ? { ok: true, repairId: r.id, already: true } : fail(409, 'conflict', 'Try again.'); }
  void finishRepair(ins[0].id); return { ok: true, repairId: ins[0].id, already: false };
}
export async function latestFlowRepair(flowId: string): Promise<RepairRow | null> {
  const db = await getDb(); const [r] = await db.select().from(schema.journeyRepairs).where(and(eq(schema.journeyRepairs.flowId, flowId), isNull(schema.journeyRepairs.journeyRunId))).orderBy(desc(schema.journeyRepairs.createdAt)).limit(1); return r ?? null;
}

/** After a restart a verification that was running will never finish: it is marked interrupted. The person presses Verify repair again; that starts exactly one new run. */
export async function interruptRepairs(booted: Date): Promise<number> {
  const db = await getDb(); const t = schema.journeyRepairs;
  const r = await db.update(t).set({ status: 'error', outcome: 'could_not_verify', message: 'This verification was interrupted by a restart. Press Verify repair again.', finishedAt: new Date() }).where(and(eq(t.status, 'running'), lt(t.createdAt, booted))).returning({ id: t.id }); return r.length;
}

export async function latestRepair(journeyRunId: string): Promise<RepairRow | null> {
  const db = await getDb(); const [r] = await db.select().from(schema.journeyRepairs).where(eq(schema.journeyRepairs.journeyRunId, journeyRunId)).orderBy(desc(schema.journeyRepairs.createdAt)).limit(1); return r ?? null;
}
export function repairView(r: RepairRow | null) {
  if (!r) return null; const d = (r.detail ?? {}) as { judged?: { version: number | null; current: number | null }; target?: { summary?: string; newConsoleErrors?: string[]; newFailedRequests?: string[] }; adjacent?: { summary?: string; newConsoleErrors?: string[]; newFailedRequests?: string[] } | null; adjacentChecked?: boolean };
  const j = d.judged; return { id: r.id, status: r.status, tool: r.tool, outcome: r.outcome, message: r.message, flowVersion: r.flowVersion, assertionChanged: j && j.version != null && j.current != null && j.current > j.version ? { from: j.version, to: j.current } : null, targetResult: r.targetResult, adjacent: r.adjacentKey ? { key: r.adjacentKey, title: r.adjacentTitle, result: r.adjacentResult, checked: !!d.adjacentChecked } : null,
    targetSummary: d.target?.summary ?? null, adjacentSummary: d.adjacent?.summary ?? null, newErrors: [...(d.target?.newConsoleErrors ?? []), ...(d.adjacent?.newConsoleErrors ?? [])].slice(0, 5), newFailedRequests: [...(d.target?.newFailedRequests ?? []), ...(d.adjacent?.newFailedRequests ?? [])].slice(0, 5),
    startedAt: r.createdAt, finishedAt: r.finishedAt };
}

/** What the Journeys page needs for one saved flow: the failure to explain and fix (its last run failed, or the run a verification just made, which keeps the original failure as its baseline), the neighbour and the latest verification. */
export async function flowRepairInfo(projectId: string, flowId: string) {
  const ctx = await flowRepairContext(projectId, flowId); if (!ctx) return null;
  const parsed = parseFlow({ ...(ctx.flow.definition as object), id: 'repair' }); const failure = parsed.ok ? describeFailure(journeyOfFlow(parsed.flow as never), ctx.run, parsed.flow.startUrl) : null; if (!failure) return null;
  return { failure, adjacent: ctx.adjacent ? { key: `flow:${ctx.adjacent.flowId}`, title: ctx.adjacent.title } : null, repair: repairView(await latestFlowRepair(flowId)) };
}
