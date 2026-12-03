# The repair loop (M3, Creator and Agency)

**Find the problem, understand why, fix it in your builder, prove it is fixed, prove you did not break something else.**

## 1. Find and understand
The automatic journey check (`docs/auto-journey.md`) gives every journey a verdict. A journey that is **Broken** shows a repair panel under its card, on the project Overview and on Journeys.
`describeFailure` (`lib/flows/journey-fix.ts`) reads the run: the step that failed and the success condition that was not true, and says what it means in everyday words.
It never guesses a cause. The kinds are: a link or button that is missing, hidden or renamed; a link that leads to the wrong page; text or a title that is no longer there; a page that answers an error; a run past its time limit; a call to action that leads to another site and is no longer on the page.
When an owner-approved version was replayed, the card shows that version's own conditions: the journey is stored as it was replayed.

## 2. The builder
The tool a person builds with (the sixteen in `lib/fix-tools.ts`) is saved on the server in `builder_choices`:
- **per project**: "Use X for every fix in this project";
- **per finding**: choosing a tool on a journey or on a finding of a page report saves it for that one (`journey:<key>`, `finding:<id>`).
A finding's own choice wins over the project's; with neither, the page uses what the device remembered, then Lovable. A report with no project (an anonymous or personal scan) keeps the choice on the device only.
`GET/PUT /api/projects/[projectId]/builder`: any member of the project, on every plan (a preference, not a feature). A tool or subject that is not valid is refused (400), a cross-site request is refused (403), a signed-out one is 401, and a non-member sees 404.

## 3. The fix
`repairFor(failure, tool)` writes it in the tool's own form, built from the failed condition:
- AI builders (Lovable, Bolt.new, v0, Base44, Cursor, Claude, ChatGPT): one prompt: the failure, the journey's steps, the change, "change nothing else", the markup needed when known, and how it is proved;
- visual editors (Shopify, Webflow, Framer): numbered steps in that editor's words, ending in a preview and the proof;
- Vercel: asks where the site is edited (v0 or the project's source), then the same fix;
- code (Next.js, React, Astro, Vue, Svelte): the markup in the framework's syntax and the file it goes in. With no known address, it says what to change and does not invent one.

Every fix, in every tool, carries the same three things (`CONSTRAINTS`, `evidenceOf` in `lib/flows/journey-fix.ts`; shown beside the fix as "Evidence from the failed run", "What should happen" and "What the fix must not do"):
- **Evidence:** the failed step and what the page actually showed;
- **Intended outcome:** the success condition that was not true;
- **Constraints:** change only what the journey needs; do not weaken the success condition; add no redirect, script or hidden text just to satisfy the check.
They are in the prompt text for AI builders, in the copied steps (opening lines and a Constraints step before the proof) for editors, and beside the snippet for code.

## 4. Prove it is fixed, and prove nothing else broke: Verify repair
`POST /api/scans/[id]/journey-check/repair` (`lib/flows/repair.ts`, Creator and Agency, project members) replays:
- the **same journey** as the same flow: the newest approved version when there is one, else the discovered path;
- one **adjacent journey**: the next journey in the check's own order that worked (else the nearest before), so a fix that breaks a neighbour is caught.

| Target | Adjacent | Shown |
|---|---|---|
| fixed | still works | **Target fixed** · Adjacent journey still works |
| fixed | newly failing | **Target fixed** · **Adjacent journey newly failing** |
| still failing | any | **Target still failing** (with a regression when the neighbour failed) |
| busy worker, blocked or unreliable | not judged | "Worker busy — verification could not finish." / could not verify / unreliable |

**Changing the assertion never turns the failure into a pass.** A repair is judged against the version of the journey that failed (the stored steps of the scan's result, or `flow_versions` at the failed run's version), never the newest approved version. If the owner edited what success means after the failure (version 2 → 3), the result says so ("What success means was changed after this failed…") and still judges the original condition; the new condition is checked by running the journey again, which is not a repair. The neighbour is replayed as the version it passed at.

The four results are shown as fixed, still failing, newly failing (the neighbour) and inconclusive (a busy worker, a safety rule, or an unreliable run).

Rules: a failed replay is repeated once to confirm it (the same settle rule as any run). A neighbour that gives different answers is not counted as broken. A fix is called clean only when the neighbour was actually re-checked.
- **No duplicates:** one verification can run per journey result (a unique partial index). A second press, a refresh or a second tab returns the running one.
- **Busy worker:** the same bounded wait as the automatic check (`AUTO_BUSY_TRIES`, `AUTO_BUSY_WAIT_MS`); when it runs out nothing is judged.
- **Restart:** a verification that was running is marked interrupted; pressing again starts exactly one new one. The scan's own result stays as history.
- It never edits the site, an approved version, or the saved flow.

Tables: `builder_choices`, `journey_repairs` (migration `0021_repair_loop.sql`).

## Saved flows ("Your flows" on Journeys)
A saved flow whose last run failed (a manual run or a scheduled check) gets the same panel under its row: why it broke, the fix for the person's tool, and Verify repair (`GET/POST /api/flows/[id]/repair`).
- The newest approved version is replayed and compared with the failed run; the neighbour is another saved flow of the project whose newest run passed.
- The verification is also recorded as a run of the flow, so its last result and history show what was proved. The baseline stays the original failure, so pressing again (for example after the neighbour is fixed) still compares with it.
- The proof stays under the row until the flow is run again. After a refresh it is still there.
- A flow that passed cannot be verified (409). The builder choice for a flow is saved for that flow (`journey:flow:<id>`).

## Not built
- Applying the fix for you: Avara writes it, you apply it in your tool.
- Choosing which journey is adjacent: it is picked by position in the check, not by a graph of shared pages.
- A repair loop for page findings: those are proved by Rescan (`docs/project-results.md`); only their builder choice is saved per finding.

Tests: `test/journey-fix.mjs` (the pure parts: failure kinds, a fix in each of the sixteen tools, the neighbour, the outcome) and `test/repair-loop.mjs` (through the UI: find, why, builder per journey, project and finding, not fixed, fixed but a neighbour broke, fixed clean, busy worker, double press, restart, access, and the same loop on saved flows).
