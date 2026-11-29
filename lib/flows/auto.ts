// The automatic first journey check. When a paid project scan is created, find the site's journeys, rank the primary visitor tasks first, replay the best
// read-only one in the isolated worker, and store the provisional result with the scan: no Find, Save or Run click. Reuses the entitlements, discovery, worker and
// run limits that already exist. Never saves a flow or a version (that is "Watch this journey"), never edits an approved one, and never holds up the page report:
// it runs beside the scan, and a slow or missing worker only ends in a stored reason.
//   One row per scan (unique), so a refresh, a retry or opening the Journeys tab cannot start another run. Rows are claimed by one conditional UPDATE, run one at a
//   time in this process (the worker takes one job at a time), and picked up again after a restart.
import crypto from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { and, asc, desc, eq, inArray, lt } from 'drizzle-orm';
import { getDb, schema } from '../db/index.ts';
import { DiscoveryResult, parseFlow, type Journey } from '../../packages/contracts/index.ts';
import { settleRun } from '../../packages/flow-engine/insights.ts';
import { discoverOnWorker, runOnWorker, WorkerError } from './worker.ts';
import { createDiscoveryRow, saveDiscovery, failDiscovery, takeDiscoverySlot, savedJourneys, definitionFor } from './discovery.ts';
import { takeRunSlot } from './service.ts';
import { hasFeature } from '../plans.ts';
import { planForProject } from '../entitlements.ts';
import { checkUrl, BlockedUrlError } from '../net/guard.ts';
import { logError, redactDeep } from '../security/redact.ts';
import { explain, pickJourney, SKIP_TEXT } from './auto-explain.ts';

const INSTANCE = crypto.randomUUID();
const busyWait = () => Number(process.env.AUTO_BUSY_WAIT_MS) || 10_000; const BUSY_TRIES = Number(process.env.AUTO_BUSY_TRIES) || 6;
const STALE_MS = () => Number(process.env.AUTO_STALE_MS) || 600_000;
type Row = typeof schema.scanJourneyChecks.$inferSelect;
const originOf = (u: string | null) => { try { return u ? new URL(u).origin : null; } catch { return null; } };

/** Called right after a scan is created, from every entry point (the landing form, the dashboard, the project scanner). Idempotent per scan. */
export async function scheduleAutoJourney(scanId: string): Promise<'scheduled' | 'duplicate' | 'ineligible'> {
  try {
    const db = await getDb(); const [scan] = await db.select().from(schema.scans).where(eq(schema.scans.id, scanId));
    if (!scan?.projectId || scan.rescanOf) return 'ineligible';                      // an anonymous scan has no project; a rescan checks a repair, not the site
    if (!hasFeature(await planForProject(scan.projectId), 'saved_flows')) return 'ineligible';   // the one entitlement policy: Free and anonymous scans never reach the worker
    const [p] = await db.select({ live: schema.projects.liveUrl, staging: schema.projects.stagingUrl }).from(schema.projects).where(eq(schema.projects.id, scan.projectId));
    const own = [originOf(p?.live ?? null), originOf(p?.staging ?? null)].filter(Boolean); const mine = own.includes(originOf(scan.url));
    const ins = await db.insert(schema.scanJourneyChecks).values(mine ? { scanId, projectId: scan.projectId } : { scanId, projectId: scan.projectId, status: 'skipped', reason: 'not_your_site', message: SKIP_TEXT.not_your_site, finishedAt: new Date() })
      .onConflictDoNothing().returning({ id: schema.scanJourneyChecks.id });
    if (!ins.length) return 'duplicate';
    if (mine) void drainAuto();
    return 'scheduled';
  } catch (e) { logError(`automatic journey check not scheduled ${scanId}`, e); return 'ineligible'; }
}

let draining = false, again = false;
export async function drainAuto(): Promise<void> {
  if (draining) { again = true; return; } draining = true;
  try { do { again = false; for (;;) { const row = await claimNext(); if (!row) break; await processRow(row); } } while (again); }
  catch (e) { logError('automatic journey loop', e); } finally { draining = false; }
}
async function claimNext(): Promise<Row | null> {
  const db = await getDb();
  for (let i = 0; i < 3; i++) {
    const [c] = await db.select({ id: schema.scanJourneyChecks.id }).from(schema.scanJourneyChecks).where(eq(schema.scanJourneyChecks.status, 'queued')).orderBy(asc(schema.scanJourneyChecks.createdAt)).limit(1); if (!c) return null;
    const [r] = await db.update(schema.scanJourneyChecks).set({ status: 'discovering', claimedBy: INSTANCE, claimedAt: new Date(), startedAt: new Date() }).where(and(eq(schema.scanJourneyChecks.id, c.id), eq(schema.scanJourneyChecks.status, 'queued'))).returning();
    if (r) return r;   // otherwise another claimant won this row: look again
  }
  return null;
}

/** A worker call that waits for a busy worker a few times, counting each wait on the row, so a busy worker delays the check instead of losing it. */
async function whenFree<T>(rowId: string, call: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await call(); }
    catch (e) {
      if (!(e instanceof WorkerError) || e.code !== 'busy' || i >= BUSY_TRIES - 1) throw e;
      const db = await getDb(); const [r] = await db.select({ n: schema.scanJourneyChecks.busyRetries }).from(schema.scanJourneyChecks).where(eq(schema.scanJourneyChecks.id, rowId));
      await db.update(schema.scanJourneyChecks).set({ busyRetries: (r?.n ?? 0) + 1 }).where(eq(schema.scanJourneyChecks.id, rowId));
      await sleep(busyWait());
    }
  }
}

async function processRow(row: Row): Promise<void> {
  const db = await getDb(); const t = schema.scanJourneyChecks;
  const finish = (patch: Partial<Row>) => db.update(t).set({ ...patch, finishedAt: new Date(), claimedBy: null, claimedAt: null }).where(eq(t.id, row.id));
  const skip = (reason: string, message?: string, extra: Partial<Row> = {}) => finish({ status: 'skipped', reason, message: message ?? SKIP_TEXT[reason] ?? SKIP_TEXT.error, ...extra });
  let discoveryId: string | null = null;
  try {
    const [scan] = await db.select().from(schema.scans).where(eq(schema.scans.id, row.scanId)); if (!scan || !row.projectId) return void (await skip('error'));
    try { await checkUrl(scan.url); } catch (e) { if (e instanceof BlockedUrlError) return void (await skip('blocked_url')); throw e; }
    const userId = scan.createdBy;
    if (userId && !takeDiscoverySlot(userId)) return void (await skip('rate_limited'));
    discoveryId = await createDiscoveryRow(row.projectId, userId, scan.url); await db.update(t).set({ discoveryId }).where(eq(t.id, row.id));
    const found = DiscoveryResult.parse(redactDeep(await whenFree(row.id, () => discoverOnWorker(scan.url)))); await saveDiscovery(discoveryId, row.projectId, found);
    await db.update(t).set({ candidates: found.journeys.slice(0, 12).map((j) => ({ id: j.id, title: j.title, purpose: j.purpose, external: !!j.external })), skippedLinks: { skipped: found.skipped, limits: found.limits } }).where(eq(t.id, row.id));
    const journey = pickJourney(found.journeys);
    if (!journey) return void (await skip('no_journey', `${SKIP_TEXT.no_journey}${found.journeys.length ? ` ${found.journeys.length} other link${found.journeys.length === 1 ? ' was' : 's were'} found.` : ' No journey was found.'}`));
    const approved = (await savedJourneys(row.projectId))[journey.key];   // an owner-approved flow for this journey is never touched: it is only pointed at
    await db.update(t).set({ status: 'running', journey: journey as unknown as Record<string, unknown>, savedFlowId: approved?.flowId ?? null }).where(eq(t.id, row.id));
    if (userId && !takeRunSlot(userId)) return void (await skip('rate_limited'));
    const flow = parseFlow({ ...definitionFor({ startUrl: found.startUrl }, journey as Journey, journey.title), id: 'auto' }); if (!flow.ok) return void (await skip('error', flow.error));
    const run = redactDeep(await settleRun(() => whenFree(row.id, () => runOnWorker(flow.flow))));   // a failed run is repeated once, as an ordinary run is
    const ex = explain(journey as Journey, run);
    await finish({ status: 'done', result: run as unknown as Record<string, unknown>, verdict: ex.verdict, verified: ex.verified, untested: ex.untested });
  } catch (e) {
    if (discoveryId) await failDiscovery(discoveryId, 'The automatic check did not finish.');
    if (e instanceof WorkerError) await skip(e.code === 'busy' ? 'worker_busy' : 'worker_unavailable', e.code === 'busy' ? undefined : `${SKIP_TEXT.worker_unavailable} (${e.message})`);
    else { logError(`automatic journey check failed ${row.scanId}`, e); await skip('error'); }
  }
}

/** After a restart: unfinished rows from the last 30 minutes are queued again (the replay is read-only, so repeating it is safe); older ones end as interrupted. */
export async function resumeAutoJourneys(): Promise<number> {
  const db = await getDb(); const t = schema.scanJourneyChecks; const open = inArray(t.status, ['queued', 'discovering', 'running']);
  await db.update(t).set({ status: 'skipped', reason: 'interrupted', message: SKIP_TEXT.interrupted, finishedAt: new Date(), claimedBy: null, claimedAt: null }).where(and(open, lt(t.createdAt, new Date(Date.now() - 1_800_000))));
  const back = await db.update(t).set({ status: 'queued', claimedBy: null, claimedAt: null }).where(and(inArray(t.status, ['discovering', 'running']))).returning({ id: t.id });
  const queued = await db.select({ id: t.id }).from(t).where(eq(t.status, 'queued')); if (queued.length) void drainAuto(); return back.length;
}
/** A claim held longer than the stale window by a process that is gone is released, so the row is run again. */
export async function requeueStaleAuto(): Promise<void> {
  const db = await getDb(); const t = schema.scanJourneyChecks;
  await db.update(t).set({ status: 'queued', claimedBy: null, claimedAt: null }).where(and(inArray(t.status, ['discovering', 'running']), lt(t.claimedAt, new Date(Date.now() - STALE_MS()))));
}

/** The stored check as the page and the API show it. Internal columns (claims, raw discovery) stay out. */
export async function checkView(row: Row) {
  const db = await getDb(); const j = row.journey as unknown as Journey | null; const run = row.result as unknown as { steps?: unknown[] } | null;
  const ex = j && row.result ? explain(j, row.result as never) : null;
  let saved: { id: string; name: string } | null = null; if (row.savedFlowId) { const [f] = await db.select({ id: schema.flows.id, name: schema.flows.name }).from(schema.flows).where(eq(schema.flows.id, row.savedFlowId)); saved = f ?? null; }
  let watch: { status: string; nextCheckAt: Date | null; lastOutcome: string | null } | null = null; if (row.savedFlowId) { const [w] = await db.select().from(schema.journeyWatches).where(eq(schema.journeyWatches.flowId, row.savedFlowId)); if (w) watch = { status: w.status, nextCheckAt: w.status === 'active' ? w.nextCheckAt : null, lastOutcome: w.lastOutcome }; }
  return { id: row.id, scanId: row.scanId, status: row.status, reason: row.reason, message: row.message, busyRetries: row.busyRetries, verdict: row.verdict, verified: row.verified ?? [], untested: row.untested ?? [],
    journey: j ? { id: j.id, title: j.title, purpose: j.purpose, observed: j.observed, external: j.external ? { label: j.external.label, destination: j.external.destination, foundIn: j.external.foundIn, occurrences: j.external.occurrences } : null } : null,
    candidates: row.candidates ?? [], skippedLinks: row.skippedLinks ?? null, expected: ex?.expected ?? [], observed: ex?.observed ?? null, failedStep: ex?.failedStep ?? null, steps: run?.steps ?? [], savedFlow: saved, watch, finishedAt: row.finishedAt };
}
export async function latestCheck(projectId: string) {
  const db = await getDb(); const [r] = await db.select().from(schema.scanJourneyChecks).where(eq(schema.scanJourneyChecks.projectId, projectId)).orderBy(desc(schema.scanJourneyChecks.createdAt)).limit(1); return r ?? null;
}
