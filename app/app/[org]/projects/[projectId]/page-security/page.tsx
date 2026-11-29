// Page & security: what the latest scan found on the page (design, UX, accessibility, performance), each finding opening its evidence, the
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
import { latestRuns } from '@/lib/security/service.ts';
import { verdict } from '@/packages/security-exposure/index.ts';
import { ProjectHead, projectMain } from '@/components/dashboard/ProjectHead.tsx';
import { LaunchCheckPanel } from '@/components/dashboard/LaunchCheckPanel.tsx';
import { RescanButton } from '@/components/report/RescanButton.tsx';
import { DayDate, Panel, btnOutline, btnPrimary } from '@/components/dashboard/bits.tsx';
import { scanStates } from '@/lib/project-results.ts';
import { hasFeature } from '@/lib/plans.ts';
import { planForProject } from '@/lib/entitlements.ts';
import { cn } from '@/lib/utils.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Page & security | Avara' };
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
  const origin = originOf(p.liveUrl); const verified = exposure ? await isVerified(projectId, origin) : false; const token = exposure && origin ? ownershipToken(projectId, origin) : null; const runs = exposure ? await latestRuns(projectId, 2) : [];
  const href = (it: Item) => (latest ? `/scans/${latest.id}${it.issueId ? `?issue=${it.issueId}` : ''}` : base);
  const analyzers = view?.scope?.analyzers ?? [];

  return (
    <main id="main" className={projectMain}>
      <ProjectHead org={org} project={p} current="Page & security" title="Page & security" sub={latest ? <>From the {latest.environment} scan of {pageLabel(latest)}, <DayDate date={latest.completedAt!} lower /></> : (p.liveUrl || p.stagingUrl)}>
        <div className="flex flex-wrap gap-2">{latest && <Link href={`${base}/reports`} className={btnOutline}>All issues and fixes</Link>}<Link href={`${base}/scanner`} className={btnPrimary}>Run a new scan</Link></div>
      </ProjectHead>

      {states.running && <p role="status" data-testid="scan-running-note" className="mb-6 rounded-xl bg-[#ede9fe] px-4 py-3 text-[15px] text-[#2a1470]">A scan is running. <Link href={`${base}`} className="font-semibold underline underline-offset-4">Watch it on the overview.</Link></p>}

      <Panel aria-labelledby="pg-h" className="p-5 sm:p-7" data-testid="page-findings">
        <div className="flex flex-wrap items-baseline justify-between gap-3"><h2 id="pg-h" className={h2}>What the scan found on the page</h2>{latest && <RescanButton scanId={latest.id} label="Rescan this page" />}</div>
        {!latest || !view ? <p className="mt-3 text-pine-700" data-testid="page-empty">{states.running ? 'The first scan is still running.' : 'No scan has finished yet. Run a scan to see what to fix first.'}</p>
          : items.length === 0 ? <p className="mt-3 text-pine-700" data-testid="page-clean">No recommended fixes in this scan.{review.length ? ` ${review.length} observation${review.length === 1 ? ' is' : 's are'} worth a look.` : ''}</p>
          : <div className="mt-4 space-y-6">{groups.map(([g, list]) => (
            <section key={g} aria-labelledby={`g-${g.replace(/\W/g, '')}`} data-testid="finding-group" data-group={g}>
              <h3 id={`g-${g.replace(/\W/g, '')}`} className="text-lg font-semibold text-ink">{g}<span className="ml-2 text-sm font-normal text-pine-600">{list.length}</span></h3>
              <ul className="mt-2 space-y-3">{list.map((it) => (
                <li key={it.id} data-testid="finding" className="rounded-xl border border-stone-line p-4">
                  <p className="flex flex-wrap items-center gap-2"><span className={cn('rounded-full px-2.5 py-0.5 text-sm font-semibold', LEVELS[it.level].chip)}>{LEVELS[it.level].label}</span>{it.sharedBy > 1 && <span className="text-sm text-pine-600">One change fixes {it.sharedBy} findings</span>}</p>
                  <h4 className="mt-2 text-lg font-semibold leading-snug text-ink"><Link href={href(it)} className="underline-offset-4 hover:underline">{it.title}</Link></h4>
                  {it.location && <p className="mt-1 text-[15px] text-pine-700">{it.location}</p>}
                  <Link href={href(it)} className="mt-2 inline-flex min-h-11 items-center text-[15px] font-semibold text-ink underline underline-offset-4">Open the evidence, the fix for your builder and rescan</Link>
                </li>))}</ul>
            </section>))}</div>}
      </Panel>

      <Panel aria-labelledby="ran-h" className="mt-6 p-5 sm:p-7" data-testid="what-ran">
        <h2 id="ran-h" className={h2}>What ran, what was skipped</h2>
        {!latest ? <p className="mt-2 text-pine-700">Nothing has run yet.</p> : (
          <ul className="mt-3 space-y-2 text-[15px]">
            {analyzers.length ? analyzers.map((a) => <li key={a.name} data-testid="check-row" data-status={a.status} className="flex flex-wrap items-baseline gap-x-2"><span className="font-semibold text-ink">{CHECK[a.name] ?? a.name}</span><span className={a.status === 'ok' ? 'text-[#174a32]' : a.status === 'failed' ? 'text-[#7a1f0b]' : 'text-[#6b3b00]'}>{RAN[a.status] ?? a.status}</span>{a.message && <span className="text-pine-700">{a.message}</span>}</li>) : <li className="text-pine-700">Which checks ran was not recorded for this scan.</li>}
            {exposure && (<li data-testid="check-row" data-status={verified ? 'ok' : 'needs_owner'} className="flex flex-wrap items-baseline gap-x-2"><span className="font-semibold text-ink">Checks that read your site’s public files</span><span className={verified ? 'text-[#174a32]' : 'text-[#6b3b00]'}>{verified ? 'Allowed: you confirmed this site is yours' : 'Need the owner: confirm the site is yours in the security section below'}</span></li>)}
          </ul>)}
      </Panel>

      {exposure ? (
      <Panel aria-labelledby="sec-h" className="mt-6 p-5 sm:p-7" data-testid="security-section">
        <h2 id="sec-h" className={h2}>Security</h2>
        <p className="mb-4 mt-1 max-w-2xl text-sm text-pine-600">Separate from the page findings above: it looks for leaked keys, public private files and open customer data. Some checks only run once the owner confirms the site is theirs.</p>
        <LaunchCheckPanel projectId={projectId} liveUrl={p.liveUrl} verified={verified} tag={token ? metaTag(token) : null} canVerify={canManage(pa.role)}
          initial={runs[0] ? { at: runs[0].at, active: runs[0].active, results: runs[0].results, verdict: verdict(runs[0].results) } : null} />
      </Panel>
      ) : (
        <Panel aria-labelledby="out-h" className="mt-6 p-5 sm:p-7" data-testid="outside-plan">
          <h2 id="out-h" className={h2}>Outside your plan</h2>
          <p className="mt-1 max-w-2xl text-sm text-pine-600">The Free plan checks UX, design and accessibility, including the mobile checks that measure them. These are part of Creator and Agency, and were not run on this scan. Paid plans are on the waitlist while billing is being set up.</p>
          <ul className="mt-3 space-y-1 text-[15px] text-pine-700">{['Performance measurement', 'Launch check: leaked keys, public files, open tables', 'Journeys and preview-vs-published comparisons', 'AI-assisted review'].map((x) => <li key={x} data-testid="outside-item">{x}</li>)}</ul>
        </Panel>
      )}
    </main>
  );
}
