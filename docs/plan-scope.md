# What each plan runs

One entitlement policy decides everything: `lib/plans.ts` (`PLAN_FEATURES`, `scanScope`). The scan job, reports and exports, every direct API and every dashboard action ask it; none keeps its own list. An anonymous scan is a Free scan.

| Capability | Anonymous | Free | Creator | Agency |
|---|---|---|---|---|
| One page reviewed across every built-in category (lab performance included) | runs | runs | runs | runs |
| AI review and AI fix wording | never | never | yes, when AI is on | yes |
| Launch check (leaked keys, public files, open tables) | no | refused (403) | yes | yes |
| Journeys: automatic discovery and replay on every scan, saving, Watch, comparisons, deployment trigger | none started | none started (403 on the routes) | yes | yes |
| Report | score, category results, counts, the top finding with its evidence; the fix is withheld on the server | same, plus one builder-specific fix once the scan belongs to an account | every finding, evidence, exports | plus client links, team |
| Rescan | yes | yes | yes | yes |
| Paid plans | waitlist while billing is unavailable | | | |

"One finding" limits what a Free report **reveals**, never what is **measured**. Free reviews the page in full; AI and journey jobs are what it never runs.

## What Free never runs, and where that is enforced

| Execution path | Skipped for Free and anonymous by | Before it runs? |
|---|---|---|
| AI review and fix wording, `lib/jobs.ts` | `scope.ai` is false: no model client is created, so a Free scan makes zero AI calls | yes |
| Launch check, `lib/security/service.ts` (SEC-011 to SEC-014) | `exposure_checks`; the service and all three routes refuse with 403 `plan_required` | yes |
| Journeys: automatic discovery and replay (`lib/flows/auto.ts`), saving, Watch, comparisons, deployment trigger | `saved_flows`; the automatic job is never scheduled for a Free or anonymous scan (no worker call), and every route refuses with 403 `plan_required` | yes |
| Fix content on an unclaimed scan | `redactReport` withholds every fix while the scan has no owner; claiming it (signing up) opens exactly one | on the server, at read time |

Everything else (all nine categories and lab performance) runs on every plan. Scans made under the earlier Free scope keep their saved `outside_plan` records.

## The score

The page score is the simple average of the scored categories (`lib/avara/scoring.ts`, policy avara-score-2.0). A category scores only from its own measured checks, so **a page scores the same on every plan**. A rule that needs AI is not run on Free; it is shown as not measured and never counted. Earlier scans keep the scores and "outside your plan" records they were saved with: scores are read from each scan's own saved rule records.

## Every rule, generated

<!-- plan-scope:start -->
145 enabled rules, generated from `src/rules/*.json` and `lib/plans.ts`. Do not edit by hand: run `npm run plan-scope`.

| Category | Free plan | Rules | Rules that run on Free |
|---|---|---|---|
| Accessibility | in the Free plan | 22 | 19 |
| Conversion Readiness | in the Free plan | 16 | 5 |
| Design & Brand Quality | in the Free plan | 15 | 4 |
| Differentiation & Design Maturity | in the Free plan | 12 | 9 |
| Mobile Responsiveness | in the Free plan | 16 | 10 |
| Performance | in the Free plan | 11 | 9 |
| Product Clarity | in the Free plan | 17 | 13 |
| Trust & Credibility | in the Free plan | 15 | 2 |
| UX & Workflow Quality | in the Free plan | 21 | 4 |

| Rule | Category | Answered by | Can score | Free | Creator / Agency |
|---|---|---|---|---|---|
| A11Y-001 | Accessibility | detector | yes | runs | yes |
| A11Y-002 | Accessibility | detector | yes | runs | yes |
| A11Y-003 | Accessibility | detector | yes | runs | yes |
| A11Y-004 | Accessibility | detector | yes | runs | yes |
| A11Y-005 | Accessibility | detector | yes | runs | yes |
| A11Y-006 | Accessibility | detector | yes | runs | yes |
| A11Y-007 | Accessibility | detector | no | runs | yes |
| A11Y-008 | Accessibility | detector | no | runs | yes |
| A11Y-009 | Accessibility | detector | yes | runs | yes |
| A11Y-010 | Accessibility | detector | no | runs | yes |
| A11Y-011 | Accessibility | detector | yes | runs | yes |
| A11Y-012 | Accessibility | detector | yes | runs | yes |
| A11Y-013 | Accessibility | detector | no | runs | yes |
| A11Y-014 | Accessibility | detector | no | runs | yes |
| A11Y-015 | Accessibility | detector | yes | runs | yes |
| A11Y-016 | Accessibility | detector | no | runs | yes |
| A11Y-017 | Accessibility | detector | no | runs | yes |
| A11Y-018 | Accessibility | a person | no | no (needs a person) | a person |
| A11Y-019 | Accessibility | detector | yes | runs | yes |
| A11Y-020 | Accessibility | detector | yes | runs | yes |
| A11Y-021 | Accessibility | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| A11Y-022 | Accessibility | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| CONV-001 | Conversion Readiness | detector | no | runs | yes |
| CONV-002 | Conversion Readiness | detector | yes | runs | yes |
| CONV-003 | Conversion Readiness | detector | no | runs | yes |
| CONV-004 | Conversion Readiness | detector | no | runs | yes |
| CONV-005 | Conversion Readiness | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| CONV-006 | Conversion Readiness | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| CONV-007 | Conversion Readiness | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| CONV-008 | Conversion Readiness | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| CONV-009 | Conversion Readiness | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| CONV-010 | Conversion Readiness | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| CONV-011 | Conversion Readiness | summary | no | summary | yes |
| CONV-012 | Conversion Readiness | detector | no | runs | yes |
| CONV-013 | Conversion Readiness | a person | no | no (needs a person) | a person |
| CONV-014 | Conversion Readiness | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| CONV-015 | Conversion Readiness | a person | no | no (needs a person) | a person |
| CONV-016 | Conversion Readiness | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| DESIGN-001 | Design & Brand Quality | AI | yes | no (AI is paid) | Creator, Agency (with AI on) |
| DESIGN-002 | Design & Brand Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| DESIGN-003 | Design & Brand Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| DESIGN-004 | Design & Brand Quality | detector | no | runs | yes |
| DESIGN-005 | Design & Brand Quality | detector | no | runs | yes |
| DESIGN-006 | Design & Brand Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| DESIGN-007 | Design & Brand Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| DESIGN-008 | Design & Brand Quality | detector | no | runs | yes |
| DESIGN-009 | Design & Brand Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| DESIGN-010 | Design & Brand Quality | detector | no | runs | yes |
| DESIGN-011 | Design & Brand Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| DESIGN-012 | Design & Brand Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| DESIGN-013 | Design & Brand Quality | summary | no | summary | yes |
| DESIGN-014 | Design & Brand Quality | a person | no | no (needs a person) | a person |
| DESIGN-015 | Design & Brand Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| DIFF-001 | Differentiation & Design Maturity | detector | yes | runs | yes |
| DIFF-002 | Differentiation & Design Maturity | detector | no | runs | yes |
| DIFF-003 | Differentiation & Design Maturity | detector | no | runs | yes |
| DIFF-004 | Differentiation & Design Maturity | detector | no | runs | yes |
| DIFF-005 | Differentiation & Design Maturity | detector | no | runs | yes |
| DIFF-006 | Differentiation & Design Maturity | detector | no | runs | yes |
| DIFF-007 | Differentiation & Design Maturity | detector | no | runs | yes |
| DIFF-008 | Differentiation & Design Maturity | detector | no | runs | yes |
| DIFF-009 | Differentiation & Design Maturity | detector | no | runs | yes |
| DIFF-010 | Differentiation & Design Maturity | summary | no | summary | yes |
| DIFF-011 | Differentiation & Design Maturity | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| DIFF-012 | Differentiation & Design Maturity | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| MOB-001 | Mobile Responsiveness | detector | no | runs | yes |
| MOB-002 | Mobile Responsiveness | detector | yes | runs | yes |
| MOB-003 | Mobile Responsiveness | detector | yes | runs | yes |
| MOB-004 | Mobile Responsiveness | summary | no | summary | yes |
| MOB-005 | Mobile Responsiveness | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| MOB-006 | Mobile Responsiveness | detector | yes | runs | yes |
| MOB-007 | Mobile Responsiveness | detector | yes | runs | yes |
| MOB-008 | Mobile Responsiveness | detector | yes | runs | yes |
| MOB-009 | Mobile Responsiveness | detector | yes | runs | yes |
| MOB-010 | Mobile Responsiveness | detector | yes | runs | yes |
| MOB-011 | Mobile Responsiveness | detector | yes | runs | yes |
| MOB-012 | Mobile Responsiveness | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| MOB-013 | Mobile Responsiveness | detector | yes | runs | yes |
| MOB-014 | Mobile Responsiveness | summary | no | summary | yes |
| MOB-015 | Mobile Responsiveness | summary | no | summary | yes |
| MOB-016 | Mobile Responsiveness | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| PERF-001 | Performance | detector | yes | runs | yes |
| PERF-002 | Performance | detector | no | runs | yes |
| PERF-003 | Performance | detector | yes | runs | yes |
| PERF-004 | Performance | detector | yes | runs | yes |
| PERF-005 | Performance | detector | yes | runs | yes |
| PERF-006 | Performance | detector | yes | runs | yes |
| PERF-007 | Performance | detector | no | runs | yes |
| PERF-008 | Performance | detector | yes | runs | yes |
| PERF-009 | Performance | detector | yes | runs | yes |
| PERF-010 | Performance | summary | no | summary | yes |
| PERF-011 | Performance | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| PC-001 | Product Clarity | detector | yes | runs | yes |
| PC-002 | Product Clarity | detector | no | runs | yes |
| PC-003 | Product Clarity | detector | no | runs | yes |
| PC-004 | Product Clarity | detector | no | runs | yes |
| PC-005 | Product Clarity | detector | yes | runs | yes |
| PC-006 | Product Clarity | detector | yes | runs | yes |
| PC-007 | Product Clarity | detector | no | runs | yes |
| PC-008 | Product Clarity | detector | no | runs | yes |
| PC-009 | Product Clarity | detector | no | runs | yes |
| PC-010 | Product Clarity | detector | yes | runs | yes |
| PC-011 | Product Clarity | detector | yes | runs | yes |
| PC-012 | Product Clarity | detector | no | runs | yes |
| PC-013 | Product Clarity | detector | yes | runs | yes |
| PC-014 | Product Clarity | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| PC-015 | Product Clarity | a person | no | no (needs a person) | a person |
| PC-016 | Product Clarity | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| PC-017 | Product Clarity | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| TRUST-001 | Trust & Credibility | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| TRUST-002 | Trust & Credibility | AI | yes | no (AI is paid) | Creator, Agency (with AI on) |
| TRUST-003 | Trust & Credibility | AI | yes | no (AI is paid) | Creator, Agency (with AI on) |
| TRUST-004 | Trust & Credibility | summary | no | summary | yes |
| TRUST-005 | Trust & Credibility | detector | no | runs | yes |
| TRUST-006 | Trust & Credibility | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| TRUST-007 | Trust & Credibility | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| TRUST-008 | Trust & Credibility | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| TRUST-009 | Trust & Credibility | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| TRUST-010 | Trust & Credibility | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| TRUST-011 | Trust & Credibility | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| TRUST-012 | Trust & Credibility | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| TRUST-013 | Trust & Credibility | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| TRUST-014 | Trust & Credibility | detector | no | runs | yes |
| TRUST-015 | Trust & Credibility | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-001 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-002 | UX & Workflow Quality | detector | yes | runs | yes |
| UX-003 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-004 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-005 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-006 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-007 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-008 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-009 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-010 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-011 | UX & Workflow Quality | detector | yes | runs | yes |
| UX-012 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-013 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-014 | UX & Workflow Quality | detector | yes | runs | yes |
| UX-015 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-016 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-017 | UX & Workflow Quality | detector | no | runs | yes |
| UX-018 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
| UX-019 | UX & Workflow Quality | a person | no | no (needs a person) | a person |
| UX-020 | UX & Workflow Quality | a person | no | no (needs a person) | a person |
| UX-021 | UX & Workflow Quality | AI | no | no (AI is paid) | Creator, Agency (with AI on) |
<!-- plan-scope:end -->
