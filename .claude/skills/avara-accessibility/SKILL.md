---
name: avara-accessibility
description: How to work on Avara's Accessibility review category (rule IDs A11Y-001 to A11Y-022). Use when adding or changing an accessibility rule or detector, writing its fix text, or judging what an accessibility result may claim. Not for auditing a website by hand; use web-accessibility-audit for that.
---

# Avara Accessibility category

`CLAUDE.md` holds the standing rules. This file only adds what is specific to this category.
The rules are data in `src/rules/accessibility.json`. The table of them is in [rules.md](rules.md), generated; never edit it by hand.

## What it judges, and what it must never claim
- It judges whether the reviewed page has barriers for people using a keyboard or assistive technology.
- Never claim that a page conforms to or complies with WCAG or any law. Automated checks find only a share of barriers.
- "Not checked" and "could not verify" are results. Never turn either into a pass.

## Who decides
- **Code** decides most rules, from axe-core and Avara's own probes.
- **AI review** (paid) grades A11Y-021 and A11Y-022. A model alone never confirms a failure: it is "needs a person".
- **A person** decides A11Y-018 (screen reader compatibility). The product does not test it.
- Only rules with a score admission move the score. The "Counts toward score" column shows which.

## Changing a rule
1. One ID means one rule. If the meaning changes, add a new ID.
2. Edit `src/rules/accessibility.json`.
3. Keep `src/detectors/detector-specs.json` and `docs/Avara-Detector-Specification.md` in agreement with it.
4. For a rule that counts toward the score: raise its `version`, and update its entry in `src/rules/_admissions.json`
   (the `definitionHash` from `src/engines/rule-engine/RuleCoverage.ts`, the verified passage, a failing and a clean fixture
   under `fixture/site/admission/`). The loader stops a rule counting without an entry for its exact version;
   `test/score-admission.mjs` checks the hash.
5. Run `node scripts/gen-skill-rules.mjs`.
6. Run, each with `node --experimental-strip-types`: `test/skill-rules.mjs`, `test/rule-engine.mjs`, `test/detector-spec.mjs`,
   `test/detector-trace.mjs`. `test/score-admission.mjs` and `test/detectors.mjs` also need `node fixture/server.mjs` running.
7. A change in scores on real pages needs an explanation before it is accepted.

## Writing its fixes
- A rule's `recommendationTemplate` is filled with the observed element by `src/engines/rule-engine/FindingGenerator.ts`.
  Most accessibility templates are still marked `generic`.
- Wording for each builder tool is in `lib/fix-tools.ts`; its test is `test/fix-tools.mjs`.
- A fix names the observed element, makes the smallest change and says how to check it (`test/fix-enrichment.mjs`).

## Known limits
- Contrast over gradients or images often cannot be measured; it is reported as unverified, not passed.
- A11Y-013 (reading order) and A11Y-017 (error prevention) are only partly automated.
- Screen reader behaviour is not tested.

## Related
- `skills/web-accessibility-audit/SKILL.md`: a general WCAG 2.2 audit method for a person or agent. It is not Avara's rule set.
- `docs/review-sources.md`: which sources were read and verified.
