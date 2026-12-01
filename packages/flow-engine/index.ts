// Replays a saved flow in a real browser and records evidence per step. Public pages only, no credentials.
//   - The policy engine (packages/policy-engine) judges every step except the engine's own first page load. It cannot be switched off; the
//     host can only loosen specific rules through `policy`. `beforeStep` runs after it and can only add refusals.
//   - Every goto is checked by the same URL guard the scanner uses, and the browser goes through the scanner's egress proxy.
//   - `fill` refuses password fields even if the policy is loosened (a second layer).
//   - A failed step stops the run; later steps are recorded as skipped.
import { chromium, type Page } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { checkUrl } from '../../lib/net/guard.ts';
import { startEgressProxy } from '../../scanner/egress-proxy.ts';
import { BROWSER_ARGS, createGuard, guardContext } from '../../scanner/network-guard.ts';
import { mayMatter } from './ignored-senders.ts';
import { REFUSED } from './insights.ts';
import { createPolicy, type PolicyOptions } from '../policy-engine/index.ts';
import { FlowRun, type Assertion, type AssertionResult, type Flow, type Step, type StepResult } from '../contracts/index.ts';

export type StepDecision = { allow: true } | { allow: false; reason: string };
export type RunOptions = { policy?: Omit<PolicyOptions, 'startUrl'>; beforeStep?: (step: Step, page: Page) => Promise<StepDecision> | StepDecision; stepTimeoutMs?: number; maxMs?: number;
  screenshotDir?: string;   // when set, a PNG is saved after every step that ran
  assertWaitMs?: number;    // how long an expectation that is not yet true is re-checked after a step (default 3000); 0 checks once
  testLogin?: boolean;      // fixture runs only: allows password fields and form submits. Refused unless the start page is on this computer
};   // maxMs: budget for the steps, checked between steps

async function check(page: Page, a: Assertion): Promise<AssertionResult> {
  try {
    if (a.type === 'visible' || a.type === 'hidden') {
      const loc = page.locator(a.selector).first(); const shown = (await loc.count()) > 0 && (await loc.isVisible());
      return { assertion: a, passed: a.type === 'visible' ? shown : !shown, observed: shown ? 'visible' : 'not visible or absent' };
    }
    if (a.type === 'text_contains') {
      const t = ((a.selector ? await page.locator(a.selector).first().innerText({ timeout: 1500 }) : await page.locator('body').innerText()) ?? '').replace(/\s+/g, ' ');
      return { assertion: a, passed: t.toLowerCase().includes(a.text.toLowerCase()), observed: t.slice(0, 160) };
    }
    if (a.type === 'url_contains') { const u = page.url(); return { assertion: a, passed: u.includes(a.value), observed: u.slice(0, 200) }; }
    const t = await page.title(); return { assertion: a, passed: t.toLowerCase().includes(a.value.toLowerCase()), observed: t.slice(0, 200) };
  } catch (e) { return { assertion: a, passed: false, observed: `could not read: ${(e as Error).message.split('\n')[0].slice(0, 120)}` }; }
}

/** Sites built as single-page apps (Framer, React, Next) change the address and the page a moment AFTER a click. An expectation that is not true yet
 *  is checked again for a short time before it counts as failed, so a slow transition is not reported as a broken journey. A condition that never
 *  becomes true still fails, with what was observed at the end. */
async function settled(page: Page, a: Assertion, ms: number): Promise<AssertionResult> {
  const t0 = Date.now(); let r = await check(page, a);
  while (!r.passed && Date.now() - t0 < ms) { await page.waitForTimeout(150); r = await check(page, a); }
  return r;
}

async function perform(page: Page, s: Step, timeout: number, testLogin: boolean): Promise<void> {
  if (s.action === 'goto') { await checkUrl(s.url); const r = await page.goto(s.url, { timeout: 20000, waitUntil: 'load' }); if (r && r.status() >= 400) throw new Error(`The page answered ${r.status()}.`); return; }
  if (s.action === 'click') { const l = page.locator(s.selector).first(); await l.scrollIntoViewIfNeeded({ timeout }); await l.click({ timeout }); return; }
  if (s.action === 'fill') {
    const l = page.locator(s.selector).first(); const type = (await l.getAttribute('type', { timeout }))?.toLowerCase();
    if (type === 'password' && !testLogin) throw new BlockedStep('Password fields cannot be filled by a saved flow.');
    await l.fill(s.value, { timeout }); return;
  }
  if (s.action === 'press') { await page.keyboard.press(s.key); return; }
  if (s.action === 'reload') { await page.reload({ timeout: 20000, waitUntil: 'load' }); return; }
  await page.locator(s.selector).first().waitFor({ state: 'visible', timeout: s.timeoutMs });
}
export class BlockedStep extends Error {}

// A replay only reads, like every other browser Avara drives. When a step fails after a request that might matter was refused, the step is "blocked" (could not check), not "failed".
// Which refusals are ignored is in ignored-senders.ts, one service per line.

export async function runFlow(flow: Flow, opts: RunOptions = {}): Promise<FlowRun> {
  const t0 = Date.now(), startedAt = new Date().toISOString(), timeout = opts.stepTimeoutMs ?? 5000, maxMs = opts.maxMs ?? 60000;
  const steps: StepResult[] = []; const consoleErrors: string[] = []; const failedRequests: FlowRun['failedRequests'] = [];
  const done = (status: FlowRun['status']): FlowRun => FlowRun.parse({ flowId: flow.id, status, startedAt, ms: Date.now() - t0, steps, consoleErrors, failedRequests });
  if (opts.testLogin && !['127.0.0.1', 'localhost'].includes(new URL(flow.startUrl).hostname)) throw new Error('testLogin is only for fixture apps on this computer.');
  if (opts.screenshotDir) fs.mkdirSync(opts.screenshotDir, { recursive: true });
  await checkUrl(flow.startUrl);   // refuse a private start address before a browser exists
  const proxy = await startEgressProxy();
  const browser = await chromium.launch({ channel: process.env.SUGAM_CHROME_CHANNEL ?? 'chrome', headless: true, args: ['--proxy-bypass-list=<-loopback>', '--disable-extensions', ...BROWSER_ARGS] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, proxy: { server: proxy.url } });
    // testLogin (fixture apps on this computer only, refused above otherwise) may write to the start page's own origin and nowhere else.
    const own = new URL(flow.startUrl).origin; let refused = 0;
    await guardContext(ctx, createGuard({ allowWrite: opts.testLogin ? (u) => new URL(u).origin === own : undefined, onBlock: (r) => { if (mayMatter(r.url(), r.resourceType())) refused++; } }));
    const page = await ctx.newPage();
    const mightBeOurs = (why: string) => `${REFUSED}Avara only reads, and ${refused} request${refused === 1 ? '' : 's'} that would send data ${refused === 1 ? 'was' : 'were'} refused. This step may depend on ${refused === 1 ? 'it' : 'them'}. (${why})`.slice(0, 400);
    // A click, key press or fill that tried to send something was not verified, even when the page looks right: the server never got it. The run goes on, and cannot end "passed".
    let unsent = false;
    page.on('console', (m) => { if (m.type() === 'error' && consoleErrors.length < 50) consoleErrors.push(m.text().slice(0, 300)); });
    page.on('requestfailed', (r) => { if (failedRequests.length < 50) failedRequests.push({ url: r.url().slice(0, 300), status: null, reason: (r.failure()?.errorText ?? 'failed').slice(0, 120) }); });
    page.on('response', (r) => { if (r.status() >= 400 && failedRequests.length < 50) failedRequests.push({ url: r.url().slice(0, 300), status: r.status(), reason: 'HTTP error' }); });
    const stepsStart = Date.now();   // the step budget starts once the browser is up; the worker's hard limit covers launch
    const all: Step[] = [{ id: 'start', action: 'goto', url: flow.startUrl, expect: [] }, ...flow.steps];
    const policy = createPolicy({ ...opts.policy, ...(opts.testLogin ? { allowSubmit: true, allowSensitiveFields: true } : {}), startUrl: flow.startUrl }); let stopped: 'failed' | 'blocked' | null = null;
    let lastShot: Promise<unknown> = Promise.resolve();   // a screenshot must finish before the next step changes the page
    for (const s of all) {
      await lastShot;
      const ts = Date.now(); const rec = (status: StepResult['status'], error: string | null, assertions: AssertionResult[] = []) => steps.push({ stepId: s.id, action: s.action, status, ms: Date.now() - ts, urlAfter: page.url() === 'about:blank' ? null : page.url(), error, assertions, screenshot: status === 'skipped' ? null : shot(s.id) });
      const shot = (id: string): string | null => { if (!opts.screenshotDir) return null; const f = `${String(steps.length + 1).padStart(2, '0')}-${id.replace(/[^\w-]/g, '_')}.png`; lastShot = page.screenshot({ path: path.join(opts.screenshotDir, f) }).catch(() => {}); return f; };
      if (stopped) { rec('skipped', null); continue; }
      if (Date.now() - stepsStart > maxMs) { rec('failed', 'The flow ran past its time limit.'); stopped = 'failed'; continue; }
      if (s !== all[0]) {   // the first load is the guarded start address, not a flow step
        const p = await policy(s, page); if (!p.allow) { rec('blocked', p.reason); stopped = 'blocked'; continue; }
        const v = opts.beforeStep ? await opts.beforeStep(s, page) : { allow: true as const }; if (!v.allow) { rec('blocked', v.reason); stopped = 'blocked'; continue; }
      }
      const before = refused; const acted = s.action === 'click' || s.action === 'press' || s.action === 'fill';
      try { await perform(page, s, timeout, !!opts.testLogin); } catch (e) {
        const why = (e as Error).message.split('\n')[0].replace(/^locator\.\w+: /, '').slice(0, 300);
        if (e instanceof BlockedStep) { rec('blocked', e.message); stopped = 'blocked'; } else if (refused) { rec('blocked', mightBeOurs(why)); stopped = 'blocked'; } else { rec('failed', why); stopped = 'failed'; }
        continue;
      }
      const actedAt = Date.now();
      const results: AssertionResult[] = []; for (const a of s.expect) results.push(await settled(page, a, opts.assertWaitMs ?? 3000));
      const bad = results.find((r) => !r.passed);
      const why = bad ? `Expected ${bad.assertion.type.replace('_', ' ')} was not true: ${bad.observed}` : '';
      // A handler's request reaches the guard a moment after the click. Usually the checks above have already taken that long; if not, wait only the rest (a longer pause starves scheduled checks).
      if (acted && !bad && Date.now() - actedAt < 150) await page.waitForTimeout(150 - (Date.now() - actedAt));
      if (bad && refused) { rec('blocked', mightBeOurs(why), results); stopped = 'blocked'; } else if (bad) { rec('failed', why, results); stopped = 'failed'; }
      else if (acted && refused > before) { unsent = true; rec('blocked', `${REFUSED}the page tried to send data during this step. Avara only reads, so it never reached your server.`, results); }
      else rec('passed', null, results);
    }
    await lastShot; return done(stopped ?? (unsent ? 'blocked' : 'passed'));
  } finally { await browser.close().catch(() => {}); await proxy.close().catch(() => {}); }
}
