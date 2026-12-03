// Findings (the address stays /page-security): what the latest scan found on the page (design, UX, accessibility, performance), each finding opening its evidence, the
// builder-specific fix and the rescan in the report; then, clearly labelled and apart from them, the security checks. Says which checks ran,
// were skipped, or need the owner to confirm the site is theirs. The page score and the journeys are shown elsewhere and never merged in here.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth.ts';
import { projectAccess, canManage } from '@/lib/access.ts';
import { siteStats } from '@/lib/dashboard.ts';
import { loadReport } from '@/lib/report.ts';
import { buildView, type Item } from '@/lib/review-view.ts';
import { LEVELS } from '@/lib/levels.ts';
import { pageLabel } from '@/lib/overview.ts';
import { isVerified, metaTag, originOf, ownershipToken } from '@/lib/security/ownership.ts';
import { detailAllowed, latestRuns } from '@/lib/security/service.ts';
import { verdict } from '@/packages/security-exposure/index.ts';
import { ProjectHead, projectMain } from '@/components/dashboard/ProjectHead.tsx';
import { LaunchCheckPanel } from '@/components/dashboard/LaunchCheckPanel.tsx';
import { RescanButton } from '@/components/report/RescanButton.tsx';
import { DayDate, Panel, btnPrimary } from '@/components/dashboard/bits.tsx';
import { scanStates } from '@/lib/project-results.ts';
import { hasFeature } from '@/lib/plans.ts';
import { planForProject } from '@/lib/entitlements.ts';
import { cn } from '@/lib/utils.ts';
import { AccessibilityBreakdown } from '@/components/dashboard/AccessibilityBreakdown.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Findings | Avara' };
const h2 = 'text-[1.375rem] font-semibold tracking-tight text-ink';
const GROUPS: [string, RegExp][] = [['Design', /design|brand|trust|clarity|visual/i], ['UX and workflow', /ux|workflow|mobile|journey/i], ['Accessibility', /access/i], ['Performance', /perform|speed/i]];
const groupOf = (it: Item) => { const c = it.categories.join(' '); return GROUPS.find(([, re]) => re.test(c))?.[0] ?? 'Other'; };
const RAN: Record<string, string> = { ok: 'Ran', skipped: 'Skipped', failed: 'Did not finish' };
const CHECK: Record<string, string> = { mobile: 'Phone layout checks', workflow: 'Task and UX checks', review: 'Rule review', patchCheck: 'Test of the suggested repairs', performance: 'Performance', analysis: 'Cross-checks', verification: 'Rescan re-check', keyboard: 'Keyboard checks', axe: 'Accessibility rules' };

export default async function PageSecurity({ params }: { params: Promise<{ org: string; projectId: string }> }) {
  const { org, projectId } = await params;
  const user = await requireUser(`/app/${org}/projects/${projectId}/page-security`);
  const pa = await projectAccess(user, projectId); if (!pa) notFound();
  const p = pa.project; const base = `/app/${org}/projects/${p.id}`;
  const [s, states] = await Promise.all([siteStats(p.id), scanStates(p.id)]);
  const latest = s.latest; const report = latest ? await loadReport(latest.id) : null; const view = report ? buildView(report, report.locked ? 'free' : 'paid') : null;
  const items = view ? [...(view.primary ? [view.primary] : []), ...view.others].filter((i) => i.level !== 'review') : []; const review = view ? [...(view.primary ? [view.primary] : []), ...view.others].filter((i) => i.level === 'review') : [];
  const groups = [...GROUPS.map(([g]) => g), 'Other'].map((g) => [g, items.filter((i) => groupOf(i) === g)] as const).filter(([, l]) => l.length);
  const plan = await planForProject(projectId); const exposure = hasFeature(plan, 'exposure_checks');   // the one entitlement policy
  const origin = originOf(p.liveUrl); const verified = exposure ? await isVerified(pa.project.organizationId, origin) : false; const token = exposure && origin ? ownershipToken(pa.project.organizationId, origin) : null; const runs = await latestRuns(projectId, 2, await detailAllowed(projectId));   // every plan reads the passive result
  const href = (it: Item) => (latest ? `/scans/${latest.id}${it.issueId ? `?issue=${it.issueId}` : ''}` : base);
  const analyzers = view?.scope?.analyzers ?? [];

  return (
    <main id="main" className={projectMain}>
      <ProjectHead org={org} project={p} current="Findings" title="Findings" sub={latest ? <>{pageLabel(latest)} · scanned <DayDate date={latest.completedAt!} lower /></> : (p.liveUrl || p.stagingUrl)}>
        {latest ? <RescanButton scanId={latest.id} label="Rescan page" compact /> : <Link href={`${base}/scanner`} className={btnPrimary}>Run a scan</Link>}
      </ProjectHead>

      {states.running && <p role="status" data-testid="scan-running-note" className="mb-6 rounded-xl bg-[#ede9fe] px-4 py-3 text-[15px] text-[#2a1470]">A scan is running. <Link href={`${base}`} className="font-semibold underline underline-offset-4">Watch it on the overview.</Link></p>}

      <Panel aria-labelledby="pg-h" className="p-5 sm:p-7" data-testid="page-findings">
        <div className="flex flex-wrap items-baseline justify-between gap-3"><h2 id="pg-h" className={h2}>Fixes on the page</h2>{latest && <p className="flex flex-wrap gap-x-4 text-[15px] font-semibold text-ink"><Link href={`${base}/reports`} className="underline underline-offset-4">All issues and fixes</Link><Link href={`${base}/scanner`} className="underline underline-offset-4">Scan another address</Link></p>}</div>
        {!latest || !view ? <p className="mt-3 text-pine-700" data-testid="page-empty">{states.running ? 'The first scan is still running.' : 'No scan has finished yet. Run a scan to see what to fix first.'}</p>
          : items.length === 0 ? <p className="mt-3 text-pine-700" data-testid="page-clean">No recommended fixes in this scan.{review.length ? ` ${review.length} observation${review.length === 1 ? ' is' : 's are'} worth a look.` : ''}</p>
          : <div className="mt-4 space-y-6">{groups.map(([g, list]) => (
            <section key={g} aria-labelledby={`g-${g.replace(/\W/g, '')}`} data-testid="finding-group" data-group={g}>
              <h3 id={`g-${g.replace(/\W/g, '')}`} className="text-lg font-semibold text-ink">{g}<span className="ml-2 text-sm font-normal text-pine-600">{list.length}</span></h3>
              <ul className="mt-1 divide-y divide-stone-line border-y border-stone-line">{list.map((it) => (
                <li key={it.id} data-testid="finding">
                  <Link href={href(it)} className="group flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <span className={cn('rounded-full px-2.5 py-0.5 text-sm font-semibold', LEVELS[it.level].chip)}>{LEVELS[it.level].label}</span>
                    <span className="min-w-0 flex-1 basis-56 font-semibold text-ink [overflow-wrap:anywhere] group-hover:underline">{it.title}{it.location && <span className="block text-sm font-normal text-pine-700">{it.location}</span>}</span>
                    <span className="text-sm font-semibold text-ink underline underline-offset-4">View fix</span>
                  </Link>
                </li>))}</ul>
            </section>))}</div>}
      </Panel>

      <details className="mt-4 rounded-2xl border border-stone-line bg-white px-5 sm:px-7" data-testid="what-ran">
        <summary className="flex min-h-14 cursor-pointer items-center font-semibold text-ink">What ran, what was skipped</summary>
        <div className="pb-4">
        {!latest ? <p className="mt-2 text-pine-700">Nothing has run yet.</p> : (
          <ul className="mt-3 space-y-2 text-[15px]">
            {analyzers.length ? analyzers.map((a) => <li key={a.name} data-testid="check-row" data-status={a.status} className="flex flex-wrap items-baseline gap-x-2"><span className="font-semibold text-ink">{CHECK[a.name] ?? a.name}</span><span className={a.status === 'ok' ? 'text-[#174a32]' : a.status === 'failed' ? 'text-[#7a1f0b]' : 'text-[#6b3b00]'}>{RAN[a.status] ?? a.status}</span>{a.message && <span className="text-pine-700">{a.message}</span>}</li>) : <li className="text-pine-700">Which checks ran was not recorded for this scan.</li>}
            {exposure && (<li data-testid="check-row" data-status={verified ? 'ok' : 'needs_owner'} className="flex flex-wrap items-baseline gap-x-2"><span className="font-semibold text-ink">Checks that read your site’s public files</span><span className={verified ? 'text-[#174a32]' : 'text-[#6b3b00]'}>{verified ? 'Allowed: you confirmed this site is yours' : 'Need the owner: confirm the site is yours in the security section below'}</span></li>)}
          </ul>)}
          <p className="mt-3 text-sm text-pine-600">Automated checks find a share of barriers, not all of them. Avara never claims legal compliance.{s.undecided > 0 && <> <Link href={`${base}/reports?result=needs_review`} className="font-semibold text-ink underline underline-offset-4">Decide {s.undecided} accessibility finding{s.undecided === 1 ? '' : 's'}</Link></>}</p>
        </div>
      </details>

      {latest && s.byPillar && s.byFix && s.bySeverity && <AccessibilityBreakdown base={base} byPillar={s.byPillar} byFix={s.byFix} bySeverity={s.bySeverity} />}

      {(
      <Panel aria-labelledby="sec-h" id="security" className="mt-4 scroll-mt-4 p-5 sm:p-7" data-testid="security-section">
        <h2 id="sec-h" className={h2}>Security</h2>
        <p className="mt-1 text-sm text-pine-600">{runs[0] ? verdict(runs[0].results, { ownershipChecks: exposure }).headline : 'Not checked yet.'} Looks for leaked keys, public private files and open customer data.</p>
        <details className="mt-2"><summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-ink underline underline-offset-4">{!exposure ? 'Run or view the check' : verified ? 'Run or view the checks' : 'Verify ownership and run the checks'}</summary>
        <LaunchCheckPanel projectId={projectId} liveUrl={p.liveUrl} verified={verified} token={token} origin={origin} tag={token ? metaTag(token) : null} canVerify={exposure && canManage(pa.role)} ownershipChecks={exposure}
          initial={runs[0] ? { at: runs[0].at, active: runs[0].active, results: runs[0].results, verdict: verdict(runs[0].results, { ownershipChecks: exposure }) } : null} />
        </details>
      </Panel>
      )}
      {!exposure && (
        <Panel aria-labelledby="out-h" className="mt-6 p-5 sm:p-7" data-testid="outside-plan">
          <h2 id="out-h" className={h2}>Outside your plan</h2>
          <p className="mt-1 max-w-2xl text-sm text-pine-600">The Free plan reviews the page across every category and runs the leaked-key check in your page’s code. These are part of Creator and Agency, and were not run. Paid plans are on the waitlist while billing is being set up.</p>
          <ul className="mt-3 space-y-1 text-[15px] text-pine-700">{['Ownership checks: private files, source code and open tables (they also need you to show the site is yours)', 'Journeys and preview-vs-published comparisons', 'AI-assisted review'].map((x) => <li key={x} data-testid="outside-item">{x}</li>)}</ul>
        </Panel>
      )}
    </main>
  );
}
