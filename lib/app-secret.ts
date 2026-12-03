// The server's own secret: SUGAM_SECRET, else a random value kept in .data/secret. Used to sign claims and site-ownership tokens and to key secret fingerprints. No framework imports, so it
// loads in a plain Node process (jobs and tests) as well as in the app.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

let cached: string | null = null;
export function appSecret(): string {
  if (process.env.SUGAM_SECRET) return process.env.SUGAM_SECRET;
  if (cached) return cached;
  const p = path.join(/*turbopackIgnore: true*/ process.cwd(), '.data', 'secret');
  try { cached = fs.readFileSync(p, 'utf8').trim(); } catch { cached = crypto.randomBytes(32).toString('hex'); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, cached, { mode: 0o600 }); }
  return cached;
}
