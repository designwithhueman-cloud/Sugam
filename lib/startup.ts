// Work the web server does when it starts, then on a timer:
// - Pick up unfinished scans. With the in-process queue (no REDIS_URL) a restart drops whatever was queued or running; recent ones are
//   queued again (the job saves every row in one transaction, so a half-run scan leaves nothing behind) and older ones are marked
//   "did not finish". With Redis, BullMQ keeps and retries its own jobs, so nothing is re-queued here.
// - Delete anonymous scans past the retention period (lib/deletion.ts), once shortly after start and then every hour.
import { and, eq, inArray, gte, lt } from 'drizzle-orm';
import { getDb, schema } from './db/index.ts';
import { enqueueScan } from './queue.ts';
import { purgeExpiredScans } from './deletion.ts';
import { logError } from './security/redact.ts';
import { resumeDeployments, requeueStale, dispatchPending } from './flows/deployments.ts';
import { resumeAutoJourneys, requeueStaleAuto, drainAuto } from './flows/auto.ts';
import { drainSecurity } from './security/auto.ts';
import { interruptRepairs } from './flows/repair.ts';
import { resumeWatches, dispatchDueWatches } from './flows/monitor.ts';
import { resumeAlerts, dispatchAlerts } from './flows/alerts.ts';

export const REQUEUE_WINDOW_MS = 6 * 3600_000;
const UNFINISHED = ['queued', 'running', 'analyzing'] as const;

export async function recoverScans(now = Date.now()): Promise<{ requeued: number; interrupted: number }> {
  if (process.env.REDIS_URL) return { requeued: 0, interrupted: 0 };
  const db = await getDb(); const since = new Date(now - REQUEUE_WINDOW_MS);
  const old = await db.update(schema.scans).set({ status: 'failed', error: { code: 'interrupted', message: 'This scan did not finish. Please run it again.' }, completedAt: new Date(now) })
    .where(and(inArray(schema.scans.status, [...UNFINISHED]), lt(schema.scans.createdAt, since))).returning({ id: schema.scans.id });
  const recent = await db.update(schema.scans).set({ status: 'queued', startedAt: new Date(now), // "queued again at": the stale check counts from here, and the job overwrites it when it runs
      progress: { step: 'Waiting to start again after a restart', percent: 2 } })
    .where(and(inArray(schema.scans.status, [...UNFINISHED]), gte(schema.scans.createdAt, since))).returning({ id: schema.scans.id, createdAt: schema.scans.createdAt });
  recent.sort((a, b) => +a.createdAt - +b.createdAt);
  for (const r of recent) await enqueueScan(r.id);
  return { requeued: recent.length, interrupted: old.length };
}

const g = globalThis as unknown as { __avaraStarted?: boolean };
export function startBackgroundWork() {
  if (g.__avaraStarted) return; g.__avaraStarted = true;
  void recoverScans().then((r) => { if (r.requeued || r.interrupted) console.log(`scans after restart: ${r.requeued} queued again, ${r.interrupted} marked interrupted`); }, (e) => logError('scan recovery failed', e));
  // A run that was in flight when the process stopped will never finish: mark it, or it blocks that journey's next run and comparison for ever. Then pick everything else up.
  const booted = new Date();
  void interruptRepairs(booted).catch((e) => logError('repair cleanup failed', e));
  void interruptStaleRuns(booted).catch((e) => logError('stale run cleanup failed', e)).then(() => {
    void resumeAutoJourneys().then((n) => { if (n) console.log(`automatic journey checks after restart: ${n} queued again`); }, (e) => logError('journey check resume failed', e));
    void resumeDeployments().then((n) => { if (n) console.log(`deployment comparisons after restart: ${n} dispatched again`); }, (e) => logError('deployment resume failed', e));
  });
  setInterval(() => { void requeueStale().then(() => dispatchPending()).catch((e) => logError('deployment resume failed', e)); }, 120_000).unref();
  void drainSecurity();   // a passive security check that was queued or running when the process stopped is picked up again
  setInterval(() => { void drainSecurity(); }, 120_000).unref();
  setInterval(() => { void requeueStaleAuto().then(() => drainAuto()).catch((e) => logError('journey check requeue failed', e)); }, 120_000).unref();
  // Release monitoring: pick watches and unsent alerts up again after a restart, then check what is due and send what is waiting on a timer.
  void resumeWatches().catch((e) => logError('watch resume failed', e)); void resumeAlerts().catch((e) => logError('alert resume failed', e));
  setInterval(() => { void dispatchDueWatches(); void dispatchAlerts(); }, Number(process.env.MONITOR_TICK_MS) || 30_000).unref();
  const purge = () => purgeExpiredScans().then((n) => { if (n) console.log(`retention: deleted ${n} expired anonymous scans`); }, (e) => logError('retention run failed', e));
  setTimeout(purge, 30_000).unref();
  setInterval(purge, 3600_000).unref();
}

/** Flow runs still marked running that started before this process did were cut off by the restart. */
export async function interruptStaleRuns(booted: Date): Promise<number> {
  const db = await getDb();
  const r = await db.update(schema.flowRuns).set({ status: 'error', error: 'This run was interrupted by a restart.', finishedAt: new Date() }).where(and(eq(schema.flowRuns.status, 'running'), lt(schema.flowRuns.startedAt, booted))).returning({ id: schema.flowRuns.id });
  return r.length;
}
