# Site ownership proof (Launch check)

A project proves it controls its live address's **origin** with a token tied to that project and origin. Only an owner or admin on a paid plan can ask.

Only these count (`lib/security/ownership-proof.ts`):
- `<meta name="avara-site-verification" content="…">` as a real child of `<head>`, read with an HTML parser, on the **home page** of exactly that origin, answering 200. A redirect may stay on the origin, never leave it;
- or `/avara-verification.txt` at exactly that address, containing only the token.

Refused: another site reached by a redirect, any other page, the page body, comments, scripts, error pages. If the address now leads elsewhere, the message says where.

**Re-checked before every Launch check:** the extra requests run only if the proof is still on the live site then (8 seconds at most). If it cannot be confirmed, that run stays passive and says why; the stored record is kept.

**Not covered:** the "verified" label on project pages shows the stored record, not a live check. Proof is not tied to a workspace. A home page that redirects to a visitor's page on the same site, or a site that lets others write into `<head>` or upload that file, can still be claimed.
