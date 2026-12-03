# Release monitoring (M2)

A founder can **watch** an approved journey, learn when a release breaks it, and get **one** recovery alert when it works again. Creator and Agency only (it is part of saved flows).

## Watching
"Watch this journey" (on the first journey check, or `POST /api/flows/:id/watch {action: start}`) creates one watch per journey. A watch checks the journey on the **live** address on a schedule (default every 6 hours; `MONITOR_INTERVAL_MS`). Each run:
- goes through the same isolated worker and replay as any run, and is **pinned to the version approved when the run starts**;
- is stored as a production run (kept out of the journey's own run history) and judged as pass, fail or inconclusive;
- moves `next_check_at` forward when it is claimed, so a crash costs one slot and never causes a burst. A claim is one conditional update, so retries and restarts cannot run a watch twice at once; at startup, claims held by a dead process are released and runs that were cut off are marked interrupted.

The Journeys page shows each watch's last verdict, its next check, and **Pause / Resume** (a paused watch has no next check).

## Incidents
One incident is kept per **journey, version and environment** (production or preview) while it is open (a partial unique index makes "open once" true under any race).

| Label | When |
|---|---|
| First failure | the first failure of this version in this environment: it has not passed there yet |
| Regression | it failed after passing in this environment on the same version |
| Existing failure | it fails on both sides of a comparison, so the release did not introduce it |
| Recovery | a **confirmed pass on the same version and environment** closes it |
| Inconclusive | the run could not be trusted (site did not answer, safety stop, different answers on repeat): recorded and counted, and an open incident stays open |

A passing **preview** never closes a **production** incident. A pass on a **different version** (an edited assertion) is a new baseline and cannot close the incident of the original. Manual and deployment comparisons record both halves, published as production and preview as preview, from the same pinned version and assertions, and a deployment's id is the release id.

## Alerts
One channel: a **webhook** the workspace owner or admin sets (`PUT /api/projects/:id/alerts`; the address is checked with the same guard as every outbound address and is shown masked). At most **one failure alert and one recovery alert per incident** (unique per incident and kind). Delivery is at least once with an `Idempotency-Key` (the delivery id), retried with backoff, parked while no address is set and sent once when one is, and picked up again after a restart.

An alert carries the journey and version, environment, the release id when known (a scheduled check says "not known"), the failed step, expected and observed result, and **masked** step-by-step evidence. **Screenshots are never attached**, and the alert says why: a page can show personal data that cannot be reliably masked. A recovery alert links to the failure it closes (same incident, with the original step, expected and observed).

## Tests
- `test/incidents.mjs`: every label, versions and environments kept apart, a race of eight failures and eight passes, parked alerts, retry, a restart in the middle of a send.
- `test/release-monitoring.mjs`: watch a healthy journey, a scheduled run catches a planted break, repeated failure, a rejected delivery and an app restart produce exactly one failure alert, an inconclusive run keeps the incident open, a passing preview cannot close the production incident, restoration produces exactly one recovery alert, pause and resume, release ids from the deployment webhook.
- `test/compare-busy.mjs`: with monitoring active, a manual Compare that meets a scheduled run waits on the worker (the same bounded wait deployment comparisons use) and both finish once: same comparison id and pinned version, no duplicate comparison, no duplicate run records, no incident, no alert. When the wait expires the comparison says "Worker busy — comparison could not finish.", records no outcome and sends no alert.
- `npm run reliability`: see `docs/reliability-gate.md`.

## A manual Compare and a busy worker
The worker runs one job at a time. A manual Compare no longer refuses because a scheduled check is running, and it waits for a busy worker like a deployment comparison does (`DEPLOY_BUSY_WAIT_MS` between tries, `DEPLOY_BUSY_TRIES` tries, about a minute by default). If the wait expires, the comparison keeps its id and pinned version, is shown as "Worker busy — comparison could not finish.", and nothing is judged: no outcome, incident or alert. A half that already ran before the other one timed out is not recorded either. Two clicks on Compare for the same flow are still refused (409) while one comparison is running.

## Not built
Alerts go to one webhook only (no email, Slack app or SMS). The deployment-token creation has no screen yet. Real-release evidence does not exist: no real deployment has been run.
