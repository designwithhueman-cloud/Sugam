# Passive security checks

What runs by itself when a link is pasted, on every plan (anonymous, Free, Creator, Agency). Standing rules are in `CLAUDE.md`; the check catalog is `docs/security-spec-build1.md`.

## What starts, and when
`POST /api/scans`, a project scan (`app/actions.ts`) and a rescan each call `scheduleAutoSecurity(scanId)` (`lib/security/auto.ts`) right after the scan is created. There is no button. One row per scan in `scan_security`
(unique per scan), so a refresh, a retry or a second entry point cannot start another run. The row is claimed by one conditional update, runs one at a time in this process, and is picked up again after a restart
(`lib/startup.ts`). It runs beside the scan: a slow or failing security check never holds up the scan or the report.

## What it reads
- **SEC-011, secret keys in the site's code:** the home page and its scripts, GET only, through the same address guard as scans (private and metadata addresses are refused), with the existing size, time and file caps.
  It never asks for `/.env`, `/.git`, source maps or any guessed path.
- **SEC-001 to SEC-010:** read from the page signals the scan already collected (headers, mixed content, links, forms). They are saved on the same row when the scan finishes (`saveSecurityTracks`). No extra requests.
- **SEC-012 to SEC-014** (private files, source code, open tables) run by themselves only when ALL of these hold: the scan belongs to a project, the plan includes `exposure_checks`, the scanned URL's exact origin is proved for the
  project's workspace, and the proof is on the live site right now (re-checked every run, 8 s limit). They use the one shared check (`performExposureCheck`, `lib/security/service.ts`), which is also what the manual Launch check runs, and
  the run is kept in the Launch check history. Otherwise they are listed as "Not checked", with the reason (not on this plan, not proved yet, or "we could not confirm your verification line just now"). The proof is matched against the
  scanned URL's origin, never the project's saved address, so a project cannot lend its proof to another site; the workspace is read from the database at run time, so a moved project takes no proof with it.
  Kill switch: `AUTO_SECURITY_ACTIVE=off` stops the ownership checks everywhere. In a test run a proved scan made 26 requests to the site against 13 for an unproved one (the page, its scripts, and the fixed-path, source-map and table reads: GET only).
  Not covered yet: public storage buckets, unauthenticated endpoints and write access (the report says so); rescan comparison (Fixed / Still open / Newly broken) for these findings.

## What is stored and what is shown
Results are stored masked. After masking the result is checked again (`redactText` must change nothing); if either step fails nothing is stored and the check ends as "Could not check".
What a viewer reads is decided when it is read (`securityView`, `GET /api/scans/[id]/security`): anonymous, Free, and a paid site that is not proved see what was found and how many ("1 × Stripe live secret key").
Where a key is, and its masked preview, appear only on a plan that includes the ownership checks, once the site is proved. Access is the scan's own: a project member, the person who ran it, or the browser that started an anonymous scan.

## Verdicts
Only three: **Exposure found**, **No exposure found in checks run**, **Could not check**. Never "secure", "safe", "compliant" or "protected".
"Exposure found" comes from SEC-011 and from the transport checks (SEC-001, SEC-007, SEC-010). The other checks (hardening headers and similar) are suggestions and never make the verdict "Exposure found".
Any failure (site down, timeout, masking) is "Could not check", never a clean result. Every report lists what was not checked, and ends with: "Automated checks find a share of issues. This is not a security audit,
not a PCI assessment, and not legal advice."

## Tests
`test/auto-security.mjs` (server group). The network guard test and the standing probe cover the read-only rule for the scan's browsers.
