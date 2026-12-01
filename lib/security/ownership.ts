// Proof that the person running the extra checks controls the site. The token is derived from the project and the address, so it needs no storage
// of its own, and it cannot be reused for another project or another site. It is public by design (it goes in the page).
import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { getDb, schema } from '../db/index.ts';
import { appSecret } from '../claims.ts';
import { findProof, originOf, type Proof } from './ownership-proof.ts';

export { originOf };
export const ownershipToken = (projectId: string, origin: string) => 'avara-verify-' + crypto.createHmac('sha256', appSecret()).update(`ownership:${projectId}:${origin}`).digest('base64url').slice(0, 24);
export const metaTag = (token: string) => `<meta name="avara-site-verification" content="${token}">`;

/** Looks for this project's token on the live site (lib/security/ownership-proof.ts says what counts). */
export async function checkOwnership(projectId: string, liveUrl: string): Promise<Proof> {
  const origin = originOf(liveUrl);
  return findProof(liveUrl, origin ? ownershipToken(projectId, origin) : '');
}

export async function isVerified(projectId: string, origin: string | null): Promise<boolean> {
  if (!origin) return false;
  const [r] = await (await getDb()).select({ id: schema.siteVerifications.id }).from(schema.siteVerifications).where(and(eq(schema.siteVerifications.projectId, projectId), eq(schema.siteVerifications.origin, origin)));
  return !!r;
}
export async function recordVerification(projectId: string, origin: string, method: 'meta' | 'file', userId: string) {
  await (await getDb()).insert(schema.siteVerifications).values({ projectId, origin, method, verifiedBy: userId }).onConflictDoNothing();
}
