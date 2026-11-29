// The one alert channel: a webhook address, set by a workspace owner or admin. Incident alerts (a failure, a recovery) are POSTed to it. The address is checked with the same
// guard as every outbound address (no private or internal hosts) and is never shown back in full: it often contains a secret.
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db/index.ts';
import { canManage, sameOrigin } from '@/lib/access.ts';
import { projectFlowAccess } from '@/lib/flows/access.ts';
import { checkUrl, BlockedUrlError } from '@/lib/net/guard.ts';
import { releaseWaitingAlerts } from '@/lib/flows/alerts.ts';

export const dynamic = 'force-dynamic';
const err = (status: number, error: string, message: string) => NextResponse.json({ error, message }, { status });
export async function PUT(req: Request, ctx: { params: Promise<{ projectId: string }> }) {
  if (!sameOrigin(req)) return err(403, 'bad_origin', 'Request refused.');
  const g = await projectFlowAccess((await ctx.params).projectId); if ('res' in g) return g.res;
  if (!canManage(g.role)) return err(403, 'forbidden', 'Only an owner or admin can set the alert address.');
  const { url } = (await req.json().catch(() => ({}))) as { url?: unknown };
  const db = await getDb();
  if (url === null || url === '') { await db.update(schema.projects).set({ alertWebhookUrl: null }).where(eq(schema.projects.id, g.project.id)); return NextResponse.json({ ok: true, alertAddress: null }); }
  if (typeof url !== 'string' || url.length > 500 || !/^https?:\/\//i.test(url)) return err(400, 'invalid_url', 'Enter a web address that starts with https://.');
  try { await checkUrl(url); } catch (e) { if (e instanceof BlockedUrlError) return err(400, 'blocked_url', e.message); throw e; }
  await db.update(schema.projects).set({ alertWebhookUrl: url }).where(eq(schema.projects.id, g.project.id));
  void releaseWaitingAlerts(g.project.id);   // alerts that were waiting for an address go out now, once
  let origin = ''; try { origin = new URL(url).origin; } catch { /* checked above */ }
  return NextResponse.json({ ok: true, alertAddress: `${origin}/…` });
}
