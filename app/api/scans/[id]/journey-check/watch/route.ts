// "Watch this journey": save the journey the automatic check found as an approved flow (version 1), once. It reuses the same code as accepting a discovered journey.
// Repeating it, or two people at once, returns the same flow. An approved flow that already exists for this journey is returned as it is and never changed.
import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db/index.ts';
import { sameOrigin } from '@/lib/access.ts';
import { projectFlowAccess } from '@/lib/flows/access.ts';
import { acceptJourney, savedJourneys } from '@/lib/flows/discovery.ts';
import type { Journey } from '@/packages/contracts/index.ts';
import { startWatch } from '@/lib/flows/monitor.ts';

export const dynamic = 'force-dynamic';
const err = (status: number, error: string, message: string) => NextResponse.json({ error, message }, { status });
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return err(403, 'bad_origin', 'Request refused.');
  const { id } = await ctx.params; if (!/^[0-9a-f-]{36}$/i.test(id)) return err(404, 'not_found', 'Not found.');
  const db = await getDb(); const [row] = await db.select().from(schema.scanJourneyChecks).where(eq(schema.scanJourneyChecks.scanId, id));
  if (!row?.projectId) return err(404, 'not_found', 'Not found.');
  const g = await projectFlowAccess(row.projectId); if ('res' in g) return g.res;
  // Which journey: the one named in the body (a check can hold several), else the first one that finished.
  const body = (await req.json().catch(() => null)) as { journeyId?: unknown } | null; const want = typeof body?.journeyId === 'string' ? body.journeyId : null;
  const kids = await db.select().from(schema.scanJourneyRuns).where(eq(schema.scanJourneyRuns.checkId, row.id)).orderBy(asc(schema.scanJourneyRuns.position));
  const kid = kids.length ? (want ? kids.find((k) => (k.journey as unknown as Journey).id === want) : kids.find((k) => k.status === 'done')) : null;
  const j = (kid ? kid.journey : row.journey) as unknown as Journey | null;
  if (!want && !kids.length && row.savedFlowId) return NextResponse.json({ flowId: row.savedFlowId, already: true });
  if (!j || (kid ? kid.status !== 'done' : row.status !== 'done') || !row.discoveryId) return err(409, 'not_ready', 'There is no finished journey check to watch yet.');
  const have = (await savedJourneys(row.projectId))[j.key]; if (have) { await startWatch(have.flowId, g.user.id); return NextResponse.json({ flowId: have.flowId, already: true }); }
  const r = await acceptJourney(row.discoveryId, j.id, g.user.id, {});
  const flowId = r.ok ? r.flowId : r.error === 'already_saved' ? (await savedJourneys(row.projectId))[j.key]?.flowId : null;
  if (!flowId) return err(r.ok ? 500 : r.status, r.ok ? 'error' : r.error, r.ok ? 'Could not save the journey.' : r.message);
  if (kid) await db.update(schema.scanJourneyRuns).set({ savedFlowId: flowId }).where(eq(schema.scanJourneyRuns.id, kid.id));
  if ((row.journey as unknown as Journey | null)?.key === j.key) await db.update(schema.scanJourneyChecks).set({ savedFlowId: flowId }).where(eq(schema.scanJourneyChecks.id, row.id));
  await startWatch(flowId, g.user.id);   // watching = production checks on a schedule, for the approved version (idempotent)
  return NextResponse.json({ flowId, already: !r.ok }, { status: r.ok ? 201 : 200 });
}
