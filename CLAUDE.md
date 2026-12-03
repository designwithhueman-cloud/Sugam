# Avara: standing rules

Read this at the start of every session. Keep it short. Detail lives in docs/.

## Commands
- Full suite: `npm run test:all`
- Run one test file: `node --experimental-strip-types test/<name>.mjs` (for tests that need their own app server: `npm run build`, then `npm run test:all -- --only <name>`; the match is by substring)
- Typecheck: `node node_modules/typescript/bin/tsc --noEmit -p .`
- Lint: none configured (no lint script, config or linter in package.json)
- Run long suites under `caffeinate -dims`. Keep the Mac plugged in. Rerun any test that was mid-run during a sleep and record the rerun.
- Test ports are shared between sessions. Do not start a full suite while another session's suite holds the ports.

## Process (non-negotiable)
- For any task touching more than one file: propose exact files and acceptance tests first, then STOP and wait for approval.
- After each approved step report: files changed, tests run and results, uncertainties. Then stop.
- Approval is per step. Passing tests is not approval. Do not build ahead of what is approved.
- One concern per commit. No force push. No unapproved features.
- Secret-scan every staged diff before commit. Push only to the working branch, never main, and only when I say so.
- Per commit: targeted tests, typecheck, lint, secret scan. Per reviewed batch: one full `test:all` on the final SHA, exclusions listed.
- Do not guess. List uncertainties. Report failures honestly, including flaky ones.

## Stop and report immediately if
1. A test fails, or a previously green test changes.
2. A diff touches the Launch check (SEC-011 to SEC-014) or changes what an existing finding means.
3. A new request type, method or destination appears in a scan.
4. A secret-scan hit, or a raw secret appears in any fixture output.
5. Masking behavior changes (timeout, withheld screenshot, unmasked string).
6. Scores or rescan states change on the real-page set without an explanation.
7. A decision is needed from me.

## Security product rules
- READ-ONLY scanning. Scanning browsers send only GET, HEAD and OPTIONS. Never submit forms, create accounts or checkout sessions, send forged webhooks, or use or validate a discovered credential.
- Never click denylisted actions (buy, checkout, subscribe, send, delete and similar). Record them as "not activated" with the reason.
- Verdicts are only: "Exposure found", "No exposure found in checks run", "Could not check". Never "secure", "safe", "compliant" or "protected". Every report lists what was not checked.
- Label every finding observed, inferred or not checked. Deterministic code decides. A model may explain a finding but never decides it or raises severity.
- Detect on raw evidence, then mask before storage, logs, model requests, exports, alerts, screenshots and fixes. Fail closed if masking fails or times out.
- Never store secrets, cookie values, tokens, row contents, file contents or personal data.
- Never flag pk_live_, pk_test_, sb_publishable_, the legacy Supabase anon JWT, Supabase project URLs, or fixture placeholders.
- Data-store checks (tables, buckets, endpoints) and fixed-path probes (.env, .git, guessed source maps) run only with valid, current ownership proof.
- No legal conclusions. Privacy checks report what was observed, not compliance.
- Existing check IDs (SEC-001 to SEC-014, TRUST-001 to TRUST-003) are canonical. One ID = one rule. Extending an ID may add detections but must not change what its findings mean. If meaning changes, use a new ID.

## Where things are
- docs/security-spec-build1.md : passive checks, masking, fixes, reports
- docs/security-spec-build2.md : ownership and data-store checks
- docs/network-guard.md, docs/redaction.md, docs/ownership.md, docs/passive-checks.md : implementation notes
