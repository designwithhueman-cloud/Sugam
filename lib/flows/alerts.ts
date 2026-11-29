// Incident alerts: ONE channel, a webhook the project owner sets. At most one failure alert and one recovery alert per incident (unique per incident and kind);
// delivered at least once, with an Idempotency-Key header (the delivery id) so a receiver can drop a repeat; retried with backoff; picked up again after a restart.
// An alert carries the journey, environment, release id when known, the failed step, expected and observed result and MASKED evidence. Screenshots are never attached,
// and the alert says why. A recovery alert links back to the failure it closes.
import crypto from 'node:crypto';
import { and, asc, eq, inArray, lt, lte, ne, or, isNull } from 'drizzle-orm';
import { getDb, schema } from '../db/index.ts';
import { checkUrl } from '../net/guard.ts';
import { logError, redactDeep, redactText } from '../security/redact.ts';

const INSTANCE = crypto.randomUUID();
const backoff = () => Number(process.env.ALERT_BACKOFF_MS) || 30_000; const MAX_ATTEMPTS = Number(process.env.ALERT_MAX_ATTEMPTS) || 5; const STALE = () => Number(process.env.ALERT_STALE_MS) || 120_000;
export const SCREENSHOT_NOTE = 'Screenshots are not attached to alerts: a page can show personal data that cannot be reliably masked. The masked step-by-step evidence is included instead; open the run in Avara for more.';
const KIND = { first_failure: 'first failure', regression: 'regression', existing_failure: 'existing failure' } as const;

type Inc = typeof schema.journeyIncidents.$inferSelect;
export function buildPayload(kind: 'failure' | 'recovery', inc: Inc, ctx: { flowName: string; projectName: string; projectId: string; orgSlug: string | null; deliveryId: string }) {
  const base = process.env.SUGAM_URL?.replace(/\/$/, '') ?? ''; const link = ctx.orgSlug ? `${base}/app/${ctx.orgSlug}/projects/${ctx.projectId}/flows` : null;
  const release = inc.releaseId ?? null; const releaseText = release ?? 'not known (a scheduled check, not tied to a release)';
  const where = `${inc.environment}, version ${inc.version}`;
  const common = { deliveryId: ctx.deliveryId, incidentId: inc.id, incidentKind: inc.kind, project: { id: ctx.projectId, name: ctx.projectName }, journey: { id: inc.flowId, name: ctx.flowName, version: inc.version }, environment: inc.environment,
    releaseId: release, failedStep: inc.failedStep, expected: inc.expected, observed: inc.observed, evidence: inc.evidence, screenshots: { attached: false, why: SCREENSHOT_NOTE }, openedAt: inc.openedAt, link };
  if (kind === 'failure') return { type: 'journey.failed', ...common, text: [`Journey failed: ${ctx.flowName} (${where}).`, `This is a ${KIND[inc.kind as keyof typeof KIND] ?? inc.kind}. Release: ${releaseText}.`, `Failed step: ${inc.failedStep ?? 'unknown'}.`, `Expected: ${inc.expected ?? 'unknown'}.`, `Observed: ${inc.observed ?? 'unknown'}.`, SCREENSHOT_NOTE, link ? `Open: ${link}` : ''].filter(Boolean).join('\n') };
  const afterMs = inc.recoveredAt ? +inc.recoveredAt - +inc.openedAt : null;
  return { type: 'journey.recovered', ...common, recovered: { at: inc.recoveredAt, afterMs, releaseId: inc.recoveryReleaseId ?? null, runId: inc.recoveredRunId },
    originalFailure: { incidentId: inc.id, kind: inc.kind, openedAt: inc.openedAt, releaseId: release, failedStep: inc.failedStep, expected: inc.expected, observed: inc.observed },
    text: [`Journey recovered: ${ctx.flowName} (${where}).`, `A confirmed pass on the same version and environment${inc.recoveryReleaseId ? ` (release ${inc.recoveryReleaseId})` : ''} closed the failure that opened ${inc.openedAt.toISOString()}${release ? ` (release ${release})` : ''}.`, `The original failure: step “${inc.failedStep ?? 'unknown'}”, expected ${inc.expected ?? 'unknown'}, observed ${inc.observed ?? 'unknown'}.`, link ? `Open: ${link}` : ''].filter(Boolean).join('\n') };
}

let sending = false, again = false;
export async function dispatchAlerts(): Promise<void> {
  if (sending) { again = true; return; } sending = true;
  try { do { again = false; for (;;) { const d = await claim(); if (!d) break; await deliver(d); } } while (again); }
  catch (e) { logError('alert dispatch', e); } finally { sending = false; }
}
async function claim() {
  const db = await getDb(); const t = schema.alertDeliveries;
  for (let i = 0; i < 3; i++) {
    const [c] = await db.select({ id: t.id }).from(t).where(and(inArray(t.status, ['pending', 'retry']), lte(t.nextAttemptAt, new Date()))).orderBy(asc(t.createdAt)).limit(1); if (!c) return null;
    const [r] = await db.update(t).set({ status: 'sending', claimedBy: INSTANCE, claimedAt: new Date() }).where(and(eq(t.id, c.id), inArray(t.status, ['pending', 'retry']))).returning(); if (r) return r;
  }
  return null;
}
async function deliver(d: typeof schema.alertDeliveries.$inferSelect) {
  const db = await getDb(); const t = schema.alertDeliveries;
  const [inc] = await db.select().from(schema.journeyIncidents).where(eq(schema.journeyIncidents.id, d.incidentId)); if (!inc) { await db.delete(t).where(eq(t.id, d.id)); return; }
  const [f] = await db.select({ name: schema.flows.name }).from(schema.flows).where(eq(schema.flows.id, inc.flowId));
  const [p] = await db.select({ name: schema.projects.name, url: schema.projects.alertWebhookUrl, org: schema.organizations.slug }).from(schema.projects).innerJoin(schema.organizations, eq(schema.organizations.id, schema.projects.organizationId)).where(eq(schema.projects.id, inc.projectId));
  if (!p?.url) { await db.update(t).set({ status: 'no_channel', claimedBy: null, claimedAt: null, lastError: 'No alert address is set for this project yet.' }).where(eq(t.id, d.id)); return; }   // parked: sent once, when an address is set
  const payload = redactDeep(buildPayload(d.kind as 'failure' | 'recovery', inc, { flowName: f?.name ?? 'Journey', projectName: p.name, projectId: inc.projectId, orgSlug: p.org, deliveryId: d.id }));
  try {
    await checkUrl(p.url);
    const res = await fetch(p.url, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', 'idempotency-key': d.id, 'user-agent': 'Avara-Alerts/1' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`The receiver answered ${res.status}.`);
    await db.update(t).set({ status: 'sent', sentAt: new Date(), attempts: d.attempts + 1, claimedBy: null, claimedAt: null, lastError: null }).where(eq(t.id, d.id));
  } catch (e) {
    const attempts = d.attempts + 1; const wait = backoff() * 2 ** (attempts - 1); const msg = redactText(((e as Error).message ?? 'failed').split('\n')[0]).slice(0, 200);
    await db.update(t).set({ status: attempts >= MAX_ATTEMPTS ? 'failed' : 'retry', attempts, nextAttemptAt: new Date(Date.now() + wait), claimedBy: null, claimedAt: null, lastError: msg }).where(eq(t.id, d.id));
    if (attempts < MAX_ATTEMPTS) setTimeout(() => void dispatchAlerts(), wait + 50).unref();
  }
}
/** An address was set: the alerts that were parked waiting for one go out now, once each. */
export async function releaseWaitingAlerts(projectId: string): Promise<void> {
  const db = await getDb(); const ids = (await db.select({ id: schema.journeyIncidents.id }).from(schema.journeyIncidents).where(eq(schema.journeyIncidents.projectId, projectId))).map((x) => x.id); if (!ids.length) return;
  await db.update(schema.alertDeliveries).set({ status: 'pending', nextAttemptAt: new Date() }).where(and(eq(schema.alertDeliveries.status, 'no_channel'), inArray(schema.alertDeliveries.incidentId, ids)));
  void dispatchAlerts();
}
/** After a restart: a delivery that was mid-send is retried (the Idempotency-Key lets the receiver drop a repeat). */
export async function resumeAlerts(): Promise<void> {
  const db = await getDb(); const t = schema.alertDeliveries;
  await db.update(t).set({ status: 'retry', claimedBy: null, claimedAt: null }).where(and(eq(t.status, 'sending'), or(isNull(t.claimedAt), lt(t.claimedAt, new Date(Date.now() - STALE())), ne(t.claimedBy, INSTANCE))));   // a send claimed by another (dead) process
  void dispatchAlerts();
}
