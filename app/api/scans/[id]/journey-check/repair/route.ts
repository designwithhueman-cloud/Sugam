// "Verify repair" for one broken journey of a scan's automatic check. POST starts one verification (or returns the one already running); polling the check shows its progress.
// The tool the person fixed in is remembered for that journey, so the next fix opens in the same one. Paid plans only, like every journey feature.
import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db/index.ts';
import { sameOrigin } from '@/lib/access.ts';
import { projectFlowAccess } from '@/lib/flows/access.ts';
import { startRepair } from '@/lib/flows/repair.ts';
import { builderChoices, isTool, setBuilder } from '@/lib/builders.ts';
import type { Journey } from '@/packages/contracts/index.ts';

export const dynamic = 'force-dynamic';
const err = (status: number, error: string, message: string) => NextResponse.json({ error, message }, { status });
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return err(403, 'bad_origin', 'Request refused.');
  const { id } = await ctx.params; if (!/^[0-9a-f-]{36}$/i.test(id)) return err(404, 'not_found', 'Not found.');
  const db = await getDb(); const [row] = await db.select().from(schema.scanJourneyChecks).where(eq(schema.scanJourneyChecks.scanId, id));
  if (!row?.projectId) return err(404, 'not_found', 'Not found.');
  const g = await projectFlowAccess(row.projectId); if ('res' in g) return g.res;
  const body = (await req.json().catch(() => null)) as { journeyId?: unknown; tool?: unknown } | null;
  if (typeof body?.journeyId !== 'string') return err(400, 'bad_request', 'Say which journey to verify.');
  const kids = await db.select().from(schema.scanJourneyRuns).where(eq(schema.scanJourneyRuns.checkId, row.id)).orderBy(asc(schema.scanJourneyRuns.position));
  const kid = kids.find((k) => (k.journey as unknown as Journey).id === body.journeyId); if (!kid) return err(404, 'not_found', 'Journey not found.');
  const saved = typeof body.tool === 'string' ? null : await builderChoices(row.projectId);
  const tool = typeof body.tool === 'string' ? body.tool : saved!.findings[`journey:${kid.journeyKey}`] ?? saved!.project ?? 'lovable';
  if (!isTool(tool)) return err(400, 'unknown_tool', 'Pick the tool you fixed this in.');
  const r = await startRepair(row.projectId, kid.id, g.user.id, tool); if (!r.ok) return err(r.status, r.error, r.message);
  await setBuilder(row.projectId, g.user.id, 'finding', `journey:${kid.journeyKey}`, tool);
  return NextResponse.json({ repairId: r.repairId, already: r.already }, { status: r.already ? 200 : 202 });
}
