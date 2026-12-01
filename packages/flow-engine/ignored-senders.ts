// The senders a replay ignores when it asks "could a refused request explain this failure?".
//
// A replay only reads, so every POST is refused. When a step then fails, the step is reported as "could not check" instead of "failed", UNLESS the only things refused were beacons or
// requests to the services below. These measure visitors; they do not change what a visitor sees. Without this list, any site with analytics would never report a real breakage.
//
// TO AUDIT: one service per line. A host matches itself and its subdomains. Add a service only if refusing it cannot change the page. Never add a site's own host, a database, an
// authentication, payment, search or content service. test/flow-engine.mjs pins this list, so a change must be made in both places on purpose.
export const IGNORED_HOSTS: readonly string[] = [
  'google-analytics.com',     // Google Analytics
  'analytics.google.com',     // Google Analytics 4 collection
  'googletagmanager.com',     // Google Tag Manager
  'doubleclick.net',          // Google ads measurement
  'segment.io',               // Segment collection
  'segment.com',              // Segment
  'mixpanel.com',             // Mixpanel
  'posthog.com',              // PostHog
  'hotjar.com',               // Hotjar
  'hotjar.io',                // Hotjar collection
  'clarity.ms',               // Microsoft Clarity
  'sentry.io',                // Sentry error reports
  'plausible.io',             // Plausible
  'amplitude.com',            // Amplitude
  'fullstory.com',            // FullStory
  'facebook.com',             // Meta pixel
  'cloudflareinsights.com',   // Cloudflare Web Analytics
  'datadoghq.com',            // Datadog browser monitoring
  'vercel-insights.com',      // Vercel Analytics
];
/** Paths on the site's OWN host that are known measurement endpoints. */
export const IGNORED_PATH_PREFIXES: readonly string[] = [
  '/_vercel/insights',        // Vercel Analytics served from the site
];

/** Could refusing this request have changed what the visitor saw? Beacons, images and the like never; data requests and navigations, unless the receiver is listed above. */
export function mayMatter(url: string, resourceType: string): boolean {
  if (!['fetch', 'xhr', 'document'].includes(resourceType)) return false;
  let u: URL; try { u = new URL(url); } catch { return true; }
  if (IGNORED_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))) return false;
  return !IGNORED_PATH_PREFIXES.some((p) => u.pathname.startsWith(p));
}
