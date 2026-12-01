# The scanner only reads (network guard and click denylist)

**Defect fixed.** The scanner activates a page's main button. It never clicked a form's submit button, but a script-driven "Buy" or "Start checkout" button could be clicked, and a page's own scripts could send data while Avara had it open.

## What leaves Avara's browsers
Only `GET`, `HEAD` and `OPTIONS`. This covers the desktop, phone and 320px passes, Lighthouse, and rescan verification (`scanner/network-guard.ts`).
- Any other method is aborted: `fetch`, XHR, beacons, keepalive requests, form posts, and requests from dedicated and blob workers.
- WebSockets are closed before they reach the server, from pages, frames, and dedicated and blob workers. `SharedWorker` and `WebTransport` are removed while Avara reads a page (a SharedWorker's requests were found to bypass browser-level interception), and a worker cannot start another worker.
- Refusals are counted (never their address or body), and the report says parts of the page may be missing.
- Lighthouse now runs its Chrome as a Playwright persistent context so the same guard covers it.
- A worker's address is tagged inside the browser so its script can be recognised; the site receives the original address.

## What is never clicked
The same list as saved journeys (`packages/policy-engine`): words such as buy, pay, checkout, order, subscribe, send, submit, post, publish, delete, remove, reset and sign out, and addresses such as `/checkout` or `/logout`. It applies to the main action and the navigation-menu button. The report says the control was not clicked, and why. A control that cannot be read is not clicked.

## A refused request is never a finding
If using the main action tried to send data, what a visitor would see next is unknown: the action is recorded as **not activated**, never as "no response" or "field not reachable". A rescan then says it could not verify.

## False-failure risk (accepted)
A site that **reads** by `POST` (GraphQL, tRPC, Supabase RPC, server actions, session refresh) will look emptier than it is. That can add or remove content, button and accessibility findings, change a score, and make a rescan differ. The report carries the "may be missing" note whenever anything was refused. Other findings are not downgraded one by one.

## Not covered
- Requests a browser makes outside any page. Journey discovery runs under the guard, and WebRTC is switched off in every browser (`BROWSER_ARGS` in `scanner/network-guard.ts`, plus the page stub). (Saved journeys are replayed under this guard since the replay-guard change: a step that fails after a request that might matter was refused is "blocked", could not check, not "failed". Which senders are ignored: `packages/flow-engine/ignored-senders.ts`. Only a test login against a fixture app on this computer may write, and only to its own origin. A click, key press or fill that tried to send something is also "blocked", "Request refused", even when the page then looks right: the server never got it. A request sent more than a moment after the action can still be missed.)
- WebRTC.
- Sockets refused inside a worker are not counted.
- A cross-origin preflight is answered by the browser tooling, not the other server, so a server that would have refused the preflight now receives the read.
- A page written to defeat the browser-side wrapper could still open a worker socket; the guard protects against ordinary sites, not hostile ones.
- The Launch check and the link checks use their own `GET` requests, unchanged.

## Tests and measurement
`test/network-guard.mjs` (fixture `fixture/apps/click-trap.mjs`): a control run shows the fixture sends data when nothing stops it; a real scan with Lighthouse reaches it with only reads.
`scripts/guard-diff.ts` compares before and after on the real-site audit list; run it sparingly.

## Measured on 2026-11-30 (the 32-page audit list)
"Before" here still refuses sends during our click and applies the click list, so it measures what guarding the page load changes.
- Completed: 29 before, 30 after. Two sites refused automated browsers both times; one failed once before and completed after.
- Something was refused on 24 sites (up to 810 requests on one).
- Repeated differences (seen twice) on 4 sites: web.dev accessibility score 49 → 55; stripe.com 13 → 16; vercel.com 61 → 56 with a new `color-contrast` failure; bbc.com/news 79 → 86 with `sugam/focus-obscured` gone.
- No change in any main-action outcome. The click list refused one real action: BBC News "Subscribe" (desktop).
- Loading time: per-site median ratio 1.01 (5 sites more than 20% slower, 5 more than 20% faster), so no consistent effect.
- Old Lighthouse setup against the new one, 3 runs each on 5 sites: LCP, FCP and layout shift about equal; total blocking time about 50 ms higher on two small pages; one news site's LCP about 350 ms higher (across the 4,000 ms "poor" line).

## Closing a browser
A page's last request can be made while its browser is already shutting down (a beacon fired at load, a keepalive fetch). The guard refuses a request in a handler that takes a moment, so closing a guarded browser or context first waits for refusals in flight and switches the network off, then closes. Without that, 9 of 12 runs that closed straight after a page loaded let the page's request out (found by the probe page on 1 December; `test/network-guard.mjs` now runs journey finding and replay twelve times against it).

### The standing probe
`test/probe-worker.mjs` starts a copy of the real browser worker and sends it a page that writes on load (fetch POST, `sendBeacon`, WebRTC to a local UDP listener) and a button that writes on click. It passes only if the page's server saw no write at all, no UDP packet arrived, the click run ended `blocked` with "Request refused", the read-only run passed, and `/discover` answered 200. Rerun it after any change to a guarded browser (guard, launch arguments, close, replay, discovery): `node --experimental-strip-types test/probe-worker.mjs` (about 30 s; it is also in `test:all`). On the pre-fix guard it fails with the leaked `POST /beacon2`. Limit: WebRTC is shown by code path plus this check, not by a per-replay packet capture.
