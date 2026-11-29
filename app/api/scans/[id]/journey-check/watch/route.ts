// "Watch this journey": save the journey the automatic check found as an approved flow (version 1), once. It reuses the same code as accepting a discovered journey.
// Repeating it, or two people at once, returns the same flow. An approved flow that already exists for this journey is returned as it is and never changed.
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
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
  if (row.savedFlowId) return NextResponse.json({ flowId: row.savedFlowId, already: true });
  const j = row.journey as unknown as Journey | null; if (row.status !== 'done' || !j || !row.discoveryId) return err(409, 'not_ready', 'There is no finished journey check to watch yet.');
  const r = await acceptJourney(row.discoveryId, j.id, g.user.id, {});
  const flowId = r.ok ? r.flowId : r.error === 'already_saved' ? (await savedJourneys(row.projectId))[j.key]?.flowId : null;
  if (!flowId) return err(r.ok ? 500 : r.status, r.ok ? 'error' : r.error, r.ok ? 'Could not save the journey.' : r.message);
  await db.update(schema.scanJourneyChecks).set({ savedFlowId: flowId }).where(eq(schema.scanJourneyChecks.id, row.id));
  await startWatch(flowId, g.user.id);   // watching = production checks on a schedule, for the approved version (idempotent)
  return NextResponse.json({ flowId, already: !r.ok }, { status: r.ok ? 201 : 200 });
}
