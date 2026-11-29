# The automatic first journey check

When a paid project scan is created, Avara finds the site's journeys, ranks the primary visitor tasks first, replays the best read-only one in the isolated worker, and stores the result with the scan. Nobody clicks Find, Save or Run. The verdict is on the project Overview; the detail is on Journeys.

## When it starts
`scheduleAutoJourney(scanId)` (`lib/flows/auto.ts`) is called right after a scan row is created, from every entry point: `POST /api/scans` (the landing form and the dashboard form share it) and the project scanner page. It does nothing for:
- an **anonymous** scan or a scan with no project (nothing to attach the result to);
- a **rescan** (it checks a repair, not the site);
- a **Free** workspace: the one entitlement policy (`saved_flows`, `lib/plans.ts`) says no, so no row is created and the worker is never called.

A scan of an address that is not the project's own is recorded as skipped (`not_your_site`).

## One run per scan
`scan_journey_checks` has a unique index on `scan_id`. Scheduling the same scan twice, or six times at once, makes one row. Polling, reloading and opening the Journeys tab only read the row; nothing on those paths starts work. Rows are claimed by one conditional `UPDATE ... WHERE status = 'queued'`, run one at a time (the worker takes one job at a time), and picked up again after a restart: unfinished rows from the last 30 minutes are queued again (the replay is read-only), older ones end as `interrupted`.

## What it does
1. **Discovery** from the scanned address through the existing worker call, recorded as an ordinary `flow_discoveries` row so a journey can be accepted with the same code. The per-person discovery window applies (`DISCOVERY_PER_WINDOW`, default 6 per 10 minutes).
2. **Pick** (`pickJourney`, `lib/flows/auto-explain.ts`): the highest-ranked primary task (booking, sign-up, pricing, contact, sign-in), else the first other page that is not a legal or blog page. Only journeys made of clicks and waits are eligible. External booking links are eligible: they are checked, never opened.
3. **Replay** through the existing worker call and the per-person run window. A failed replay is repeated once, as an ordinary run is.
4. **Store** the journey, the run, the verdict (works, broken, could not verify, unreliable) and what was verified and untested, on `scan_journey_checks`. This is a provisional result, not a flow: no flow, no version and no `flow_runs` row exists until the owner chooses **Watch this journey**.

## A busy or missing worker
A busy worker (429) is waited for: up to 6 tries, `AUTO_BUSY_WAIT_MS` apart (default 10 s), each counted on the row and shown ("trying again (2)"). If it stays busy the check ends as `worker_busy`. An unreachable or unconfigured worker ends as `worker_unavailable` straight away. Neither touches the page report: the scan runs beside the check and finishes on its own.

## What it shows
- **Overview** (`AutoJourney`): progress while it works, then the verdict with the goal, expected versus observed, **what was verified** and **what is not tested**, and **Watch this journey**. If nothing ran, the reason in a sentence (no eligible journey, worker busy or unavailable, rate limited).
- **Journeys:** the same card with the steps, the ranked candidates and the links that were not followed.
- **External booking link:** "Booking link verified" and "Booking completion untested": the visible label and destination were checked, the other site was not opened.
- **Free** overview is unchanged: no panel.

## Watch this journey
`POST /api/scans/[id]/journey-check/watch` saves the journey as an approved flow (version 1) with the same code as accepting a discovered journey. It is idempotent: a second click, or two people at once, returns the same flow. If an approved flow for the same journey already exists, the check points at it and never creates, edits or versions anything. The next step is to connect a deployment (shown after watching).

## Not built
- No scheduled monitoring: "Watch" saves the journey; it does not run it on a timer.
- No UI to create the deployment token yet (the API exists).
- Only one journey per scan is replayed. Discovery follows links, not buttons or dialogs.
- Rescans do not run a check.

Tests: `test/auto-journey.mjs` (entry points, one run per scan, busy worker, no eligible journey, external link, missing worker, approved flow, Watch, Free and anonymous), `test/journey-external.mjs`, `test/journeys.mjs`.
