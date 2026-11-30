// M3 "Verify repair": after a person applies the fix for a broken journey, replay the SAME journey (the same approved version, or the discovered path when none is approved) and one
// ADJACENT journey that worked in the same check. The comparison says whether the target is fixed and whether the neighbour is newly failing, so a fix that mends one journey and
// breaks another is caught before it is published.
//   One verification runs at a time per journey result (a unique partial index), so a double click, a refresh or a second tab returns the running one. A busy worker is waited for with
//   the same bounded retry the automatic check uses; if the wait runs out the repair ends as "could not verify" and is never judged. A restart marks a running one interrupted: pressing
//   the button again starts one new verification, never a duplicate.
import { setTimeout as sleep } from 'node:timers/promises';
import { and, asc, desc, eq, lt } from 'drizzle-orm';
import { getDb, schema } from '../db/index.ts';
import { parseFlow, type Flow, type FlowRun, type Journey } from '../../packages/contracts/index.ts';
import { compareRuns, settleRun } from '../../packages/flow-engine/insights.ts';
import { runOnWorker, WorkerError } from './worker.ts';
import { savedJourneys, definitionFor } from './discovery.ts';
import { takeRunSlot } from './service.ts';
import { pickAdjacent, repairOutcome, OUTCOME_TEXT } from './journey-fix.ts';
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

/** The flow a journey is replayed as: the owner's newest approved version when there is one (never edited), else the discovered path. */
async function flowFor(projectId: string, j: Journey, startUrl: string): Promise<{ flow: Flow; flowId: string | null; version: number | null; shown: Journey } | null> {
  const db = await getDb(); const approved = (await savedJourneys(projectId))[j.key];
  if (approved) { const [f] = await db.select({ d: schema.flows.definition, v: schema.flows.version }).from(schema.flows).where(eq(schema.flows.id, approved.flowId)); const pf = f ? parseFlow({ ...(f.d as object), id: 'repair' }) : null; if (pf?.ok) return { flow: pf.flow, flowId: approved.flowId, version: f!.v, shown: { ...j, steps: pf.flow.steps as Journey['steps'] } }; }
  const d = parseFlow({ ...definitionFor({ startUrl }, j, j.title), id: 'repair' }); return d.ok ? { flow: d.flow, flowId: null, version: null, shown: j } : null;
}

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

async function finishRepair(id: string): Promise<void> {
  const db = await getDb(); const t = schema.journeyRepairs;
  const end = (patch: Partial<RepairRow>) => db.update(t).set({ status: 'done', finishedAt: new Date(), ...patch }).where(eq(t.id, id));
  try {
    const [row] = await db.select().from(t).where(eq(t.id, id)); const [kid] = await db.select().from(schema.scanJourneyRuns).where(eq(schema.scanJourneyRuns.id, row.journeyRunId));
    const [check] = await db.select().from(schema.scanJourneyChecks).where(eq(schema.scanJourneyChecks.id, kid.checkId)); const [scan] = await db.select({ url: schema.scans.url }).from(schema.scans).where(eq(schema.scans.id, check.scanId));
    const startUrl = check.startUrl ?? scan?.url ?? ''; const kids = await db.select().from(schema.scanJourneyRuns).where(eq(schema.scanJourneyRuns.checkId, check.id)).orderBy(asc(schema.scanJourneyRuns.position));
    const j = kid.journey as unknown as Journey; const target = await flowFor(row.projectId, j, startUrl);
    if (!target) return void (await end({ outcome: 'could_not_verify', message: 'This journey can no longer be replayed.' }));
    await db.update(t).set({ flowId: target.flowId, flowVersion: target.version }).where(eq(t.id, id));
    const adj = pickAdjacent(kids.map((k) => ({ key: k.journeyKey, position: k.position, status: k.status, verdict: k.verdict, row: k })), kid.journeyKey)?.row ?? null;
    if (adj) await db.update(t).set({ adjacentKey: adj.journeyKey, adjacentTitle: (adj.journey as unknown as Journey).title }).where(eq(t.id, id));
    let after: FlowRun;
    try { after = redactDeep(await settleRun(() => whenFree(() => runOnWorker(target.flow)))); }
    catch (e) { if (!(e instanceof WorkerError)) throw e; return void (await end({ outcome: 'could_not_verify', message: e.code === 'busy' ? REPAIR_BUSY_TEXT : `${e.message}` })); }   // nothing is judged
    const cmpT = compareRuns(kid.result as unknown as FlowRun, after);
    let cmpA: ReturnType<typeof compareRuns> | null = null; let adjAfter: FlowRun | null = null; let adjMsg: string | null = null;
    if (adj && cmpT.result !== 'could_not_verify' && cmpT.result !== 'could_not_verify_after_failure') {
      const af = await flowFor(row.projectId, adj.journey as unknown as Journey, startUrl);
      if (af) { try { adjAfter = redactDeep(await settleRun(() => whenFree(() => runOnWorker(af.flow)))); cmpA = compareRuns(adj.result as unknown as FlowRun, adjAfter); } catch (e) { if (!(e instanceof WorkerError)) throw e; adjMsg = e.code === 'busy' ? REPAIR_BUSY_TEXT : e.message; } }
    }
    const outcome = adjMsg && repairOutcome(cmpT.result, null) === 'fixed_clean' ? 'could_not_verify' : repairOutcome(cmpT.result, cmpA?.result ?? null);   // a fix is "clean" only when the neighbour was actually re-checked
    const message = outcome === 'could_not_verify' && adjMsg ? `The journey works again, but the neighbouring journey could not be re-checked. ${adjMsg}` : OUTCOME_TEXT[outcome];
    await end({ outcome, message, target: after as unknown as Record<string, unknown>, targetResult: cmpT.result, adjacent: adjAfter as unknown as Record<string, unknown> | null, adjacentResult: cmpA?.result ?? null,
      detail: { target: cmpT, adjacent: cmpA, adjacentChecked: !!cmpA } });
  } catch (e) { logError(`journey repair failed ${id}`, e); await db.update(t).set({ status: 'error', outcome: 'could_not_verify', message: 'The verification could not be completed.', finishedAt: new Date() }).where(eq(t.id, id)).catch(() => {}); }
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
  if (!r) return null; const d = (r.detail ?? {}) as { target?: { summary?: string; newConsoleErrors?: string[]; newFailedRequests?: string[] }; adjacent?: { summary?: string; newConsoleErrors?: string[]; newFailedRequests?: string[] } | null; adjacentChecked?: boolean };
  return { id: r.id, status: r.status, tool: r.tool, outcome: r.outcome, message: r.message, flowVersion: r.flowVersion, targetResult: r.targetResult, adjacent: r.adjacentKey ? { key: r.adjacentKey, title: r.adjacentTitle, result: r.adjacentResult, checked: !!d.adjacentChecked } : null,
    targetSummary: d.target?.summary ?? null, adjacentSummary: d.adjacent?.summary ?? null, newErrors: [...(d.target?.newConsoleErrors ?? []), ...(d.adjacent?.newConsoleErrors ?? [])].slice(0, 5), newFailedRequests: [...(d.target?.newFailedRequests ?? []), ...(d.adjacent?.newFailedRequests ?? [])].slice(0, 5),
    startedAt: r.createdAt, finishedAt: r.finishedAt };
}
