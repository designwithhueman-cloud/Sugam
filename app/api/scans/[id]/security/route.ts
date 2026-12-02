// The automatic passive security check of a scan, read-only, for the people who may see the scan (the owner, a project member, or the browser that started an anonymous scan).
// Polling this never starts anything. What it returns is already limited for the viewer: a type and a count for a leaked key unless the plan and the proof allow more.
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db/index.ts';
import { currentUser } from '@/lib/auth.ts';
import { canViewScan } from '@/lib/access.ts';
import { isClaimed } from '@/lib/claims.ts';
import { securityView } from '@/lib/security/auto.ts';
import { redactDeep } from '@/lib/security/redact.ts';

export const dynamic = 'force-dynamic';
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const user = await currentUser();
  if (!((await canViewScan(user, id)) || (await isClaimed(id)))) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const db = await getDb(); const [scan] = await db.select({ projectId: schema.scans.projectId }).from(schema.scans).where(eq(schema.scans.id, id));
  const view = await securityView(id, { projectId: scan?.projectId ?? null });
  return NextResponse.json({ security: view ? redactDeep(view) : null }, { headers: { 'cache-control': 'no-store' } });
}
