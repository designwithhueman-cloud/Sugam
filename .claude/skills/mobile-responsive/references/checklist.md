# Mobile responsiveness: review checklist

A review aid in our own words. The rule files decide: nothing here adds a finding, changes a score or replaces a rule.

## Layout at narrow widths
- At 320 CSS pixels, can content be read by scrolling one way, with nothing lost? Maps and data tables are the usual exceptions. (MOB-001, MOB-002, MOB-006, MOB-011)
- Do images and embeds scale inside their container? (MOB-007)
- Does a sticky or fixed bar cover content, the main action or the focused element? (MOB-013)

## Touch
- WCAG 2.2 asks for 24 by 24 CSS pixels or enough spacing, with listed exceptions; the rule file decides what Avara reports. (MOB-003)
- Can the menu be opened, used and closed by touch and keyboard? (MOB-008)
- Do fields use the right input type and stay visible with the keyboard up? (MOB-009)

## The phone visit
- Does the first screen still say what this is and offer the main action? (MOB-010, MOB-016)
- Phones mean interruptions, one window and uneven connections: is progress kept, and is the page usable while loading?
- Is body text readable without zooming? (MOB-005)

## Fluid layout and comfort
- Does layout follow the container and content, not only fixed breakpoints? Are viewport units safe with the browser bars shown and hidden?
- Platform guidelines ask for larger targets than WCAG's minimum. Offer that as advice; it never changes what a rule reports.

## Read the originals
- W3C, Understanding Reflow: https://www.w3.org/WAI/WCAG22/Understanding/reflow.html
- W3C, Understanding Target Size (Minimum): https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
- NN/g, Mobile User Experience: https://www.nngroup.com/articles/mobile-ux/

## Further reading (opened 2026-12-01; read in outline)
- web.dev, Learn Responsive Design: https://web.dev/learn/design
- Apple HIG, Layout (needs a browser; not read here): https://developer.apple.com/design/human-interface-guidelines/layout
- Material 3, Gestures (needs a browser; not read here): https://m3.material.io/foundations/interaction/gestures
