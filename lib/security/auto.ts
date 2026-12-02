// The automatic passive security check. When a scan is created (from every entry point, on every plan, anonymous included) this starts beside it: no button, nothing to configure.
// It reads the page and its scripts with GET only (packages/security-exposure `auditSite` with `active: false`), looking for secret keys in the site's code (SEC-011). It never runs the
// ownership checks (SEC-012 to SEC-014): those are listed as "Not checked", with the reason. It never holds up the scan or the report, and every failure ends as "Could not check".
//   One row per scan (unique), claimed by one conditional UPDATE, run one at a time in this process, picked up again after a restart. Results are stored MASKED; masking that fails or does not
//   hold stores nothing. What a viewer may read of them is decided when they are read: `limitDetail` keeps the type and count, and drops where a key is, unless the plan and the proof allow it.
import crypto from 'node:crypto';
import { and, asc, eq, lt } from 'drizzle-orm';
import { getDb, schema } from '../db/index.ts';
import { auditSite, limitDetail, type ExposureResult } from '../../packages/security-exposure/index.ts';
import { BlockedUrlError, checkUrl } from '../net/guard.ts';
import { logError, redactDeep, redactText } from './redact.ts';
import { detailAllowed, performExposureCheck } from './service.ts';

const INSTANCE = crypto.randomUUID();
const STALE_MS = () => Number(process.env.AUTO_SECURITY_STALE_MS) || 300_000;
const DEADLINE_MS = () => Number(process.env.AUTO_SECURITY_MS) || 60_000;
export const NOT_CHECKED_REASON = 'These checks look for private files, source code and open tables. They are part of Creator and Agency, and they also need you to show the site is yours.';

/** Called right after a scan is created. Idempotent per scan: a refresh, a retry or a second entry point cannot start another run. */
export async function scheduleAutoSecurity(scanId: string): Promise<'scheduled' | 'duplicate' | 'ineligible'> {
  try {
    const db = await getDb(); const [scan] = await db.select({ id: schema.scans.id }).from(schema.scans).where(eq(schema.scans.id, scanId));
    if (!scan) return 'ineligible';
    const ins = await db.insert(schema.scanSecurity).values({ scanId }).onConflictDoNothing().returning({ id: schema.scanSecurity.id });
    if (!ins.length) return 'duplicate';
    void drainSecurity();
    return 'scheduled';
  } catch (e) { logError(`automatic security check not scheduled ${scanId}`, e); return 'ineligible'; }
}

let draining = false, again = false;
export async function drainSecurity(): Promise<void> {
  if (draining) { again = true; return; } draining = true;
  try { await requeueStale(); do { again = false; for (;;) { const row = await claimNext(); if (!row) break; await processRow(row); } } while (again); }
  catch (e) { logError('automatic security drain', e); }
  finally { draining = false; }
}

async function requeueStale() {
  const db = await getDb();
  await db.update(schema.scanSecurity).set({ status: 'queued', claimedBy: null, claimedAt: null }).where(and(eq(schema.scanSecurity.status, 'running'), lt(schema.scanSecurity.claimedAt, new Date(Date.now() - STALE_MS()))));
}
async function claimNext() {
  const db = await getDb();
  for (let i = 0; i < 5; i++) {
    const [c] = await db.select({ id: schema.scanSecurity.id }).from(schema.scanSecurity).where(eq(schema.scanSecurity.status, 'queued')).orderBy(asc(schema.scanSecurity.createdAt)).limit(1); if (!c) return null;
    const [r] = await db.update(schema.scanSecurity).set({ status: 'running', claimedBy: INSTANCE, claimedAt: new Date(), startedAt: new Date() }).where(and(eq(schema.scanSecurity.id, c.id), eq(schema.scanSecurity.status, 'queued'))).returning();
    if (r) return r;   // otherwise another claimant won this row: look again
  }
  return null;
}

type Row = typeof schema.scanSecurity.$inferSelect;
const fail = async (row: Row, reason: string, message: string) => { const db = await getDb(); await db.update(schema.scanSecurity).set({ status: 'failed', reason, message, results: null, finishedAt: new Date() }).where(eq(schema.scanSecurity.id, row.id)); };

async function processRow(row: Row): Promise<void> {
  try {
    const db = await getDb(); const [scan] = await db.select({ url: schema.scans.url, projectId: schema.scans.projectId }).from(schema.scans).where(eq(schema.scans.id, row.scanId));
    if (!scan) return void (await fail(row, 'failed', 'The scan no longer exists.'));
    try { await checkUrl(scan.url); } catch (e) { if (e instanceof BlockedUrlError) return void (await fail(row, 'blocked_url', e.message)); throw e; }
    const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(Object.assign(new Error('timed out'), { code: 'timed_out' })), DEADLINE_MS()).unref());
    // A project scan goes through the one shared check: it runs the ownership checks too when the plan includes them, the scanned site's origin is proved, and the proof is on the live site right now.
    // Anything else, and every scan without a project, stays passive with the reason. The kill switch AUTO_SECURITY_ACTIVE=off turns the ownership checks off everywhere.
    const allowActive = process.env.AUTO_SECURITY_ACTIVE !== 'off';
    const run = await Promise.race([scan.projectId ? performExposureCheck({ projectId: scan.projectId, url: scan.url, userId: null, record: 'active_only', allowActive }) : auditSite(scan.url, { active: false, inactiveReason: NOT_CHECKED_REASON }).then((results) => ({ results, active: false })), timeout]);
    const raw = run.results; const active = run.active;
    // Mask, then check the mask held. If either step fails, nothing is stored: the check ends as "Could not check".
    let masked: ExposureResult[];
    try { masked = redactDeep(raw); const s = JSON.stringify(masked); if (redactText(s) !== s) throw new Error('masking did not hold'); }
    catch (e) { logError(`automatic security masking ${row.scanId}`, e); return void (await fail(row, 'masking_failed', 'The result could not be stored safely, so nothing was kept.')); }
    await db.update(schema.scanSecurity).set({ status: 'done', active, results: masked as unknown as Record<string, unknown>[], finishedAt: new Date() }).where(eq(schema.scanSecurity.id, row.id));
  } catch (e) {
    const code = (e as { code?: string }).code === 'timed_out' ? 'timed_out' : 'failed';
    logError(`automatic security check ${row.scanId}`, e);
    await fail(row, code, code === 'timed_out' ? 'The check took too long and was stopped.' : 'The check could not finish.').catch(() => {});
  }
}

/** Keeps SEC-001 to SEC-010 of a scan (read from the page signals the scan already collected) beside its security check. Called when the scan finishes. Masked first; a failure stores nothing. */
export async function saveSecurityTracks(scanId: string, tracks: unknown): Promise<void> {
  try {
    if (!Array.isArray(tracks)) return;
    const masked = redactDeep(tracks); const s = JSON.stringify(masked); if (redactText(s) !== s) throw new Error('masking did not hold');
    const db = await getDb(); await db.update(schema.scanSecurity).set({ tracks: masked as unknown as Record<string, unknown>[] }).where(eq(schema.scanSecurity.scanId, scanId));
  } catch (e) { logError(`security tracks not stored ${scanId}`, e); }
}

// ---- what a viewer sees ----
export type CheckState = 'exposure' | 'suggestion' | 'none_found' | 'not_checked' | 'could_not_check';
export type SecurityCheck = { id: string; title: string; state: CheckState; label: 'observed' | 'inferred' | 'not_checked'; plain: string; evidence: string[]; fix?: string; yourself?: string };
export type SecurityView = {
  status: 'checking' | 'done' | 'failed';
  verdict: { label: 'Exposure found' | 'No exposure found in checks run' | 'Could not check'; detail: string } | null;
  checks: SecurityCheck[]; notChecked: string[]; footer: string; accessNote: string | null; detail: boolean; active: boolean;
};
// Findings that mean something is exposed. The rest of SEC-001 to SEC-010 (hardening headers and the like) are suggestions: they never make the verdict "Exposure found".
const TRANSPORT = new Set(['SEC-001', 'SEC-007', 'SEC-010']);
export const FOOTER = 'Automated checks find a share of issues. This is not a security audit, not a PCI assessment, and not legal advice.';
const NOT_CHECKED_ALWAYS = 'Database and storage exposure (requires ownership verification)';
const NOT_BUILT = 'Public storage buckets, unauthenticated endpoints and write access (not checked in this version)';
export const ACCESS_NOTE = 'These checks use only anonymous read access. They do not test signed-in access rules.';

export async function securityView(scanId: string, opts: { projectId?: string | null } = {}): Promise<SecurityView | null> {
  const db = await getDb(); const [row] = await db.select().from(schema.scanSecurity).where(eq(schema.scanSecurity.scanId, scanId)); if (!row) return null;
  const detail = opts.projectId ? await detailAllowed(opts.projectId) : false;   // anonymous: never. A project: only on a plan with the ownership checks, once the site is proved.
  const stored = (row.results ?? []) as unknown as ExposureResult[]; const results = limitDetail(stored, detail);
  const tracks = (row.tracks ?? []) as unknown as { id: string; title: string; status: 'pass' | 'flag' | 'unverified'; evidence: string; recommendation: string }[];
  const checks: SecurityCheck[] = [];
  for (const t of tracks.filter((x) => /^SEC-0(0[1-9]|10)$/.test(x.id))) checks.push({ id: t.id, title: t.title, state: t.status === 'flag' ? (TRANSPORT.has(t.id) ? 'exposure' : 'suggestion') : t.status === 'pass' ? 'none_found' : 'could_not_check', label: 'observed', plain: t.status === 'flag' ? t.recommendation : t.evidence, evidence: t.evidence ? [t.evidence] : [] });
  const s11 = results.find((r) => r.id === 'SEC-011');
  if (row.status === 'failed' || (row.status === 'done' && !s11)) checks.push({ id: 'SEC-011', title: 'Secret keys in your site’s code', state: 'could_not_check', label: 'not_checked', plain: row.message ?? 'The check could not finish.', evidence: [] });
  else if (s11) checks.push({ id: 'SEC-011', title: s11.title, state: s11.status === 'flag' ? 'exposure' : s11.status === 'pass' ? 'none_found' : 'could_not_check', label: 'observed', plain: s11.plain, evidence: s11.evidence, ...(s11.status === 'flag' ? { fix: s11.fix, yourself: s11.yourself } : {}) });
  for (const id of ['SEC-012', 'SEC-013', 'SEC-014']) {
    const r = results.find((x) => x.id === id);
    if (row.active && r && row.status === 'done') checks.push({ id, title: r.title, state: r.status === 'flag' ? 'exposure' : r.status === 'pass' ? 'none_found' : 'could_not_check', label: 'observed', plain: r.plain, evidence: r.evidence, ...(r.status === 'flag' ? { fix: r.fix, yourself: r.yourself } : {}) });
    else checks.push({ id, title: r?.title ?? id, state: 'not_checked', label: 'not_checked', plain: r?.plain ?? NOT_CHECKED_REASON, evidence: [] });
  }
  const status: SecurityView['status'] = row.status === 'failed' ? 'failed' : row.status === 'done' ? 'done' : 'checking';
  const exposed = checks.some((c) => c.state === 'exposure'); const unknown = checks.find((c) => c.id === 'SEC-011')?.state === 'could_not_check'; const unfinished = checks.filter((c) => /^SEC-01[234]$/.test(c.id) && c.state === 'could_not_check').length;
  const verdict: SecurityView['verdict'] = status === 'checking' ? null : exposed ? { label: 'Exposure found', detail: 'Something readable by anyone was found. See the items below.' } : unknown ? { label: 'Could not check', detail: 'The check could not finish, so this result says nothing either way.' } : { label: 'No exposure found in checks run', detail: `This covers only the checks listed below${unfinished ? `, and ${unfinished} of them could not finish` : ''}. It does not mean nothing else is exposed.` };
  return { status, verdict, checks, notChecked: row.active ? [NOT_BUILT, ...checks.filter((c) => c.state === 'could_not_check' && /^SEC-01[234]$/.test(c.id)).map((c) => `${c.title} (could not finish)`)] : [NOT_CHECKED_ALWAYS, ...checks.filter((c) => c.state === 'not_checked').map((c) => `${c.title} (needs a Creator or Agency plan and a proved site)`)], footer: FOOTER, accessNote: row.active ? ACCESS_NOTE : null, detail, active: row.active };
}
