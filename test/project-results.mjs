// Project results, against a throwaway embedded database (no server, no browser):
//   - a signed-in scan joins the project that already tracks the site (www and scheme ignored), a picked project is honoured, several matches
//     ask the person to choose, a new project is made only when the plan has room, and two submissions at once make one project;
//   - an anonymous scan that is claimed after sign-up joins a project once, however often it is attached; adding a URL never confirms ownership;
//   - "what changed" compares the same page and environment, calls a finding Fixed only when the checks were the same, shows the first scan as a baseline.
// Run: node --experimental-strip-types test/project-results.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avara-results-'));
process.env.PGLITE_DIR = path.join(tmp, 'db'); process.env.STORAGE_DIR = path.join(tmp, 'objects'); delete process.env.DATABASE_URL; delete process.env.REDIS_URL;
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { siteHost, resolveSiteProject, attachScanToProject } = await import('../lib/sites.ts');
const R = await import('../lib/project-results.ts');
const { getDb, schema } = await import('../lib/db/index.ts');
const { eq, and, sql } = await import('drizzle-orm');
const db = await getDb();

// ---- pure ----
check('siteHost ignores the scheme, www., case and path', siteHost('https://WWW.Example.com/a?b=1') === 'example.com' && siteHost('example.com') === 'example.com' && siteHost('http://example.com:8080/') === 'example.com:8080' && siteHost('') === null);
check('pageKey: same page whatever the query, hash, trailing slash or www', R.pageKey('https://www.a.com/pricing/?x=1#y') === R.pageKey('http://a.com/pricing') && R.pageKey('https://a.com/') !== R.pageKey('https://a.com/pricing'));
const cov = (o = {}) => ({ standard: 'wcag22aa', viewports: ['desktop 1280x800', 'mobile 390x844'], analyzers: { analysis: 'ok', review: 'skipped' }, ...o });
check('the same checks are comparable', R.comparable(cov(), cov()).ok);
check('a different standard, different screen sizes, a check that ran in only one scan, or a failed check each make scans not comparable',
  !R.comparable(cov(), cov({ standard: 'wcag21aa' })).ok && !R.comparable(cov(), cov({ viewports: ['desktop 1280x800'] })).ok && !R.comparable(cov(), cov({ analyzers: { analysis: 'ok', review: 'ok' } })).ok && !R.comparable(cov(), cov({ analyzers: { analysis: 'failed', review: 'skipped' } })).ok && !R.comparable(cov(), null).ok);
check('a check skipped in both scans is still comparable (neither ran it)', R.comparable(cov(), cov()).ok);
const F = (n, fp = 'fp' + n) => ({ id: 'id' + n + fp, fingerprint: fp, title: 'Finding ' + n, severity: 'serious', affects: 'visitors' });
{ const ok = { ok: true, reasons: [] }, bad = { ok: false, reasons: ['The review check ran in the latest scan only.'] };
  const d = R.diffFindings([F(1), F(2), F(3)], [F(2), F(4)], ok);
  check('comparable scans: gone = Fixed, kept = Still present, added = New, nothing unverified', d.fixed.length === 2 && d.still.length === 1 && d.new.length === 1 && d.unverified.length === 0 && d.still[0].fingerprint === 'fp2' && d.new[0].fingerprint === 'fp4');
  const u = R.diffFindings([F(1), F(2), F(3)], [F(2), F(4)], bad);
  check('NOT comparable: nothing is called Fixed or New; the differences are Could not verify with the reason; a finding in both is still present', u.fixed.length === 0 && u.new.length === 0 && u.still.length === 1 && u.unverified.length === 3 && u.unverified.every((x) => /review check/.test(x.why)));
  const o = R.diffFindings([F(1), F(2), F(3)], [F(9)], bad, new Map([[F(1).id, 'fixed'], [F(2).id, 'could_not_verify'], [F(3).id, 'still_present']]));
  check('a rescan’s own re-check of a finding takes precedence: fixed / could not verify / still present', o.fixed.length === 1 && o.fixed[0].fingerprint === 'fp1' && o.still.some((x) => x.fingerprint === 'fp3') && o.unverified.some((x) => x.finding.fingerprint === 'fp2'));
  const same = R.diffFindings([F(1)], [{ ...F(1), id: 'other' }], ok); check('the same finding is matched by fingerprint, not by row id', same.still.length === 1 && same.fixed.length === 0 && same.new.length === 0); }

// ---- project reuse ----
const mkUser = async (e) => (await db.insert(schema.users).values({ email: e, passwordHash: 'x' }).returning())[0];
const mkOrg = async (name, plan, user) => { const [o] = await db.insert(schema.organizations).values({ name, slug: name.toLowerCase().replace(/\W+/g, '-'), plan }).returning(); await db.insert(schema.memberships).values({ organizationId: o.id, userId: user.id, role: 'owner' }); return o; };
const count = async (orgId) => (await db.select().from(schema.projects).where(eq(schema.projects.organizationId, orgId))).length;
const ana = await mkUser('ana@example.test'), ben = await mkUser('ben@example.test'), multi = await mkUser('multi@example.test');
const agency = await mkOrg('Ana Agency', 'agency', ana), free = await mkOrg('Ben Free', 'free', ben);
const w1 = await mkOrg('Multi One', 'agency', multi), w2 = await mkOrg('Multi Two', 'agency', multi);

const r1 = await resolveSiteProject(ana, 'https://shop.example.com/pricing');
check('a new site in a workspace with room creates one project, named for the site, with the live address set', r1.kind === 'project' && r1.created && r1.orgSlug === agency.slug && (await count(agency.id)) === 1);
const [p1] = await db.select().from(schema.projects).where(eq(schema.projects.id, r1.projectId));
check('…under a "My sites" client, with the address kept as the site origin', p1.name === 'shop.example.com' && p1.liveUrl === 'https://shop.example.com' && (await db.select().from(schema.clients).where(eq(schema.clients.id, p1.clientId)))[0].name === 'My sites');
const r2 = await resolveSiteProject(ana, 'http://www.shop.example.com/about');
check('scanning the same site again (another page, www, other scheme) reuses that project: no second project', r2.kind === 'project' && !r2.created && r2.projectId === r1.projectId && (await count(agency.id)) === 1);
const par = await Promise.all(Array.from({ length: 6 }, () => resolveSiteProject(ana, 'https://newsite.example.org/')));
check('six submissions at once for a new site make exactly one project', new Set(par.map((x) => x.projectId)).size === 1 && par.filter((x) => x.created).length === 1 && (await count(agency.id)) === 2);
check('the project cap applies to NEW projects only: a free workspace at its cap still reuses its existing site', await (async () => { const a = await resolveSiteProject(ben, 'https://ben.example.com/'); const b = await resolveSiteProject(ben, 'https://ben.example.com/x'); return a.kind === 'project' && b.kind === 'project' && b.projectId === a.projectId && !b.created; })());
const capped = await resolveSiteProject(ben, 'https://another.example.com/');
check('a different site beyond the plan’s cap stays a quick scan (no project made, nothing guessed)', capped.kind === 'standalone' && capped.reason === 'plan_limit' && (await count(free.id)) === 1);

// two projects for one site -> choose; a picked project is honoured; a foreign project is refused
const [c1] = await db.insert(schema.clients).values({ organizationId: agency.id, name: 'Client B' }).returning();
const [dup] = await db.insert(schema.projects).values({ organizationId: agency.id, clientId: c1.id, name: 'Shop (client B)', liveUrl: 'https://shop.example.com' }).returning();
const ch = await resolveSiteProject(ana, 'https://shop.example.com/');
check('several projects match: the person must choose, and each choice is named', ch.kind === 'choose' && ch.choices.length === 2 && ch.choices.map((c) => c.projectId).sort().join() === [r1.projectId, dup.id].sort().join());
const pick = await resolveSiteProject(ana, 'https://shop.example.com/', { projectId: dup.id });
check('the project the person picked is honoured', pick.kind === 'project' && pick.projectId === dup.id && !pick.created);
check('someone else’s project (or a malformed id) is refused', (await resolveSiteProject(ben, 'https://shop.example.com/', { projectId: dup.id })).kind === 'forbidden' && (await resolveSiteProject(ana, 'https://x.example/', { projectId: 'nope' })).kind === 'forbidden');
check('with several workspaces and none named, nothing is created or guessed: a quick scan', (await resolveSiteProject(multi, 'https://multi.example.com/')).kind === 'standalone' && (await count(w1.id)) + (await count(w2.id)) === 0);
const named = await resolveSiteProject(multi, 'https://multi.example.com/', { org: w2.slug });
check('naming the workspace (the dashboard does) creates it there', named.kind === 'project' && named.orgSlug === w2.slug && (await count(w2.id)) === 1 && (await count(w1.id)) === 0);
check('adding a URL never confirms site ownership for security checks: no verification is recorded for any project made here', (await db.select().from(schema.siteVerifications)).length === 0);

// anonymous claims
const [anon] = await db.insert(schema.scans).values({ url: 'https://shop.example.com/', status: 'completed', completedAt: new Date() }).returning();
await db.update(schema.projects).set({ liveUrl: 'https://elsewhere.example.com' }).where(eq(schema.projects.id, dup.id));   // one match again
const a1 = await attachScanToProject(ana, anon); const [after] = await db.select().from(schema.scans).where(eq(schema.scans.id, anon.id));
check('a claimed anonymous scan joins the project that tracks its site, and becomes the account’s', a1?.kind === 'project' && after.projectId === r1.projectId && after.createdBy === ana.id);
const a2 = await attachScanToProject(ana, after); const n = (await db.select().from(schema.projects).where(eq(schema.projects.organizationId, agency.id))).length;
check('attaching it again changes nothing (idempotent)', a2 === null && n === 3);

// ---- what changed, from stored scans ----
const [org3] = [await mkOrg('Changes Org', 'agency', ana)];
const [cl] = await db.insert(schema.clients).values({ organizationId: org3.id, name: 'C' }).returning();
const [prj] = await db.insert(schema.projects).values({ organizationId: org3.id, clientId: cl.id, name: 'site', liveUrl: 'https://site.example.com' }).returning();
let tick = 0; const at = () => new Date(Date.UTC(2026, 10, 1, 0, 0, ++tick));
const ENG = { axe: 'x', browser: 'x', viewports: ['desktop 1280x800', 'mobile 390x844'] };
const scan = async (o = {}) => (await db.insert(schema.scans).values({ projectId: prj.id, url: 'https://site.example.com/pricing', status: 'completed', environment: 'live', completedAt: at(), engine: ENG, analyzers: { analysis: { status: 'ok' }, review: { status: 'skipped' } }, ...o }).returning())[0];
const fnd = async (s, fp, o = {}) => (await db.insert(schema.findings).values({ scanId: s.id, ruleId: 'r/' + fp, ruleVersion: '1', category: 'accessibility', bucket: 'confirmed_failure', severity: 'serious', confidence: 'high', sourceType: 'standard', title: 'T ' + fp, summary: 's', affects: 'visitors', trying: 't', consequence: 'c', consequenceKind: 'observed', goalImpact: 'none', fingerprint: fp, repairKey: 'k' + fp, ...o }).returning())[0];
const s1 = await scan(); await fnd(s1, 'a'); await fnd(s1, 'b'); await fnd(s1, 'c');
const c0 = await R.projectChanges(s1.id);
check('the first completed scan of a page is a baseline, with no change counts', c0?.state === 'baseline' && !('new' in c0));
const s2 = await scan(); await fnd(s2, 'b'); await fnd(s2, 'c'); await fnd(s2, 'd');
const c2 = await R.projectChanges(s2.id);
check('the second scan of the same page, same checks: a Fixed, b+c Still present, d New, none unverified', c2.state === 'compared' && c2.comparable && c2.fixed.map((f) => f.fingerprint).join() === 'a' && c2.still.length === 2 && c2.new.map((f) => f.fingerprint).join() === 'd' && c2.unverified.length === 0);
const s3 = await scan({ analyzers: { analysis: { status: 'ok' }, review: { status: 'ok' } } }); await fnd(s3, 'b'); await fnd(s3, 'e');
const c3 = await R.projectChanges(s3.id);
check('coverage changed (a check ran only this time): nothing is called Fixed or New; c, d (gone) and e (added) are Could not verify, b is still present; the reason is shown', c3.comparable === false && c3.fixed.length === 0 && c3.new.length === 0 && c3.still.length === 1 && c3.unverified.length === 3 && c3.reasons.some((r) => /review check/.test(r)));
const s4 = await scan({ analyzers: { analysis: { status: 'failed' }, review: { status: 'skipped' } } });
const c4 = await R.projectChanges(s4.id);
check('a check that failed in the latest scan: everything gone is Could not verify, never Fixed', c4.comparable === false && c4.fixed.length === 0 && c4.unverified.length === 2 && c4.reasons.some((r) => /did not finish/.test(r)));
const sp = await scan({ url: 'https://site.example.com/about' }); await fnd(sp, 'z');
check('a scan of a different page has its own baseline (never compared with another page)', (await R.projectChanges(sp.id)).state === 'baseline');
const st = await scan({ environment: 'staging', url: 'https://site.example.com/pricing' });
check('a staging scan is not compared with live scans', (await R.projectChanges(st.id)).state === 'baseline');
const s5 = await scan({ rescanOf: s4.id, analyzers: { analysis: { status: 'ok' }, review: { status: 'skipped' } } });
const prevFinding = (await db.select().from(schema.findings).where(eq(schema.findings.scanId, s1.id)))[0];
check('a scan that has not finished is not compared, and shows as in flight', await (async () => { const q = await scan({ status: 'queued', completedAt: null }); const r = (await R.projectChanges(q.id)) === null; const live = (await R.scanStates(prj.id)).running?.id === q.id; await db.delete(schema.scans).where(eq(schema.scans.id, q.id)); return r && live; })());
// journeys and scan states
const states0 = await R.scanStates(prj.id); check('no scan in flight and no failure: both states empty', states0.running === null && states0.failed === null);
await db.insert(schema.scans).values({ projectId: prj.id, url: 'https://site.example.com/', status: 'failed', error: { code: 'x', message: 'The page could not be opened.' }, completedAt: at() });
check('a failed scan newer than the latest completed one is reported, with its message', (await R.scanStates(prj.id)).failed?.error?.message === 'The page could not be opened.');
const [fl] = await db.insert(schema.flows).values({ projectId: prj.id, name: 'Book a call', definition: {}, createdBy: ana.id }).returning();
const run = (status, mins) => db.insert(schema.flowRuns).values({ flowId: fl.id, status, startedAt: new Date(Date.UTC(2026, 10, 2, 0, mins)), finishedAt: new Date(Date.UTC(2026, 10, 2, 0, mins, 5)) });
await run('passed', 1); await run('failed', 2);
const j = await R.journeySummary(prj.id);
check('a journey that failed after passing is "newly broken", and it is reported apart from any page score', j.length === 1 && j[0].status === 'failed' && j[0].newlyBroken === true);
await run('failed', 3); check('failing again is still failing but no longer "newly" broken', (await R.journeySummary(prj.id))[0].newlyBroken === false);
// ---- history ----
const [ev] = await db.insert(schema.deploymentEvents).values({ projectId: prj.id, deploymentId: 'dep-42', publishedOrigin: 'https://site.example.com', previewOrigin: 'https://staging.example.com', skipped: [] }).returning();
await db.insert(schema.flowComparisons).values({ flowId: fl.id, version: 1, status: 'done', verdict: 'preview_regression', detail: { headline: 'Preview regression', detail: 'Broke on the preview.', published: { failure: null, inconclusive: null }, preview: { failure: 'expected visible #cal; observed not visible', inconclusive: null } }, publishedOrigin: 'https://site.example.com', previewOrigin: 'https://staging.example.com', deploymentEventId: ev.id, finishedAt: new Date(Date.UTC(2026, 10, 3)) });
const hist = await R.projectHistory(prj.id);
const kinds = (k) => hist.filter((h) => h.kind === k);
check('history has scans, journey runs and comparisons, newest first', kinds('scan').length >= 4 && kinds('journey').length === 3 && kinds('comparison').length === 1 && hist.every((h, i) => i === 0 || +hist[i - 1].at >= +h.at));
check('a comparison triggered by a deployment names it, and keeps the preview’s failure', kinds('comparison')[0].deploymentId === 'dep-42' && /observed not visible/.test(kinds('comparison')[0].sides.preview) && kinds('comparison')[0].verdict === 'preview_regression');
check('a scan entry carries the page score and a journey entry its own verdict: never one merged value', kinds('scan').every((h) => 'score' in h && !('verdict' in h)) && kinds('journey').every((h) => ['passed', 'failed', 'blocked', 'error', 'running'].includes(h.status)) && !hist.some((h) => h.kind === 'journey' && 'score' in h));
check('a failed scan is in the history with its message', kinds('scan').some((h) => h.status === 'failed' && h.error === 'The page could not be opened.'));
void s5; void prevFinding; void and; void sql;
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(results.every(Boolean) ? 0 : 1);
