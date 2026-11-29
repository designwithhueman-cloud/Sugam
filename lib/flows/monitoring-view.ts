// What the Journeys page shows about monitoring: each watch (last verdict, next check, paused or not), the incidents with their alerts, the alert address (masked: a
// webhook address often contains a secret), and the approved journeys not yet watched.
import { desc, eq, inArray } from 'drizzle-orm';
import { getDb, schema } from '../db/index.ts';
import { KIND_LABEL, type Kind } from './incidents.ts';

const mask = (u: string | null) => { try { if (!u) return null; const x = new URL(u); return `${x.origin}/…`; } catch { return 'set'; } };
export async function monitoringView(projectId: string) {
  const db = await getDb();
  const [p] = await db.select({ url: schema.projects.alertWebhookUrl }).from(schema.projects).where(eq(schema.projects.id, projectId));
  const flows = await db.select({ id: schema.flows.id, name: schema.flows.name, version: schema.flows.version }).from(schema.flows).where(eq(schema.flows.projectId, projectId));
  const name = new Map(flows.map((f) => [f.id, f])); const watches = await db.select().from(schema.journeyWatches).where(eq(schema.journeyWatches.projectId, projectId));
  const incs = await db.select().from(schema.journeyIncidents).where(eq(schema.journeyIncidents.projectId, projectId)).orderBy(desc(schema.journeyIncidents.openedAt)).limit(20);
  const dels = incs.length ? await db.select().from(schema.alertDeliveries).where(inArray(schema.alertDeliveries.incidentId, incs.map((i) => i.id))) : [];
  const watched = new Set(watches.map((w) => w.flowId));
  return {
    alertAddress: mask(p?.url ?? null),
    watches: watches.map((w) => ({ flowId: w.flowId, name: name.get(w.flowId)?.name ?? 'Journey', version: name.get(w.flowId)?.version ?? null, status: w.status, intervalMs: w.intervalMs, nextCheckAt: w.status === 'active' ? w.nextCheckAt : null, lastOutcome: w.lastOutcome, lastCheckedAt: w.lastCheckedAt })),
    unwatched: flows.filter((f) => !watched.has(f.id)).map((f) => ({ id: f.id, name: f.name })),
    incidents: incs.map((i) => ({ id: i.id, flowId: i.flowId, journey: name.get(i.flowId)?.name ?? 'Journey', version: i.version, environment: i.environment, status: i.status, kind: i.kind, kindLabel: KIND_LABEL[i.kind as Kind] ?? i.kind, releaseId: i.releaseId, openedAt: i.openedAt, failedStep: i.failedStep, expected: i.expected, observed: i.observed,
      failures: i.failures, inconclusiveRuns: i.inconclusiveRuns, recoveredAt: i.recoveredAt, recoveryReleaseId: i.recoveryReleaseId, lastCheckedAt: i.lastCheckedAt,
      alerts: dels.filter((d) => d.incidentId === i.id).map((d) => ({ kind: d.kind, status: d.status, attempts: d.attempts, sentAt: d.sentAt, lastError: d.lastError })) })),
  };
}
