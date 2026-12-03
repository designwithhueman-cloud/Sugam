# Journey discovery

From one address (the project's live or staging address), Avara finds candidate journeys, shows each one's purpose, observed steps and suggested success, and lets the owner accept or edit it as a saved flow.

- **Where it runs:** `POST /discover` on the isolated browser worker (same token and limits as a flow run). The app never opens a browser itself.
- **Bounds** (`packages/flow-engine/journeys.ts`, `LIMITS`): same origin only, at most 8 pages, 2 clicks deep, 25 links per page, 45 seconds. Links only: no forms, buttons or sign-in. Links that look like an action that changes something (delete, buy, log out, subscribe and similar words or addresses), links to other sites, mail and phone links, new-tab links, anchors and files are skipped, and the skips are reported with a count.
- **De-duplication:** query, fragment, trailing slash and case are ignored; numeric and uuid path segments collapse to one kind of page; links to the same page merge and the shortest path is kept; a journey that is only the first part of a longer one with the same purpose is dropped.
- **Success:** suggested from what a visitor would notice (the address, the main heading, a key element such as a calendar or form). The owner can untick, edit the “page says” text, add text, and rename. Nothing is saved until they press Save as flow.
- **Versions:** `flows.definition` is the approved version and is what runs. Every approval (first save, an edit of success, an accepted change) adds a row to `flow_versions`.
- **Rediscovery:** compares with saved flows that came from journeys (`flows.journey_key`). It writes a proposal (`flow_proposals`) and never edits a flow. The owner approves it as the next version, or keeps the approved flow. A journey that can no longer be found is reported as missing and can only be dismissed.
- **Runs and versions:** a run records the version it started with (`flow_runs.version`) and keeps that definition even if a newer version is approved while it is in flight. Runs are compared only with earlier runs of the same version, so changing what success means starts a fresh baseline (the first run of a new version is shown as such, never as a regression).
- **Approving a proposal:** the proposal is claimed with one conditional update before anything is created, so simultaneous or repeated approvals make exactly one version. A proposal found for an older version of the flow is refused as stale. If creating the version fails, the proposal goes back to pending.
- **Not covered:** journeys behind a sign-in or a form, journeys that need a button click, and sites that build their links only after user input.

API: `POST/GET /api/projects/:id/discoveries`, `GET /api/discoveries/:id`, `POST /api/discoveries/:id/accept`, `GET/POST /api/flows/:id/versions`, `POST /api/proposals/:id`.

## Where a suggested success condition comes from

A success condition is only suggested when the click itself produced it: the address changed to the destination's, the destination has a heading, title or key element that the page **before** the click did not already show. A heading, footer section or title shared by the whole site (“Hey, I’m Mukul”, `#contact-1`) is true before and after, so it proves nothing and is never offered. The worker reads the visible words and key elements of the page before each click for exactly this comparison (`packages/flow-engine/discover.ts`, `suggestSuccess` and `holds` in `journeys.ts`).

A journey’s purpose comes from a short call to action (“Book a call”, “Contact”, “Support”) or the destination’s address, not from a long descriptive card title: “Gamifying Self-Service to Reduce Support Volume” is about support volume, it is not a contact link. A journey whose purpose is `other` is named after the link’s own words.

## Replaying single-page sites

Sites built as single-page apps change the address and the page a moment after a click. After a step, an expectation that is not yet true is checked again for up to 3 seconds (`assertWaitMs`) before it counts as failed, and discovery waits up to 1.2 seconds for the address to change. A condition that never becomes true still fails, with what was observed at the end. Test: `test/journey-evidence.mjs`.

## Corrected proposals

When a saved journey was mis-paired or checked something that was already true, Avara offers a **corrected proposal** (`flow_proposals.kind = 'corrected'`) beside the approved flow. The approved version keeps running until the owner approves the correction as the next version; nothing is edited in place.

## Calls to action that lead to another site

Discovery follows same-origin links only and never opens another site. A primary call to action that leaves the site (a booking scheduler, a checkout, a sign-up app) is still found, from the pages the browser looked at:
- **What counts:** a visible web link to another origin whose words (or destination path) say booking, sign-up, contact or pricing. Social, legal, mail and destructive links, hidden links, and links with no readable label do not. No provider or host names are used anywhere.
- **One journey per destination.** The same destination linked from the header, the page and the footer (with different tracking parameters) is one journey; the label and destination are kept exactly as written on the page, and it says where it was found.
- **What the saved flow does:** it opens the page where the link was found (clicking through same-site links if needed) and waits for a visible link to that destination, with that label. It never clicks the link and never requests the other site.
- **What is verified, and what is not** (shown on the discovery card, on the saved journey's row and in its approval note): **“Booking link verified”**: the link is on the page with its label and points to the expected destination. **“Booking completion untested”**: what opens after the click, and whether a visitor can finish the task there, are not checked. The noun follows the journey type (Booking, Sign-up, Pricing, Contact). A failed run reads “Booking link not verified”.
- **Ranking:** booking, sign-up, pricing and contact journeys first (external or not), then other pages, then legal, policy and blog pages last.

Test: `test/journey-external.mjs`.

## The automatic first check

A paid project scan now finds and replays one journey on its own, with no click, and stores the result with the scan. See `docs/auto-journey.md`.
