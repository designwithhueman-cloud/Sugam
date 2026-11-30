# The automatic journey check (Creator and Agency)

When a Creator or Agency project scan is created, Avara finds the site's journeys, ranks the primary visitor tasks first, replays **every distinct eligible read-only journey** (up to the plan's limit) in the isolated worker, and stores each result with the scan. Nobody clicks Find, Save or Run. **Free and anonymous scans never start this job** (no row, no worker call); they review one page across every category with no AI. The verdict is on the project Overview; the detail is on Journeys.

## When it starts
`scheduleAutoJourney(scanId)` (`lib/flows/auto.ts`) is called right after a scan row is created, from every entry point: `POST /api/scans` (the landing form and the dashboard form share it) and the project scanner page. It does nothing for:
- an **anonymous** scan or a scan with no project (nothing to attach the result to);
- a **rescan** (it checks a repair, not the site);
- a **Free** workspace: the one entitlement policy (`saved_flows`, `lib/plans.ts`) says no, so no row is created and the worker is never called.

A scan of an address that is not the project's own is recorded as skipped (`not_your_site`).

## One run per scan, and per journey
`scan_journey_checks` has a unique index on `scan_id`, and `scan_journey_runs` one on (check, journey key), so a journey is never replayed twice for one scan. After a restart a check resumes: it does not discover again, finished journeys stay finished, and a journey cut off mid-replay is replayed once more (read-only). Scheduling the same scan twice, or six times at once, makes one row. Polling, reloading and opening the Journeys tab only read the row; nothing on those paths starts work. Rows are claimed by one conditional `UPDATE ... WHERE status = 'queued'`, run one at a time (the worker takes one job at a time), and picked up again after a restart: unfinished rows from the last 30 minutes are queued again (the replay is read-only), older ones end as `interrupted`.

## What it does
1. **Discovery** from the scanned address through the existing worker call, recorded as an ordinary `flow_discoveries` row so a journey can be accepted with the same code. The per-person discovery window applies (`DISCOVERY_PER_WINDOW`, default 6 per 10 minutes).
2. **Plan** (`planJourneys`, `lib/flows/auto-explain.ts`): the distinct journeys, one per destination (the same "Book a call" link in the header, the page and the footer is one journey), primary tasks first (booking, sign-up, pricing, contact, sign-in, then other pages), only journeys made of clicks and waits, never a legal or blog page. The list is cut at the plan's published limit (`JOURNEYS_PER_SCAN` in `lib/plans.ts`: **5 on Creator, 8 on Agency**; `AUTO_JOURNEYS_MAX` overrides it in tests). Everything left out is named with its reason (a legal page, needs typing, beyond the limit), and **coverage is marked Partial** when eligible journeys were cut or could not run.
3. **Replay** each journey, one at a time, through the existing worker call and the per-person run window. An owner-approved flow for the journey is replayed as approved (its pinned version and success conditions), never edited. A failed replay is repeated once, as an ordinary run is.
4. **Store** one `scan_journey_runs` row per journey (unique per check and journey), each with the run, the verdict (works, broken, could not verify, unreliable) and what was verified and untested, on `scan_journey_checks`. This is a provisional result, not a flow: no flow, no version and no `flow_runs` row exists until the owner chooses **Watch this journey**.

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
- Watching a journey (see `docs/release-monitoring.md`) runs its approved version on a schedule; the automatic check itself runs once per scan.
- No UI to create the deployment token yet (the API exists).
- Discovery follows links, not buttons or dialogs. A broken journey offers a fix and "Verify repair" (see `docs/repair-loop.md`).
- Rescans do not run a check.

Tests: `test/auto-journey.mjs` (entry points, one run per scan, busy worker, no eligible journey, external link, missing worker, approved flow, Watch, Free and anonymous), `test/journey-external.mjs`, `test/journeys.mjs`.
