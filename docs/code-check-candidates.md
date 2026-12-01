# Which model-decided rules have a part code can measure

Review of 1 December 2026 of the 55 AI-decided and 7 person-decided rules (`docs/rules-by-category.md`). For each one: is there a **proxy** a detector could measure, with a plain pass and fail? This is a plan, not a build: nothing here is a live rule, and nothing changes a score.

## The method: split, don't replace
1. **Keep the model rule as it is.** One ID is one rule; its meaning does not change.
2. **Add a separate code rule for the measurable part**, with its own new ID, detector, a failing and a clean test page, and its place in the coverage matrix.
3. **Calibrate on real pages before it counts.** Run it on about ten real sites and read every result for false alarms. If it holds, record its admission so it counts toward the score; if it does not, it stays an observation.
4. **The model rule then explains** around the code evidence (code plus AI). It never decides severity or the score.

Ratings below: **strong** = a plain measurement decides it; **partial** = measures a proxy, needs calibration; **no** = judgment or a person.

## Candidates, by category
### UX & Workflow (the heuristics)
| Heuristic / rule | Proxy a detector could measure | Rating |
|---|---|---|
| H4 Consistency (no UX rule today) | the same link text going to different places, or one place under different texts | strong |
| H6 UX-001 Navigation discoverability | the key destinations (pricing, contact, about, sign in) are reachable from the main navigation | strong |
| H5 UX-016 Error prevention | fields use the right input type, autocomplete and constraints; destructive-looking buttons are not the default action | partial |
| H8 UX-007 Choice overload | competing primary-looking actions in the first screen (a count alone is not enough, per the rule) | partial |
| H1 UX-005 / 021 Status, feedback | already measured by UX-011 (admitted) | exists |
| H9 UX-017 Error recovery | already a code rule, not yet admitted | admit |
| H2 UX-009, H7 UX-013, H10 UX-015, UX-003/004/006/008/018 | judgment, or a flow only a person can follow | no |
| UX-019, UX-020 | need a person | no |

### Mobile
| Rule | Proxy | Rating |
|---|---|---|
| MOB-016 First screen keeps message and action | headline and main action both inside the first 844 px and not covered by a banner or image | strong |
| MOB-012 Spacing consistency | spacing steps at 390 px (DESIGN-010 already measures the desktop version) | partial |
| MOB-005 Typography readability | already has a code part | exists |

### Accessibility
| Rule | Proxy | Rating |
|---|---|---|
| A11Y-021 Alt text serves the same purpose | alt is a file name, a generic word (image, photo), a repeat of nearby text, or very long | partial |
| A11Y-022 Headings and labels describe purpose | empty, duplicate or generic headings and labels | partial |
| A11Y-018 Screen reader | needs a person | no |

### Trust
| Rule | Proxy | Rating |
|---|---|---|
| TRUST-013 Proof over claims | links inside proof sections (testimonials, case studies, press) that are broken | strong |
| TRUST-011 Authenticity | the business name differs between title, header, footer and copyright | partial |
| TRUST-015 Risk reduction | a guarantee, refund or cancel statement near the price or the action | partial |
| TRUST-006/007/008 Logos, founder, team | a logo strip, people with roles, an about route | partial |
| TRUST-009/010 Security messaging, placement | text near a password or payment field (placement needs judgment) | partial |
| TRUST-001/002/003/012 | already have a code part | exists |

### Design & Brand
| Rule | Proxy | Rating |
|---|---|---|
| DESIGN-015 Visual balance | how many distinct left edges the main content uses | partial |
| DESIGN-006/007 Color consistency, simplicity | shared colors and tokens (drafted as DESIGN-017) | partial |
| DESIGN-003 Font pairing | number and mix of families (taste dominates) | no |
| DESIGN-009/011/012/014 | need other pages, an icon-style judgment, supplied brand references, or a person | no |
| DESIGN-001/002 | already have a code part | exists |

### Conversion
| Rule | Proxy | Rating |
|---|---|---|
| CONV-016 Primary action clear, labelled, honest | exactly one primary action, a verb label, a destination of the kind the label says | strong |
| CONV-005 Form friction | field count, CAPTCHA, required markings, one column (drafted as CONV-017 to 020) | partial |
| CONV-007 Pricing clarity | a price shown with its billing interval and conditions nearby | partial |
| CONV-010 Value reinforcement | benefit text near the main action | partial |
| CONV-008/009 | judgment against the owner's research | no |
| CONV-013/015 | need a person | no |

### Performance
| Rule | Proxy | Rating |
|---|---|---|
| PERF-011 What loads last is the main content | the LCP element's kind and place (hero image or heading, versus a banner, dialog or widget) | strong |

### Differentiation
| Rule | Proxy | Rating |
|---|---|---|
| DIFF-011 Owner-specified brand cues | the owner's named phrase or logo appears in the first screen (needs the owner's list) | strong |
| DIFF-012 A specific differentiator is stated | a number, a named method or a named audience in the hero text | partial |

### Product Clarity
| Rule | Proxy | Rating |
|---|---|---|
| PC-017 Plain, specific language | readability and jargon measures of the headline and first paragraph | strong |
| PC-016 Offer identifiable from the hero | a heading plus a supporting line that names a thing and an audience | partial |
| PC-014 Feature prioritization, PC-015 | need the owner's job to be done, or a person | no |

## Order of work
Strong first, and where a category is thin:
1. **Launch batch (about 4):** UX heading H4 consistency, MOB-016 first screen, CONV-016 single primary action, TRUST-013 broken proof links.
2. **Next:** PERF-011, PC-017, DIFF-011, UX H6 navigation, admit UX-017.
3. **Later:** the partial ones, one at a time.

Each rule takes about one to two days including the false-alarm check on real pages. The nine drafts in `src/rules-draft/` overlap some of these (CONV-017 to 020, TRUST-016, DESIGN-017); do them together so the same detectors are not built twice.
