// A non-reversible, keyed fingerprint of a secret, so a rescan can tell "the same key is still there" from "it was rotated" without ever keeping the key.
// HMAC-SHA256 with a key derived (HKDF) from the app secret; the same value in a different pattern gives a different fingerprint. Rotating SUGAM_SECRET changes every fingerprint,
// and the next comparison then reads "could not compare". The version prefix lets a later scheme tell the two apart.
import crypto from 'node:crypto';
import { appSecret } from '../app-secret.ts';

export const FINGERPRINT_VERSION = 'fp1';
export const deriveFingerprintKey = (secret: string): Buffer => Buffer.from(crypto.hkdfSync('sha256', secret, 'avara', 'secret-fingerprint-v1', 32));
export const fingerprintWith = (key: Buffer, patternId: string, raw: string) => `${FINGERPRINT_VERSION}_${crypto.createHmac('sha256', key).update(`${patternId}\0${raw}`).digest('base64url')}`;
export const secretFingerprint = (patternId: string, raw: string) => fingerprintWith(deriveFingerprintKey(appSecret()), patternId, raw);
