# Journeys: review checklist

A review aid in our own words. The rule files decide: nothing here adds a finding, changes a score or replaces a rule.
Journeys have no rule file; the code and its tests decide.

## A step that will survive a release
- Does it find elements the way a person would (role, label, visible text), not by CSS path or position?
- Does it assert what the visitor would see, and wait for it, not for a fixed delay?
- Is the run isolated: its own state, nothing left over from the run before?
- Does it avoid depending on a third party it cannot control? If it cannot, say the result is inconclusive.

## Judging a run
- Is the success condition specific enough that an error page could not satisfy it?
- Was a failure repeated once before being believed?
- Does the message say the step, what was expected and what was shown?

## Proving a repair
- The same journey, judged against the version that failed.
- One neighbouring journey re-checked, so a new break is caught.

## Read the originals
- Playwright, Best Practices: https://playwright.dev/docs/best-practices
- Playwright, Locators: https://playwright.dev/docs/locators
- Checkly, Learn Playwright: https://www.checklyhq.com/docs/learn/playwright/overview/

## Further reading (opened 2026-12-01; read in outline)
- Claude Code, writing skills (frontmatter, supporting files): https://code.claude.com/docs/en/skills
