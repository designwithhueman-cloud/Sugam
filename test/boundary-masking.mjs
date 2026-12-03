// Boundaries: the new secret kinds are hidden wherever text leaves the scanner (the same function every store, log, model request, export and alert uses), and when masking cannot be done the
// scan keeps nothing: no findings, no screenshots, no early blocker, only a plain failure. Needs Chrome. Run: node --experimental-strip-types test/boundary-masking.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { rnd, makeCanaries } from './support/canaries.mjs';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avara-boundary-')); const PORT = 4461; const BASE = `http://127.0.0.1:${PORT}`;
Object.assign(process.env, { PGLITE_DIR: path.join(tmp, 'db'), STORAGE_DIR: path.join(tmp, 'objects'), ALLOW_PRIVATE_HOSTS: `127.0.0.1:${PORT}`, AVARA_PERF: 'off', AVARA_LAUNCH: 'off', AVARA_AI: 'off', SUGAM_SECRET: globalThis.crypto.randomUUID() });
delete process.env.DATABASE_URL; delete process.env.REDIS_URL; globalThis.__sugamQueue = { add: async () => {} };
process.on('uncaughtException', (e) => { if (e?.syscall === 'setTypeOfService') return; console.error(e); process.exit(1); });
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { redactText, redactDeep, redactScanOutput, RedactionFailed } = await import('../lib/security/redact.ts');

const pass = rnd(18); const C = makeCanaries();
const NEW = { restrictedTest: ['rk', 'test', rnd(24)].join('_'), pat: 'github_' + 'pat_' + rnd(60), asia: 'ASIA' + rnd(16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'), db: `postgres://svc:${pass}@db.internal-prod.io:5432/app` };
const line = `a ${NEW.restrictedTest} b ${NEW.pat} c ${NEW.asia} d ${NEW.db} e`;
const out = redactText(line);
check('restricted test keys, fine-grained GitHub tokens, temporary AWS ids and connection passwords are hidden', [NEW.restrictedTest, NEW.pat, NEW.asia, pass].every((v) => !out.includes(v)) && /postgres:\/\/••••@••••\/app/.test(out), out);
check('masking twice is the same as once, and public keys and ordinary addresses are left alone', redactText(out) === out && redactText(`https://example.com/a@b pk_live_${rnd(30)}`).includes('pk_live_') && redactText('https://user.example.com/path') === 'https://user.example.com/path');
const hash = rnd(40); check('a merely random value is not changed at the boundaries', redactDeep({ h: `token: "${hash}"` }).h.includes(hash));
const ok = redactScanOutput({ url: 'https://example.com/', finalUrl: 'https://example.com/', limitations: [], x: [line] });
check('a scan result is returned only with everything hidden', !JSON.stringify(ok).includes(pass) && !JSON.stringify(ok).includes(NEW.pat));
process.env.AVARA_FAIL_REDACTION = '1';
let threw = null; try { redactScanOutput({ url: 'https://example.com/', finalUrl: 'https://example.com/', limitations: [] }); } catch (e) { threw = e; }
check('when masking fails nothing is returned, and the error carries no page text', threw instanceof RedactionFailed && !/example\.com|sk_/.test(threw.message), threw?.message);

// ---- a real job with masking failing: nothing is stored ----
const server = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(`<!doctype html><html lang="en"><head><title>Key ${C.stripe}</title></head><body><main><h1>Page</h1><p>${C.stripe} ${NEW.db}</p><img src="/x.png"><button></button></main></body></html>`); });
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const { getDb, schema } = await import('../lib/db/index.ts'); const { runScanJob } = await import('../lib/jobs.ts'); const { eq } = await import('drizzle-orm');
const db = await getDb(); const [scan] = await db.insert(schema.scans).values({ url: `${BASE}/`, status: 'queued' }).returning();
await runScanJob(scan.id).catch(() => {});
const [row] = await db.select().from(schema.scans).where(eq(schema.scans.id, scan.id));
const count = async (t) => (await db.select().from(t).where(eq(t.scanId, scan.id))).length;
check('the scan fails plainly', row.status === 'failed' && row.error?.code === 'redaction_failed', JSON.stringify(row.error));
const stored = [await count(schema.findings), await count(schema.issues), await count(schema.scanViewports)];
const files = fs.existsSync(process.env.STORAGE_DIR) ? fs.readdirSync(process.env.STORAGE_DIR, { recursive: true }).filter((f) => /\.\w+$/.test(String(f))) : [];
check('nothing about the page was stored: no findings, no issues, no screenshots, no title', stored.every((n) => n === 0) && files.length === 0 && !row.pageTitle, JSON.stringify({ stored, files: files.length, title: row.pageTitle }));
delete process.env.AVARA_FAIL_REDACTION;
const [again] = await db.insert(schema.scans).values({ url: `${BASE}/`, status: 'queued' }).returning(); await runScanJob(again.id);
const [done] = await db.select().from(schema.scans).where(eq(schema.scans.id, again.id));
check('with masking working the same page is scanned, and its title is stored masked', done.status === 'completed' && !!done.pageTitle && !done.pageTitle.includes(C.stripe) && done.pageTitle.includes('sk_live_'), `${done.status} ${done.pageTitle}`);
server.close();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
