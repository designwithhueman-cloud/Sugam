import { NextResponse } from 'next/server';
import { getDb, schema } from '@/lib/db/index.ts';
import { checkUrl, BlockedUrlError } from '@/lib/net/guard.ts';
import { isStandard } from '@/lib/standards.ts';
import { enqueueScan } from '@/lib/queue.ts';
import { currentUser } from '@/lib/auth.ts';
import { sameOrigin } from '@/lib/access.ts';
import { addClaim } from '@/lib/claims.ts';
import { clientIp } from '@/lib/ip.ts';
import { redactText } from '@/lib/security/redact.ts';
import { resolveSiteProject } from '@/lib/sites.ts';
import { scheduleAutoJourney } from '@/lib/flows/auto.ts';
import { scheduleAutoSecurity } from '@/lib/security/auto.ts';

export const dynamic = 'force-dynamic';
const hits = new Map<string, number[]>();
const WINDOW = 600_000;
// Keep the map from growing forever: drop keys with no recent hits once it gets large.
function prune(now: number) { if (hits.size < 2000) return; for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > WINDOW) hits.delete(k); }
function limited(ip: string, max: number) { const now = Date.now(); prune(now); const a = (hits.get(ip) || []).filter((t) => now - t < WINDOW); a.push(now); hits.set(ip, a); return a.length > Number(process.env.SCAN_RATE_LIMIT || max); }

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'bad_origin', message: 'Request refused.' }, { status: 403 });
  const user = await currentUser();
  const ip = user ? user.id : 'anon:' + clientIp(req.headers);
  // Per-caller limit, then one ceiling for all anonymous scans in this process: the caller's address comes from a header that can be
  // spoofed when no trusted proxy sets it (see lib/ip.ts), so the ceiling bounds the load whatever the header says.
  if (limited(ip, user ? 20 : 5) || (!user && limited('anon:*', Number(process.env.ANON_SCAN_CEILING || 60)))) return NextResponse.json({ error: 'rate_limited', message: 'Too many scans from your network. Please wait a few minutes.' }, { status: 429 });
  let body: { url?: unknown; standard?: unknown; goal?: unknown; projectId?: unknown; org?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'bad_json', message: 'Invalid request.' }, { status: 400 }); }
  let url = String(body.url || '').trim();
  if (!url) return NextResponse.json({ error: 'invalid_url', message: 'Enter the address of a public website.' }, { status: 422 });
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
  const standard = isStandard(body.standard) ? body.standard : 'wcag22aa';
  try { url = (await checkUrl(url)).toString(); }
  catch (e) { if (e instanceof BlockedUrlError) return NextResponse.json({ error: e.code, message: e.message }, { status: 422 }); throw e; }
  const db = await getDb();
  // The main goal is optional and builder-confirmed: plain text, trimmed and capped.
  const goal = typeof body.goal === 'string' ? body.goal.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || null : null;
  const goalSafe = goal ? redactText(goal) : goal;   // a pasted key does not become part of the stored goal
  // A signed-in scan joins a project: the one picked, else the one already tracking this site, else a new one if the plan has room.
  // Several matches are never guessed: the person is asked (409), and the scan is only created once they choose.
  const site = user ? await resolveSiteProject(user, url, { projectId: body.projectId, org: body.org }) : null;
  if (site?.kind === 'forbidden') return NextResponse.json({ error: 'not_found', message: 'Project not found.' }, { status: 404 });
  if (site?.kind === 'choose') return NextResponse.json({ error: 'choose_project', message: 'Which project is this site?', choices: site.choices }, { status: 409 });
  const project = site?.kind === 'project' ? site : null;
  const [scan] = await db.insert(schema.scans).values({ url, standard, goal: goalSafe, createdBy: user?.id ?? null, ...(project ? { projectId: project.projectId, environment: project.environment } : {}) }).returning({ id: schema.scans.id });
  await enqueueScan(scan.id);
  await scheduleAutoSecurity(scan.id);   // the passive security check starts beside the scan on every plan, anonymous included: no button
  if (project) await scheduleAutoJourney(scan.id);   // the first journey check starts now, beside the scan (paid project scans only; one per scan)
  if (!user) await addClaim(scan.id);
  return NextResponse.json({ id: scan.id, ...(project ? { projectId: project.projectId, next: `/app/${project.orgSlug}/projects/${project.projectId}?scan=${scan.id}`, created: project.created } : site?.kind === 'standalone' && site.reason === 'plan_limit' ? { note: 'Your plan covers the sites it already tracks, so this was saved as a quick scan.' } : {}) }, { status: 202 });
}
