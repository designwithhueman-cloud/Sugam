# Site ownership proof (Launch check)

A project proves it controls its live address's **origin** with a token tied to that project and origin. Only an owner or admin on a paid plan can ask.

Only these count (`lib/security/ownership-proof.ts`):
- `<meta name="avara-site-verification" content="…">` in the `<head>` of the **home page** of exactly that origin, answering 200. A redirect may stay on the origin, never leave it;
- or `/avara-verification.txt` at exactly that address, containing only the token.

Refused: another site reached by a redirect, any other page, the page body, comments, scripts, error pages. If the address now leads elsewhere, the message says where.

**Not covered:** proof is recorded once and not re-checked or revoked. Records made before this fix were accepted under looser rules and are unchanged.
