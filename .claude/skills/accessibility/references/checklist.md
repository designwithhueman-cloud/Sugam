# Accessibility: review checklist

A review aid in our own words. The rule files decide: nothing here adds a finding, changes a score or replaces a rule.

## Perceive
- Do informative images have a text alternative serving the same purpose; are decorative ones empty? (A11Y-002, A11Y-021)
- Is text readable against its background, and is meaning carried by more than color? (A11Y-001, A11Y-020)
- Does structure exist in markup: headings, landmarks, lists, tables? (A11Y-006, A11Y-007, A11Y-008, A11Y-012)
- Do captions or transcripts exist for media? (A11Y-014)

## Operate
- Can every action be done with a keyboard, in a sensible order, without a trap? (A11Y-004, A11Y-013)
- Is focus always visible and not hidden behind sticky bars? (A11Y-005)
- Do link and navigation names make sense out of context? (A11Y-009, A11Y-019)
- Is motion avoidable and does it respect the reduced-motion setting? (A11Y-016)

## Understand and robust
- Does every field have a programmatic label, and does each error name the field and the cure? (A11Y-003, A11Y-010, A11Y-017)
- Do headings and labels describe their purpose? (A11Y-022)
- Does zoom and text resizing still work? (A11Y-011)
- Is ARIA used only where native HTML cannot do the job, following the pattern for that widget? (A11Y-015)

## Needs a person
- Screen reader behaviour, and whether an alternative or heading is actually meaningful. (A11Y-018)
- An automated pass is never a statement about conformance.

## Read the originals
- W3C, WCAG 2.2: https://www.w3.org/TR/WCAG22/
- W3C, ARIA Authoring Practices patterns: https://www.w3.org/WAI/ARIA/apg/patterns/

## Further reading (opened 2026-12-01; read in outline)
- The A11Y Project checklist (it says itself that no list guarantees accessibility): https://www.a11yproject.com/checklist/
- W3C, ARIA Authoring Practices Guide: https://www.w3.org/WAI/ARIA/apg/
- Deque University (training; much of it paid): https://dequeuniversity.com/
