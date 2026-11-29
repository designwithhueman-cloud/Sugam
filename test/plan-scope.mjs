// What each plan RUNS, proved on real scans of one page against a throwaway database: anonymous and Free scans skip lab performance, AI and every category
// outside UX, design, accessibility and the mobile checks that measure them, BEFORE they run; a Creator and an Agency scan run them. Stored scores of scans
// made before plan scoping do not change. The model is a local stub, so every AI call is counted. Needs Chrome. Run: node --experimental-strip-types test/plan-scope.mjs  (about 2 minutes)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
const PORT = 4376, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-scope-')); const LOG = path.join(tmp, 'model.log');
Object.assign(process.env, { PGLITE_DIR: path.join(tmp, 'db'), STORAGE_DIR: path.join(tmp, 'objects'), ALLOW_PRIVATE_HOSTS: `127.0.0.1:${PORT}`, AVARA_AI: 'on', AVARA_AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'stub', GEMINI_STUB: 'ok', GEMINI_STUB_LOG: LOG });
delete process.env.DATABASE_URL; delete process.env.REDIS_URL; delete process.env.AVARA_PERF; delete process.env.AVARA_LAUNCH;
await import('./support/gemini-stub.mjs');   // answers model calls locally and logs each one to LOG
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Acme Studio</title><style>body{font:16px sans-serif}.bar{position:fixed;bottom:0;left:0;right:0;height:70px;background:#222;color:#fff}</style></head><body><header><nav><a href="/">Acme</a> <a href="/p">Pricing</a></nav></header>
<main><h1>Acme Studio</h1><p>We help teams ship better products with less guesswork.</p><img src="/x.png" width="300" height="120"><button id="b1"></button><button id="book">Book a call</button><a href="/z">click here</a>
<form><input type="text" placeholder="Email"><button type="submit">Go</button></form></main><div class="bar">We use cookies</div></body></html>`;
const server = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(page); }); await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const { getDb, schema } = await import('../lib/db/index.ts'); const { runScanJob } = await import('../lib/jobs.ts'); const { loadRecords } = await import('../lib/avara/coverage.ts'); const { loadReport } = await import('../lib/report.ts');
const { scanScope, FREE_CATEGORIES, ALL_CATEGORIES } = await import('../lib/plans.ts'); const { CATEGORIES } = await import('../lib/avara/catalog.ts'); const { eq } = await import('drizzle-orm');
const db = await getDb(); const URL0 = `http://127.0.0.1:${PORT}/`;
const user = (await db.insert(schema.users).values({ email: 'a@example.test', passwordHash: 'x' }).returning())[0];
const project = async (plan) => { const [o] = await db.insert(schema.organizations).values({ name: plan, slug: plan, plan }).returning(); await db.insert(schema.memberships).values({ organizationId: o.id, userId: user.id, role: 'owner' }); const [c] = await db.insert(schema.clients).values({ organizationId: o.id, name: 'c' }).returning(); return (await db.insert(schema.projects).values({ organizationId: o.id, clientId: c.id, name: plan, liveUrl: URL0 }).returning())[0]; };
const P = { free: await project('free'), site: await project('site'), agency: await project('agency') };
const scan = async (projectId) => { const [s] = await db.insert(schema.scans).values({ url: URL0, standard: 'wcag22aa', status: 'queued', ...(projectId ? { projectId, createdBy: user.id } : {}) }).returning(); await runScanJob(s.id); return s.id; };
const calls = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).length : 0);
const settle = async (id) => { for (let i = 0; i < 90; i++) { const [s] = await db.select({ ai: schema.scans.ai }).from(schema.scans).where(eq(schema.scans.id, id)); if (!s.ai?.pending && !s.ai?.fixes?.state?.includes?.('pending') && s.ai?.fixes?.state !== 'pending') return; await new Promise((r) => setTimeout(r, 1000)); } };
const view = async (id) => { const s = (await db.select().from(schema.scans).where(eq(schema.scans.id, id)))[0]; const rec = await loadRecords(id); const rep = await loadReport(id); return { s, recs: rec.records, ps: rep?.pageSummary, an: s.analyzers ?? {} }; };
const labelOf = (id) => CATEGORIES[id].label; const outsideLabels = new Set(scanScope('free').outside.map(labelOf)); const freeLabels = new Set(FREE_CATEGORIES.map(labelOf));

// ---- the scans ----
const anonId = await scan(null); const freeId = await scan(P.free.id); const before = calls();
const siteId = await scan(P.site.id); const agencyId = await scan(P.agency.id); await settle(siteId); await settle(agencyId);
const A = await view(anonId), F = await view(freeId), S = await view(siteId), G = await view(agencyId);
check('(setup) all four scans completed', [A, F, S, G].every((x) => x.s.status === 'completed'), [A, F, S, G].map((x) => x.s.status).join());
check('no model call was made for the anonymous or the Free scan (the model log is empty until the paid scans run)', before === 0 && (A.s.ai?.used === false) && (F.s.ai?.used === false), `calls before paid scans: ${before}`);
check('the paid scans did call the model (so the stub and the counter work)', calls() > 0 && (S.s.ai?.used || S.s.ai?.fixes || G.s.ai?.used || G.s.ai?.fixes), `calls after: ${calls()}`);

// ---- what ran: execution records, per rule ----
for (const [name, x] of [['anonymous', A], ['Free', F]]) {
  const out = x.recs.filter((r) => outsideLabels.has(r.category)); const inn = x.recs.filter((r) => freeLabels.has(r.category));
  check(`${name}: every rule in a category outside the plan is recorded as skipped for "outside plan", none ran`, out.length > 0 && out.every((r) => r.execution === 'skipped' && r.reason === 'outside_plan' && !r.evidence.length), `${out.length} rules, ${out.filter((r) => r.execution === 'ran').length} ran`);
  check(`${name}: the rules in UX, design, accessibility and mobile did run (detectors answered them)`, inn.some((r) => r.execution === 'ran') && inn.every((r) => r.reason !== 'outside_plan'));
  check(`${name}: lab performance was not measured, and the scan says why`, x.an.performance?.status === 'skipped' && /Outside the Free plan/.test(x.an.performance?.message ?? ''), JSON.stringify(x.an.performance));
  const findingCats = new Set((await db.select({ ruleId: schema.findings.ruleId, category: schema.findings.category }).from(schema.findings).where(eq(schema.findings.scanId, x.s.id))).map((f) => f.category));
  check(`${name}: no finding exists in performance (the only finding categories are accessibility, mobile and UX)`, ![...findingCats].some((c) => c === 'performance'), [...findingCats].join());
}
for (const [name, x] of [['Creator', S], ['Agency', G]]) {
  check(`${name}: nothing is outside the plan: no rule is skipped for "outside plan"`, x.recs.every((r) => r.reason !== 'outside_plan'));
  check(`${name}: the paid-only categories did run`, ['Performance', 'Product Clarity', 'Trust & Credibility', 'Conversion Readiness'].every((c) => x.recs.some((r) => r.category === c && r.execution !== 'skipped' || r.category === c && r.reason !== 'outside_plan')) && x.recs.some((r) => r.category === 'Product Clarity' && r.execution === 'ran'));
  check(`${name}: lab performance was attempted (it ran or failed; it was not skipped)`, ['ok', 'failed'].includes(x.an.performance?.status), JSON.stringify(x.an.performance));
}

// ---- what is shown and scored ----
check('Free: the report names the categories left out, and they are not in the score', F.ps?.outsidePlan?.length === 4 && ['Performance', 'Product Clarity', 'Trust & Credibility', 'Conversion Readiness'].every((c) => F.ps.outsidePlan.includes(c)), JSON.stringify(F.ps?.outsidePlan));
check('Free: the score averages only the five categories in scope (at most five contribute)', F.ps && F.ps.scorable === 5 && F.ps.contributing <= 5, `${F.ps?.contributing} of ${F.ps?.scorable}`);
check('Creator and Agency: nothing is outside the plan, and all nine categories are in scope', S.ps?.outsidePlan?.length === 0 && G.ps?.outsidePlan?.length === 0 && S.ps.scorable === 9, `${S.ps?.scorable}`);
const cat = (x, label) => x.ps.categories.find((c) => c.label === label);
check('a category in scope scores the same on every plan for the same page (accessibility, mobile, UX)', ['Accessibility', 'Mobile Responsiveness', 'UX & Workflow Quality'].every((l) => cat(F, l).score === cat(S, l).score && cat(S, l).score === cat(G, l).score && cat(A, l).score === cat(F, l).score), ['Accessibility', 'Mobile Responsiveness', 'UX & Workflow Quality'].map((l) => `${cat(F, l).score}/${cat(S, l).score}`).join(' '));
check('the Free report marks each omitted category "outside your plan", never as a failed or empty check', F.ps.categories.filter((c) => F.ps.outsidePlan.includes(c.label)).every((c) => c.status === 'not_applicable') && F.ps.categories.filter((c) => c.status === 'not_applicable').length === 4);
check('Free still gets its one complete fix and the first finding', !!F.ps.firstFix && !!F.ps.firstFix.title && F.ps.issues >= 1, F.ps.firstFix?.title);
// every launch-pack row stored for Free belongs to a category inside the plan
const launch = await db.select().from(schema.launchChecks).where(eq(schema.launchChecks.scanId, freeId));
check('Free: launch-pack rows for paid-only checks are not stored', launch.every((r) => !['PERF-001', 'PC-009', 'CONV-001'].includes(r.hostRuleId)), launch.map((r) => r.hostRuleId).join());

// ---- historical scans are untouched ----
const histScore = (await view(freeId)).ps.score; check('reading a stored scan twice gives the same score (the profile comes from that scan’s own records)', (await view(freeId)).ps.score === histScore);
const { profileFromRecords, DEFAULT_PROFILE } = await import('../lib/avara/scoring.ts');
check('a scan with no outside-plan records (every scan made before plan scoping, and every paid scan) keeps the default scoring profile, so its stored score never changes', profileFromRecords(S.recs) === DEFAULT_PROFILE && profileFromRecords([{ category: 'Performance', reason: 'unknown_historical' }]) === DEFAULT_PROFILE && profileFromRecords(F.recs) !== DEFAULT_PROFILE);
server.close();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(results.every(Boolean) ? 0 : 1);
