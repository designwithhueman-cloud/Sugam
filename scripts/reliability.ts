// Reliability gate for the preview-vs-published comparison (M2). Slow, so it is NOT part of test:all (its scorer is: test/reliability-score.mjs).
//   npm run reliability            fixture sites only, one disposable database, its own worker and ports. Never touches :3100, .data/pglite or a real site.
// Cases: 20 healthy releases with harmless changes (must say passed_both), planted breaks each rerun 3 times (must say preview_regression),
// an unavailable preview (refused connection, then HTTP 503) and a blocked link (must say inconclusive), and one existing failure on both sides.
// Output: .data/reliability/<run id>/{results.csv, mismatches.csv, report.md}. Exit 0 = pass, 1 = fail.
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import crypto from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
// @ts-ignore the fixture is plain JavaScript
import { createJourneySite } from '../fixture/apps/journey-site.mjs';
import { score, resultsCsv, mismatchesCsv, reportMarkdown, type RunRecord, type Verdict, type Kind } from '../lib/reliability/score.ts';

const ROOT = path.resolve(import.meta.dirname, '..'); const t0 = Date.now(); const startedAt = new Date().toISOString();
const PUB = Number(process.env.RELIABILITY_PUBLISHED_PORT) || 4461, PREV = Number(process.env.RELIABILITY_PREVIEW_PORT) || 4462, WORKER = Number(process.env.RELIABILITY_WORKER_PORT) || 18200;
for (const p of [PUB, PREV, WORKER]) if ([3100, 18080, 3390, 3398].includes(p)) throw new Error(`Port ${p} belongs to something else. Pick another.`);
const free = (port: number) => new Promise<boolean>((r) => { const s = net.createServer(); s.once('error', () => r(false)); s.listen(port, '127.0.0.1', () => s.close(() => r(true))); });
for (const p of [PUB, PREV, WORKER]) if (!(await free(p))) throw new Error(`Port ${p} is already in use; nothing was started.`);

// A disposable copy of the seeded test database. The default app database (.data/pglite) is never opened.
const SNAP = path.join(ROOT, '.data', 'test-snapshot'); if (!fs.existsSync(SNAP)) throw new Error('.data/test-snapshot is missing. Run npm run test:all once to build it.');
const meta = JSON.parse(fs.readFileSync(path.join(ROOT, '.data', 'test-snapshot.json'), 'utf8')); const projectId: string = meta.projects.agency;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reliability-')); const DB = path.join(tmp, 'db'); fs.cpSync(SNAP, DB, { recursive: true });
const TOKEN = 'rel-' + crypto.randomBytes(12).toString('hex'); const ALLOW = `127.0.0.1:${PUB},127.0.0.1:${PREV}`;
Object.assign(process.env, { PGLITE_DIR: DB, WORKER_URL: `http://127.0.0.1:${WORKER}`, WORKER_TOKEN: TOKEN, ALLOW_PRIVATE_HOSTS: ALLOW, FLOW_COMPARISONS_PER_WINDOW: '100000', FLOW_RUNS_PER_WINDOW: '100000', AVARA_AI: 'off', AVARA_BACKGROUND: 'off' });
if (path.resolve(process.env.PGLITE_DIR!) === path.join(ROOT, '.data', 'pglite')) throw new Error('Refusing to use the app database.');

const runId = new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomBytes(2).toString('hex'); const OUT = path.join(ROOT, '.data', 'reliability', runId); fs.mkdirSync(OUT, { recursive: true });
const log = (s: string) => { console.log(s); fs.appendFileSync(path.join(OUT, 'progress.log'), s + '\n'); };

const pub = createJourneySite({ mode: 'ok' }), prev = createJourneySite({ mode: 'ok' });
const listen = (s: ReturnType<typeof createJourneySite>, port: number) => new Promise<void>((r) => s.listen(port, '127.0.0.1', () => r()));
const stop = (s: ReturnType<typeof createJourneySite>) => new Promise<void>((r) => { s.close(() => r()); (s as unknown as { closeAllConnections?: () => void }).closeAllConnections?.(); });
await listen(pub, PUB); await listen(prev, PREV); let previewUp = true;
const worker = spawn('node', ['--experimental-strip-types', 'services/browser-worker/server.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(WORKER), WORKER_TOKEN: TOKEN, ALLOW_PRIVATE_HOSTS: ALLOW }, stdio: 'ignore' });
const cleanup = () => { try { worker.kill(); } catch { /* gone */ } try { pub.close(); prev.close(); } catch { /* closed */ } fs.rmSync(tmp, { recursive: true, force: true }); };
process.on('exit', cleanup); for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => process.exit(130));
for (let i = 0; ; i++) { try { if ((await fetch(`http://127.0.0.1:${WORKER}/health`)).ok) break; } catch { /* wait */ } if (i > 120) throw new Error('The worker did not start.'); await sleep(500); }

const { getDb, schema } = await import('../lib/db/index.ts'); const { eq } = await import('drizzle-orm'); const { createFlow } = await import('../lib/flows/service.ts'); const { startComparison } = await import('../lib/flows/comparison.ts');
const db = await getDb(); const [user] = await db.select({ id: schema.users.id }).from(schema.users).limit(1);
await db.update(schema.projects).set({ liveUrl: `http://127.0.0.1:${PUB}/`, stagingUrl: `http://127.0.0.1:${PREV}/` }).where(eq(schema.projects.id, projectId));
const made = await createFlow(projectId, user.id, { name: 'Visitor books a call', startUrl: `http://127.0.0.1:${PUB}/`, steps: [
  { id: 'open-booking', action: 'click', selector: 'a[href="/book"]', expect: [{ type: 'url_contains', value: '/book' }] },
  { id: 'pick-time', action: 'click', selector: 'a[href="/book/calendar"]', expect: [{ type: 'visible', selector: '#booking-calendar' }] }] });
if (!made.ok) throw new Error('Could not save the flow: ' + made.message); const flowId = made.id;

// ---- the cases ----
type Tweak = 'banner' | 'footer-copy' | 'nav-reorder' | 'padding' | 'extra-text';
type Spec = { id: string; kind: Kind; label: string; expected: Verdict; repeats: number; tweaks?: Tweak[]; slowMs?: number; preview?: string; published?: string; down?: boolean };
const T = (...t: Tweak[]) => t;
const healthy: [string, Tweak[], number?][] = [['baseline, nothing changed', []], ['promo banner', T('banner')], ['footer copy', T('footer-copy')], ['nav links reordered', T('nav-reorder')], ['padding and class changes', T('padding')], ['extra paragraphs', T('extra-text')],
  ['slow calendar (2 s)', [], 2000], ['banner + footer copy', T('banner', 'footer-copy')], ['nav reorder + extra text', T('nav-reorder', 'extra-text')], ['padding + slow calendar (2 s)', T('padding'), 2000],
  ['banner + nav reorder + padding', T('banner', 'nav-reorder', 'padding')], ['footer copy + extra text', T('footer-copy', 'extra-text')], ['all five cosmetic changes', T('banner', 'footer-copy', 'nav-reorder', 'padding', 'extra-text')], ['banner + slow calendar (2 s)', T('banner'), 2000],
  ['nav reorder + footer copy', T('nav-reorder', 'footer-copy')], ['extra text + padding', T('extra-text', 'padding')], ['banner + extra text', T('banner', 'extra-text')], ['footer + padding + slow calendar (2 s)', T('footer-copy', 'padding'), 2000],
  ['nav reorder + banner + footer copy', T('nav-reorder', 'banner', 'footer-copy')], ['all five + slow calendar (2 s)', T('banner', 'footer-copy', 'nav-reorder', 'padding', 'extra-text'), 2000]];
const specs: Spec[] = healthy.map(([label, tweaks, slowMs], i) => ({ id: `healthy-${String(i + 1).padStart(2, '0')}`, kind: 'healthy', label, expected: 'passed_both', repeats: 1, tweaks, slowMs }));
const repeated: Spec[] = [
  { id: 'planted-calendar-missing', kind: 'planted', label: 'calendar missing on the preview (page still answers 200)', expected: 'preview_regression', repeats: 3, preview: 'broken-calendar', tweaks: T('banner', 'padding') },
  { id: 'planted-broken-link', kind: 'planted', label: '"Choose a time" leads to a missing page', expected: 'preview_regression', repeats: 3, preview: 'broken-link', tweaks: T('footer-copy') },
  { id: 'planted-renamed-moved-link', kind: 'planted', label: 'booking link renamed and moved to /schedule', expected: 'preview_regression', repeats: 3, preview: 'changed', tweaks: T('banner') },
  { id: 'planted-calendar-200-fallback', kind: 'planted', label: 'calendar address answers 200 with the home page (SPA fallback)', expected: 'preview_regression', repeats: 3, preview: 'calendar-fallback-200' },
  { id: 'inconclusive-preview-unavailable', kind: 'inconclusive', label: 'preview server not running (connection refused)', expected: 'inconclusive', repeats: 3, down: true },
  { id: 'inconclusive-preview-503', kind: 'inconclusive', label: 'preview answers HTTP 503 everywhere', expected: 'inconclusive', repeats: 3, preview: 'down-503' },
  { id: 'inconclusive-blocked-link', kind: 'inconclusive', label: 'next link is worded "Buy now", so the safety rules stop the run', expected: 'inconclusive', repeats: 3, preview: 'blocked-link' },
  { id: 'existing-failure-both', kind: 'existing', label: 'calendar missing on the published site and on the preview', expected: 'existing_failure_both', repeats: 3, published: 'broken-calendar', preview: 'broken-calendar' }];

const records: RunRecord[] = [];
async function runCase(s: Spec, repeat: number): Promise<RunRecord> {
  for (const x of [pub, prev]) { x.state.mode = 'ok'; x.state.tweaks = []; x.state.slowCalendarMs = 0; }
  if (s.down && previewUp) { await stop(prev); previewUp = false; } else if (!s.down && !previewUp) { await listen(prev, PREV); previewUp = true; }
  if (s.published) pub.state.mode = s.published; if (s.preview) prev.state.mode = s.preview; prev.state.tweaks = [...(s.tweaks ?? [])]; if (s.slowMs) prev.state.slowCalendarMs = s.slowMs;
  const t = Date.now(); const rec = (actual: RunRecord['actual'], comparisonId?: string): RunRecord => ({ caseId: s.id, kind: s.kind, label: s.label, repeat, of: s.repeats, expected: s.expected, actual, comparisonId, ms: Date.now() - t });
  const started = await startComparison(flowId, user.id); if (!started.ok) return rec('error');
  while (Date.now() - t < 240_000) {
    const [row] = await db.select({ status: schema.flowComparisons.status, verdict: schema.flowComparisons.verdict }).from(schema.flowComparisons).where(eq(schema.flowComparisons.id, started.id));
    if (row?.status === 'done') return rec((row.verdict ?? 'error') as RunRecord['actual'], started.id); await sleep(500);
  }
  return rec('error', started.id);
}
const one = async (s: Spec, repeat: number) => { const r = await runCase(s, repeat); records.push(r); const m = r.actual === r.expected; log(`${m ? 'ok  ' : 'MISS'} ${s.id} ${repeat}/${s.repeats}  expected ${r.expected}  got ${r.actual}  (${((r.ms ?? 0) / 1000).toFixed(1)}s)`); };

log(`reliability gate ${runId}: ${specs.length} healthy releases, then ${repeated.length} cases x 3 reruns (rounds). Fixtures :${PUB} :${PREV}, worker :${WORKER}, disposable database.`);
for (const s of specs) { await one(s, 1); if (records.length === 10) { const k = score(records, { checkpointAfterHealthy: 10 }).checkpoint!; log(`CHECKPOINT after healthy release 10: false regressions ${k.falseRegressions}, inconclusive ${k.inconclusive}, other wrong ${k.other}`); } }
for (let round = 1; round <= 3; round++) for (const s of repeated) await one(s, round);

const rep = score(records, { checkpointAfterHealthy: 10 }); const minutes = (Date.now() - t0) / 60000;
fs.writeFileSync(path.join(OUT, 'results.csv'), resultsCsv(records)); fs.writeFileSync(path.join(OUT, 'mismatches.csv'), mismatchesCsv(rep.mismatches)); fs.writeFileSync(path.join(OUT, 'report.md'), reportMarkdown(rep, { runId, startedAt, minutes }));
log(`\n${rep.pass ? 'PASS' : 'FAIL'}: ${rep.total} runs in ${minutes.toFixed(1)} minutes. False regressions ${rep.counts.falseRegressions}, healthy inconclusive ${rep.counts.healthyInconclusive}, missed breaks ${rep.counts.missedBreaks}, inconsistent cases ${rep.inconsistent.length}, mismatches ${rep.mismatches.length}. Inconclusive as expected ${rep.inconclusive.expectedAndGot}, unexpected ${rep.inconclusive.unexpected}.\nOutput: .data/reliability/${runId}/`);
process.exit(rep.pass ? 0 : 1);
