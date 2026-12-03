// The builder a person fixes in, for a project and for single findings. Any member of the project may read or set it, on every plan (it is a preference, not a feature).
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth.ts';
import { projectAccess, sameOrigin } from '@/lib/access.ts';
import { builderChoices, isSubject, isTool, setBuilder } from '@/lib/builders.ts';

export const dynamic = 'force-dynamic';
const err = (status: number, error: string, message: string) => NextResponse.json({ error, message }, { status });
async function gate(projectId: string) { const user = await currentUser(); if (!user) return { res: err(401, 'unauthorised', 'Sign in first.') }; const a = await projectAccess(user, projectId); return a ? { user } : { res: err(404, 'not_found', 'Project not found.') }; }

export async function GET(_req: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params; const g = await gate(projectId); if ('res' in g) return g.res;
  return NextResponse.json(await builderChoices(projectId), { headers: { 'cache-control': 'no-store' } });
}
/** Body: { scope: 'project' | 'finding', tool: string | null, subject?: 'journey:<key>' | 'finding:<id>' }. A null tool clears the choice. */
export async function PUT(req: Request, ctx: { params: Promise<{ projectId: string }> }) {
  if (!sameOrigin(req)) return err(403, 'bad_origin', 'Request refused.');
  const { projectId } = await ctx.params; const g = await gate(projectId); if ('res' in g) return g.res;
  const b = (await req.json().catch(() => null)) as { scope?: unknown; tool?: unknown; subject?: unknown } | null;
  if (!b || (b.scope !== 'project' && b.scope !== 'finding')) return err(400, 'bad_scope', 'scope must be “project” or “finding”.');
  if (b.tool !== null && !isTool(b.tool)) return err(400, 'unknown_tool', 'That tool is not one Avara writes fixes for.');
  if (b.scope === 'project' && b.tool === null) return err(400, 'tool_required', 'A project needs a tool; clear a single finding instead.');
  if (b.scope === 'finding' && !isSubject(b.subject)) return err(400, 'bad_subject', 'Say which finding or journey this is for.');
  await setBuilder(projectId, g.user.id, b.scope, b.scope === 'finding' ? (b.subject as string) : '', b.tool as string | null);
  return NextResponse.json(await builderChoices(projectId));
}
