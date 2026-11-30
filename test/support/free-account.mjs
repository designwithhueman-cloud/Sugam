// Test helpers for the Free signup-to-fix path. An anonymous report shows the top finding with its evidence but WITHHOLDS the fix; signing up claims that same report and opens
// one fix. Tests that read the fix (copy buttons, the builder picker, layout) therefore sign up first, exactly as a visitor would.
import crypto from 'node:crypto';
const unique = () => ({ email: `free-${Date.now()}-${crypto.randomBytes(3).toString('hex')}@example.com`, pw: crypto.randomBytes(12).toString('base64url') });
/** Creates a Free account in this browser context and lands on `next` (default: wherever sign-up sends a new account). */
export async function signUp(page, base, next) {
  const { email, pw } = unique(); await page.goto(`${base}/signup${next ? `?next=${encodeURIComponent(next)}` : ''}`);
  await page.fill('input[name=email]', email); await page.fill('input[name=password]', pw); await page.getByRole('button', { name: /Create account/ }).click();
  await page.waitForURL((u) => u.pathname !== '/signup', { timeout: 30000 }); return { email, pw };
}
/** On an anonymous report page: sign up and come back to the SAME report, which now opens its one fix. */
export async function ownThisReport(page, base) {
  const id = page.url().match(/\/scans\/([0-9a-f-]{36})/)[1]; await signUp(page, base, `/scans/${id}`);
  if (!page.url().includes(`/scans/${id}`)) await page.goto(`${base}/scans/${id}`); return id;
}
/** A signed-in person who scans from the home page lands on their project overview; the report is one step further. */
export async function toScanPage(page, base) {
  await page.waitForURL(/(\/scans\/|[?&]scan=)/, { timeout: 60000 }); const m = page.url().match(/[?&]scan=([0-9a-f-]{36})/); if (m) await page.goto(`${base}/scans/${m[1]}`);
}
