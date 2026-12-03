// Single source for plan names, prices and what each plan unlocks. Used by the pricing section,
// the upgrade page and the locked report views, so copy and entitlements cannot drift apart.
// Prices are placeholders until billing is connected.
export type PlanId = 'free' | 'site' | 'agency';
// The ONE entitlement policy. Every place that decides what a plan runs, shows or lets someone save asks here: the scan job (what runs),
// reports and exports (what is shown), and every direct API and dashboard action (what can be saved or started).
//   full_report   every finding, evidence, screenshots, exports            ai_checks        AI review and AI fix wording
//   exposure_checks  Launch check: leaked keys, public files, open tables
//   saved_flows   journeys, discovery, preview-vs-published comparisons, deployment trigger (one gate: they share one engine)
//   share_links, team_members   Agency only.
// Free (and an anonymous scan, which is a Free scan) reviews ONE page across every built-in category (lab performance included), with no AI and no journey jobs.
// "One finding" limits what a Free report reveals, never what is measured.
export type Feature = 'full_report' | 'share_links' | 'team_members' | 'ai_checks' | 'saved_flows' | 'exposure_checks';

export const PLAN_FEATURES: Record<PlanId, Feature[]> = {
  free: [],
  site: ['full_report', 'ai_checks', 'saved_flows', 'exposure_checks'],
  agency: ['full_report', 'share_links', 'team_members', 'ai_checks', 'saved_flows', 'exposure_checks'],
};

/** The categories a scan measures, by id (src/rules/_manifest.json). Every plan, Free and anonymous included, measures all of them: a Free report reveals one finding,
 *  but the page is reviewed in full. What Free never runs is AI and journey jobs (see PLAN_FEATURES). */
export const ALL_CATEGORIES = ['product_clarity', 'ux_workflow', 'mobile', 'accessibility', 'trust', 'design', 'conversion', 'performance', 'differentiation'] as const;
export type ScanScope = { plan: PlanId; included: string[]; outside: string[]; performance: boolean; ai: boolean; exposure: boolean };
/** What a scan of this plan measures. `outside` is kept for scans made under the earlier Free scope (their rules are recorded `outside_plan`); it is empty now. */
export function scanScope(plan: PlanId): ScanScope {
  return { plan, included: [...ALL_CATEGORIES], outside: [], performance: true, ai: hasFeature(plan, 'ai_checks'), exposure: hasFeature(plan, 'exposure_checks') };
}
export const OUTSIDE_PLAN_REASON = 'Outside the Free plan.';
// Sites and clients a workspace can hold. Enforced when adding them (app/actions.ts).
export const LIMITS: Record<PlanId, { sites: number; clients: number }> = { free: { sites: 1, clients: 1 }, site: { sites: 1, clients: 1 }, agency: { sites: 15, clients: 15 } };
/** Published limit: how many distinct journeys one URL submission replays (automatic discovery and replay, no clicks). Free and anonymous start none. Discovery itself stops at 12. */
export const JOURNEYS_PER_SCAN: Record<PlanId, number> = { free: 0, site: 5, agency: 8 };
export const journeyCap = (p: PlanId) => Number(process.env.AUTO_JOURNEYS_MAX) || JOURNEYS_PER_SCAN[p];
export const hasFeature = (p: PlanId, f: Feature) => PLAN_FEATURES[p].includes(f);

/** The comparison rows on each pricing card. They describe what the plan policy above actually does; test/plan-policy.mjs checks the two agree. */
export const PLAN_ROWS: { label: string; values: Record<PlanId, string> }[] = [
  { label: 'Checks that run', values: { free: 'One page, every built-in category, no AI', site: 'Every category, plus AI-assisted checks', agency: 'Everything in Creator, per client' } },
  { label: 'AI-assisted checks', values: { free: 'Not included', site: 'Included · Reviews messaging clarity, UX, design, trust and conversion', agency: 'Included for every client project · Same AI-assisted checks as Creator' } },
  { label: 'Launch check and journeys', values: { free: 'Not included', site: 'Included · Replays up to 5 journeys per scan with no clicks, plus the Launch check', agency: 'Up to 8 journeys per scan, for every client project' } },
  { label: 'Fixes and evidence', values: { free: 'Counts and the top finding with its evidence; a free account unlocks one fix for your builder', site: 'All fixes and evidence, with rescan', agency: 'All fixes and evidence, plus shareable client reports' } },
];
export const PLANS: { id: PlanId; name: string; price: string; period: string; summary: string; tagline: string; features: string[]; ongoing?: string }[] = [
  { id: 'free', name: 'Free instant check', price: '$0', period: 'no account needed', tagline: 'Check one page and fix the biggest problem first.',
    summary: 'Review one page across every category, see the top finding with its evidence, and unlock one fix for your builder with a free account.',
    features: ['One page per scan, desktop and phone', 'Every built-in category measured, no AI and no journey jobs', 'Page score and a result for each category', 'Counts by category and severity', 'The top finding with its evidence', 'A free account unlocks one fix for your builder on the same report', 'Rescan to check the fix'] },
  { id: 'site', name: 'Creator / Startup', price: '$19', period: 'per site, per month', tagline: 'For your own site: every finding and fix, after every release.',
    summary: 'Every finding and fix for your site, plus the Launch check, AI-assisted checks, and every journey found on the page replayed on each scan. Today Avara checks one public page per scan. Whole-site scanning is planned.',
    features: ['Everything in Free, plus AI-assisted checks', 'Exact elements pinned on desktop and mobile screenshots', 'Full reports with all three fix formats', 'Launch check for leaked keys, public files and open tables', 'Journeys: one URL finds and replays every public journey, with no clicks; save, watch and compare staging with live', 'Mark false positives “not an issue”, with notes that carry over to later scans', 'CSV and SARIF exports'],
    ongoing: 'Rescan after every release, see new issues as soon as they appear, and keep your team\'s review decisions.' },
  { id: 'agency', name: 'Agency Pro', price: '$149', period: 'per month, up to 15 sites', tagline: 'For client work: every site, with reports you can share.',
    summary: 'Show each client what you found, what changed and what still needs work.',
    features: ['Everything in Creator / Startup', 'Client and site workspaces, with team roles', 'Read-only client links with your name and colour (logo coming soon)', 'Shared review decisions across scans'] },
];
export const planName = (p: PlanId) => PLANS.find((x) => x.id === p)!.name;
