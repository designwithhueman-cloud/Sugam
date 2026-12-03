// Runs the exposure checks for a project and keeps each run, so a later run can be compared with the one before it.
import { desc, eq } from 'drizzle-orm';
import { hasFeature } from '../plans.ts';
import { planForProject } from '../entitlements.ts';
import { getDb, schema } from '../db/index.ts';
import { auditSite, compareExposure, limitDetail, verdict, type ExposureResult } from '../../packages/security-exposure/index.ts';
import { BlockedUrlError, checkUrl } from '../net/guard.ts';
import { checkOwnership, isVerified, originOf } from './ownership.ts';
import { redactDeep } from './redact.ts';

const last = new Map<string, number>();   // one run per project every 20 seconds, in this process
export type RunOut = { ok: true; run: { id: string; at: string; active: boolean; results: ExposureResult[] }; verdict: ReturnType<typeof verdict>; changes: ReturnType<typeof compareExposure>; previousAt: string | null } | { ok: false; status: number; error: string; message: string };

/** May this viewer see WHERE a leaked key is and its masked preview? Only on a plan that includes the ownership checks, and only once the site is proved to be theirs. Everyone else sees what was found and how many.
 *  The workspace is read from the database, never taken from the caller. Anything that cannot be decided answers no. */
export async function detailAllowed(projectId: string): Promise<boolean> {
  try {
    if (!hasFeature(await planForProject(projectId), 'exposure_checks')) return false;
    const [p] = await (await getDb()).select({ organizationId: schema.projects.organizationId, liveUrl: schema.projects.liveUrl }).from(schema.projects).where(eq(schema.projects.id, projectId));
    return !!p?.liveUrl && (await isVerified(p.organizationId, originOf(p.liveUrl)));
  } catch { return false; }
}

/** The one place the checks run and a run is kept. `url` is the address being checked; the proof is matched against ITS origin, never against the project's saved address, so a project cannot lend its proof to another site.
 *  The ownership checks (SEC-012 to SEC-014) run only for a plan that includes them AND a proof that is on the live site right now (checked here, every run, including automatic and scheduled ones). Anything else stays passive,
 *  and says why. The workspace is read from the database, never taken from the caller: a project that moved takes no proof with it. `record: 'active_only'` keeps a Launch check history row only when the ownership checks ran. */
export async function performExposureCheck(input: { projectId: string; url: string; userId: string | null; record?: 'always' | 'active_only'; allowActive?: boolean }) {
  const paid = hasFeature(await planForProject(input.projectId), 'exposure_checks');
  const db = await getDb();
  const [owner] = await db.select({ organizationId: schema.projects.organizationId }).from(schema.projects).where(eq(schema.projects.id, input.projectId));
  const allow = input.allowActive !== false;
  const proof = allow && paid && owner && (await isVerified(owner.organizationId, originOf(input.url))) ? await checkOwnership(owner.organizationId, input.url) : null;
  const active = proof?.ok === true;
  const inactiveReason = !allow ? 'These checks are switched off for now.' : !paid ? 'These checks, for private files, source code and open tables, are part of the Creator and Agency plans. They also need you to show the site is yours.' : proof && !proof.ok ? `These checks did not run: we could not confirm your verification line on your live site just now. ${proof.message}` : undefined;
  const testBase = process.env.ALLOW_PRIVATE_HOSTS ? process.env.LC_TEST_SUPABASE_BASE : undefined;   // tests only: points the database check at a fixture; unset in production
  const results = await auditSite(input.url, { active, inactiveReason, ...(testBase ? { supabaseBaseFor: () => testBase } : {}) });
  const [prev] = await db.select().from(schema.exposureRuns).where(eq(schema.exposureRuns.projectId, input.projectId)).orderBy(desc(schema.exposureRuns.createdAt)).limit(1);
  let row: typeof schema.exposureRuns.$inferSelect | null = null;
  if ((input.record ?? 'always') === 'always' || active) [row] = await db.insert(schema.exposureRuns).values({ projectId: input.projectId, url: input.url, active, results: redactDeep(results) as unknown as Record<string, unknown>[], createdBy: input.userId }).returning();
  return { paid, active, results, row, prev };
}

export async function runExposureCheck(project: { id: string; liveUrl: string | null }, userId: string): Promise<RunOut> {
  // The passive checks (SEC-011) run on every plan and give every plan the same findings. The ownership checks (SEC-012 to SEC-014) need a plan that includes them AND current proof. One entitlement policy, checked where the work starts.
  if (!project.liveUrl) return { ok: false, status: 400, error: 'no_url', message: 'Add your live address to the project first.' };
  try { await checkUrl(project.liveUrl); } catch (e) { if (e instanceof BlockedUrlError) return { ok: false, status: 400, error: 'blocked_url', message: e.message }; throw e; }
  if (Date.now() - (last.get(project.id) ?? 0) < 20_000) return { ok: false, status: 429, error: 'too_soon', message: 'Please wait a few seconds before checking again.' };
  last.set(project.id, Date.now());
  const { paid, active, results, row, prev } = await performExposureCheck({ projectId: project.id, url: project.liveUrl, userId });
  const changes = prev && prev.url === project.liveUrl ? compareExposure(prev.results as unknown as ExposureResult[], results) : [];
  const shown = limitDetail(results, paid && active);   // what this viewer may read; the stored copy stays complete (and masked) for the owner
  return { ok: true, run: { id: row!.id, at: row!.createdAt.toISOString(), active, results: shown }, verdict: verdict(results, { ownershipChecks: paid }), changes, previousAt: prev && prev.url === project.liveUrl ? prev.createdAt.toISOString() : null };
}

/** `detail` must be passed by the caller (see detailAllowed). It defaults to NO, so a caller that forgets it shows less, never more. */
export async function latestRuns(projectId: string, n = 5, detail = false) {
  const rows = await (await getDb()).select().from(schema.exposureRuns).where(eq(schema.exposureRuns.projectId, projectId)).orderBy(desc(schema.exposureRuns.createdAt)).limit(n);
  return rows.map((r) => ({ id: r.id, at: r.createdAt.toISOString(), url: r.url, active: r.active, results: limitDetail(r.results as unknown as ExposureResult[], detail) }));
}
