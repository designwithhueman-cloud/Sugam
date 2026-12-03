// The tool a person builds with, remembered on the server: once for the project, and optionally for one finding or journey. A finding's own choice wins over the project's; with neither,
// the page falls back to what this device remembered. Only members of the project can read or change it, and only tools in the registry are accepted.
import { and, eq } from 'drizzle-orm';
import { getDb, schema } from './db/index.ts';
import { TOOLS } from './fix-tools.ts';

export const isTool = (t: unknown): t is string => typeof t === 'string' && TOOLS.some((x) => x.id === t);
export const isSubject = (s: unknown): s is string => typeof s === 'string' && /^(journey|finding):[\w.:|/@%+=-]{1,200}$/.test(s);
export type Builders = { project: string | null; findings: Record<string, string> };

export async function builderChoices(projectId: string): Promise<Builders> {
  const db = await getDb(); const rows = await db.select().from(schema.builderChoices).where(eq(schema.builderChoices.projectId, projectId));
  return { project: rows.find((r) => r.kind === 'project')?.tool ?? null, findings: Object.fromEntries(rows.filter((r) => r.kind === 'finding').map((r) => [r.subject, r.tool])) };
}
/** The tool for one finding: its own choice, else the project's, else null (the page then uses what the device remembered). */
export const resolveBuilder = (b: Builders, subject: string): { tool: string | null; source: 'finding' | 'project' | null } =>
  b.findings[subject] ? { tool: b.findings[subject], source: 'finding' } : b.project ? { tool: b.project, source: 'project' } : { tool: null, source: null };

/** Sets (or, with tool null, clears) one choice. Idempotent: the same choice twice leaves one row. */
export async function setBuilder(projectId: string, userId: string, kind: 'project' | 'finding', subject: string, tool: string | null): Promise<void> {
  const db = await getDb(); const t = schema.builderChoices; const where = and(eq(t.projectId, projectId), eq(t.kind, kind), eq(t.subject, kind === 'project' ? '' : subject));
  if (!tool) { await db.delete(t).where(where); return; }
  await db.insert(t).values({ projectId, kind, subject: kind === 'project' ? '' : subject, tool, updatedBy: userId }).onConflictDoUpdate({ target: [t.projectId, t.kind, t.subject], set: { tool, updatedBy: userId, updatedAt: new Date() } });
}
