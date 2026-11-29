// Single source for plan names, prices and what each plan unlocks. Used by the pricing section,
// the upgrade page and the locked report views, so copy and entitlements cannot drift apart.
// Prices are placeholders until billing is connected.
export type PlanId = 'free' | 'site' | 'agency';
// The ONE entitlement policy. Every place that decides what a plan runs, shows or lets someone save asks here: the scan job (what runs),
// reports and exports (what is shown), and every direct API and dashboard action (what can be saved or started).
//   full_report   every finding, evidence, screenshots, exports            ai_checks        AI review and AI fix wording
//   performance   lab performance measurement (Lighthouse) and its checks    exposure_checks  Launch check: leaked keys, public files, open tables
//   saved_flows   journeys, discovery, preview-vs-published comparisons, deployment trigger (one gate: they share one engine)
//   share_links, team_members   Agency only.
// Free (and an anonymous scan, which is a Free scan) runs UX, design and accessibility checks only, plus the mobile checks that measure those outcomes.
export type Feature = 'full_report' | 'share_links' | 'team_members' | 'ai_checks' | 'saved_flows' | 'performance' | 'exposure_checks';

export const PLAN_FEATURES: Record<PlanId, Feature[]> = {
  free: [],
  site: ['full_report', 'ai_checks', 'saved_flows', 'performance', 'exposure_checks'],
  agency: ['full_report', 'share_links', 'team_members', 'ai_checks', 'saved_flows', 'performance', 'exposure_checks'],
};

/** The categories a scan measures, by id (src/rules/_manifest.json). Free: UX, design, accessibility and the mobile checks that measure those outcomes
 *  (target size, reflow, sticky bars covering the main action, forms, navigation). Everything else is outside the Free plan and is skipped before it runs. */
export const FREE_CATEGORIES = ['accessibility', 'ux_workflow', 'design', 'differentiation', 'mobile'] as const;
export const ALL_CATEGORIES = ['product_clarity', 'ux_workflow', 'mobile', 'accessibility', 'trust', 'design', 'conversion', 'performance', 'differentiation'] as const;
export type ScanScope = { plan: PlanId; included: string[]; outside: string[]; performance: boolean; ai: boolean; exposure: boolean };
/** What a scan of this plan measures. `outside` are skipped before execution and shown as "outside your plan", never as a failed or empty check. */
export function scanScope(plan: PlanId): ScanScope {
  const included = plan === 'free' ? [...FREE_CATEGORIES] : [...ALL_CATEGORIES];
  return { plan, included, outside: ALL_CATEGORIES.filter((c) => !included.includes(c)), performance: hasFeature(plan, 'performance'), ai: hasFeature(plan, 'ai_checks'), exposure: hasFeature(plan, 'exposure_checks') };
}
export const OUTSIDE_PLAN_REASON = 'Outside the Free plan.';
// Sites and clients a workspace can hold. Enforced when adding them (app/actions.ts).
export const LIMITS: Record<PlanId, { sites: number; clients: number }> = { free: { sites: 1, clients: 1 }, site: { sites: 1, clients: 1 }, agency: { sites: 15, clients: 15 } };
export const hasFeature = (p: PlanId, f: Feature) => PLAN_FEATURES[p].includes(f);

/** The comparison rows on each pricing card. They describe what the plan policy above actually does; test/plan-policy.mjs checks the two agree. */
export const PLAN_ROWS: { label: string; values: Record<PlanId, string> }[] = [
  { label: 'Checks that run', values: { free: 'UX, design and accessibility, with the mobile checks behind them', site: 'Free checks, plus performance, clarity, conversion, trust', agency: 'Everything in Creator, per client' } },
  { label: 'AI-assisted checks', values: { free: 'Not included', site: 'Included · Reviews messaging clarity, UX, design, trust and conversion', agency: 'Included for every client project · Same AI-assisted checks as Creator' } },
  { label: 'Launch check and journeys', values: { free: 'Not included', site: 'Included · Launch check, journeys, staging vs live', agency: 'Included for every client project' } },
  { label: 'Fixes and evidence', values: { free: 'Issue counts and one complete fix, with rescan', site: 'All fixes and evidence, with rescan', agency: 'All fixes and evidence, plus shareable client reports' } },
];
export const PLANS: { id: PlanId; name: string; price: string; period: string; summary: string; tagline: string; features: string[]; ongoing?: string }[] = [
  { id: 'free', name: 'Free instant check', price: '$0', period: 'no account needed', tagline: 'Check one page and fix the biggest problem first.',
    summary: 'Check one page for UX, design and accessibility problems and get your first fix.',
    features: ['One page per scan, desktop and phone', 'UX, design and accessibility checks, with the mobile checks that measure them, no AI', 'Page score and a score for each of those categories', 'Counts by category and severity', 'Your first fix: the exact element and the complete fix', 'Rescan to check the fix'] },
  { id: 'site', name: 'Creator / Startup', price: '$19', period: 'per site, per month', tagline: 'For your own site: every finding and fix, after every release.',
    summary: 'Every finding and fix for your site, plus performance, the Launch check, journeys and AI-assisted checks. Today Avara checks one public page per scan. Whole-site scanning is planned.',
    features: ['Everything in Free, plus performance, product clarity, conversion and trust checks', 'Exact elements pinned on desktop and mobile screenshots', 'Full reports with all three fix formats', 'Launch check for leaked keys, public files and open tables', 'Journeys: find, save and re-run what visitors do, compare staging with live', 'Mark false positives “not an issue”, with notes that carry over to later scans', 'CSV and SARIF exports'],
    ongoing: 'Rescan after every release, see new issues as soon as they appear, and keep your team\'s review decisions.' },
  { id: 'agency', name: 'Agency Pro', price: '$149', period: 'per month, up to 15 sites', tagline: 'For client work: every site, with reports you can share.',
    summary: 'Show each client what you found, what changed and what still needs work.',
    features: ['Everything in Creator / Startup', 'Client and site workspaces, with team roles', 'Read-only client links with your name and colour (logo coming soon)', 'Shared review decisions across scans'] },
];
export const planName = (p: PlanId) => PLANS.find((x) => x.id === p)!.name;
