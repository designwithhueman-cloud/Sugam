// The incident engine and alert delivery (M2), against a throwaway database and a local receiver: first failure, regression, existing failure, inconclusive, recovery, versions and environments
// kept apart, one incident and one alert under a race, retry with backoff, an unset address, and a restart in the middle of a send. No browser, no server.
// Run: node --experimental-strip-types test/incidents.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'incidents-')); const RECV = 4390;
Object.assign(process.env, { PGLITE_DIR: path.join(tmp, 'db'), STORAGE_DIR: path.join(tmp, 'objects'), ALLOW_PRIVATE_HOSTS: `127.0.0.1:${RECV}`, ALERT_BACKOFF_MS: '150', SUGAM_URL: 'https://avara.example' }); delete process.env.DATABASE_URL; delete process.env.REDIS_URL;
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { getDb, schema } = await import('../lib/db/index.ts'); const I = await import('../lib/flows/incidents.ts'); const A = await import('../lib/flows/alerts.ts'); const { eq, and } = await import('drizzle-orm');
const db = await getDb(); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [u] = await db.insert(schema.users).values({ email: 'a@example.test', passwordHash: 'x' }).returning(); const [o] = await db.insert(schema.organizations).values({ name: 'Org', slug: 'org', plan: 'agency' }).returning();
await db.insert(schema.memberships).values({ organizationId: o.id, userId: u.id, role: 'owner' }); const [c] = await db.insert(schema.clients).values({ organizationId: o.id, name: 'c' }).returning();
const [p] = await db.insert(schema.projects).values({ organizationId: o.id, clientId: c.id, name: 'Site', liveUrl: 'http://127.0.0.1:4200/' }).returning();
const mkFlow = async (name) => (await db.insert(schema.flows).values({ projectId: p.id, name, definition: { id: 'x', name, startUrl: 'http://127.0.0.1:4200/', steps: [{ id: 's1', action: 'click', selector: 'a', label: 'Choose a time', expect: [] }] }, createdBy: u.id }).returning())[0];
const run = (status, o = {}) => ({ flowId: 'f', status, startedAt: new Date().toISOString(), ms: 5, attempts: 1, flaky: false, consoleErrors: [], failedRequests: [], steps: status === 'passed' ? [{ stepId: 'start', action: 'goto', status: 'passed', ms: 1, urlAfter: 'x', error: null, assertions: [], screenshot: null }, { stepId: 's1', action: 'click', status: 'passed', ms: 1, urlAfter: 'x', error: null, assertions: [], screenshot: null }]
  : [{ stepId: 'start', action: 'goto', status: 'passed', ms: 1, urlAfter: 'x', error: null, assertions: [], screenshot: null }, { stepId: 's1', action: 'click', status: 'failed', ms: 1, urlAfter: 'x', error: 'Expected visible was not true: not visible or absent', assertions: [{ assertion: { type: 'visible', selector: '#booking-calendar' }, passed: false, observed: 'not visible or absent' }], screenshot: null }], ...o });
const PASS = () => run('passed'), FAIL = (o) => run('failed', o);
const down = run('failed', { steps: [{ stepId: 'start', action: 'goto', status: 'failed', ms: 1, urlAfter: null, error: 'net::ERR_CONNECTION_REFUSED', assertions: [], screenshot: null }] });
const rec = (flow, env, r, o = {}) => I.recordOutcome({ flowId: flow.id, projectId: p.id, version: flow.version, environment: env, run: r, labels: { s1: 'Choose a time' }, ...o });
const open = async (flow, env, version) => (await db.select().from(schema.journeyIncidents).where(and(eq(schema.journeyIncidents.flowId, flow.id), eq(schema.journeyIncidents.environment, env), eq(schema.journeyIncidents.status, 'open'), ...(version ? [eq(schema.journeyIncidents.version, version)] : [])))).length;
const deliveries = async (flow) => { const ids = (await db.select({ id: schema.journeyIncidents.id }).from(schema.journeyIncidents).where(eq(schema.journeyIncidents.flowId, flow.id))).map((x) => x.id); return (await db.select().from(schema.alertDeliveries)).filter((d) => ids.includes(d.incidentId)); };

// ---- classification ----
check('classify: a passed run is a pass, a failed run a fail', I.classify(PASS()).outcome === 'pass' && I.classify(FAIL()).outcome === 'fail');
check('classify: no result, a safety stop, the start page not opening, or different answers on repeat are inconclusive, never a failure', I.classify(null, 'The worker is busy.').outcome === 'inconclusive' && I.classify(run('blocked')).outcome === 'inconclusive' && I.classify(down).outcome === 'inconclusive' && I.classify(FAIL({ flaky: true })).outcome === 'inconclusive');
const d = I.failureDetail(FAIL({ consoleErrors: ['TypeError at sk_' + 'live_abcdefghijklmnopqrstuvwx'] }), { s1: 'Choose a time' });
check('failureDetail: the failed step by its label, the expected and the observed result, and masked evidence', d.failedStep === 'Choose a time' && /booking calendar appears/.test(d.expected) && d.observed === 'not visible or absent' && !JSON.stringify(d.evidence).includes('sk_' + 'live_abcdefghijklmnopqrstuvwx'), JSON.stringify(d).slice(0, 200));

// ---- kinds, one incident, one alert ----
const f1 = await mkFlow('Book a call'); const r1 = await rec(f1, 'production', FAIL());
check('first failure: a journey that has never passed on this version and environment opens a "first failure" incident and one failure alert', r1.event === 'opened' && r1.kind === 'first_failure' && (await deliveries(f1)).filter((x) => x.kind === 'failure').length === 1);
const r1b = await rec(f1, 'production', FAIL()); const r1c = await rec(f1, 'production', FAIL());
check('repeated failures leave the incident open: no second incident, no second alert, the failures are counted', r1b.event === 'continued' && r1c.event === 'continued' && (await open(f1, 'production')) === 1 && (await deliveries(f1)).length === 1 && (await db.select().from(schema.journeyIncidents).where(eq(schema.journeyIncidents.flowId, f1.id)))[0].failures === 3);
const r1d = await rec(f1, 'production', down);
check('an inconclusive run leaves the incident open, counted, with no alert', r1d.outcome === 'inconclusive' && r1d.event === 'kept_open' && (await open(f1, 'production')) === 1 && (await deliveries(f1)).length === 1 && (await db.select().from(schema.journeyIncidents).where(eq(schema.journeyIncidents.flowId, f1.id)))[0].inconclusiveRuns === 1);
const rp = await rec(f1, 'preview', PASS());
check('a passing PREVIEW cannot close a PRODUCTION incident (environments are kept apart)', rp.event === null && (await open(f1, 'production')) === 1 && (await deliveries(f1)).length === 1);
const f1v2 = { ...f1, version: 2 }; const rv = await rec(f1v2, 'production', PASS());
check('a pass on a different version (an edited assertion) starts a new baseline and cannot close the incident of version 1', rv.event === null && (await open(f1, 'production', 1)) === 1);
const rr = await rec(f1, 'production', PASS());
check('a confirmed pass on the same version and environment recovers it, with exactly one recovery alert', rr.event === 'recovered' && (await open(f1, 'production')) === 0 && (await deliveries(f1)).filter((x) => x.kind === 'recovery').length === 1 && (await deliveries(f1)).length === 2);
const rr2 = await rec(f1, 'production', PASS()); check('further passes send nothing more', rr2.event === null && (await deliveries(f1)).length === 2);
const r1e = await rec(f1, 'production', FAIL());
check('failing again after a pass is a "regression", a NEW incident with its own failure alert', r1e.event === 'opened' && r1e.kind === 'regression' && (await deliveries(f1)).filter((x) => x.kind === 'failure').length === 2);
const f2 = await mkFlow('Both sides'); const rex = await rec(f2, 'production', FAIL(), { existing: true });
check('existing failure: failing on both sides of a comparison opens an "existing failure"', rex.kind === 'existing_failure');
const inc0 = await rec(await mkFlow('Only down'), 'production', down); check('an inconclusive run with no incident opens nothing', inc0.event === null);

// ---- a race: many recordings at once ----
const f3 = await mkFlow('Race'); const raced = await Promise.all(Array.from({ length: 8 }, () => rec(f3, 'production', FAIL())));
check('eight failures recorded at once make exactly one incident and one failure alert', (await open(f3, 'production')) === 1 && (await deliveries(f3)).length === 1 && raced.filter((x) => x.event === 'opened').length === 1, raced.map((x) => x.event).join());
const recov = await Promise.all(Array.from({ length: 8 }, () => rec(f3, 'production', PASS())));
check('eight passes recorded at once recover it once, with exactly one recovery alert', recov.filter((x) => x.event === 'recovered').length === 1 && (await deliveries(f3)).filter((x) => x.kind === 'recovery').length === 1);

// ---- delivery ----
const got = []; let failNext = 0, slow = false;
const server = http.createServer(async (q, s) => { let b = ''; for await (const ch of q) b += ch; const body = JSON.parse(b || '{}'); got.push({ key: q.headers['idempotency-key'], body, status: failNext > 0 ? 500 : 200 }); if (slow) await sleep(600); if (failNext > 0) { failNext--; s.writeHead(500); return s.end('no'); } s.writeHead(200); s.end('ok'); });
await new Promise((r) => server.listen(RECV, '127.0.0.1', r));
const all = await db.select().from(schema.alertDeliveries); check('with no alert address the alerts wait (parked), nothing is lost and nothing is sent', all.length >= 4 && all.every((x) => x.status === 'no_channel') && got.length === 0);
failNext = 1; await db.update(schema.projects).set({ alertWebhookUrl: `http://127.0.0.1:${RECV}/hook?token=s3cr3t` }).where(eq(schema.projects.id, p.id)); await A.releaseWaitingAlerts(p.id);
for (let i = 0; i < 80 && (await db.select().from(schema.alertDeliveries)).some((x) => x.status !== 'sent'); i++) { await A.dispatchAlerts(); await sleep(150); }
const after = await db.select().from(schema.alertDeliveries);
check('when an address is set every waiting alert is delivered once, and one rejected attempt is retried with backoff', after.every((x) => x.status === 'sent') && after.some((x) => x.attempts === 2) && new Set(got.filter((g) => g.status === 200).map((g) => g.key)).size === after.length && got.filter((g) => g.status === 200).length === after.length, `${got.length} requests, ${after.length} alerts`);
const fail1 = got.find((g) => g.body.type === 'journey.failed' && g.body.journey.name === 'Book a call'), rec1 = got.find((g) => g.body.type === 'journey.recovered' && g.body.journey.name === 'Book a call');
check('a failure alert carries the journey, environment, release (unknown), failed step, expected, observed and masked evidence', fail1.body.journey.name === 'Book a call' && fail1.body.environment === 'production' && fail1.body.releaseId === null && /not known/.test(fail1.body.text) && fail1.body.failedStep === 'Choose a time' && /booking calendar appears/.test(fail1.body.expected) && fail1.body.observed === 'not visible or absent' && Array.isArray(fail1.body.evidence.steps));
check('screenshots are never attached, and the alert says why', fail1.body.screenshots.attached === false && /personal data/.test(fail1.body.screenshots.why) && /Screenshots are not attached/.test(fail1.body.text));
check('the recovery alert links back to the original failure (same incident, step, expected, observed)', rec1.body.incidentId === fail1.body.incidentId && rec1.body.originalFailure.failedStep === 'Choose a time' && /booking calendar appears/.test(rec1.body.originalFailure.expected) && rec1.body.originalFailure.incidentId === fail1.body.incidentId && /closed the failure/.test(rec1.body.text));
// a restart while a send is in flight
const f4 = await mkFlow('Restart'); slow = true; await rec(f4, 'production', FAIL()); await sleep(250);
const mid = (await deliveries(f4))[0]; check('(setup) the send is in flight', mid.status === 'sending');
await db.update(schema.alertDeliveries).set({ claimedAt: new Date(Date.now() - 3_600_000) }).where(eq(schema.alertDeliveries.id, mid.id)); await A.resumeAlerts();   // the process died: the stale claim is released
for (let i = 0; i < 60 && (await deliveries(f4))[0].status !== 'sent'; i++) { await A.dispatchAlerts(); await sleep(200); }
const keys = got.filter((g) => g.body.journey?.name === 'Restart').map((g) => g.key);
check('a restart in the middle of a send delivers it again at most with the same Idempotency-Key, so a receiver sees one alert', (await deliveries(f4))[0].status === 'sent' && new Set(keys).size === 1, `${keys.length} requests, ${new Set(keys).size} key`);
server.close();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(results.every(Boolean) ? 0 : 1);
