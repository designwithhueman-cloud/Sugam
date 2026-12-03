# Project results

After a scan, a signed-in person lands on that site's project and finds four views: **Overview**, **Page & security**, **Journeys**, **History**. Everything shown is read from stored scans, findings, journey runs and comparisons; nothing is estimated.

## One project per site

`lib/sites.ts`. A signed-in scan joins a project like this, in order:
1. The project the person picked (`projectId`), if they are a member of its workspace.
2. The one project in the active workspace that already tracks the site (same host; `www.` and the scheme are ignored; the active workspace is the one the dashboard names, or the only one the person has).
3. Several match: the API answers 409 `choose_project` with the choices and **creates nothing**; the scan bar shows them and resubmits with the pick.
4. None match: a project is created under a "My sites" client, **only if the plan still has room**. The cap applies to new projects only, so a returning visitor on a one-site plan keeps scanning their site. If there is no room, or the person has several workspaces and none is named, the scan stays a quick scan, as before.

Two submissions at once make one project (a per-site lock in the process). An anonymous scan keeps its public report; when its browser signs up or logs in, the claim attaches it to the matching project once (`attachScanToProject` skips a scan that already has one). **Adding a URL never confirms ownership**: the checks that read a site's public files still wait for the owner to verify the site in the security section.

## What changed since the last check

`lib/project-results.ts`. Findings are matched by fingerprint between this scan and the previous completed scan of **the same page and environment** (query, hash, trailing slash and `www.` ignored).
- The first completed scan of a page is a **Baseline**: no counts.
- **Still present**: in both scans. **New**: only in the latest scan, and the earlier scan could have found it. **Fixed**: only in the earlier scan, and the same checks ran again. **Could not verify**: everything else.
- "The same checks ran" means: same standard, same screen sizes, and no check that ran in one scan but not the other or failed in either. A skipped check is fine when it was skipped in both.
- A rescan's own re-check of a finding takes precedence over the comparison.
- Gap: coverage is judged per scan, not per finding, because findings do not record which check produced them. Fewer things can be called Fixed than strictly could; none are called Fixed wrongly.

## The four views

| View | Address | What it shows |
|---|---|---|
| Overview | `/app/<org>/projects/<id>` | Scan in progress or failed, the top finding (who it affects, next action), score and counts, the changes panel, journeys apart from the score |
| Page & security | `…/page-security` | Findings by area (design, UX, accessibility, performance), each opening evidence, the builder fix and rescan in the report; what ran, was skipped, or needs the owner; the security checks, separate |
| Journeys | `…/flows` | Saved journeys with success conditions, last verdict, Run again, the failing step with expected vs observed, preview-vs-published |
| History | `…/history` | Scans, journey runs and comparisons (manual or triggered by a deployment), newest first; a score and a journey verdict are separate entries |

Older pages (Reports, Scanner, Launch check, Before and after) keep their addresses.

## Not covered
- Journeys need a paid plan (as before); a free account sees the explanation.
- Choosing between several matching projects is tested at the API and library level; the scan bar's picker is not covered by a browser test.
- Real-site behaviour, alerts and the two-origin pilot are untouched and queued.
