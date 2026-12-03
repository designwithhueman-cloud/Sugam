// One-URL scans belong to a project, and a returning visitor's second scan of the same site belongs to the SAME project, so its history and
// "what changed" stay in one place. This decides which project a standalone, signed-in scan joins:
//   - a project the person picked is honoured (they must be a member of its workspace);
//   - otherwise an unambiguous match on the site's host (www. and the scheme are ignored) in the active workspace is reused;
//   - several matches: the caller must ask the person to choose, nothing is guessed;
//   - no match: a new project is created only if the workspace's plan still has room (the cap is applied to NEW projects only);
//   - with no active workspace to choose (several workspaces, none named) or no room, the scan stays a personal quick scan, as before.
// Adding a URL never confirms ownership: security checks that need it have their own confirmation (launch-check/ownership), untouched here.
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { getDb, schema } from './db/index.ts';
import { LIMITS } from './plans.ts';

type Env = 'live' | 'staging';
export type Resolution =
  | { kind: 'project'; projectId: string; orgSlug: string; environment: Env; created: boolean }
  | { kind: 'choose'; choices: { projectId: string; name: string; orgSlug: string; orgName: string }[] }
  | { kind: 'standalone'; reason: 'no_active_workspace' | 'plan_limit' | 'bad_url' }
  | { kind: 'forbidden' };

/** The site a reader would name: the host, lower case, without a leading www. Null when it is not an address. */
export const siteHost = (u: string | null | undefined): string | null => { if (!u) return null; try { return new URL(/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : 'https://' + u).host.toLowerCase().replace(/^www\./, '') || null; } catch { return null; } };

const locks = new Map<string, Promise<unknown>>();
/** One creator at a time per workspace and site in this process, so two submissions at once make one project, not two. */
async function locked<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const run = (locks.get(key) ?? Promise.resolve()).catch(() => {}).then(fn); locks.set(key, run);
  try { return await run; } finally { if (locks.get(key) === run) locks.delete(key); }
}

type P = typeof schema.projects.$inferSelect;
const envOf = (p: Pick<P, 'liveUrl' | 'stagingUrl'>, host: string): Env => (siteHost(p.stagingUrl) === host && siteHost(p.liveUrl) !== host ? 'staging' : 'live');

export async function resolveSiteProject(user: { id: string }, url: string, o: { projectId?: unknown; org?: unknown } = {}): Promise<Resolution> {
  const host = siteHost(url); if (!host) return { kind: 'standalone', reason: 'bad_url' };
  const db = await getDb();
  const mine = await db.select({ org: schema.organizations }).from(schema.memberships).innerJoin(schema.organizations, eq(schema.organizations.id, schema.memberships.organizationId)).where(eq(schema.memberships.userId, user.id));
  if (!mine.length) return { kind: 'standalone', reason: 'no_active_workspace' };
  const slugOf = new Map(mine.map((m) => [m.org.id, m.org.slug]));

  if (typeof o.projectId === 'string' && o.projectId) {   // the person picked a project: honour it
    if (!/^[0-9a-f-]{36}$/i.test(o.projectId)) return { kind: 'forbidden' };
    const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, o.projectId));
    if (!p || !slugOf.has(p.organizationId)) return { kind: 'forbidden' };
    return { kind: 'project', projectId: p.id, orgSlug: slugOf.get(p.organizationId)!, environment: envOf(p, host), created: false };
  }
  let scope = mine;
  if (typeof o.org === 'string' && o.org) { scope = mine.filter((m) => m.org.slug === o.org); if (!scope.length) return { kind: 'forbidden' }; }
  const match = async (orgIds: string[]) => (await db.select().from(schema.projects).where(inArray(schema.projects.organizationId, orgIds))).filter((p) => siteHost(p.liveUrl) === host || siteHost(p.stagingUrl) === host);
  const found = (ps: P[]): Resolution | null => {
    if (ps.length === 1) return { kind: 'project', projectId: ps[0].id, orgSlug: slugOf.get(ps[0].organizationId)!, environment: envOf(ps[0], host), created: false };
    if (ps.length > 1) return { kind: 'choose', choices: ps.map((p) => ({ projectId: p.id, name: p.name, orgSlug: slugOf.get(p.organizationId)!, orgName: mine.find((m) => m.org.id === p.organizationId)!.org.name })).sort((a, b) => a.name.localeCompare(b.name)) };
    return null;
  };
  const hit = found(await match(scope.map((m) => m.org.id))); if (hit) return hit;
  if (scope.length !== 1) return { kind: 'standalone', reason: 'no_active_workspace' };   // several workspaces and none named: do not guess where it goes

  const org = scope[0].org;
  return locked(`${org.id}|${host}`, async () => {
    const again = found(await match([org.id])); if (again) return again;   // another submission made it while this one waited
    if ((await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.organizationId, org.id))).length >= LIMITS[org.plan].sites) return { kind: 'standalone' as const, reason: 'plan_limit' as const };
    const clients = await db.select().from(schema.clients).where(eq(schema.clients.organizationId, org.id));
    let client = clients.find((c) => c.name === 'My sites') ?? (clients.length >= LIMITS[org.plan].clients ? [...clients].sort((a, b) => +a.createdAt - +b.createdAt)[0] : undefined);
    if (!client) [client] = await db.insert(schema.clients).values({ organizationId: org.id, name: 'My sites' }).returning();
    const origin = new URL(/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : 'https://' + url).origin;
    const [p] = await db.insert(schema.projects).values({ organizationId: org.id, clientId: client.id, name: host, liveUrl: origin }).returning();
    return { kind: 'project' as const, projectId: p.id, orgSlug: org.slug, environment: 'live' as const, created: true };
  });
}

/** An anonymous scan that was just claimed by an account joins the right project, once. Safe to call again: a scan that already has a project is left alone. */
export async function attachScanToProject(user: { id: string }, scan: { id: string; url: string; projectId: string | null }): Promise<Resolution | null> {
  if (scan.projectId) return null;
  const r = await resolveSiteProject(user, scan.url); if (r.kind !== 'project') return r;
  const db = await getDb();
  await db.update(schema.scans).set({ projectId: r.projectId, environment: r.environment, createdBy: user.id }).where(and(eq(schema.scans.id, scan.id), isNull(schema.scans.projectId)));
  return r;
}
