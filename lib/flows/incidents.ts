// Incidents for watched and compared journeys (M2). Every judged run of a journey is recorded as pass, fail or inconclusive, by approved VERSION and ENVIRONMENT
// (production or preview). From that, one incident is kept per (journey, version, environment) while it is open:
//   first failure     the first failure of this version in this environment (it has not passed there yet)
//   regression        it failed after passing in this environment on the same version
//   existing failure  it fails on both sides of a comparison, so the release did not introduce it
//   recovery          a confirmed pass on the SAME version and environment closes it (a preview pass never closes a production incident; a new version is a new baseline)
//   inconclusive      a run that could not be trusted as evidence (page down, safety stop, unreliable): recorded, and leaves an open incident open
// An incident opens once and recovers once: the partial unique index on open incidents and the unique alert per (incident, kind) make that true under any retry, restart or race.
import { and, eq, sql } from 'drizzle-orm';
import { getDb, schema } from '../db/index.ts';
import type { FlowRun } from '../../packages/contracts/index.ts';
import { inconclusiveReason, type Side } from '../../packages/flow-engine/environments.ts';
import { describeAssertion } from '../../packages/flow-engine/journeys.ts';
import { redactDeep } from '../security/redact.ts';
import { dispatchAlerts } from './alerts.ts';

export type Env = 'production' | 'preview';
export type Outcome = 'pass' | 'fail' | 'inconclusive';
export type Kind = 'first_failure' | 'regression' | 'existing_failure';
export const KIND_LABEL: Record<Kind, string> = { first_failure: 'First failure', regression: 'Regression', existing_failure: 'Existing failure' };

/** What one run means. A run that could not be trusted (no result, a safety stop, the start page not opening, different answers on repeat) is inconclusive, never a failure. */
export function classify(run: FlowRun | null, error: string | null = null): { outcome: Outcome; why: string | null } {
  const side = { status: run ? run.status : 'error', run, error } as Side;
  const why = inconclusiveReason(side);
  if (why) return { outcome: 'inconclusive', why };
  return { outcome: run!.status === 'passed' ? 'pass' : 'fail', why: null };
}

/** The failed step, the expected and observed result, and masked evidence for a failed run. Screenshots are never part of it. */
export function failureDetail(run: FlowRun, labels: Record<string, string> = {}) {
  const step = run.steps.find((s) => s.status === 'failed'); const bad = step?.assertions.find((a) => !a.passed);
  const name = (id: string) => labels[id] ?? id;
  const evidence = redactDeep({
    steps: run.steps.slice(0, 12).map((s) => ({ step: name(s.stepId), status: s.status, error: s.error, assertions: s.assertions.map((a) => ({ expected: describeAssertion(a.assertion), passed: a.passed, observed: String(a.observed).slice(0, 200) })) })),
    consoleErrors: run.consoleErrors.slice(0, 3), failedRequests: run.failedRequests.slice(0, 5), ms: run.ms, attempts: run.attempts,
  });
  return { failedStep: step ? name(step.stepId) : null, expected: bad ? describeAssertion(bad.assertion) : step ? `The step “${name(step.stepId)}” completes.` : null, observed: bad ? String(bad.observed).slice(0, 300) : step?.error ?? null, evidence };
}

export type Recorded = { outcome: Outcome; why: string | null; event: 'opened' | 'continued' | 'recovered' | 'kept_open' | null; incidentId: string | null; kind: Kind | null };
export type RecordInput = { flowId: string; projectId: string; version: number; environment: Env; run: FlowRun | null; runId?: string | null; error?: string | null; releaseId?: string | null; existing?: boolean; labels?: Record<string, string> };

export async function recordOutcome(i: RecordInput): Promise<Recorded> {
  const db = await getDb(); const { outcome, why } = classify(i.run, i.error ?? null); const t = schema;
  const res = await db.transaction(async (tx) => {
    const prior = await tx.select({ id: t.journeyOutcomes.id }).from(t.journeyOutcomes).where(and(eq(t.journeyOutcomes.flowId, i.flowId), eq(t.journeyOutcomes.version, i.version), eq(t.journeyOutcomes.environment, i.environment), eq(t.journeyOutcomes.outcome, 'pass'))).limit(1);
    await tx.insert(t.journeyOutcomes).values({ flowId: i.flowId, version: i.version, environment: i.environment, runId: i.runId ?? null, outcome, releaseId: i.releaseId ?? null, why });
    const scope = and(eq(t.journeyIncidents.flowId, i.flowId), eq(t.journeyIncidents.version, i.version), eq(t.journeyIncidents.environment, i.environment), eq(t.journeyIncidents.status, 'open'));
    const [open] = await tx.select().from(t.journeyIncidents).where(scope).limit(1); const now = new Date();
    if (outcome === 'inconclusive') {
      if (!open) return { event: null as Recorded['event'], incidentId: null, kind: null as Kind | null };
      await tx.update(t.journeyIncidents).set({ inconclusiveRuns: sql`${t.journeyIncidents.inconclusiveRuns} + 1`, lastCheckedAt: now, lastRunId: i.runId ?? open.lastRunId }).where(eq(t.journeyIncidents.id, open.id));
      return { event: 'kept_open' as const, incidentId: open.id, kind: open.kind as Kind };
    }
    if (outcome === 'pass') {
      if (!open) return { event: null, incidentId: null, kind: null };
      const closed = await tx.update(t.journeyIncidents).set({ status: 'recovered', recoveredAt: now, recoveredRunId: i.runId ?? null, recoveryReleaseId: i.releaseId ?? null, lastRunId: i.runId ?? null, lastCheckedAt: now }).where(and(eq(t.journeyIncidents.id, open.id), eq(t.journeyIncidents.status, 'open'))).returning({ id: t.journeyIncidents.id });
      if (!closed.length) return { event: null, incidentId: null, kind: null };   // another process recovered it first
      await tx.insert(t.alertDeliveries).values({ incidentId: open.id, kind: 'recovery' }).onConflictDoNothing();
      return { event: 'recovered' as const, incidentId: open.id, kind: open.kind as Kind };
    }
    if (open) { await tx.update(t.journeyIncidents).set({ failures: sql`${t.journeyIncidents.failures} + 1`, lastCheckedAt: now, lastRunId: i.runId ?? open.lastRunId }).where(eq(t.journeyIncidents.id, open.id)); return { event: 'continued' as const, incidentId: open.id, kind: open.kind as Kind }; }
    const kind: Kind = i.existing ? 'existing_failure' : prior.length ? 'regression' : 'first_failure'; const d = failureDetail(i.run!, i.labels);
    const [inc] = await tx.insert(t.journeyIncidents).values({ flowId: i.flowId, projectId: i.projectId, version: i.version, environment: i.environment, kind, releaseId: i.releaseId ?? null, openedRunId: i.runId ?? null, lastRunId: i.runId ?? null, lastCheckedAt: now, failedStep: d.failedStep, expected: d.expected, observed: d.observed, evidence: d.evidence as Record<string, unknown> }).onConflictDoNothing().returning({ id: t.journeyIncidents.id });
    if (!inc) return { event: 'continued' as const, incidentId: null, kind };   // lost the race to open it: the winner sent the alert
    await tx.insert(t.alertDeliveries).values({ incidentId: inc.id, kind: 'failure' }).onConflictDoNothing();
    return { event: 'opened' as const, incidentId: inc.id, kind };
  });
  if (res.event === 'opened' || res.event === 'recovered') void dispatchAlerts();
  return { outcome, why, ...res };
}

/** Both halves of a manual or deployment comparison: the published side is production, the preview side is preview. Both ran the same pinned version. */
export async function recordComparison(i: { comparisonId: string; flowId: string; version: number; published: { side: Side; runId: string | null }; preview: { side: Side; runId: string | null }; verdict: string }): Promise<void> {
  const db = await getDb(); const [f] = await db.select({ projectId: schema.flows.projectId, definition: schema.flows.definition }).from(schema.flows).where(eq(schema.flows.id, i.flowId)); if (!f) return;
  const [c] = await db.select({ ev: schema.flowComparisons.deploymentEventId }).from(schema.flowComparisons).where(eq(schema.flowComparisons.id, i.comparisonId));
  let releaseId: string | null = null; if (c?.ev) { const [e] = await db.select({ d: schema.deploymentEvents.deploymentId }).from(schema.deploymentEvents).where(eq(schema.deploymentEvents.id, c.ev)); releaseId = e?.d ?? null; }
  const labels = Object.fromEntries(((f.definition as { steps?: { id: string; label?: string }[] }).steps ?? []).filter((s) => s.label).map((s) => [s.id, s.label!]));
  const existing = i.verdict === 'existing_failure_both';
  await recordOutcome({ flowId: i.flowId, projectId: f.projectId, version: i.version, environment: 'production', run: i.published.side.run, runId: i.published.runId, error: i.published.side.error, releaseId, existing, labels });
  await recordOutcome({ flowId: i.flowId, projectId: f.projectId, version: i.version, environment: 'preview', run: i.preview.side.run, runId: i.preview.runId, error: i.preview.side.error, releaseId, existing, labels });
}
