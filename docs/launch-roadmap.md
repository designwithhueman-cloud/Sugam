# Launch roadmap: Saturday 12 December 2026

Written Tuesday 1 December. Every step ends with your yes before the next starts (see `CLAUDE.md`). Nothing is pushed until you say.

## The launch bar
Avara launches on 12 December only if all of these are true on the final commit:

1. **Every category works end to end.** Each of the nine categories scans, scores or says plainly why it does not, and lists what it did not check. Categories whose score would rest on one or two rules are shown as observations, not scores (decision 1 below).
2. **Security is deterministic and the same on every plan** for the passive checks. Ownership-gated checks (SEC-012 to 014) are paid only. Verdicts use only: Exposure found / No exposure found in checks run / Could not check.
3. **Scanning only reads.** No browser Avara drives sends anything but GET, HEAD and OPTIONS, or uses WebRTC. Replays and journey finding included.
4. **Journeys work**, and a journey that cannot be verified says "Could not verify" and why.
5. **Regression is clean.** The full suite is green on the final commit, twice, and rescan states are correct.
6. **It is deployed and rehearsed** on the real server before launch day.

## Where things stand (1 December)
| Area | State |
|---|---|
| Report redesign step 1 | pushed (`0359261`) |
| Replay guard, WebRTC off, ownership by workspace and origin | written, full suite running |
| Journey worker on preview | stopped until the guard is merged |
| Passive security SEC-001 to 010 | computed on every scan, shown nowhere |
| Build 1 checks SEC-015 to 042 | written, tested in pieces, not connected to scans |
| Rescan report layout | approved, not started |
| Category depth | 30 of 145 rules are fully automatic, 58 partial, 42 AI-assisted, 15 need a person; 42 rules count toward scores |

## Schedule
| Day | Work | Gate |
|---|---|---|
| Tue 1 to Wed 2 | **Finish Step 1:** full suite green, merge locally, rebuild `:3100`, restart the guarded journey worker, probe page | your yes |
| Wed 2 to Thu 3 | **Gating change:** SEC-001 to 011 identical on all plans, display for SEC-001 to 010, before-and-after of what Free sees | your review |
| Thu 3 to Fri 4 | **Build 1 review, batches 1 and 2:** masking, then screenshots | your review of each |
| Fri 4 to Mon 7 | **Build 1 batch 3 and wiring:** the checks, new GET destinations (sign-in pages, payment pages, robots.txt, sitemap.xml), fix text on every finding, report section | your review |
| Mon 7 to Tue 8 | **Rescan report layout** (parallel, in the redesign session); category completion per decision 1 | your review |
| Wed 9 | **Freeze.** Full suite on the final commit; real-site audit; journey results on real sites | green or stop |
| Thu 10 | **Rehearsal** on the real server: deploy, `deploy/smoke.sh`, privacy page, backup and restore, rate limits, AI key billing | green or stop |
| Fri 11 | Fixes only; second full suite; release notes | green or stop |
| **Sat 12** | **Launch**, morning, with the rollback ready | |

## Decisions needed from you
1. **Thin categories.** Design, Conversion and Differentiation each score from one rule; Trust from two; UX from three. Recommended: show Design, Conversion and Differentiation as observations at launch, and admit more rules afterwards. The alternative is admitting about three rules each (needs a verified source and a failing and a clean test page per rule, about two or three days).
2. **Journeys under the read-only guard.** Sites that load content by POST will say "Could not verify". Decide what share of real sites is acceptable. I will measure it on Wednesday 9.
3. **Build 2** (storage buckets, open endpoints, extra probes) is **after launch**. SEC-012 to 014 stay as they are, behind ownership proof.
4. **Hosting.** One server with Docker (`docs/deploy.md`), not Vercel. Needs: a server, the domain, a paid AI key, a contact email for the privacy page.

## Risks
- **Your review time** is the critical path: five review gates in nine days. A day's delay moves everything after it.
- **More "Could not verify"** on real sites once replays only read.
- **A first deployment** always finds something. That is why Thursday is a rehearsal.
- **AI cost** on the paid review has not been measured at launch volume.

## Not in the launch
Build 2 extras, AI-rated security (never planned), Vercel hosting, more admitted rules in the thin categories (unless decision 1 goes the other way).
