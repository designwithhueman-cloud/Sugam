# Performance: review checklist

A review aid in our own words. The rule files decide: nothing here adds a finding, changes a score or replaces a rule.

## Order of work
1. State how it was measured. Lab and field numbers are different things and are never mixed.
2. Pick the metric that is actually poor; look only at causes of that metric.
3. Name the element or resource responsible.
4. Make one change, measure again under the same conditions. A lab gain is not yet a real-visitor gain.

## Largest paint (PERF-001, PERF-004, PERF-008, PERF-011)
- Which element is it: image, text block or background? Is it discovered early and not lazy-loaded?
- Is the server slow, or is something blocking rendering? Is the image sized and compressed for where it shows?

## Layout shift (PERF-002)
- Do images, embeds and late content have space reserved? Do fonts swap without moving text? (PERF-005)

## Response to input (PERF-003)
- Is the main thread busy with long tasks or third-party scripts? (PERF-006, PERF-009)
- Without real interaction data this is "could not verify".

## Variation
- Scores move between runs for reasons outside the page (network, machine, ads, experiments). Compare more than one run before calling a regression.

## Read the originals
- web.dev, Web Vitals: https://web.dev/articles/vitals
- Chrome, Lighthouse performance scoring: https://developer.chrome.com/docs/lighthouse/performance/performance-scoring

## Further reading (opened 2026-12-01; read in outline)
- web.dev, Learn Performance (critical path, resource hints, images, fonts): https://web.dev/learn/performance
- DebugBear blog (case-based breakdowns; a vendor blog): https://www.debugbear.com/blog
