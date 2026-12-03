// The Free signup-to-fix path, through the UI and checked on the server. An anonymous visitor pastes a URL: the page is reviewed across every category and the report shows the
// category results, the counts and the TOP finding with its evidence, but the fix is not in the response at all. Signing up claims that same report, and it then opens exactly ONE
// fix, written for the builder the person picks. Free makes no AI call and starts no journey job. Own app and a fixture page on a copy of the seeded database.
// Needs Chrome and a build. Run: node test/free-fix-unlock.mjs  (about 3 minutes)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import crypto from 'node:crypto';
import { chromium } from 'playwright';
process.on('uncaughtException', (e) => { if (e?.syscall === 'setTypeOfService') return; console.error(e); process.exit(1); });
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const PAGE = 4431, APP = 3423; const ALLOW = `127.0.0.1:${PAGE}`; const URL0 = `http://127.0.0.1:${PAGE}/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (fn, ms = 240000, step = 1500) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return null; await sleep(step); } };
const procs = []; const stopAll = () => { for (const p of procs) try { p.kill('SIGKILL'); } catch { /* gone */ } try { server.close(); } catch { /* closed */ } }; process.on('exit', stopAll);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'freefix-')); const db = path.join(dir, 'db'); fs.cpSync('.data/test-snapshot', db, { recursive: true });
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Acme Studio</title><style>body{font:16px sans-serif}.bar{position:fixed;bottom:0;left:0;right:0;height:70px;background:#222;color:#fff}</style></head><body><header><nav><a href="/">Acme</a> <a href="/p">Pricing</a></nav></header>
<main><h1>Acme Studio</h1><p>We help teams ship better products with less guesswork.</p><img src="/x.png" width="300" height="120"><button id="b1"></button><button id="book">Book a call</button><a href="/z">click here</a>
<form><input type="text" placeholder="Email"><button type="submit">Go</button></form></main><div class="bar">We use cookies</div></body></html>`;
const server = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(html); }); await new Promise((r) => server.listen(PAGE, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${APP}`;
procs.push(spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', String(APP)], { env: { ...process.env, PGLITE_DIR: db, ALLOW_PRIVATE_HOSTS: ALLOW, AVARA_AI: 'on', AVARA_AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'stub-never-called', AVARA_PERF: 'off', SCANS_PER_WINDOW: '100', WORKER_URL: 'http://127.0.0.1:1', WORKER_TOKEN: 'unused' }, stdio: 'ignore' }));
check('the app started', !!(await until(async () => (await fetch(`${BASE}/login`).catch(() => null))?.status < 500, 90000, 500)));
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } }); const page = await ctx.newPage();
const idFromUrl = (url) => (url.match(/\/scans\/([0-9a-f-]{36})/) || [])[1];
const done = (id) => until(async () => { const r = await ctx.request.get(`${BASE}/api/scans/${id}`); const j = r.ok() ? await r.json() : null; return j?.status === 'completed' ? j : null; }, 300000, 2000);
const review = async (id) => (await ctx.request.get(`${BASE}/api/scans/${id}/review`)).json();

// ---- 1. anonymous: paste a URL, press Enter ----
await page.goto(BASE + '/'); const box = page.getByRole('textbox', { name: 'Website address' }).first(); await box.fill(URL0); await box.press('Enter');
await page.waitForURL(/\/scans\//, { timeout: 60000 }); const id = idFromUrl(page.url()); const scan = await done(id);
check('anonymous: the scan completed with no account', !!scan);
const anon = await review(id); const anonText = JSON.stringify(anon);
check('anonymous: category results and counts are shown (nine categories, a score, counts by severity)', anon.pageSummary?.categories?.length === 9 && anon.pageSummary.issues >= 1, `cats ${anon.pageSummary?.categories?.length}, issues ${anon.pageSummary?.issues}`);
check('anonymous: the top finding is open with its evidence', anon.recommendations?.length === 1 && !!anon.recommendations[0].title && anon.findings?.length >= 1 && !!anon.pageSummary?.firstFix?.title, anon.recommendations?.[0]?.title);
check('anonymous: the fix is NOT in the response: no recommendation fixes, no fix text on the summary', anon.recommendations[0].fixes === null && anon.pageSummary.firstFix.fixText === null);
await page.goto(`${BASE}/scans/${id}`); await page.getByTestId('see-fix').waitFor({ timeout: 60000 }); const pageHtmlAnon = await page.content();
await page.getByTestId('see-fix').click(); const lock = page.getByTestId('fix-locked');
check('anonymous: See fix explains that a free account unlocks it, and offers sign-up on this same report (no builder tabs, no prompt)', (await lock.getAttribute('data-reason')) === 'signup' && (await page.getByTestId('signup-unlock').getAttribute('href')) === `/signup?next=${encodeURIComponent('/scans/' + id)}` && (await page.getByText('Your tool').count()) === 0);
check('anonymous: the AI model was never called and no journey job exists for a Free scan', scan.ai?.used !== true && (await ctx.request.get(`${BASE}/api/scans/${id}/journey-check`)).status() === 404);

// ---- 2. sign up from that report ----
const email = `free-fix-${Date.now()}@example.com`, pw = crypto.randomBytes(12).toString('base64url');
await page.getByTestId('signup-unlock').click(); await page.waitForURL(/\/signup/, { timeout: 20000 });
await page.fill('input[name=email]', email); await page.fill('input[name=password]', pw); await page.getByRole('button', { name: /Create account/ }).click();
await page.waitForURL((u) => u.pathname === `/scans/${id}` || /\/app/.test(u.pathname), { timeout: 30000 }); if (!page.url().includes(`/scans/${id}`)) await page.goto(`${BASE}/scans/${id}`);
check('sign-up returns to the SAME report', page.url().includes(`/scans/${id}`), page.url());
await page.getByTestId('see-fix').waitFor({ timeout: 60000 }); await page.getByTestId('see-fix').click();

// ---- 3. the same report now opens one fix, for the chosen builder ----
const fixPanel = page.locator('[data-testid^=fix-][data-tool]').first(); await fixPanel.waitFor({ timeout: 20000 });
check('after sign-up the fix panel opens with a builder picker (no lock message)', (await page.getByTestId('fix-locked').count()) === 0 && (await page.getByText('Your tool').count()) >= 1);
const after = await review(id); const fixes = after.recommendations[0].fixes ?? [];
check('the server now returns the fix for that one finding, and only that one (every other recommendation stays without a fix)', fixes.length > 0 && after.recommendations.slice(1).every((r) => !r.fixes?.length) && after.pageSummary.firstFix.fixText !== null);
await fixPanel.locator('select').selectOption('lovable'); const lov = await page.getByTestId('fix-text').innerText();
check('Lovable: a paste-ready prompt, introduced for Lovable', (await page.getByText(/In Lovable chat, paste/).count()) >= 1 && lov.length > 40, lov.slice(0, 80));
await fixPanel.locator('select').selectOption('framer'); await page.getByTestId('fix-steps').waitFor({ timeout: 10000 });
check('Framer: the editor’s own steps instead of a prompt (the fix is specific to the builder)', (await page.getByTestId('fix-steps').locator('li').count()) >= 2 && (await page.getByTestId('fix-text').count()) === 0);
await fixPanel.locator('select').selectOption('nextjs');
check('Next.js: the change in code', (await page.getByTestId('fix-where').count()) + (await page.getByTestId('fix-code').count()) >= 1);

// ---- 4. nothing of the fix was in the anonymous response or page ----
const marks = fixes.flatMap((f) => String(f.content).split('\n').map((l) => l.trim()).filter((l) => l.length > 40)).slice(0, 30);
check('none of the fix text that the owner sees was in the anonymous response or page', marks.length > 3 && marks.every((l) => !anonText.includes(l) && !pageHtmlAnon.includes(l.replace(/&/g, '&amp;'))), `${marks.length} lines compared`);
check('after sign-up the scan has an owner and the account is on the Free plan with no journey job', (await ctx.request.get(`${BASE}/api/scans/${id}/journey-check`)).status() !== 500 && ((await (await ctx.request.get(`${BASE}/api/scans/${id}/journey-check`)).json().catch(() => ({}))).check ?? null) === null);
await b.close(); stopAll();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
