// Start, pause or resume watching a saved journey (production checks on a schedule). Part of saved flows: Creator and Agency only.
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db/index.ts';
import { sameOrigin } from '@/lib/access.ts';
import { flowAccess } from '@/lib/flows/access.ts';
import { startWatch, pauseWatch, resumeWatch } from '@/lib/flows/monitor.ts';

export const dynamic = 'force-dynamic';
const err = (status: number, error: string, message: string) => NextResponse.json({ error, message }, { status });
const view = (w: typeof schema.journeyWatches.$inferSelect | null) => w && { flowId: w.flowId, status: w.status, intervalMs: w.intervalMs, nextCheckAt: w.status === 'active' ? w.nextCheckAt : null, lastOutcome: w.lastOutcome, lastCheckedAt: w.lastCheckedAt };
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await flowAccess((await ctx.params).id); if ('res' in g) return g.res;
  const db = await getDb(); const [w] = await db.select().from(schema.journeyWatches).where(eq(schema.journeyWatches.flowId, g.flow.id)); return NextResponse.json({ watch: view(w ?? null) });
}
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return err(403, 'bad_origin', 'Request refused.');
  const g = await flowAccess((await ctx.params).id); if ('res' in g) return g.res;
  const { action } = (await req.json().catch(() => ({}))) as { action?: string };
  if (action === 'pause') { const w = await pauseWatch(g.flow.id); return w ? NextResponse.json({ watch: view(w) }) : err(404, 'not_watched', 'This journey is not being watched.'); }
  if (action === 'resume') { const w = await resumeWatch(g.flow.id); return w ? NextResponse.json({ watch: view(w) }) : err(404, 'not_watched', 'This journey is not being watched.'); }
  if (action === 'start' || action === undefined) { const w = await startWatch(g.flow.id, g.user.id); return NextResponse.json({ watch: view(w) }, { status: 200 }); }
  return err(400, 'bad_action', 'Use start, pause or resume.');
}
