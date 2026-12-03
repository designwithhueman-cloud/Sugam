# Site ownership proof (Launch check)

A project proves it controls its live address's **origin** with a token tied to that project and origin. Only an owner or admin on a paid plan can ask.

Only these count (`lib/security/ownership-proof.ts`):
- `<meta name="avara-site-verification" content="…">` as a real child of `<head>`, read with an HTML parser, on the **root document** of exactly that origin, answering 200. A redirect to another path or host does not count;
- the file `/.well-known/avara-verification.txt` at exactly that address, containing only the token;
- a DNS TXT record `avara-site-verification=<token>` on exactly that host name (https on the default port only).

Refused: another site or path reached by a redirect, any other page, the page body, comments, scripts, `<svg>`, `<template>`, error pages, a parent or child domain.

**Who it belongs to:** the workspace **and** the exact origin. Only an owner or admin can confirm. Subdomains, other schemes and other ports do not inherit. A project moved to another workspace takes no proof with it. Stored: origin, method, time and who confirmed; never the token. Records made before this rule were all removed (migration 0024).

**If your home page redirects** to another path (for example `/en/`), verify with the DNS TXT record or the `/.well-known/` file instead: neither depends on the root document's path.

**Re-checked before every Launch check:** the extra requests run only if the proof is still on the site or in DNS then (8 seconds at most). If it cannot be confirmed, that run stays passive and says why; the stored record is kept. There are no scheduled Launch checks.

**Not covered:** the "verified" label on project pages shows the stored record, not a live check. A site that lets others write into `<head>` or upload that file can still be claimed. The batch runner (`scripts/batch.ts`), a command an operator runs, takes ownership on the operator's word (`--allow-active`).

## Automatic runs
The ownership checks that start by themselves after a scan (`docs/passive-checks.md`) re-check the proof on the live site every time, exactly as the manual Launch check does. A removed or changed line, a moved project, or another origin means the checks do not run, and the report says why.
