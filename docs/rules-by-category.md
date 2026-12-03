# Rules by category and who decides them

Snapshot of 1 December 2026, read from `src/rules/*.json`. The counts are checked by the live rule files, so regenerate this if rules change.

- **Code**: a detector decides, no model. **Code + AI**: a detector gathers evidence and a model grades it. **AI only**: a model decides from the page. **Person**: needs a human. **Rollup**: summarises other rules.
- A star (*) means the rule counts toward the category score. Only code-measured, admitted rules can.
- Free plans make no model calls, so every AI rule is skipped there.

| Category | Rules | Code | Code + AI | AI only | Person | Rollup | Counts toward score |
|---|---|---|---|---|---|---|---|
| Product Clarity | 17 | 13 | 0 | 3 | 1 | 0 | 6 |
| UX & Workflow Quality | 21 | 4 | 1 | 14 | 2 | 0 | 3 |
| Mobile Responsiveness | 16 | 10 | 1 | 2 | 0 | 3 | 9 |
| Accessibility | 22 | 19 | 0 | 2 | 1 | 0 | 12 |
| Trust & Credibility | 15 | 2 | 4 | 8 | 0 | 1 | 2 |
| Design & Brand Quality | 15 | 4 | 2 | 7 | 1 | 1 | 1 |
| Conversion Readiness | 16 | 5 | 2 | 6 | 2 | 1 | 1 |
| Performance | 11 | 9 | 0 | 1 | 0 | 1 | 7 |
| Differentiation & Design Maturity | 12 | 9 | 0 | 2 | 0 | 1 | 1 |
| **Total** | **145** | **75** | **10** | **45** | **7** | **8** | |

## Product Clarity (17 rules, 6 count toward the score)

**Code (13)**

- PC-001 Clear Value Proposition*
- PC-002 Audience Clarity
- PC-003 Benefit-Focused Messaging
- PC-004 Differentiation Clarity
- PC-005 Headline Effectiveness*
- PC-006 Supporting Subheadline Quality*
- PC-007 Problem Statement Visibility
- PC-008 Outcome-Oriented Messaging
- PC-009 Jargon Detection
- PC-010 Above-The-Fold Clarity*
- PC-011 Primary Offer Visibility*
- PC-012 Call-to-Action Context
- PC-013 Message Consistency*

**AI only (3)**

- PC-014 Feature Prioritization
- PC-016 Offer Identifiable From The Hero
- PC-017 Plain, Specific Language

**Person (1)**

- PC-015 First 5-Second Comprehension

## UX & Workflow Quality (21 rules, 3 count toward the score)

**Code (4)**

- UX-002 Primary Task Visibility*
- UX-011 Interaction Feedback*
- UX-014 User Journey Continuity*
- UX-017 Error Recovery

**Code + AI (1)**

- UX-010 Scannability

**AI only (14)**

- UX-001 Navigation Discoverability
- UX-003 Workflow Simplicity
- UX-004 Cognitive Load
- UX-005 Clear Next Step
- UX-006 Progressive Disclosure
- UX-007 Choice Overload
- UX-008 Recognition Over Recall
- UX-009 Information Architecture
- UX-012 Form Simplicity
- UX-013 Onboarding Friction
- UX-015 Empty State Guidance
- UX-016 Error Prevention
- UX-018 Feature Discoverability
- UX-021 Interaction Feedback Makes Sense

**Person (2)**

- UX-019 Task Completion Confidence
- UX-020 Time To First Value

## Mobile Responsiveness (16 rules, 9 count toward the score)

**Code (10)**

- MOB-001 Responsive Layout Integrity
- MOB-002 Horizontal Scroll Detection*
- MOB-003 Touch Target Size*
- MOB-006 Content Scaling*
- MOB-007 Image Responsiveness*
- MOB-008 Navigation Accessibility*
- MOB-009 Mobile Form Usability*
- MOB-010 Mobile CTA Visibility*
- MOB-011 Viewport Adaptation*
- MOB-013 Sticky UI Interference*

**Code + AI (1)**

- MOB-005 Mobile Typography Readability

**AI only (2)**

- MOB-012 Spacing Consistency
- MOB-016 Phone First Screen Keeps Message And Action

**Rollup (3)**

- MOB-004 Button Accessibility
- MOB-014 Mobile Task Completion
- MOB-015 Mobile Performance Usability

## Accessibility (22 rules, 12 count toward the score)

**Code (19)**

- A11Y-001 Color Contrast*
- A11Y-002 Alt Text Presence*
- A11Y-003 Accessible Form Labels*
- A11Y-004 Keyboard Navigation*
- A11Y-005 Visible Focus States*
- A11Y-006 Semantic Structure*
- A11Y-007 Heading Hierarchy
- A11Y-008 Landmark Regions
- A11Y-009 Accessible Links*
- A11Y-010 Form Error Identification
- A11Y-011 Zoom Support*
- A11Y-012 Accessible Tables*
- A11Y-013 Reading Order
- A11Y-014 Accessible Media
- A11Y-015 ARIA Usage*
- A11Y-016 Motion Sensitivity
- A11Y-017 Error Prevention
- A11Y-019 Accessible Navigation*
- A11Y-020 Color Independence*

**AI only (2)**

- A11Y-021 Text Alternatives Serve The Same Purpose
- A11Y-022 Headings And Labels Describe Their Purpose

**Person (1)**

- A11Y-018 Screen Reader Compatibility

## Trust & Credibility (15 rules, 2 count toward the score)

**Code (2)**

- TRUST-005 Testimonial Quality
- TRUST-014 Support Accessibility

**Code + AI (4)**

- TRUST-001 Contact Information Visibility
- TRUST-002 Privacy Policy Presence*
- TRUST-003 Terms of Service Presence*
- TRUST-012 Review Visibility

**AI only (8)**

- TRUST-006 Customer Logos
- TRUST-007 Founder Visibility
- TRUST-008 Team Transparency
- TRUST-009 Security Messaging
- TRUST-010 Trust Signal Placement
- TRUST-011 Authenticity Indicators
- TRUST-013 Proof Over Claims
- TRUST-015 Risk Reduction Messaging

**Rollup (1)**

- TRUST-004 Social Proof Availability

## Design & Brand Quality (15 rules, 1 count toward the score)

**Code (4)**

- DESIGN-004 Visual Hierarchy
- DESIGN-005 CTA Emphasis
- DESIGN-008 Component Consistency
- DESIGN-010 Spacing Rhythm

**Code + AI (2)**

- DESIGN-001 Typography Hierarchy*
- DESIGN-002 Typography Consistency

**AI only (7)**

- DESIGN-003 Font Pairing Quality
- DESIGN-006 Color Consistency
- DESIGN-007 Color Simplicity
- DESIGN-009 Layout Consistency
- DESIGN-011 Icon Consistency
- DESIGN-012 Brand Consistency
- DESIGN-015 Visual Balance

**Person (1)**

- DESIGN-014 Visual Distinctiveness

**Rollup (1)**

- DESIGN-013 Design Maturity

## Conversion Readiness (16 rules, 1 count toward the score)

**Code (5)**

- CONV-001 Primary CTA Clarity
- CONV-002 CTA Visibility*
- CONV-003 CTA Consistency
- CONV-004 CTA Hierarchy
- CONV-012 Conversion Path Continuity

**Code + AI (2)**

- CONV-006 Field Count Optimization
- CONV-014 Trial Visibility

**AI only (6)**

- CONV-005 Form Friction
- CONV-007 Pricing Clarity
- CONV-008 Offer Clarity
- CONV-009 Objection Handling
- CONV-010 Value Reinforcement
- CONV-016 Primary Action Clear, Labelled And Honest

**Person (2)**

- CONV-013 User Motivation Alignment
- CONV-015 Conversion Confidence

**Rollup (1)**

- CONV-011 Trust Before Conversion

## Performance (11 rules, 7 count toward the score)

**Code (9)**

- PERF-001 Largest Contentful Paint*
- PERF-002 Cumulative Layout Shift
- PERF-003 Interaction To Next Paint*
- PERF-004 Image Optimization*
- PERF-005 Font Optimization*
- PERF-006 JavaScript Efficiency*
- PERF-007 CSS Efficiency
- PERF-008 Render Blocking Assets*
- PERF-009 Third-Party Script Impact*

**AI only (1)**

- PERF-011 The First Thing Visitors Wait For Is Main Content

**Rollup (1)**

- PERF-010 Mobile Performance

## Differentiation & Design Maturity (12 rules, 1 count toward the score)

**Code (9)**

- DIFF-001 Template Similarity Detection*
- DIFF-002 Visual Distinctiveness
- DIFF-003 Brand Memorability
- DIFF-004 Dashboard Sameness
- DIFF-005 Layout Originality
- DIFF-006 Visual System Originality
- DIFF-007 Information Hierarchy Differentiation
- DIFF-008 Trust Through Design
- DIFF-009 Feature Grid Saturation

**AI only (2)**

- DIFF-011 Owner-Specified Brand Cues Present
- DIFF-012 A Specific Differentiator Is Stated

**Rollup (1)**

- DIFF-010 Visual Commodity Risk
