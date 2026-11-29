# Reliability gate: preview vs. published comparisons

Question it answers: can the comparison runner (`startComparison`, the same code the deployment trigger uses) be trusted before it raises customer alerts? Two ways it can fail us: a false alarm on a healthy release, or a miss on a real break. A third failure hides inside the first two: a runner that answers "inconclusive" for everything has no false alarms and no use. So inconclusive results are counted separately and a healthy release that comes back inconclusive fails the gate.

Run it: `npm run reliability` (about 3 minutes). It is **not** part of `npm run test:all`; its scorer tests (`test/reliability-score.mjs`) are.

## What it touches

Fixture sites on `127.0.0.1:4461` and `:4462`, its own browser worker on `:18200`, and a disposable copy of `.data/test-snapshot` in the system temp folder (deleted at the end). It refuses ports 3100, 18080, 3390 and 3398, never opens `.data/pglite`, and builds every address from `127.0.0.1`. No real site is contacted. Override the ports with `RELIABILITY_PUBLISHED_PORT`, `RELIABILITY_PREVIEW_PORT`, `RELIABILITY_WORKER_PORT`.

## Cases

One saved flow ("Visitor books a call": click the booking link, click "Choose a time", expect `#booking-calendar`), run through `startComparison` for every case. The published fixture is healthy unless a case says otherwise.

| Kind | Cases | Runs | Must say |
|---|---|---|---|
| healthy | 20 releases with harmless changes on the preview: promo banner, footer copy, nav links reordered, padding/class changes, extra paragraphs, a 2-second-slow calendar, and 14 combinations of those | 1 each | `passed_both` |
| planted | calendar missing (page still answers 200); "Choose a time" leads to a missing page; booking link renamed and moved to `/schedule`; calendar address answers 200 with the home page (SPA fallback) | 3 each | `preview_regression` |
| inconclusive | preview not running (connection refused); preview answers HTTP 503; next link worded "Buy now" so the safety rules stop the run | 3 each | `inconclusive` |
| existing | calendar missing on both sides | 3 each | `existing_failure_both` |

Planted, inconclusive and existing cases run in three rounds (every case once, then again) so a timing-dependent answer shows up as an inconsistent rerun. A checkpoint is printed after healthy release 10.

## Pass rule

All of these, or it fails:

- 0 false regressions (a healthy release called `preview_regression`)
- 0 healthy releases that are inconclusive or have any other wrong verdict
- every planted break detected on all 3 reruns (0 missed, 0 reported another way)
- every unavailable or blocked run inconclusive, counted apart from passes and regressions
- every existing failure reported as such
- 0 cases with different verdicts across reruns, 0 comparisons that did not finish, 0 missing reruns

## Output

`.data/reliability/<run id>/` (ignored by git): `results.csv` (every run, expected vs actual), `mismatches.csv` (only the mismatches, with the reason), `report.md` (verdict, expected/actual matrix, counts, inconclusive counts, per-break detection, mismatches), `progress.log`. Exit code 0 pass, 1 fail.

## What a pass does not show

- Fixture sites only. Real sites add slow networks, bot protection, cookie banners, pages that change on their own, and flows with more steps. Real-site runs stay pending until they are authorized per site.
- One flow shape (two clicks and a visibility check). Other assertion types, form fills and longer flows are not exercised.
- Harmless changes are cosmetic and one slow response (2 s). Animated content, A/B tests, rate limits and intermittent errors are not simulated.
- 20 healthy releases bound the false-alarm rate loosely: zero in 20 is consistent with a true rate up to about 14% (95% bound). It is a gate against obvious unreliability, not a measurement of the rate.
- Customer alerts stay off until the gate passes on the build being shipped, and until real-site behaviour has been looked at.

## Alerts (M2)

The gate now also runs the **incident engine** with a local alert receiver (the one channel), on the same comparisons. Pass also requires:
- **no alert during the 20 healthy releases** (a false alert); the checkpoints at healthy release 10 and 20 print the counts;
- **exactly one failure alert per incident and one recovery alert per recovered incident**, none received twice;
- after the planted phase, **one more healthy release recovers every open incident**, so no incident is left open;
- the **inconclusive runs are listed one by one** in `report.md`, with the reason the comparison recorded, and a healthy release that is inconclusive fails the gate;
- every planted break is detected on all three reruns (as before).

`report.md` keeps fixture evidence, real-release evidence ("none: no real deployment has been run") and alert delivery in separate sections; the full-suite counts are reported on the commit the gate ran on.
