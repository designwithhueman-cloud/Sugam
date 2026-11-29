import { NextResponse } from 'next/server';
import { projectFlowAccess } from '@/lib/flows/access.ts';
import { monitoringView } from '@/lib/flows/monitoring-view.ts';

export const dynamic = 'force-dynamic';
export async function GET(_req: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const g = await projectFlowAccess((await ctx.params).projectId); if ('res' in g) return g.res;
  return NextResponse.json(await monitoringView(g.project.id), { headers: { 'cache-control': 'no-store' } });
}
