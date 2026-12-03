// Proof that a workspace controls a site. The token is derived from the workspace and the address, so it needs no storage of its own, and it cannot be reused by another workspace or for
// another address. It is public by design (it goes on the site or in DNS). Proof is stored as method and time (and who confirmed it) only, and is read again from the site before it is used.
import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { getDb, schema } from '../db/index.ts';
import { appSecret } from '../app-secret.ts';
import { findProof, originOf, type Method, type Proof } from './ownership-proof.ts';

export { originOf };
export const ownershipToken = (organizationId: string, origin: string) => 'avara-verify-' + crypto.createHmac('sha256', appSecret()).update(`ownership:${organizationId}:${origin}`).digest('base64url').slice(0, 24);
export const metaTag = (token: string) => `<meta name="avara-site-verification" content="${token}">`;

/** Looks for this workspace's token on the live site (lib/security/ownership-proof.ts says what counts). */
export async function checkOwnership(organizationId: string, liveUrl: string): Promise<Proof> {
  const origin = originOf(liveUrl);
  return findProof(liveUrl, origin ? ownershipToken(organizationId, origin) : '');
}

/** Whether this workspace has confirmed exactly this origin before. It does not read the site: anything that acts on ownership calls checkOwnership as well. */
export async function isVerified(organizationId: string, origin: string | null): Promise<boolean> {
  if (!origin) return false;
  const t = schema.siteVerifications;
  const [r] = await (await getDb()).select({ id: t.id }).from(t).where(and(eq(t.organizationId, organizationId), eq(t.origin, origin)));
  return !!r;
}
export async function recordVerification(organizationId: string, origin: string, method: Method, userId: string) {
  const t = schema.siteVerifications; const now = new Date();
  await (await getDb()).insert(t).values({ organizationId, origin, method, verifiedBy: userId }).onConflictDoUpdate({ target: [t.organizationId, t.origin], set: { method, verifiedBy: userId, verifiedAt: now } });
}
