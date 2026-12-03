# Security spec: Build 1 (passive checks, masking, fixes, reports)

Status: draft for review. Standing rules are in CLAUDE.md. This file is the check catalog and acceptance criteria.

## Scope
In scope: passive security and privacy checks on any public URL, the masking and fingerprint layer they depend on, the fix library, and the report format.
Out of scope (Build 2): ownership verification changes, anything that queries a customer's database, storage or private endpoints, fixed-path probes, signed-in or cross-user testing.
Cut and not to be built: SAF-2 to SAF-5 (library advisories, bot-protection signal, emails and phones in text as a safety check, unknown-host scripts). No CAPTCHA recording.

## Principles
- Passive and read-only. GET, HEAD and OPTIONS only. The network guard aborts everything else.
- Observed, inferred or not checked on every finding.
- Verdicts: "Exposure found", "No exposure found in checks run", "Could not check".
- Mask before storage, logs, model requests, exports, alerts, screenshots and fixes. Keep a keyed HMAC fingerprint for rescan matching. Fail closed.
- Existing IDs stay canonical (see crosswalk). The brief's labels (SEC-1, ACC-1 and so on) are document labels only and must not appear in code.

## Check catalog and crosswalk
IDs match the checks built on `build1-dev`. SEC-001 to SEC-010 are in src/tracks/security.json, SEC-011 to SEC-014 (the Launch check) in packages/security-exposure, TRUST-001 to TRUST-003 in src/rules/trust.json. Existing IDs are reused unchanged; a different meaning gets a new ID.

| Label | Check | Canonical ID | Status |
|---|---|---|---|
| SEC-1 | Secret keys in HTML, scripts, inline JSON, advertised source maps | SEC-015 | new |
| SEC-2 | Paid-API credentials and direct provider calls in observed browser requests | SEC-016 | new |
| SEC-3 | Versioned, tested pattern list (separate from the SEC-011 list) | SEC-015, SEC-016 | new |
| EXP-1 | /.env, /.git/config fixed paths | SEC-012 | exists, Tier 2 (Build 2) |
| EXP-2 | Source maps advertised by the page's own scripts | SEC-017 | new |
| EXP-3 | Admin or debug routes listed in links, sitemap.xml or robots.txt | SEC-018 | new |
| EXP-4 | Directory listings and API docs seen in observed traffic | SEC-019 | new |
| TRN-1 | HTTPS reachable, mixed content | SEC-001, SEC-007 | exists, reuse |
| TRN-1 | HTTP redirect, certificate validity and expiry | SEC-020 | new |
| TRN-2 | Hardening headers (suggestions, Low at most) | SEC-002 to SEC-006 | exists, reuse |
| TRN-2 | Permissions-Policy | SEC-021 | new |
| TRN-3 | CORS from observed response headers only | SEC-022 | new |
| ACC-1 | Auth pages served and posted over HTTPS | SEC-023 | new |
| ACC-2 to ACC-7 | Password fields, cookies before sign-in (names and flags), tokens in URLs, public user data, sign-in providers, not-checked list | SEC-024 to SEC-029 | new |
| PAY-1, 2 | Key mode mix, raw card inputs vs provider elements | SEC-030, SEC-031 | new |
| PAY-3 | Payment pages over HTTPS, scripts on payment pages | SEC-032 | new |
| PAY-4, 5 | Client price signals, not-checked list | SEC-033, SEC-034 | new |
| PRV-1, 2 | Trackers before consent, cookies before consent | SEC-035, SEC-036 | new |
| PRV-3 | Form destinations | SEC-037 | new |
| PRV-4 | Privacy policy, terms, contact details | TRUST-001 to TRUST-003 | exists, reuse |
| PRV-5 | Personal data in URLs or page text | SEC-038 | new |
| PRV-6 | Third-party script, style and font inventory, integrity present or not | SEC-039 | new |
| PRV-7 | Replay or analytics scripts on pages with forms or payment fields | SEC-040 | new |
| PRV-8 | Consent control detected, not judged | SEC-041 | new |
| SAF-1 | Clickjacking exposure on sign-in and payment pages (the scanned page itself stays SEC-005) | SEC-042 | new |

## Check rules (summary)
Secrets (SEC-015, SEC-016)
- Flag: Stripe sk_live_ and rk_live_ (sk_test_ and rk_test_ at lower severity), OpenAI sk-, AWS AKIA, GitHub ghp_ and github_pat_, Supabase sb_secret_, any JWT with role claim service_role, private key blocks, database connection strings with passwords.
- No entropy rule (decided: too many false positives).
- Never flag the items listed in CLAUDE.md.
- Pattern list is versioned. A test fails if a listed prefix changes without a test update.

Account surface (passive only, no sign-in, no sign-up, zero POSTs)
- Login, signup and reset pages over HTTPS. Password fields use type=password and never appear in GET forms or URLs.
- Cookies set before sign-in: name, domain, Secure, HttpOnly, SameSite only. Never values.
- Tokens, emails or IDs in URLs; localStorage key names only (mask values).
- Other users' personal data in public HTML or observed public API responses: detect by pattern, count, mask, never store.
- ALWAYS "not checked" with a verify-with-your-builder prompt: password rules, rate limiting, lockout, email verification, session expiry, reset flaws, user enumeration, MFA.

Payment
- Live and test keys mixed on one page; test publishable key on a live-looking site.
- Raw card-number inputs in the site's own DOM (High, inferred) vs provider-hosted page or iframe.
- Client-supplied price signals (unit_amount, price_data): inferred, low confidence.
- ALWAYS "not checked" with a verification prompt: webhook signature verification, server-side price enforcement, access before verified payment, refunds, duplicate charges.

Privacy (observations, not legal conclusions)
- What loaded or was set before any consent interaction. Cookie names, domains, flags, lifetimes only.
- Forms that collect personal data and where they post.
- Privacy policy, terms and contact: found or not found.

## Finding object
Check ID, plain title, masked evidence, location, label (observed, inferred, not checked), severity with its rule, one-sentence impact with no exaggeration, confidence, keyed HMAC fingerprint, first_seen, rescan_state, fix.

Rescan states: fixed, still_present, could_not_verify, and a new-since-last-scan state for page findings ("newly broken"), to be added in its own commit with its own test.

## Fix object (every finding)
- owner_actions: ordered steps only the owner can do.
- builder_prompt: Lovable first, generic fallback. Names the observed file or request (masked). Never generic advice.
- constraints: what must not change.
- risk_note: what could break and what to retest.
- verify: the rescan rule.
- fix_type: prompt_fixable, owner_action_required, or both.

Fix rules
1. Credentials: rotate first at the provider, then move the call into a server function that reads the key from stored secrets and checks the caller, then redeploy, then confirm the new value is absent from client assets and the old one fails, then review provider logs. Removing code alone is never presented as a fix.
2. Fixes never contain a real secret.
3. Fixes are text only. Avara never edits a customer's site or keys.
4. Every check ID has a template, including the verify-with-your-builder prompts.

## Report format
Top verdict (three allowed labels). Coverage summary: checks run, skipped with reason, not testable. Findings by severity with fixes. A "Before you publish" list of owner actions not detectable from outside. Footer: "Automated checks find a share of issues. This is not a security audit, not a PCI assessment, and not legal advice." Rescans show Fixed, Still open, Newly broken or Could not verify. Security regressions sort first.
Every report states: "Not checked: database and storage exposure (requires ownership verification)".
Leaked-secret findings: anonymous users see the type and count only. Location and masked evidence appear after ownership is verified.
Report components are being changed by the dashboard redesign. The report-format commit waits for that merge.

## Acceptance tests
1. Fake sk_live_ fixture: Critical finding. Raw key absent from storage, model requests, logs, exports, screenshots, alerts and fix text.
2. rk_live_ flagged. pk_live_, sb_publishable_, legacy anon JWT and placeholders are not.
3. service_role JWT and sb_secret_ always masked and reported.
4. Build 1 never requests /.env or /.git paths (assert zero such requests in passive mode).
5. Cookie names and flags stored; no cookie values. Tokens in URLs are masked.
6. Raw card-input fixture flagged. Provider-iframe fixture not.
7. Zero POST requests to login or signup pages. No account created.
8. Redaction failure or timeout stores nothing and the scan fails safe.
9. Same raw key gives the same fingerprint across scans and a different one after key rotation.
10. No report text contains "secure", "safe", "compliant" or "protected" as a verdict.
11. Every finding type has a complete fix object. Credential fixes list rotation first.
12. Rescan states correct for fixed, unchanged, newly introduced and could-not-compare.
13. Pattern-list test fails if a prefix changes without a test update.
14. Every report includes the not-checked list.
15. Idempotence: masking and scanning twice give identical stored results.
16. Anonymous and Free users cannot read other reports or unlock extra findings through APIs, exports or shared links.
17. Network guard: zero non-GET/HEAD/OPTIONS from the scanner, Lighthouse path, web workers and WebSockets. Cross-origin GET with custom headers still succeeds through preflight.
18. Coverage matrix lists every new ID.

## Commit and review plan
- P (done, review): network guard and click denylist.
- Follow-up: cover saved journeys and WebRTC in the same guard, or disable replay on non-owned sites.
- Batch A: patterns, redaction (timeout, fail closed, HMAC), fingerprint migration, boundary masking, outgoing requests.
- Batch B: screenshots (withhold only on detected, unrewritable secrets; try detection inside frames and open shadow roots), scrub script (written and tested, never run without approval).
- Batch C: checks by group, page-finding comparison states, regenerated coverage matrix.
- Batch D: fix templates, then report format after the redesign merges.

## Known limits (disclose in product)
Secrets in canvases, images or closed shadow roots cannot be detected. Saved journeys and WebRTC are not yet covered by the guard. Sites that read content by POST may render partially and are reported as limited. Word-based denylists skip some harmless buttons.
