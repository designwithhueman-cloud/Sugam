// A saved flow whose last run failed: what failed and the fix for the person's builder (GET), and "Verify repair" (POST), which replays the flow's newest approved version and one
// neighbouring flow that passed. Same rules as a journey verification: one at a time per flow, a busy worker judges nothing, project members on Creator and Agency.
import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/access.ts';
import { flowAccess } from '@/lib/flows/access.ts';
import { flowRepairInfo, startFlowRepair } from '@/lib/flows/repair.ts';
import { builderChoices, resolveBuilder, setBuilder, isTool } from '@/lib/builders.ts';

export const dynamic = 'force-dynamic';
const err = (status: number, error: string, message: string) => NextResponse.json({ error, message }, { status });
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await flowAccess((await ctx.params).id); if ('res' in a) return a.res;
  const info = await flowRepairInfo(a.flow.projectId, a.flow.id); const b = await builderChoices(a.flow.projectId);
  return NextResponse.json({ repair: info ? { ...info, builder: resolveBuilder(b, `journey:flow:${a.flow.id}`), projectTool: b.project } : null }, { headers: { 'cache-control': 'no-store' } });
}
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return err(403, 'bad_origin', 'Request refused.');
  const a = await flowAccess((await ctx.params).id); if ('res' in a) return a.res;
  const body = (await req.json().catch(() => null)) as { tool?: unknown } | null; const b = await builderChoices(a.flow.projectId);
  const tool = typeof body?.tool === 'string' ? body.tool : resolveBuilder(b, `journey:flow:${a.flow.id}`).tool ?? 'lovable'; if (!isTool(tool)) return err(400, 'unknown_tool', 'Pick the tool you fixed this in.');
  const r = await startFlowRepair(a.flow.projectId, a.flow.id, a.user.id, tool); if (!r.ok) return err(r.status, r.error, r.message);
  await setBuilder(a.flow.projectId, a.user.id, 'finding', `journey:flow:${a.flow.id}`, tool);
  return NextResponse.json({ repairId: r.repairId, already: r.already }, { status: r.already ? 200 : 202 });
}
