# Passive security, safety and privacy checks (Build 1)

**State:** the checks exist as a library with tests. They are **not run by scans, stored or shown** yet: the fix templates and the report format come next.

- `scanner/observe.ts` reads a site: the page and up to four linked sign-in, sign-up, reset and payment pages, `robots.txt`, the sitemap, advertised source maps and debug or admin addresses found in those. Only GET, HEAD and OPTIONS; nothing is typed, clicked or submitted; no path is guessed.
- `packages/passive-checks/run.ts` turns that into results with the verdict **Exposure found**, **No exposure found in checks run** or **Could not check**. Low and informational items never make an exposure.
- Everything returned is masked as a whole (`mask.ts`); if that fails, nothing is returned. Secrets carry a keyed fingerprint (`lib/security/fingerprint.ts`).

## IDs
| ID | Checks |
|---|---|
| SEC-001 to SEC-007 (existing) | HTTPS, headers, mixed content. Not repeated here |
| SEC-008 to SEC-014 (existing) | unchanged, the Launch check included |
| TRUST-001 to TRUST-003 (existing) | contact, privacy policy, terms |
| SEC-015, 016 | secrets in pages, scripts and source maps; paid-API credentials sent by the browser |
| SEC-017 to 019 | published source maps; admin or debug pages; listings, API docs, debug endpoints |
| SEC-020 to 022 | HTTPS redirect and certificate; Permissions-Policy; cross-origin sharing |
| SEC-023 to 029 | sign-in pages, password fields, cookies, tokens in addresses, others' personal data, sign-in providers, what cannot be checked |
| SEC-030 to 034 | payment key modes, card fields, payment pages, browser-set prices, what cannot be checked |
| SEC-035 to 041 | trackers and cookies before consent, forms, personal data shown, third-party files, replay on form pages, consent control |
| SEC-042 | framing of sign-in and payment pages |

## Limits
- Fixed private files (`/.env`, `/.git`) and anything that queries a database or storage are not looked at.
- Reflected cross-origin headers are not tested; only headers seen on an ordinary visit.
- A `POST`-driven site loads less under the read-only guard.
- Secrets inside images, canvases or closed shadow roots are not detected.
- There is no entropy rule among the findings. A random-looking value beside a name like `secret`, `token` or `password` is hidden in this library’s output but never reported.
