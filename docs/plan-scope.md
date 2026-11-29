# What each plan runs

One entitlement policy decides everything: `lib/plans.ts` (`PLAN_FEATURES`, `scanScope`). The scan job, reports and exports, every direct API and every dashboard action ask it; none keeps its own list. An anonymous scan is a Free scan.

| Capability | Anonymous | Free | Creator | Agency |
|---|---|---|---|---|
| UX, design, accessibility, and the mobile checks that measure them | runs | runs | runs | runs |
| Product clarity, conversion, trust | outside plan | outside plan | runs | runs |
| Lab performance (Lighthouse) and the performance checks | outside plan | outside plan | runs | runs |
| AI review and AI fix wording | never | never | yes, when AI is on | yes |
| Launch check (leaked keys, public files, open tables) | no | refused (403) | yes | yes |
| Journeys, discovery, preview-vs-published comparisons, deployment trigger | no | refused (403) | yes | yes |
| Report | score, category counts, one complete fix | same | every finding, evidence, exports | plus client links, team |
| Rescan | yes | yes | yes | yes |
| Paid plans | waitlist while billing is unavailable | | | |

## Where excluded work is skipped, and when

| Execution path | Check ids | Skipped for Free by | Before it runs? |
|---|---|---|---|
| Lab performance, `scanner/perf.ts` (Lighthouse) | PERF-001 to 009 | `scanUrl(..., { perf: false })`; the scan records "Outside the Free plan" | yes: the browser is never started for it |
| Rule engine, `RuleEngine.review(ctx, { excluded })` | every rule in a category outside the plan, rollups included | the category's evaluator is not called; every rule is recorded `skipped / outside_plan` | yes |
| AI review and fix wording, `lib/jobs.ts` | AI-answered rules, fix wording | `scope.ai` is false: no model client is created | yes |
| Avara analysis, `analysis/avara/build.ts` | PERF findings read lab numbers; MOB, UX, A11Y read page captures | performance findings need the Lighthouse result, so they cannot exist without it | yes (by dependency) |
| Launch pack, `scanner/launch.ts` (16 probes) | DIFF-001 to 009, A11Y-015, DESIGN-012, UX-017, MOB-013 (in scope); PERF-001, PC-009, CONV-001 (outside) | the 16 probes run in the page as one unit, shared with the main-action measurement that backs Free's one complete fix; rows for outside entries are dropped before anything is stored | **no**: dropped at storage; zero weight, never scored |
| Launch check, `lib/security/service.ts` | SEC-011 to SEC-014 | `exposure_checks`; the service and all three routes refuse with 403 `plan_required` | yes |
| Journeys, discovery, comparisons, deployment trigger | n/a | `saved_flows`; every route refuses with 403 `plan_required` | yes |
| Accessibility rules and keyboard trace (axe and the sugam checks) | A11Y-* | not excluded: in scope on every plan | n/a |

## The score, and why it is not the same across plans

The page score is the simple average of the scored categories (`lib/avara/scoring.ts`, policy avara-score-2.0). A category's own score depends only on its own checks, so **a category scores the same on every plan for the same page** (tested). What changed is which categories are averaged:

- **Free and anonymous:** five categories (Accessibility, UX & Workflow, Mobile, Design & Brand, Differentiation & Design Maturity). The four outside the plan are marked "Outside your plan", not scored, and not counted: the page shows "5 categories", not "5 of 9".
- **Creator and Agency:** all nine.

So **a Free page score and a paid page score for the same page can differ, and are not comparable**. The report says which categories the score covers. A score is only compared with an earlier score that left out the same categories: the project overview shows "Not compared: the earlier scan covered different checks" instead of a difference.

**Earlier scans are not rewritten.** Scores are read from each scan's own saved rule records. A scan made before this policy has no "outside plan" records, so it keeps the default profile and the score it always had, including its performance, trust and conversion categories. Only scans made after this policy carry the Free scope.

**Judgement call.** "Product clarity", "conversion" and "trust" were not named as paid in the request. They measure messaging and conversion rather than UX, design or accessibility, so they are outside Free. Moving a category is a one-line change in `FREE_CATEGORIES` (`lib/plans.ts`).

## Every rule, generated

<!-- plan-scope:start -->
145 enabled rules, generated from `src/rules/*.json` and `lib/plans.ts`. Do not edit by hand: run `npm run plan-scope`.

| Category | Free plan | Rules | Rules that run on Free |
|---|---|---|---|
| Accessibility | in the Free plan | 22 | 19 |
| Conversion Readiness | outside the Free plan | 16 | 0 |
| Design & Brand Quality | in the Free plan | 15 | 4 |
| Differentiation & Design Maturity | in the Free plan | 12 | 9 |
| Mobile Responsiveness | in the Free plan | 16 | 10 |
| Performance | outside the Free plan | 11 | 0 |
| Product Clarity | outside the Free plan | 17 | 0 |
| Trust & Credibility | outside the Free plan | 15 | 0 |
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
| CONV-001 | Conversion Readiness | detector | no | outside plan | yes |
| CONV-002 | Conversion Readiness | detector | yes | outside plan | yes |
| CONV-003 | Conversion Readiness | detector | no | outside plan | yes |
| CONV-004 | Conversion Readiness | detector | no | outside plan | yes |
| CONV-005 | Conversion Readiness | AI | no | outside plan | Creator, Agency (with AI on) |
| CONV-006 | Conversion Readiness | AI | no | outside plan | Creator, Agency (with AI on) |
| CONV-007 | Conversion Readiness | AI | no | outside plan | Creator, Agency (with AI on) |
| CONV-008 | Conversion Readiness | AI | no | outside plan | Creator, Agency (with AI on) |
| CONV-009 | Conversion Readiness | AI | no | outside plan | Creator, Agency (with AI on) |
| CONV-010 | Conversion Readiness | AI | no | outside plan | Creator, Agency (with AI on) |
| CONV-011 | Conversion Readiness | summary | no | outside plan | yes |
| CONV-012 | Conversion Readiness | detector | no | outside plan | yes |
| CONV-013 | Conversion Readiness | a person | no | outside plan | a person |
| CONV-014 | Conversion Readiness | AI | no | outside plan | Creator, Agency (with AI on) |
| CONV-015 | Conversion Readiness | a person | no | outside plan | a person |
| CONV-016 | Conversion Readiness | AI | no | outside plan | Creator, Agency (with AI on) |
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
| PERF-001 | Performance | detector | yes | outside plan | yes |
| PERF-002 | Performance | detector | no | outside plan | yes |
| PERF-003 | Performance | detector | yes | outside plan | yes |
| PERF-004 | Performance | detector | yes | outside plan | yes |
| PERF-005 | Performance | detector | yes | outside plan | yes |
| PERF-006 | Performance | detector | yes | outside plan | yes |
| PERF-007 | Performance | detector | no | outside plan | yes |
| PERF-008 | Performance | detector | yes | outside plan | yes |
| PERF-009 | Performance | detector | yes | outside plan | yes |
| PERF-010 | Performance | summary | no | outside plan | yes |
| PERF-011 | Performance | AI | no | outside plan | Creator, Agency (with AI on) |
| PC-001 | Product Clarity | detector | yes | outside plan | yes |
| PC-002 | Product Clarity | detector | no | outside plan | yes |
| PC-003 | Product Clarity | detector | no | outside plan | yes |
| PC-004 | Product Clarity | detector | no | outside plan | yes |
| PC-005 | Product Clarity | detector | yes | outside plan | yes |
| PC-006 | Product Clarity | detector | yes | outside plan | yes |
| PC-007 | Product Clarity | detector | no | outside plan | yes |
| PC-008 | Product Clarity | detector | no | outside plan | yes |
| PC-009 | Product Clarity | detector | no | outside plan | yes |
| PC-010 | Product Clarity | detector | yes | outside plan | yes |
| PC-011 | Product Clarity | detector | yes | outside plan | yes |
| PC-012 | Product Clarity | detector | no | outside plan | yes |
| PC-013 | Product Clarity | detector | yes | outside plan | yes |
| PC-014 | Product Clarity | AI | no | outside plan | Creator, Agency (with AI on) |
| PC-015 | Product Clarity | a person | no | outside plan | a person |
| PC-016 | Product Clarity | AI | no | outside plan | Creator, Agency (with AI on) |
| PC-017 | Product Clarity | AI | no | outside plan | Creator, Agency (with AI on) |
| TRUST-001 | Trust & Credibility | AI | no | outside plan | Creator, Agency (with AI on) |
| TRUST-002 | Trust & Credibility | AI | yes | outside plan | Creator, Agency (with AI on) |
| TRUST-003 | Trust & Credibility | AI | yes | outside plan | Creator, Agency (with AI on) |
| TRUST-004 | Trust & Credibility | summary | no | outside plan | yes |
| TRUST-005 | Trust & Credibility | detector | no | outside plan | yes |
| TRUST-006 | Trust & Credibility | AI | no | outside plan | Creator, Agency (with AI on) |
| TRUST-007 | Trust & Credibility | AI | no | outside plan | Creator, Agency (with AI on) |
| TRUST-008 | Trust & Credibility | AI | no | outside plan | Creator, Agency (with AI on) |
| TRUST-009 | Trust & Credibility | AI | no | outside plan | Creator, Agency (with AI on) |
| TRUST-010 | Trust & Credibility | AI | no | outside plan | Creator, Agency (with AI on) |
| TRUST-011 | Trust & Credibility | AI | no | outside plan | Creator, Agency (with AI on) |
| TRUST-012 | Trust & Credibility | AI | no | outside plan | Creator, Agency (with AI on) |
| TRUST-013 | Trust & Credibility | AI | no | outside plan | Creator, Agency (with AI on) |
| TRUST-014 | Trust & Credibility | detector | no | outside plan | yes |
| TRUST-015 | Trust & Credibility | AI | no | outside plan | Creator, Agency (with AI on) |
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
