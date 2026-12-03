# Avara: project summary for review

Written Thursday 3 December 2026, nine days before launch (Saturday 12 December). State is `dashboard-redesign` at commit `3444d53`, local only: **nothing has been pushed.**
Standing rules are in `CLAUDE.md`; the schedule and the launch bar are in `docs/launch-roadmap.md`. This file says what exists, what each plan sees, what is tested, what is not done, and how to check it by hand.

---

## 1. What Avara is
A website-review tool for non-technical founders. Paste a link: Avara opens the page on desktop and phone, checks nine categories, gives a score and the first fix to make, and starts security and journey checks by itself. It only reads. Fixes are text for the person's AI builder; Avara never edits a site.

## 2. How it is built (short)
- **App:** Next.js 16, PGlite database (single process), local object store. `:3100` is the review build.
- **Scanner:** a real Chrome (Playwright) on desktop, phone and 320 px, plus Lighthouse. Every browser Avara drives goes through one **network guard** (`scanner/network-guard.ts`): only GET, HEAD and OPTIONS leave; WebRTC is off; a browser that closes right after load cannot let a last request out.
- **Browser worker** (`services/browser-worker`): replays and discovers journeys in an isolated process (Docker image `avara-browser-worker`; locally on `:18080`).
- **Rules:** 145 rules in `src/rules/*.json`; detectors are pure functions over what the scan captured.
- **Security:** `packages/security-exposure` (the Launch check), `packages/passive-checks` (the Build 1 library), `lib/security/*` (ownership, masking, the automatic check).

## 3. What each person sees
| | Anonymous | Free account | Creator ($19) | Agency ($149) |
|---|---|---|---|---|
| Scan, score, nine categories | yes | yes | yes | yes |
| Findings and fixes | counts and the top finding; one fix with an account | same | all | all |
| AI-assisted review | no | no | yes | yes |
| Journeys (found and replayed by themselves) | no | no | up to 5 per scan | up to 8 per scan |
| Security: SEC-001 to SEC-011, SEC-015, SEC-016, SEC-020 | **same results on every plan**; a leaked key shows its type and count only | same | place and masked preview once the site is proved | same |
| Ownership checks SEC-012 to SEC-014 | "Not checked", with the reason | same | run by themselves on a proved site | same |
| Client links, team roles | no | no | no | yes |

Paid plans are on a waitlist until billing is connected (placeholders).

## 4. The nine categories (snapshot 1 December; `docs/rules-by-category.md`)
| Category | Rules | Decided by code | Count toward the score |
|---|---|---|---|
| Product Clarity | 17 | 13 | 6 |
| UX & Workflow | 21 | 4 | 3 |
| Mobile | 16 | 10 | 9 |
| Accessibility | 22 | 19 | 12 |
| Trust & Credibility | 15 | 2 | 2 |
| Design & Brand | 15 | 4 | 1 |
| Conversion | 16 | 5 | 1 |
| Performance | 11 | 9 | 7 |
| Differentiation | 12 | 9 | 1 |
| **Total** | **145** | **75** | **42** |

- The score uses only admitted, code-measured rules (policy `avara-score-2.0`). AI never scores. A category is scored only when every admitted check ran or does not apply.
- 55 rules need a model (Claude or Gemini); Free and anonymous scans make no model call.
- **Thin categories:** Design, Conversion and Differentiation each score from one rule; Trust from two; UX from three. The decision on how to show them is open (section 10).
- **Not merged:** UX-022 (same link label to different places) is committed on branch `code-checks` (`6ef09ae`, 146 rules) and calibrated on 14 real sites (4 correct hits, 0 clearly wrong). It is not on `dashboard-redesign` and not admitted to scoring.

## 5. Security: what runs, when, for whom
Everything below starts by itself when a link is pasted (from the landing form, a project scan or a rescan). One row per scan; it never delays the scan or the report.

| ID | What | Runs for | How |
|---|---|---|---|
| SEC-001 to SEC-010 | HTTPS, hardening headers, mixed content, framing, referrer, script integrity, new-tab links, form posts | every scan | read from the scan's own page signals; no extra requests |
| SEC-011 | secret keys in the page's code | every scan | page and its scripts, GET only |
| SEC-015 | secret keys in pages, scripts and **advertised source maps** (only keys SEC-011 did not already report) | every scan | a second guarded browser on the home page only |
| SEC-016 | paid-API keys sent by the browser | every scan | same read; an "inferred" direct-API call never makes "Exposure found" |
| SEC-020 | HTTP-to-HTTPS redirect and certificate | every scan | one plain http request, one TLS handshake |
| SEC-012 to SEC-014 | private files, source maps and code, open Supabase tables | **paid plan + site proved + proof re-checked live** | GET only; the proof is matched to the scanned URL's exact origin |

- **One key is one finding** across SEC-011, SEC-015 and SEC-016 (matched in memory by raw value; never stored).
- **Verdicts:** only "Exposure found", "No exposure found in checks run", "Could not check". Never "secure", "safe", "compliant" or "protected". Every report lists what was not checked and ends with the "not a security audit" line. Failures are "Could not check", never a clean result.
- **Masking:** detect on raw evidence, mask before storage, API, logs, exports and screenshots; masking fails closed (a scan can end `redaction_failed`). Secret masking was widened by the Build 1 merge (restricted test keys, fine-grained GitHub tokens, temporary AWS ids, database connection strings, frames and open shadow roots in screenshots).
- **Ownership:** meta tag on the root document, `/.well-known/avara-verification.txt`, or a DNS TXT record; bound to the workspace and the exact origin; re-checked live (8 s) before every gated run. Old verifications were revoked.
- **Kill switches (need a restart; procedure in `docs/passive-checks.md`):** `AUTO_SECURITY_ACTIVE=off`, `AUTO_SECURITY_OBSERVE=off`.
- **Cost, measured once on a real public site (www.bazzly.ai):** the library read took about 6 s in the background and saw 80 requests (70 GET or HEAD, 9 POSTs the guard refused and never sent; 48 to the site, 32 to third parties). A real **proved** site has not been measured.
- **Not built (Build 2 and the long tail, after launch):** public buckets, unauthenticated endpoints, write access, row-count buckets, SEC-017 to SEC-019, SEC-021 to SEC-042.

## 6. Journeys
- **Found by themselves:** discovery reads the site's own links (under the guard), ranks the visitor tasks, replays the best ones read-only in the worker.
- **A replay that tried to send data** is not "broken": the step says "Request refused" and the journey is "Could not verify". Page-load beacons and known analytics do not count. Allowed telemetry: a short list in `packages/flow-engine/ignored-senders.ts`, now including YouTube's `/youtubei/v1/log_event` and Google's `/ccm/collect` and `/rmkt/collect` on `www.google.com`.
- **Known limit:** Google's `jnn-pa.googleapis.com … Waa/GenerateIT` call (YouTube player) is not allowed (your ruling), so on a site with a YouTube embed most journeys still say "Could not verify". On www.bazzly.ai: 0 or 1 of 7 worked, and the result varies from run to run.
- **Fix and regression:** a broken journey shows why and a fix for the person's tool; "Verify repair" re-runs it; "Watch this journey" saves it with a schedule, run history and approved versions. These parts pass on fixtures but were **not seen working on a real site** (no real journey was "broken").

## 7. Read-only guarantees (all tested)
- Only GET, HEAD, OPTIONS from every browser: scan, Lighthouse, replay, discovery, both rescan launches and the security library browser. WebRTC off in all six.
- Shutdown leak (a beacon fired at load escaping while a browser closes) found by a probe page and fixed: `test/network-guard.mjs` runs 18 close-race cases; `test/probe-worker.mjs` is the standing probe of the real worker (fails on the old guard).
- A click that tries to send data is "Request refused", never a sent request.

## 8. Data
- Migrations since 1 December: 0023 (cascade indexes), 0024 (ownership by workspace and origin; revoked old verifications), 0025 (`scan_security`), 0026 (`scan_security.active`).
- Backups kept in `.data/backups/`: `pglite-before-0023-0024`, `pglite-before-0025`, `pglite-before-0026`. `pglite-before-0023-0024` may be deleted once you are happy that 0023 and 0024 ran cleanly (a full scan has since completed on `:3100`).
- PGlite is single-process: never open the live `:3100` database from a script while the server runs.

## 9. Tests
- `npm run test:all`: 108 runs (in-process 77, server 29, docker 2). Two full runs on the final code (`3444d53`):
  - Run 1: 107 passed, 1 failed: `release-monitoring` (`worker_busy`, under load). It then passed 2 of 2 alone.
  - Run 2: 107 passed, 1 failed: `landing` hit a timeout of about 15 hours because the Mac slept mid-test (the run took 16 hours of wall time). Rerun alone after the sleep as the rules require: passed (123 checks).
  - Honest reading: every one of the 108 runs has passed on this code, but **neither full run was a clean, uninterrupted 108 of 108**. For the launch bar ("green twice on the final commit") a clean run on the final commit is still to be done, with the Mac awake (`caffeinate`) and nothing else running.
- New this week: `auto-security` (54 checks: anonymous, Free, paid unproved, paid proved, removed proof, another origin, a site that is down, one key per place), `probe-worker`, the Build 1 library tests (pattern list, masking, observation, checks A to G).
- Skipped by design: real-site audit, live Gemini, `auth`.
- Secret-scan gate on every commit. One incident: the merge of `build1-dev` was committed with 7 flagged made-up test constants; fixed forward in `7d09acd`; history not rewritten.

## 10. Decisions made and still open
**Made:** security is deterministic and not AI-rated; passive checks identical on every plan; ownership by workspace and origin; Build 2 extras after launch; Waa call stays off; the long tail (SEC-017 to SEC-042 except 015, 016, 020) after launch; YouTube and Google ad-measurement beacons allowed for replays.
**Open (yours):**
1. Hosting: one Docker server, the domain, a paid AI key, a contact email for the privacy page. **Nothing is deployed.**
2. Journeys on sites with YouTube embeds: allow the Waa call, or accept "Could not verify".
3. Thin categories: show Design, Conversion and Differentiation as observations (recommended), or score from one rule each.
4. Security rescan comparison (Fixed, Still open, Newly broken): about a day; recommended before launch.
5. `www` versus apex project matching (found on bazzly.ai): not approved.
6. Whether a Free account may prove ownership to see where its own leaked key is (today only paid can).

## 11. Known gaps and risks
- Real-site journey results are weak under the read-only guard; measured only on one site.
- The release-monitoring test failed once under load; the extra background browser per scan may make an existing race more likely.
- No hosting, no rehearsal, no AI-cost measurement at launch volume.
- Free pricing copy does not yet mention the passive check; the old Launch check keeps its own verdict wording; the security panel is not shown on shared client links; the report page for a signed-in member still has the marketing header (post-launch, with readable finding text).
- On a plain-HTTP test page SEC-007 shows an exposure while SEC-001 and SEC-002 say "could not check" (local only).

## 12. Where the work lives
| Branch | State |
|---|---|
| `dashboard-redesign` (local, `3444d53`) | everything above; `origin/dashboard-redesign` is at `0359261` (not pushed since) |
| `audit-fixes`, `build1-dev`, `dashboard-simplify` | merged into `dashboard-redesign` |
| `code-checks` | UX-022, not merged |
| `rules-draft` | nine rule drafts, not admitted |
| older worktrees (`audit-next`, `docs-specs`, `landing-snags`, `ownership-fix`, `psi-field-data`) | not part of this review |

## 13. Launch checklist (the bar in `docs/launch-roadmap.md`)
- [ ] 1. Every category works end to end, thin categories shown honestly (decision 3 open)
- [x] 2. Security deterministic and the same on every plan for the passive checks; ownership checks paid and gated; three verdicts only
- [x] 3. Scanning only reads (guard, WebRTC, probe, close-race tested)
- [ ] 4. Journeys work, and an unverifiable one says so and why (works on fixtures; weak on a real site with a YouTube embed)
- [ ] 5. Regression clean: full suite green **twice** on the final commit; rescan states correct (security rescan comparison not built)
- [ ] 6. Deployed and rehearsed on the real server (not started)

## 14. How to check it by hand (`:3100`)
Start: `:3100` and the worker on `:18080` must be up (`curl http://127.0.0.1:18080/health`). Test accounts are in `.data/test-account.txt` (Agency), `.data/test-site.txt` (Creator), `.data/test-free.txt` (Free); passwords are read from those files, not written here.
1. **Anonymous scan:** open http://127.0.0.1:3100, paste a public site, wait for the report. Expect the page score, three tabs, and a **Security** panel under the report listing SEC-001 to SEC-011, SEC-015, SEC-016, SEC-020, a verdict, and "Not checked, and why" (it must include "Database and storage exposure (requires ownership verification)"). No button was pressed to start it.
2. **Same page as Free:** sign in as the Free account, scan the same site. The security rows and states must match the anonymous scan.
3. **Leaked key:** scan a page you control that contains a made-up key. Anonymous and Free must show only "1 × <key type>", never a preview or a file name.
4. **Proof:** as the Agency account add the site as a project, put the verification line on it (Launch check page shows the tag, file and DNS options), confirm, rescan. Expect SEC-012 to SEC-014 to run by themselves, the place and masked preview to appear, and "These checks use only anonymous read access".
5. **Remove the line, rescan:** the gated rows go back to "Not checked: we could not confirm your verification line just now".
6. **Journeys:** Agency or Creator project scan; open the Journeys tab. Expect a list with "Works", "Broken" or "Could not verify" and a reason on each; try "Watch this journey" and "Run".
7. **Words:** nowhere should the report say "secure", "safe", "compliant" or "protected" as a verdict.
