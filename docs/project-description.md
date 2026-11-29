# Avara (repo: Sugam): project description, from the first commit to now

Written at HEAD `175823f` on branch `dashboard-redesign` (2026-11-29). The repository history starts on 2026-11-20 with a single "full project snapshot" commit, so how the scanner, rules and detectors were first built cannot be traced; what follows is what the code, tests and documents show today. Where something was verified on a real site, or only on fixtures, or not at all, it says so.

**Evidence key.** F = automated test on fixtures. R = run on a real site. H = hosted (public server) verification. C = code only. **Nothing has H**: Avara has never been run on a public server.

## 1. What Avara is

A website review tool for people who are not technical, mainly founders shipping with AI builders. The promise: paste a URL, see what gets in a visitor's way, get a fix you can paste into your builder, and check that it worked. It also lets a paid user save the things visitors do (book a call, sign up) as journeys, re-run them, and compare a staging site with the live one on every release.

## 2. Timeline

| When | What |
|---|---|
| 2026-11-20 | Project snapshot (scanner, rules, report, fixes, accounts), detector integration with the coverage matrix, signed-in workspace dashboard redesign |
| Through 11-28 | Journeys: saved versioned flows, safety policy engine, journey discovery, "Compare preview with published", deployment trigger, reliability gate |
| 11-29 | One project per site, four project views and History, journey fixes (pairing, replay, external calls to action), "Booking link verified", plan scoping (Free runs UX, design and accessibility only) |

44 commits to the plan-scoping commit; 6 are unpushed (`origin` is at `5bc56b1`).

## 3. How it is built

| Layer | What | Evidence |
|---|---|---|
| App | Next.js 16 (App Router), TypeScript run with Node's strip-only mode (no enums), Tailwind, 28 pages, 28 API routes, 70 components | F |
| Data | 41 tables via Drizzle, 18 hand-written migrations; embedded PGlite for development and tests, PostgreSQL via `DATABASE_URL` for production | PGlite F; Postgres C |
| Scanner | Playwright driving Chrome: desktop 1280, phone 390 and a 320 pass; axe-core; keyboard tab trace; reflow and target-size probes; main-action probe; lab performance (Lighthouse); the 16-probe launch pack | F; R on a Framer site |
| Analysis | Avara cross-category analysis (`analysis/avara`), grouping findings into ranked repairs; rule engine over 145 JSON rules; strict scoring policy (`lib/avara/scoring.ts`) | F |
| Browser worker | Separate process (`services/browser-worker`) that runs journeys and discovery; token-protected, one job at a time, no credentials | F; container F |
| Queue and jobs | In-process queue, or BullMQ with Redis; scan recovery after restart; retention purge; deployment dispatch with crash recovery | in-process F; Redis C |
| AI (optional) | Gemini or Claude behind `AVARA_AI=on`, only for paid plans: AI review of judgement rules and fix wording | F with a stub; no real-model run recorded |
| Storage | Screenshots and exports as objects under `STORAGE_DIR` | F |
| Deploy | `deploy/` (app image, compose with Postgres, Caddy and an internal worker, backup and smoke scripts) | config validated; worker service tested; full stack H: none |

## 4. What a customer can do

**Scan.** Anonymous or signed in; one page per scan, desktop and phone, against WCAG 2.2 AA, US ADA Title II (WCAG 2.1 AA), EU EAA (EN 301 549) or Ontario AODA. Progress is live, and a confirmed blocker on the main task (for example a banner covering "Book a call") is revealed early. F; R.

**Understand.** A page score out of 100, a score for each category, issues in plain words, severity, counts, and who each issue affects. Paid plans see every finding with evidence pinned on desktop and phone screenshots; Free sees the counts and one complete finding.

**Fix.** Each repair comes as paste-ready text for Lovable, Bolt, v0 and Cursor, editor steps for Framer and Webflow, and code (before and after, with an example when the exact element is uncertain). The main-button CSS fix is applied to a copy of the page and re-measured at 320 and 390 px before it is offered. Paid plans can have AI reword fixes; a refused or malformed AI answer falls back to Avara's own text. F.

**Verify.** "Rescan" re-checks every earlier finding and says fixed, still there, or could not verify; a check that could not run is never called fixed. F.

**Track a site.** A scan joins the project for that site, so history and "what changed since the last check" stay in one place: New, Still present, Fixed, Could not verify, or Baseline on the first scan. Four views per project: Overview, Page & security, Journeys, History. F.

**Journeys (paid).** Find the journeys on a site (discovery follows same-site links; primary calls to action that lead to another site are found without opening it), save one with its success condition, run it, and see the failing step with expected versus observed. A journey runs on the real site in an isolated browser, one click-path at a time, under a safety policy that refuses form submits, destructive words and addresses, other sites, and password or card fields. Runs that fail are repeated once, and an answer that changes between tries is flagged unreliable. "Booking link verified" and "Booking completion untested" say exactly what an external hand-off check did and did not prove. F; R on two sites.

**Compare preview with published (paid).** Runs one saved journey on the live and staging addresses and gives a verdict (passed on both, preview regression, existing failure on both, failed differently, passing on preview, inconclusive). A deployment webhook (bearer token) starts comparisons on every release with no click; duplicates reuse the same comparison and unfinished work resumes after a crash. F; reliability gate: 44 of 44 expected verdicts.

**Launch check (paid).** Leaked secret keys in the page's code, and, once the owner proves they own the site, public private files, source maps and open Supabase tables. F.

**Ready to launch?** One verdict that combines the latest scan, the Launch check and the journeys. F.

**Teams.** Workspaces, clients, projects, roles (owner, admin, member), read-only client links with branding (Agency), "not an issue" decisions that carry over between scans, CSV and SARIF exports. F.

## 5. Plans (enforced in code)

One entitlement policy, `lib/plans.ts`. An anonymous scan is a Free scan. Billing does not exist: paid plans are on a waitlist, and plans are set by script. Details and every rule's plan: `docs/plan-scope.md`.

| | Anonymous / Free | Creator | Agency |
|---|---|---|---|
| Checks | UX, design, accessibility, mobile checks that measure them (5 of 9 categories) | all 9 | all 9 |
| Performance, product clarity, conversion, trust | outside the plan | yes | yes |
| AI review and fix wording | never | yes | yes |
| Launch check, journeys, comparisons, deploy trigger | refused (403) | yes | yes |
| Report | score, counts, one complete fix, rescan | every finding, evidence, exports | plus client links, team |
| Limits | 1 site | 1 site | 15 sites |

The page score averages the categories a plan checks, so a Free score and a paid score for the same page are not comparable; each category scores the same on every plan (tested). Earlier scans keep their stored scores.

## 6. Categories, rules and scoring

**145 rules in nine categories**, stored as data in `src/rules/*.json` and run by a rule engine that names no rule. 101 detectors back them; 35 published sources are cited (WCAG, web.dev, Nielsen Norman, Material and others). A rule is answered by a **detector** (a measurement the scanner already took), by **AI** (a model given that rule as data; paid only), by **a person** (needs an owner or an assistive-technology session), or is a **summary** of other rules (never scored).

**Scoring policy avara-score-2.0.** Only admitted checks move a score: a measurable pass/fail condition, a published standard or documented Avara guidance, saved evidence, and a failing and a clean fixture (`src/rules/_admissions.json`, enforced by a test). A category scores 100 × passed weight ÷ decided weight, from measured results only, never an AI opinion; it is "Couldn't score" when an admitted check did not run. The page score is the simple average of the scored categories. A confirmed blocker on the main task is shown before any average.

| Category | Weight | Rules | Free plan |
|---|---|---|---|
| Accessibility | 10 | 22 | in |
| UX & Workflow Quality | 15 | 21 | in |
| Mobile Responsiveness | 10 | 16 | in |
| Design & Brand Quality | 10 | 15 | in |
| Differentiation & Design Maturity | 0 | 12 | in |
| Product Clarity | 15 | 17 | outside |
| Conversion Readiness | 15 | 16 | outside |
| Trust & Credibility | 10 | 15 | outside |
| Performance | 15 | 11 | outside |

**Beside the rules**
- **Launch scanner pack:** 16 observation-only probes (zero weight, never scored), each mapped to the rule that owns it (DIFF-001 to 009, button name, lazy LCP image, font role, voice, recovery, call to action, main-action hit at 320 px).
- **Exposure checks (Launch check):** SEC-011 secret keys in code (passive, public code only); SEC-012 public private files, SEC-013 source maps, SEC-014 open Supabase tables (these send extra requests, so they run only once the owner is verified).
- **Rule value audit and detector specification:** `docs/rule-value-audit.md`, `docs/Avara-Detector-Specification.md`, `docs/Avara-Rule-Library-v1.md`.

## 7. Safety, privacy and data handling

- **URL guard and egress proxy:** private and internal addresses are refused before and during a scan; the browser goes through a proxy that enforces it. F.
- **Masking before storage:** secrets, keys, emails and similar values are removed from evidence, URLs and run results before anything is saved or exported; canary tests plant fake secrets and check they never appear. F.
- **Ownership gating:** checks that send extra requests run only after the owner proves control of the site with a meta tag or file. F.
- **Policy engine for journeys:** the owner of a journey cannot widen its permissions from the journey's own JSON. F.
- **Accounts:** scrypt-hashed passwords, signed session cookies, optional Google and GitHub sign-in (not tested), same-origin checks on mutating routes. Anonymous scans are claimed by an HttpOnly cookie and deleted after 30 days; account and scan deletion are tested. F.
- **Privacy:** the privacy page is updated in the same change as any data collection; first-party product events are ids only; no third-party scripts.

## 8. Internal tools and quality

- **Batch runner** (`npm run batch`): runs the product's own scanner over a list of sites and writes one row per finding for a person to label, to measure each check's false-positive rate. A Framer-only run exists; the labels are still pending.
- **Coverage matrix and detector coverage report:** every rule, detector and source resolved and checked for staleness by a test.
- **Reliability gate** (`npm run reliability`): 44 comparisons on fixtures (20 harmless releases, planted breaks, an unavailable preview, a blocked link); 0 false regressions, 0 missed breaks, 3 of 3 reruns consistent; a negative control makes it fail. Not rerun at HEAD.
- **Test runner** (`npm run test:all`): 57 in-process, 28 server and 2 docker tests, with the skipped list always printed (real-site audit, live Gemini case, sign-in providers, account seeding).
- **Latest full suite:** `a10d626`: 84 passed, 0 failed, 0 skipped. The suite on `175823f` (plan scoping) was running when this was written; its counts are reported separately.

## 9. Not built, not verified, and the biggest risks

- **Never hosted.** No public run, domain, TLS, production Postgres, Redis, or app-image build has been verified; the deploy webhook is reachable only from the development machine.
- **No billing.** Paid plans cannot be bought.
- **Automatic first result is not built.** Journeys need Find, Save and Run clicks today.
- **From the latest brief, not started:** per-project builder choice and "Verify repair" that reruns the original expectation plus an adjacent journey; request-to-action diagnosis; staging persistence checks with synthetic data; the Sites → Findings navigation.
- **Accuracy is thinly measured.** Only a handful of real-site runs exist; check false-positive rates are unlabeled; AI has never run against a real model in a recorded test.
- **Missing basics:** email sending and password reset by email; AI spend limits or cost logging; alerts.
- **Judgement call to confirm:** product clarity, conversion and trust are outside Free because they measure messaging rather than UX, design or accessibility (`FREE_CATEGORIES` in `lib/plans.ts`).
- **Unmerged branches:** `psi-field-data` and `template-sameness` (2 commits each) are not part of HEAD.

## 10. Module map

| Area | Where |
|---|---|
| Pages and routes | `app/` (site, `/app/[org]/...`, `/api/...`) |
| Report and dashboard UI | `components/report`, `components/dashboard`, `components/landing` |
| Scanner | `scanner/` (scanner, in-page probes, launch pack, performance, egress proxy) |
| Analysis and fixes | `analysis/`, `lib/avara/`, `lib/fix-*.ts` |
| Rule library and engine | `src/rules/*.json`, `src/engines/rule-engine/` |
| Journeys | `packages/contracts`, `packages/flow-engine`, `packages/policy-engine`, `lib/flows/`, `services/browser-worker` |
| Launch check | `packages/security-exposure`, `lib/security/`, `lib/launch/` |
| Plans and entitlements | `lib/plans.ts`, `lib/entitlements.ts` |
| Jobs and recovery | `lib/jobs.ts`, `lib/queue.ts`, `lib/startup.ts` |
| Project views | `lib/project-results.ts`, `lib/sites.ts`, `lib/overview.ts` |
| Deployment | `deploy/`, `docs/deploy.md` |
| Tests | `test/` (81 files), `scripts/test-all.mjs` |

## Appendix: all 145 rules by category

"Answered by" says how the rule is decided; "Scored" means it can move a category score. Generated from the live rule library.

### Product Clarity (17 rules, 6 can move the score; paid plans only)

| Rule | What it checks | Answered by | Scored |
|---|---|---|---|
| PC-001 | Clear Value Proposition | detector | yes |
| PC-002 | Audience Clarity | detector |  |
| PC-003 | Benefit-Focused Messaging | detector |  |
| PC-004 | Differentiation Clarity | detector |  |
| PC-005 | Headline Effectiveness | detector | yes |
| PC-006 | Supporting Subheadline Quality | detector | yes |
| PC-007 | Problem Statement Visibility | detector |  |
| PC-008 | Outcome-Oriented Messaging | detector |  |
| PC-009 | Jargon Detection | detector |  |
| PC-010 | Above-The-Fold Clarity | detector | yes |
| PC-011 | Primary Offer Visibility | detector | yes |
| PC-012 | Call-to-Action Context | detector |  |
| PC-013 | Message Consistency | detector | yes |
| PC-014 | Feature Prioritization | AI |  |
| PC-015 | First 5-Second Comprehension | person |  |
| PC-016 | Offer Identifiable From The Hero | AI |  |
| PC-017 | Plain, Specific Language | AI |  |

### UX & Workflow Quality (21 rules, 3 can move the score; in the Free plan)

| Rule | What it checks | Answered by | Scored |
|---|---|---|---|
| UX-001 | Navigation Discoverability | AI |  |
| UX-002 | Primary Task Visibility | detector | yes |
| UX-003 | Workflow Simplicity | AI |  |
| UX-004 | Cognitive Load | AI |  |
| UX-005 | Clear Next Step | AI |  |
| UX-006 | Progressive Disclosure | AI |  |
| UX-007 | Choice Overload | AI |  |
| UX-008 | Recognition Over Recall | AI |  |
| UX-009 | Information Architecture | AI |  |
| UX-010 | Scannability | AI |  |
| UX-011 | Interaction Feedback | detector | yes |
| UX-012 | Form Simplicity | AI |  |
| UX-013 | Onboarding Friction | AI |  |
| UX-014 | User Journey Continuity | detector | yes |
| UX-015 | Empty State Guidance | AI |  |
| UX-016 | Error Prevention | AI |  |
| UX-017 | Error Recovery | detector |  |
| UX-018 | Feature Discoverability | AI |  |
| UX-019 | Task Completion Confidence | person |  |
| UX-020 | Time To First Value | person |  |
| UX-021 | Interaction Feedback Makes Sense | AI |  |

### Mobile Responsiveness (16 rules, 9 can move the score; in the Free plan)

| Rule | What it checks | Answered by | Scored |
|---|---|---|---|
| MOB-001 | Responsive Layout Integrity | detector |  |
| MOB-002 | Horizontal Scroll Detection | detector | yes |
| MOB-003 | Touch Target Size | detector | yes |
| MOB-004 | Button Accessibility | summary |  |
| MOB-005 | Mobile Typography Readability | AI |  |
| MOB-006 | Content Scaling | detector | yes |
| MOB-007 | Image Responsiveness | detector | yes |
| MOB-008 | Navigation Accessibility | detector | yes |
| MOB-009 | Mobile Form Usability | detector | yes |
| MOB-010 | Mobile CTA Visibility | detector | yes |
| MOB-011 | Viewport Adaptation | detector | yes |
| MOB-012 | Spacing Consistency | AI |  |
| MOB-013 | Sticky UI Interference | detector | yes |
| MOB-014 | Mobile Task Completion | summary |  |
| MOB-015 | Mobile Performance Usability | summary |  |
| MOB-016 | Phone First Screen Keeps Message And Action | AI |  |

### Accessibility (22 rules, 12 can move the score; in the Free plan)

| Rule | What it checks | Answered by | Scored |
|---|---|---|---|
| A11Y-001 | Color Contrast | detector | yes |
| A11Y-002 | Alt Text Presence | detector | yes |
| A11Y-003 | Accessible Form Labels | detector | yes |
| A11Y-004 | Keyboard Navigation | detector | yes |
| A11Y-005 | Visible Focus States | detector | yes |
| A11Y-006 | Semantic Structure | detector | yes |
| A11Y-007 | Heading Hierarchy | detector |  |
| A11Y-008 | Landmark Regions | detector |  |
| A11Y-009 | Accessible Links | detector | yes |
| A11Y-010 | Form Error Identification | detector |  |
| A11Y-011 | Zoom Support | detector | yes |
| A11Y-012 | Accessible Tables | detector | yes |
| A11Y-013 | Reading Order | detector |  |
| A11Y-014 | Accessible Media | detector |  |
| A11Y-015 | ARIA Usage | detector | yes |
| A11Y-016 | Motion Sensitivity | detector |  |
| A11Y-017 | Error Prevention | detector |  |
| A11Y-018 | Screen Reader Compatibility | person |  |
| A11Y-019 | Accessible Navigation | detector | yes |
| A11Y-020 | Color Independence | detector | yes |
| A11Y-021 | Text Alternatives Serve The Same Purpose | AI |  |
| A11Y-022 | Headings And Labels Describe Their Purpose | AI |  |

### Trust & Credibility (15 rules, 2 can move the score; paid plans only)

| Rule | What it checks | Answered by | Scored |
|---|---|---|---|
| TRUST-001 | Contact Information Visibility | AI |  |
| TRUST-002 | Privacy Policy Presence | AI | yes |
| TRUST-003 | Terms of Service Presence | AI | yes |
| TRUST-004 | Social Proof Availability | summary |  |
| TRUST-005 | Testimonial Quality | detector |  |
| TRUST-006 | Customer Logos | AI |  |
| TRUST-007 | Founder Visibility | AI |  |
| TRUST-008 | Team Transparency | AI |  |
| TRUST-009 | Security Messaging | AI |  |
| TRUST-010 | Trust Signal Placement | AI |  |
| TRUST-011 | Authenticity Indicators | AI |  |
| TRUST-012 | Review Visibility | AI |  |
| TRUST-013 | Proof Over Claims | AI |  |
| TRUST-014 | Support Accessibility | detector |  |
| TRUST-015 | Risk Reduction Messaging | AI |  |

### Design & Brand Quality (15 rules, 1 can move the score; in the Free plan)

| Rule | What it checks | Answered by | Scored |
|---|---|---|---|
| DESIGN-001 | Typography Hierarchy | AI | yes |
| DESIGN-002 | Typography Consistency | AI |  |
| DESIGN-003 | Font Pairing Quality | AI |  |
| DESIGN-004 | Visual Hierarchy | detector |  |
| DESIGN-005 | CTA Emphasis | detector |  |
| DESIGN-006 | Color Consistency | AI |  |
| DESIGN-007 | Color Simplicity | AI |  |
| DESIGN-008 | Component Consistency | detector |  |
| DESIGN-009 | Layout Consistency | AI |  |
| DESIGN-010 | Spacing Rhythm | detector |  |
| DESIGN-011 | Icon Consistency | AI |  |
| DESIGN-012 | Brand Consistency | AI |  |
| DESIGN-013 | Design Maturity | summary |  |
| DESIGN-014 | Visual Distinctiveness | person |  |
| DESIGN-015 | Visual Balance | AI |  |

### Conversion Readiness (16 rules, 1 can move the score; paid plans only)

| Rule | What it checks | Answered by | Scored |
|---|---|---|---|
| CONV-001 | Primary CTA Clarity | detector |  |
| CONV-002 | CTA Visibility | detector | yes |
| CONV-003 | CTA Consistency | detector |  |
| CONV-004 | CTA Hierarchy | detector |  |
| CONV-005 | Form Friction | AI |  |
| CONV-006 | Field Count Optimization | AI |  |
| CONV-007 | Pricing Clarity | AI |  |
| CONV-008 | Offer Clarity | AI |  |
| CONV-009 | Objection Handling | AI |  |
| CONV-010 | Value Reinforcement | AI |  |
| CONV-011 | Trust Before Conversion | summary |  |
| CONV-012 | Conversion Path Continuity | detector |  |
| CONV-013 | User Motivation Alignment | person |  |
| CONV-014 | Trial Visibility | AI |  |
| CONV-015 | Conversion Confidence | person |  |
| CONV-016 | Primary Action Clear, Labelled And Honest | AI |  |

### Performance (11 rules, 7 can move the score; paid plans only)

| Rule | What it checks | Answered by | Scored |
|---|---|---|---|
| PERF-001 | Largest Contentful Paint | detector | yes |
| PERF-002 | Cumulative Layout Shift | detector |  |
| PERF-003 | Interaction To Next Paint | detector | yes |
| PERF-004 | Image Optimization | detector | yes |
| PERF-005 | Font Optimization | detector | yes |
| PERF-006 | JavaScript Efficiency | detector | yes |
| PERF-007 | CSS Efficiency | detector |  |
| PERF-008 | Render Blocking Assets | detector | yes |
| PERF-009 | Third-Party Script Impact | detector | yes |
| PERF-010 | Mobile Performance | summary |  |
| PERF-011 | The First Thing Visitors Wait For Is Main Content | AI |  |

### Differentiation & Design Maturity (12 rules, 1 can move the score; in the Free plan)

| Rule | What it checks | Answered by | Scored |
|---|---|---|---|
| DIFF-001 | Template Similarity Detection | detector | yes |
| DIFF-002 | Visual Distinctiveness | detector |  |
| DIFF-003 | Brand Memorability | detector |  |
| DIFF-004 | Dashboard Sameness | detector |  |
| DIFF-005 | Layout Originality | detector |  |
| DIFF-006 | Visual System Originality | detector |  |
| DIFF-007 | Information Hierarchy Differentiation | detector |  |
| DIFF-008 | Trust Through Design | detector |  |
| DIFF-009 | Feature Grid Saturation | detector |  |
| DIFF-010 | Visual Commodity Risk | summary |  |
| DIFF-011 | Owner-Specified Brand Cues Present | AI |  |
| DIFF-012 | A Specific Differentiator Is Stated | AI |  |
