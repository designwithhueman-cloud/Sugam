// Screenshots (Build 1): a secret visible in a frame (same or another origin) or an open shadow root is hidden before the picture is taken; one that is detected but cannot be rewritten means
// no picture is kept; a page with no secret keeps its picture even with canvases and other-origin frames. What cannot be detected (closed shadow roots, canvas pixels) is stated, not claimed.
// Needs Chrome. Run: node --experimental-strip-types test/screenshot-frames.mjs
import http from 'node:http';
import { chromium } from 'playwright';
import { makeCanaries, rnd } from './support/canaries.mjs';
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { withMaskedPage } = await import('../scanner/mask-screenshot.ts');
const A = 4463, B = 4464; const C = makeCanaries(); const pat = 'github_' + 'pat_' + rnd(60);
const doc = (body, head = '') => `<!doctype html><html><head><meta charset="utf-8">${head}</head><body style="font:16px monospace">${body}</body></html>`;
const sabotage = `<script>for (const o of [CharacterData.prototype, Node.prototype]) for (const k of ['data','nodeValue','textContent']) { const d = Object.getOwnPropertyDescriptor(o, k); if (d && d.set) Object.defineProperty(o, k, { configurable: true, get: d.get, set() { throw new Error('locked'); } }); }</script>`;
const shadow = (mode, inner) => `<div id="h"></div><script>document.getElementById('h').attachShadow({ mode: '${mode}' }).innerHTML = ${JSON.stringify(inner)};</script>`;
const PAGES = {
  '/cross': doc(`<p>Page</p><iframe src="http://127.0.0.1:${B}/key" width="600" height="80"></iframe>`),
  '/key': doc(`<p>${C.stripe}</p><input value="${pat}">`),
  '/cross-pseudo': doc(`<iframe src="http://127.0.0.1:${B}/pseudo" width="600" height="80"></iframe>`),
  '/pseudo': doc(`<span id="k"></span>`, `<style>#k::before{content:"${C.stripe}"}</style>`),
  '/cross-locked': doc(`<iframe src="http://127.0.0.1:${B}/locked" width="600" height="80"></iframe>`),
  '/locked': doc(`<p>${C.stripe}</p>`, sabotage),
  '/shadow': doc(shadow('open', `<p>${C.stripe} postgres://svc:${rnd(14)}@db.internal-prod.io/app</p>`)),
  '/shadow-pseudo': doc(shadow('open', `<style>span::before{content:"${C.stripe}"}</style><span></span>`)),
  '/closed': doc(shadow('closed', `<p>${C.stripe}</p>`)),
  '/plain': doc(`<p>Nothing secret</p><canvas width="100" height="40"></canvas><iframe src="http://127.0.0.1:${B}/clean" width="300" height="60"></iframe>`),
  '/clean': doc('<p>ordinary frame</p>'),
};
const serve = (port) => new Promise((r) => { const s = http.createServer((q, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGES[new URL(q.url, 'http://x').pathname] ?? doc('')); }); s.listen(port, '127.0.0.1', () => r(s)); });
const servers = [await serve(A), await serve(B)];
const browser = await chromium.launch({ channel: process.env.SUGAM_CHROME_CHANNEL ?? 'chrome' }); const ctx = await browser.newContext();
/** Everything a picture would show that the DOM can tell us: text and CSS content in every frame and open shadow root. */
const READ = () => { const out = []; const walk = (root) => { for (const e of root.querySelectorAll('*')) { for (const pe of ['::before', '::after']) out.push(getComputedStyle(e, pe).content); if (e.value) out.push(e.value); for (const n of e.childNodes) if (n.nodeType === 3 && !/^(SCRIPT|STYLE)$/.test(e.tagName)) out.push(n.nodeValue); if (e.shadowRoot) walk(e.shadowRoot); } }; walk(document); return out.join(' '); };
async function shot(path) {
  const page = await ctx.newPage(); await page.goto(`http://127.0.0.1:${A}${path}`, { waitUntil: 'load' }); await page.waitForTimeout(250);
  let during = ''; const r = await withMaskedPage(page, async () => { for (const f of page.frames()) during += ' ' + (await f.evaluate(READ).catch(() => '')); return page.screenshot(); });
  let after = ''; for (const f of page.frames()) after += ' ' + (await f.evaluate(READ).catch(() => ''));
  await page.close(); return { ...r, during, after };
}
const leaked = (t) => t.includes(C.stripe) || t.includes(pat) || /svc:[A-Za-z0-9]{14}@/.test(t);

const cross = await shot('/cross');
check('a key and a token in another origin’s frame are hidden in the picture, and the page is put back', !cross.omitted && !leaked(cross.during) && cross.during.includes('sk_live_••••') && cross.after.includes(C.stripe) && cross.hidden >= 2, JSON.stringify({ omitted: cross.omitted, hidden: cross.hidden }));
const cp = await shot('/cross-pseudo');
check('CSS-drawn text inside a frame is hidden', !cp.omitted && !leaked(cp.during), JSON.stringify({ omitted: cp.omitted, hidden: cp.hidden }));
const cl = await shot('/cross-locked');
check('a secret detected in a frame that cannot be rewritten: no picture is taken', cl.omitted === true && cl.value === undefined, JSON.stringify({ omitted: cl.omitted }));
const sh = await shot('/shadow');
check('a key and a connection password in an open shadow root are hidden', !sh.omitted && !leaked(sh.during), JSON.stringify({ omitted: sh.omitted, hidden: sh.hidden }));
const sp = await shot('/shadow-pseudo');
check('CSS-drawn text inside a shadow root is never pictured: hidden, or no picture', sp.omitted || !leaked(sp.during), JSON.stringify({ omitted: sp.omitted, stillThere: leaked(sp.during) }));
const plain = await shot('/plain');
check('no secret: the picture is kept, canvas and other-origin frame or not', plain.omitted === false && !!plain.value && plain.hidden === 0);
const closed = await shot('/closed');
check('a closed shadow root cannot be seen into: the picture is taken (a stated limit, not a claim of safety)', closed.omitted === false && closed.hidden === 0);
await browser.close(); for (const s of servers) s.close();
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
