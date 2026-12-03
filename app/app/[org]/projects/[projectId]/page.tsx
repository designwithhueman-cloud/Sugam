// One client project, answer first: the page score, the single most important problem, the categories and one line per journey. Everything else
// (findings, journey details and fixes, what changed) has its own tab and is linked, not repeated. Numbers come from the report's own view.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { ArrowRight } from 'lucide-react';
import { getDb, schema } from '@/lib/db/index.ts';
import { requireUser } from '@/lib/auth.ts';
import { orgForSlug, projectAccess } from '@/lib/access.ts';
import { siteStats } from '@/lib/dashboard.ts';
import { loadReadiness } from '@/lib/readiness-data.ts';
import { loadReport } from '@/lib/report.ts';
import { buildView } from '@/lib/review-view.ts';
import { PageHead } from '@/components/dashboard/PageHead.tsx';
import { DayDate, Panel, btnPrimary } from '@/components/dashboard/bits.tsx';
import { LEVELS } from '@/lib/levels.ts';
import { cn } from '@/lib/utils.ts';
import { ScanProgress } from '@/components/ScanProgress.tsx';
import { RescanButton } from '@/components/report/RescanButton.tsx';
import { hasFeature } from '@/lib/plans.ts';
import { ProjectTabs } from '@/components/dashboard/ProjectTabs.tsx';
import { OverviewLive } from '@/components/dashboard/OverviewLive.tsx';
import { Categories, ScoreCard } from '@/components/dashboard/OverviewParts.tsx';
import { latestCheck, checkView } from '@/lib/flows/auto.ts';
import { projectChanges, journeySummary, scanStates } from '@/lib/project-results.ts';
import { isVerified, originOf } from '@/lib/security/ownership.ts';
import { detailAllowed, latestRuns } from '@/lib/security/service.ts';
import { verdict } from '@/packages/security-exposure/index.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Project overview | Avara' };
const h2 = 'text-[1.375rem] font-semibold tracking-tight text-ink';

export default async function ProjectOverview({ params }: { params: Promise<{ org: string; projectId: string }> }) {   // ?scan=<id> is where a one-URL scan lands while it runs
  const { org, projectId } = await params;
  const user = await requireUser(`/app/${org}/projects/${projectId}`);
  const [pa, oa] = await Promise.all([projectAccess(user, projectId), orgForSlug(user, org)]); if (!pa || !oa) notFound();
  const p = pa.project; const db = await getDb();
  const [client] = await db.select().from(schema.clients).where(eq(schema.clients.id, p.clientId));
  const s = await siteStats(p.id);
  const [org0] = await db.select({ plan: schema.organizations.plan }).from(schema.organizations).where(eq(schema.organizations.id, p.organizationId));
  // The Free overview is four things: the page score, the top confirmed issue, View fix, and Rescan. Everything else (changes, journeys, readiness, the
  // accessibility breakdown) is part of the paid plans or lives on the Findings and History tabs.
  if (!hasFeature(org0?.plan ?? 'free', 'full_report')) {
    const fRoot = `/app/${org}`, fBase = `${fRoot}/projects/${p.id}`; const fStates = await scanStates(p.id);
    const fReport = s.latest ? await loadReport(s.latest.id) : null; const fView = fReport ? buildView(fReport, 'free') : null;
    const fLead = fView?.primary && fView.primary.kind !== 'review' ? fView.primary : null; const fHref = s.latest ? `/scans/${s.latest.id}${fLead?.issueId ? `?issue=${fLead.issueId}` : ''}` : fBase;
    const outside = fReport?.pageSummary?.outsidePlan ?? [];
    return (
      <main id="main" className="mx-auto w-full max-w-[76rem] px-4 pb-16 pt-5 sm:px-6 lg:px-10 lg:pt-8" data-testid="free-overview">
        <PageHead crumbs={[{ label: oa.org.name, href: fRoot }, { label: 'Client projects', href: `${fRoot}/projects` }, ...(client ? [{ label: client.name }] : [])]} current="Project overview" title={p.name} sub={<>{p.liveUrl || p.stagingUrl}</>} />
        <ProjectTabs base={fBase} active="overview" free />
        {fStates.running && (
          <Panel aria-labelledby="run-h" className="mb-6 p-5 sm:p-7" data-testid="scan-running">
            <h2 id="run-h" className={cn(h2, '[overflow-wrap:anywhere]')}>Scanning {fStates.running.url}</h2>
            <div className="mt-4"><ScanProgress id={fStates.running.id} url={fStates.running.url} /></div>
          </Panel>)}
        {fStates.failed && !fStates.running && (
          <div role="alert" data-testid="scan-failed" className="mb-6 rounded-2xl border border-[#f1b8a8] bg-[#fde7e1] p-5 text-[#7a1f0b]"><h2 className="text-lg font-semibold">The last scan could not finish</h2><p className="mt-1">{fStates.failed.error?.message ?? 'The scan failed.'}</p></div>)}
        {!s.latest || !fView ? (fStates.running ? null : <Panel aria-labelledby="none-h" className="p-5 sm:p-7"><h2 id="none-h" className={h2}>No scans yet</h2><p className="mt-1 max-w-2xl text-pine-700">Run the first scan of {p.liveUrl || p.stagingUrl || 'this site'} to see its page score and the first thing to fix.</p><Link href={`${fBase}/scanner`} className={cn(btnPrimary, 'mt-4')}>Run the first scan<ArrowRight aria-hidden className="size-4" /></Link></Panel>) : (
          <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
            <Panel aria-labelledby="fscore-h" className="p-5 sm:p-7" data-testid="free-score">
              <h2 id="fscore-h" className="text-sm font-medium text-pine-600">Page score</h2>
              <p className="mt-1 text-[3rem] font-semibold leading-none tracking-tight text-ink tabular-nums">{s.score?.score != null ? s.score.score : 'Not scored'}{s.score?.score != null && <span className="text-xl text-pine-600">/100</span>}</p>
              <p className="mt-3 text-sm text-pine-600">{outside.length ? 'UX, design, accessibility and the mobile checks that measure them. Other checks are outside the Free plan and not in this score.' : s.score?.reason ?? ''}</p>
            </Panel>
            <Panel aria-labelledby="ftop-h" className="p-5 sm:p-7" data-testid="free-top-issue">
              <h2 id="ftop-h" className="text-sm font-medium text-pine-600">Top confirmed issue</h2>
              {fLead ? (<>
                <h3 className="mt-1 text-xl font-semibold leading-snug text-ink sm:text-2xl" data-testid="free-top-title">{fLead.title}</h3>
                {fLead.location && <p className="mt-1 text-[15px] text-pine-700">{fLead.location}</p>}
                {fLead.sentence && <p className="mt-2 max-w-2xl text-[15px] text-[#3d3654]">{fLead.sentence}</p>}
                <div className="mt-4 flex flex-wrap items-center gap-3"><Link href={fHref} className={btnPrimary} data-testid="view-fix">View fix<ArrowRight aria-hidden className="size-4" /></Link><RescanButton scanId={s.latest.id} label="Rescan" /></div>
              </>) : (<>
                <p className="mt-1 text-lg font-semibold text-ink" data-testid="free-no-issue">No confirmed issues in what was checked.</p>
                <div className="mt-4"><RescanButton scanId={s.latest.id} label="Rescan" /></div>
              </>)}
            </Panel>
          </div>)}
      </main>);
  }
  const plan = org0?.plan ?? 'free';
  const root = `/app/${org}`, base = `${root}/projects/${p.id}`;
  const report = s.latest ? await loadReport(s.latest.id) : null;
  const view = report ? buildView(report, report.locked ? 'free' : 'paid') : null;
  const items = view ? [...(view.primary ? [view.primary] : []), ...view.others] : [];
  const top = items.find((i) => i.level !== 'review') ?? null;
  const [readiness, changes, journeys, states, autoRow] = await Promise.all([loadReadiness(p, org, plan), s.latest ? projectChanges(s.latest.id) : null, journeySummary(p.id), scanStates(p.id), latestCheck(p.id)]);
  const auto = autoRow ? await checkView(autoRow) : null;   // the journey check of the latest scan, found and replayed on its own
  let security: { state: string; action: string; tone: string; clear?: boolean } | null = null;
  {   // every plan: the passive check. Only a paid plan can confirm ownership.
    const paid = hasFeature(plan, 'exposure_checks');
    const [verified, runs] = await Promise.all([paid ? isVerified(p.organizationId, originOf(p.liveUrl)) : false, latestRuns(p.id, 1, await detailAllowed(p.id))]);
    const v = runs[0] ? verdict(runs[0].results, { ownershipChecks: paid }) : null;
    security = !v ? { state: 'Not checked', action: !paid || verified ? 'Run checks' : 'Verify ownership', tone: 'bg-[#ece6ff] text-[#35197a]' }
      : v.level === 'ok' ? { state: 'No problems found', action: 'View', tone: 'bg-[#e8f7c9] text-[#33510a]', clear: true }
      : v.level === 'partial' ? { state: 'Partly checked', action: !paid || verified ? 'View' : 'Verify ownership', tone: 'bg-[#ffecc7] text-[#6b3b00]' }
      : { state: 'Problems found', action: 'View', tone: 'bg-[#fde0e0] text-[#8a1c14]' };
  }
  const url = p.liveUrl || p.stagingUrl;

  return (
    <main id="main" className="mx-auto w-full max-w-[76rem] px-4 pb-16 pt-5 sm:px-6 lg:px-10 lg:pt-8">
      <PageHead crumbs={[{ label: oa.org.name, href: root }, { label: 'Client projects', href: `${root}/projects` }, ...(client ? [{ label: client.name }] : [])]} current="Project overview" title={p.name} sub={url}>
        {s.latest ? <RescanButton scanId={s.latest.id} label="Rescan page" compact /> : <Link href={`${base}/scanner`} className={btnPrimary}>Run a scan<ArrowRight aria-hidden className="size-4" /></Link>}
      </PageHead>
      <ProjectTabs base={base} active="overview" />

      {states.running && (
        <Panel aria-labelledby="run-h" className="mb-4 p-5" data-testid="scan-running">
          <h2 id="run-h" className={cn(h2, '[overflow-wrap:anywhere]')}>Scanning {states.running.url}</h2>
          <div className="mt-4"><ScanProgress id={states.running.id} url={states.running.url} /></div>
        </Panel>)}
      {states.failed && !states.running && (
        <div role="alert" data-testid="scan-failed" className="mb-4 rounded-2xl border border-[#f1b8a8] bg-[#fde7e1] p-5 text-[#7a1f0b]">
          <h2 className="text-lg font-semibold">The last scan could not finish</h2>
          <p className="mt-1">{states.failed.error?.message ?? 'The scan failed.'}{s.latest ? ' The results below are from the last scan that finished.' : ''} <Link href={`${base}/scanner`} className="font-semibold underline underline-offset-4">Try again</Link></p>
        </div>)}
      {!s.latest && !states.running && (
        <Panel aria-labelledby="none-h" className="mb-4 p-5 sm:p-7">
          <h2 id="none-h" className={h2}>No scans yet</h2>
          <p className="mt-1 max-w-2xl text-pine-700">Run the first scan of {url || 'this site'} to see its score and the first thing to fix.</p>
          <Link href={`${base}/scanner`} className={cn(btnPrimary, 'mt-4')}>Run the first scan<ArrowRight aria-hidden className="size-4" /></Link>
        </Panel>)}

      <OverviewLive key={auto?.id ?? 'none'} base={base} initial={auto ? JSON.parse(JSON.stringify(auto)) : null} saved={journeys.map((j) => ({ id: j.id, name: j.name, status: j.status, newlyBroken: j.newlyBroken, at: j.at ? new Date(j.at).toISOString() : null }))} scanned={!!view}
        observations={view?.board.totals.review ?? 0}
        fixCount={items.filter((i) => i.level !== 'review').length}
        finding={top && s.latest ? { title: top.title, where: top.location, level: LEVELS[top.level].label, why: top.sentence && !top.sentence.startsWith(top.title.replace(/\.$/, '')) ? top.sentence : '', href: `/scans/${s.latest.id}${top.issueId ? `?issue=${top.issueId}` : ''}` } : null}
        head={s.latest && view ? <ScoreCard score={s.score?.score ?? null} reason={s.score?.reason ?? null} delta={s.change?.delta ?? null} scopeChanged={!!(s.change as { scopeChanged?: boolean } | null)?.scopeChanged} contributing={report?.pageSummary?.contributing ?? null} changes={changes} base={base} readiness={readiness} when={<>scanned <DayDate date={s.latest.completedAt!} lower /></>} /> : null}>
        {s.latest && report?.pageSummary ? <Categories summary={report.pageSummary} scanId={s.latest.id} base={base} security={security} /> : null}
      </OverviewLive>
    </main>
  );
}
