// The automatic first journey check of a scan: read-only, for the people who may see the scan. Polling this never starts anything.
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db/index.ts';
import { currentUser } from '@/lib/auth.ts';
import { canViewScan } from '@/lib/access.ts';
import { checkView } from '@/lib/flows/auto.ts';

export const dynamic = 'force-dynamic';
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params; const user = await currentUser();
  if (!/^[0-9a-f-]{36}$/i.test(id) || !user || !(await canViewScan(user, id))) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const db = await getDb(); const [row] = await db.select().from(schema.scanJourneyChecks).where(eq(schema.scanJourneyChecks.scanId, id));
  return NextResponse.json({ check: row ? await checkView(row) : null }, { headers: { 'cache-control': 'no-store' } });
}
