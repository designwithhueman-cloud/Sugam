// "Watch this journey": check an approved journey on the live site on a schedule (M2). Each run is pinned to the version approved when the run starts, goes through the same
// worker and replay as any run, is recorded for the incident engine as a PRODUCTION outcome, and never touches the flow's own run history. One watch per flow; claimed by one
// conditional UPDATE so retries and restarts cannot run it twice at once; next_check_at moves at claim time so a crash never causes a burst of repeats.
import crypto from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { and, asc, eq, isNull, lt, lte, ne, or } from 'drizzle-orm';
import { getDb, schema } from '../db/index.ts';
import { parseFlow } from '../../packages/contracts/index.ts';
import { retarget } from '../../packages/flow-engine/environments.ts';
import { settleRun } from '../../packages/flow-engine/insights.ts';
import { runOnWorker, WorkerError } from './worker.ts';
import { recordOutcome } from './incidents.ts';
import { redactDeep, logError } from '../security/redact.ts';

const INSTANCE = crypto.randomUUID();
export const watchInterval = () => Math.max(1000, Number(process.env.MONITOR_INTERVAL_MS) || 21_600_000);   // default 6 hours
const retryAfterInconclusive = () => Math.min(watchInterval(), Number(process.env.MONITOR_RETRY_MS) || 300_000);
const staleMs = () => Number(process.env.MONITOR_STALE_MS) || 600_000;
const originOf = (u: string | null) => { try { return u ? new URL(u).origin : null; } catch { return null; } };
type Watch = typeof schema.journeyWatches.$inferSelect;

/** Starts watching an approved journey. Idempotent: a second call returns the same watch (a paused one stays paused). */
export async function startWatch(flowId: string, userId: string | null): Promise<Watch | null> {
  const db = await getDb(); const [f] = await db.select({ projectId: schema.flows.projectId }).from(schema.flows).where(eq(schema.flows.id, flowId)); if (!f) return null;
  const ins = await db.insert(schema.journeyWatches).values({ flowId, projectId: f.projectId, intervalMs: watchInterval(), nextCheckAt: new Date(Date.now() + watchInterval()), createdBy: userId }).onConflictDoNothing().returning();
  if (ins[0]) return ins[0]; const [w] = await db.select().from(schema.journeyWatches).where(eq(schema.journeyWatches.flowId, flowId)); return w ?? null;
}
export async function pauseWatch(flowId: string): Promise<Watch | null> {
  const db = await getDb(); const [w] = await db.update(schema.journeyWatches).set({ status: 'paused', pausedAt: new Date() }).where(eq(schema.journeyWatches.flowId, flowId)).returning(); return w ?? null;
}
export async function resumeWatch(flowId: string): Promise<Watch | null> {
  const db = await getDb(); const [w] = await db.update(schema.journeyWatches).set({ status: 'active', pausedAt: null, nextCheckAt: new Date(Date.now() + watchInterval()) }).where(eq(schema.journeyWatches.flowId, flowId)).returning(); return w ?? null;
}

let running = false, again = false;
export async function dispatchDueWatches(): Promise<void> {
  if (running) { again = true; return; } running = true;
  try { do { again = false; for (;;) { const w = await claim(); if (!w) break; await runWatch(w); } } while (again); }
  catch (e) { logError('monitor loop', e); } finally { running = false; }
}
async function claim(): Promise<Watch | null> {
  const db = await getDb(); const t = schema.journeyWatches; const now = new Date(); const free = or(isNull(t.claimedAt), lt(t.claimedAt, new Date(Date.now() - staleMs())));
  for (let i = 0; i < 3; i++) {
    const [c] = await db.select({ id: t.id, interval: t.intervalMs }).from(t).where(and(eq(t.status, 'active'), lte(t.nextCheckAt, now), free)).orderBy(asc(t.nextCheckAt)).limit(1); if (!c) return null;
    // next_check_at moves forward at claim time: a crash mid-run costs one skipped slot, never a burst.
    const [w] = await db.update(t).set({ claimedBy: INSTANCE, claimedAt: new Date(), nextCheckAt: new Date(Date.now() + c.interval) }).where(and(eq(t.id, c.id), eq(t.status, 'active'), lte(t.nextCheckAt, now), free)).returning(); if (w) return w;
  }
  return null;
}
async function waitBusy<T>(call: () => Promise<T>): Promise<T> {
  const tries = Number(process.env.AUTO_BUSY_TRIES) || 6;
  for (let i = 0; ; i++) { try { return await call(); } catch (e) { if (!(e instanceof WorkerError) || e.code !== 'busy' || i >= tries - 1) throw e; await sleep(Number(process.env.AUTO_BUSY_WAIT_MS) || 10_000); } }
}

async function runWatch(w: Watch): Promise<void> {
  const db = await getDb(); const t = schema.journeyWatches;
  const release = (patch: Partial<Watch>) => db.update(t).set({ ...patch, claimedBy: null, claimedAt: null }).where(eq(t.id, w.id));
  try {
    const [f] = await db.select().from(schema.flows).where(eq(schema.flows.id, w.flowId)); if (!f) { await db.delete(t).where(eq(t.id, w.id)); return; }
    const parsed = parseFlow(f.definition); const [p] = await db.select({ live: schema.projects.liveUrl, staging: schema.projects.stagingUrl }).from(schema.projects).where(eq(schema.projects.id, f.projectId));
    const version = f.version;   // pinned: this run, its record and its incident all use the version approved right now
    const [row] = await db.insert(schema.flowRuns).values({ flowId: f.id, createdBy: w.createdBy, status: 'running', environment: 'production', version }).returning({ id: schema.flowRuns.id });
    let run = null as Awaited<ReturnType<typeof runOnWorker>> | null; let err: string | null = null;
    if (!parsed.ok) err = parsed.error; else {
      const live = originOf(p?.live ?? null), start = originOf(parsed.flow.startUrl);   // production is the live address: a journey saved from staging is retargeted to it
      const target = live && start && start !== live && start === originOf(p?.staging ?? null) ? retarget(parsed.flow, start, live) : parsed.flow;
      try { run = redactDeep(await settleRun(() => waitBusy(() => runOnWorker(target)))); } catch (e) { err = e instanceof WorkerError ? e.message : 'The check could not run.'; if (!(e instanceof WorkerError)) logError(`watch run failed ${w.id}`, e); }
    }
    await db.update(schema.flowRuns).set({ status: run?.status ?? 'error', result: (run ?? null) as unknown as Record<string, unknown> | null, error: err, finishedAt: new Date() }).where(eq(schema.flowRuns.id, row.id));
    const labels = Object.fromEntries((parsed.ok ? parsed.flow.steps : []).filter((s) => s.label).map((s) => [s.id, s.label!]));
    const rec = await recordOutcome({ flowId: f.id, projectId: f.projectId, version, environment: 'production', run, runId: row.id, error: err, labels });
    await release({ lastRunId: row.id, lastOutcome: rec.outcome, lastCheckedAt: new Date(), ...(rec.outcome === 'inconclusive' ? { nextCheckAt: new Date(Date.now() + retryAfterInconclusive()) } : {}) });
  } catch (e) { logError(`watch ${w.id}`, e); await release({ lastOutcome: 'inconclusive', lastCheckedAt: new Date() }).catch(() => {}); }
}

/** At startup a claim held by another process is released at once (one web instance is assumed, as for deployments; with several, set AVARA_BACKGROUND=off on all but one),
 *  so a restart never leaves a watch stuck behind a dead claim. The loop then runs it when it is due. */
export async function resumeWatches(): Promise<void> {
  const db = await getDb(); const t = schema.journeyWatches;
  await db.update(t).set({ claimedBy: null, claimedAt: null }).where(or(isNull(t.claimedBy), ne(t.claimedBy, INSTANCE)));
  void dispatchDueWatches();
}
