# Security spec: Build 2 (ownership and data-store checks)

Status: draft. Waits for Build 1 review and merge. Standing rules are in CLAUDE.md.

## Scope
1. Ownership verification (the flaw fix is already underway; see docs/ownership.md).
2. Ownership-gated checks that touch a customer's data stores.
3. A design note only for cross-user isolation testing. No code.
Out of scope: writes of any kind, signed-in testing, any change to Build 1 behavior.

## Decisions
- Ownership proof is bound to the workspace AND a specific origin. A single user gets an implicit personal workspace.
- Only owners and admins can verify. Record who verified, for audit. Removing that member does not invalidate proof unless the re-check fails.
- Proof is re-checked at scan time, including scheduled runs. Stale, removed or mismatched proof means unproven. Fail closed.
- Subdomains do not inherit a parent's proof unless approved separately.
- No Supabase storage-listing POST. Listing is shown as "Not checked" with a verify-with-your-builder prompt.
- Row-count bucket uses HEAD (no body). One row is read only when a table is confirmed open and the schema is unavailable. It is held in memory only and never logged, stored, sent to a model, or placed in an error message.
- Paid plans only for now. Revisit after per-scan cost is measured.

## Ownership verification rules
- Methods: well-known file, DNS TXT record, or meta tag in the root document's head.
- The final URL's origin must equal the claimed origin. No following redirects to a different host. The tag is accepted only on the root document, not on any path or anywhere in the body.
- Known gap: a site that lets users publish their own HTML on the same origin can still be "proved" by a user. Prefer well-known file or DNS for such origins.
- Store method and timestamp only, never a secret.
- Existing verifications created before the flaw fix are revoked and must be re-verified.
- Enforce server-side at every boundary: UI, API, worker, scheduler.
- Define behavior when a site moves to another workspace.

## Tier 2 checks
| Check | Canonical ID | Rule |
|---|---|---|
| Leaked keys (ownership-gated depth) | SEC-011 | Existing Launch check. Unchanged except ownership re-check each run |
| Fixed-path probes (/.env, /.git/config, backups) | SEC-012 | Flag only if the body matches expected content. A bare 200 or HTML error page is not a finding |
| Guessed and advertised source maps | SEC-013 | Source content present |
| Open Supabase tables | SEC-014 | Anonymous read with the publishable key. Store table name, up to 8 column names, row-count bucket (0, 1-10, 11-100, 100+). Never values |
| Public storage buckets | new (TBD) | Known object URLs only. Listing is Not checked. Filenames only, never contents |
| Unauthenticated endpoints from observed traffic | new (TBD) | GET only, per-host rate limit, hard request cap, no fuzzing, no guessed paths |
| Write-open policies | not attempted | Report not checked unless the owner supplies policy metadata, which is then evaluated statically |

Limits: per-scan request cap, timeout, kill switch. If a cap is hit, report partial coverage with the reason.

## Fixes (extend the Build 1 fix object)
- Open table: enable row-level security on every table in the public schema, add per-operation policies scoped to the owning user, no `using (true)` on user data, list each table and policy created. Risk note: enabling row-level security blocks API access until policies exist, so retest signed-in flows.
- Public bucket: remove the public listing policy (file links keep working) or make the bucket private and add policies on the storage objects table. Storage policies are separate from table policies.
- Exposed endpoint: add caller verification and restrict returned fields.
- Never run SQL on a customer's project. Fixes are text only.
- Leaked keys: rotate first, then move server-side, redeploy, confirm, review provider logs.

## Report additions
Per-store coverage line (tables, buckets, endpoints checked, caps hit). Footer: "These checks use only anonymous read access. They do not test signed-in access rules." Never "secure" or "safe".

## Cross-user isolation: design note only
Two owner-provided staging accounts, synthetic data, isolated sessions, cleanup, explicit authorization, and verdict wording. List open questions. Do not implement.

## Acceptance tests
1. Tier 2 checks never run without valid ownership; the report lists them as not checked.
2. Removing, expiring or mismatching proof stops Tier 2 on the next scan.
3. The 8 false-proof cases (redirect to another host, off-path tag, tag in user content and similar) are rejected. Reproducing test: test/ownership-proof.mjs.
4. The table check stores column names and a count bucket, never rows (fixture-row tests stay).
5. The bucket check stores filenames, never contents.
6. No request in the suite uses a write method or a listing POST (assert on recorded traffic).
7. No fix, log, model request, export, alert or screenshot contains row or file data.
8. A request cap or timeout gives partial coverage with a reason, not a clean verdict.
9. Publishable and anon keys are never reported as leaks.
10. Verdicts never say "secure" or "safe".
11. Rescan shows Fixed, Still open, Newly broken and Could not verify for these findings.
12. A user cannot trigger Tier 2 on a site they do not own through any API route.
13. Redaction failure stores nothing and the scan fails safe.
14. The Launch check re-verifies ownership before every run, including scheduled runs.

## Commit plan
Ownership model, ownership enforcement and revocation, table check, bucket check, endpoint check, fix templates, report additions, isolation design note.

## Open questions
- Which ownership method ships first (suggest well-known file or meta tag; DNS is hardest for non-technical users).
- Behavior when a site moves between workspaces.
- Per-scan request volume and cost.
- Whether SEC-040 to SEC-042 from the earlier report belong anywhere.
