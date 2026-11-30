# Dashboard information hierarchy

Rule: the answer first, then what to do next, then details behind a click. Each fact has one home; other pages link to it.

## Audit before this change (agency project, 7 journeys, 1 broken; heights in screens at 1440x900 / 390x844)
| Page | Before | Repeated there |
|---|---|---|
| Project overview | 7.2 / 13.2 | full journey cards and the repair panel (also on Journeys), journey summary a second time, readiness, score stats, changes, fixes, coverage, accessibility charts |
| Journeys | 9.1 / 15.3 | each watched journey up to three times (monitoring, journey checks, your flows), the repair panel twice, steps and evidence always open |
| Report | 8.8 / 17.6 | category table (also the board's category list), all-findings workspace, launch check table |
| Findings | 2.6 / 3.7 | one long link per finding, what ran always open |

## Where each fact lives now
| Fact | Home | Elsewhere |
|---|---|---|
| Page score, categories | Overview | category opens the report filtered to it |
| The most important problem | Overview banner | links to the journey or the fix |
| Journey verdicts | Journeys | Overview: one line per journey |
| Why it broke, fix, Verify repair | the journey, opened | |
| Watch status, Pause/Resume | the saved journey's row | |
| Alert address, incidents | Journeys, "Alerts and incidents" | one line when an incident is open |
| What changed | History | Overview: one line |
| Findings list, what ran, accessibility breakdown, security | Findings | |

## After (same data, screens at 1440x900 / 390x844)
| Page | Before | After |
|---|---|---|
| Project overview | 7.2 / 13.2 | 1.6 / 2.8 |
| Journeys | 9.1 / 15.3 | 1.2 / 1.3 |
| Findings | 2.6 / 3.7 | 1.3 / 2.0 |
| Report | 8.8 / 17.6 | 5.3 / 9.0 |

Workspace home, Client projects, Settings, Launch check, Ready, Scanner, Compare and the reports table were already 1 to 2 screens and are unchanged.

## Tests
Details are closed until asked for. A UI test that checks what is inside uses `test/support/open-details.mjs`; `test/repair-loop.mjs` checks the closed-by-default behaviour and the Overview's link to one journey.
