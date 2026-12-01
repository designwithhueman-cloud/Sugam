// Avara reads other people's pages; it never sends data to them. Every browser Avara drives to look at a public page (the desktop, phone and 320px passes, Lighthouse, and rescan
// verification) is guarded here: only GET, HEAD and OPTIONS (the browser's own cross-origin preflight) leave the machine. Anything else, including a page's own on-load POSTs and
// beacons, is aborted, and WebSockets are closed before they reach a server. What was refused is counted (never its address or body), so a report can say the page may be incomplete.
//   Saved journeys are replayed under the same guard (packages/flow-engine), on top of their click policy (packages/policy-engine).
//   Journey discovery runs under it too, and WebRTC is switched off (BROWSER_ARGS and the page stub). Not covered: requests a browser makes outside any page.
//   A page that loads its content with POST (GraphQL, tRPC, Supabase RPC, server actions) will look emptier than it is. That is the price of never sending anything.
import type { Browser, BrowserContext, Request } from 'playwright';

// WebRTC sends UDP around the egress proxy and around every request rule (measured in test/network-guard.mjs: it reached an address on this machine). Every browser Avara drives is started
// with these, and the page-level API is removed as well.
export const BROWSER_ARGS: readonly string[] = ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--webrtc-ip-handling-policy=disable_non_proxied_udp'];

export const READ_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);
export type NetworkGuard = {
  requests: number; websockets: number; byMethod: Record<string, number>;
  /** false only for the before/after measurement: the page loads as it did before the guard, and nothing is blocked until Avara activates something. Never false in a real scan. */
  guardLoad: boolean;
  /** Addresses allowed to receive a write. Only saved journeys run against a fixture app on this computer set it (testLogin); a real run never does. */
  allowWrite?: (url: string) => boolean;
  /** Told about each refused request, so a caller can tell whether a failure may be its own doing. */
  onBlock?: (request: Request) => void;
};
export const createGuard = (o: { guardLoad?: boolean; allowWrite?: NetworkGuard['allowWrite']; onBlock?: NetworkGuard['onBlock'] } = {}): NetworkGuard => ({ requests: 0, websockets: 0, byMethod: {}, guardLoad: o.guardLoad !== false, allowWrite: o.allowWrite, onBlock: o.onBlock });
export const blockedCount = (g: NetworkGuard | null | undefined) => (g ? g.requests + g.websockets : 0);

// Web Workers are outside Playwright's WebSocket routing, and a SharedWorker's requests are outside its request routing altogether (both measured, see test/network-guard.mjs). So:
// every worker script gets this first, and SharedWorker does not exist while Avara reads a page. The browser does not mark a worker's script request, so the page's Worker constructor is wrapped:
// a network worker's address is tagged, the guard fetches the ORIGINAL address (the site sees nothing new) and puts the stub in front; blob: and data: workers are started through the stub.
// A worker cannot start a worker of its own while Avara reads the page.
const WORKER_TAG = '__avara_worker=1';
const WORKER_STUB = `;(() => { const Dead = class { constructor() { this.readyState = 3; setTimeout(() => { try { this.onerror && this.onerror(new Event('error')); this.onclose && this.onclose({ code: 1006, wasClean: false }); } catch (e) {} }, 0); } send() {} close() {} addEventListener() {} removeEventListener() {} };
for (const k of ['WebSocket', 'WebSocketStream', 'WebTransport']) if (k in self) self[k] = Dead; if ('SharedWorker' in self) self.SharedWorker = undefined; if ('Worker' in self) self.Worker = undefined; })();\n`;
const PAGE_STUB = `(() => { const STUB = ${JSON.stringify(WORKER_STUB)}; const TAG = ${JSON.stringify(WORKER_TAG)};
  try { Object.defineProperty(window, 'SharedWorker', { value: undefined, configurable: false, writable: false }); } catch (e) {}
  try { if ('WebTransport' in window) window.WebTransport = undefined; } catch (e) {}
  for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel']) { try { Object.defineProperty(window, k, { value: undefined, configurable: false, writable: false }); } catch (e) {} }
  const W = window.Worker; if (!W) return;
  window.Worker = new Proxy(W, { construct(Target, args, newTarget) { const url = String(args[0]), opts = args[1];
    if (!/^(blob|data):/i.test(url)) { let u; try { u = new URL(url, document.baseURI); } catch (e) { return Reflect.construct(Target, args, newTarget); } u.search = u.search ? u.search + '&' + TAG : '?' + TAG; return Reflect.construct(Target, [u.href, opts], newTarget); }
    const load = opts && opts.type === 'module' ? 'await import(' + JSON.stringify(url) + ');' : 'importScripts(' + JSON.stringify(url) + ');';
    return Reflect.construct(Target, [URL.createObjectURL(new Blob([STUB + load], { type: 'text/javascript' })), opts], newTarget); } });
})();`;

const guards = new WeakMap<BrowserContext, NetworkGuard>();
const pending = new WeakMap<BrowserContext, { n: number }>();
const hardened = new WeakSet<object>();

// A page's last request is made while the browser may already be shutting down (a beacon fired at load, a keepalive fetch). The guard refuses a request in a handler that takes a moment; if the browser
// closes first, the request goes out (measured: 9 of 12 runs that closed straight after a page loaded). So closing waits for refusals in flight, cuts the network, and only then closes.
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function quiet(contexts: BrowserContext[]): Promise<void> {
  await Promise.all(contexts.map((c) => c.setOffline(true).catch(() => {})));
  const until = Date.now() + 1500; await sleep(150);
  while (Date.now() < until && contexts.some((c) => (pending.get(c)?.n ?? 0) > 0)) await sleep(25);
}
function hardenClose(context: BrowserContext): void {
  if (!hardened.has(context)) { hardened.add(context); const close = context.close.bind(context); context.close = async (...a: Parameters<BrowserContext['close']>) => { await quiet([context]); return close(...a); }; }
  const browser: Browser | null = context.browser();
  if (browser && !hardened.has(browser)) { hardened.add(browser); const close = browser.close.bind(browser); browser.close = async (...a: Parameters<Browser['close']>) => { await quiet(browser.contexts()); return close(...a); }; }
}
const activating = new WeakSet<BrowserContext>();
export const guardOf = (context: BrowserContext) => guards.get(context) ?? null;

/** Applies the guard to every page, popup and frame of a context. Call it before the first page is opened. */
export async function guardContext(context: BrowserContext, guard: NetworkGuard): Promise<void> {
  guards.set(context, guard); pending.set(context, { n: 0 }); hardenClose(context);
  const enforced = () => guard.guardLoad || activating.has(context);
  if (guard.guardLoad) await context.addInitScript(PAGE_STUB);
  await context.route('**/*', async (route) => {
    const mine = pending.get(context)!; mine.n++;
    try { await handle(route); } finally { mine.n--; }
  });
  const handle = async (route: Parameters<Parameters<BrowserContext['route']>[1]>[0]) => {
    const method = route.request().method().toUpperCase();
    if (READ_METHODS.has(method) || !enforced() || guard.allowWrite?.(route.request().url())) {
      const url = route.request().url();
      if (method === 'GET' && enforced() && url.includes(WORKER_TAG)) {   // a worker script, tagged by the page wrapper
        try { const res = await route.fetch({ url: url.replace(new RegExp(`[?&]${WORKER_TAG}(?=#|$)`), '') }); return void (await route.fulfill({ response: res, body: WORKER_STUB + (await res.text()) })); }
        catch { return void (await route.abort('blockedbyclient').catch(() => {})); }   // a worker that cannot be made read-only does not run
      }
      return void (await route.fallback().catch(() => {}));
    }
    guard.requests++; guard.byMethod[method] = (guard.byMethod[method] ?? 0) + 1; guard.onBlock?.(route.request());
    await route.abort('blockedbyclient').catch(() => {});
  };
  await context.routeWebSocket(/.*/, (socket) => {
    if (!enforced()) { socket.connectToServer(); return; }
    guard.websockets++; void socket.close();
  });
}

/** Runs one activation (a click): everything is guarded while it runs, whatever the load setting, and the number of refusals it caused is returned. */
export async function whileActivating<T>(context: BrowserContext, act: () => Promise<T>): Promise<{ value: T; blocked: number }> {
  const g = guards.get(context); const before = blockedCount(g); activating.add(context);
  try { const value = await act(); return { value, blocked: blockedCount(g) - before }; }
  finally { activating.delete(context); }
}

/** The sentence a report carries when something was refused. */
export const blockedSentence = (g: NetworkGuard) => `Avara only reads: ${g.requests} request${g.requests === 1 ? '' : 's'} that would send data${g.websockets ? ` and ${g.websockets} live connection${g.websockets === 1 ? '' : 's'}` : ''} were refused, so parts of this page that depend on them may be missing from this report.`;
