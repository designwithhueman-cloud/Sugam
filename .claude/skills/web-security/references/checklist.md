# Web security: review checklist

A review aid in our own words. The rule files decide: nothing here adds a finding, changes a score or replaces a rule.

## Response headers (suggestions, from observed headers only)
- Transport: HTTPS, with Strict-Transport-Security. (SEC-001, SEC-002, SEC-007)
- Content-Security-Policy present; is it so broad that it limits nothing? (SEC-003)
- nosniff, framing control and a referrer policy. (SEC-004, SEC-005, SEC-006)
- Obsolete headers such as Expect-CT are not advised.
- A header's presence does not show that the policy is right.

## Third parties, links and forms
- Pinned third-party scripts, protected new-tab links, forms that post over HTTPS. (SEC-008, SEC-009, SEC-010)

## Secrets (SEC-011)
- A secret in anything sent to the browser is already public.
- The first fix step is rotation at the provider; moving or deleting code alone does not close it.
- Then keep it server-side, give it only the access it needs, and review the provider's logs.
- Public-by-design keys are not leaks.

## Exposure (SEC-012 to SEC-014)
- A finding needs the expected content, not just a successful status.
- Report names and counts, never contents.

## Before writing any wording
- Observed, inferred or not checked? Which of the three allowed verdicts? What was not checked?

## Data access (planned data-store checks)
- Row Level Security: is it enabled on exposed tables, and do grants and policies together limit what an anonymous caller reads?
- Study attack techniques only to understand a finding. Never run them against a site: Avara reads, it does not probe.

## Read the originals
- OWASP, HTTP Security Response Headers Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html
- OWASP, Secrets Management Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html

## Further reading (opened 2026-12-01; read in outline)
- OWASP Top 10: https://top10.owasp.org/
- Supabase, Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- PortSwigger Web Security Academy (training labs): https://portswigger.net/web-security
