import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, Plus, MousePointerClick, Lock, CheckCircle2, ChevronDown, Globe, Layers } from 'lucide-react';
import { requireUser } from '@/lib/auth.ts';
import { orgForSlug } from '@/lib/access.ts';
import { workspaceOverview, quickScans, type Attention, type ProjectRow } from '@/lib/overview.ts';
import { ScreenshotCrop } from '@/components/report/ScreenshotCrop.tsx';
import { DayDate, Panel, btnOutline, btnPrimary, IconBadge } from '@/components/dashboard/bits.tsx';
import { ProjectTable, QuickScanTable, EmptyNote } from '@/components/dashboard/Tables.tsx';
import { cn } from '@/lib/utils.ts';
import { PageHead } from '@/components/dashboard/PageHead.tsx';
import { ScanBar } from '@/components/landing/ScanBar.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Overview | Avara' };
const QUICK = 5; const TOP = 10;

export default async function Overview({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const user = await requireUser(`/app/${org}`);
  const a = await orgForSlug(user, org); if (!a) notFound();
  const [{ rows, attention }, quick] = await Promise.all([workspaceOverview(a.org.id, a.org.plan), quickScans(user.id, QUICK)]);
  const root = `/app/${org}`;
  return (
    <main id="main" className="mx-auto w-full max-w-[76rem] px-4 pb-16 pt-5 sm:px-6 lg:px-10 lg:pt-8">
      <PageHead crumbs={[{ label: a.org.name }]} current="Overview" title={a.org.plan === 'agency' ? 'Agency overview' : 'Overview'}>
        <NewScan root={root} projects={rows} quiet={!!attention || rows.some((r) => r.brokenJourney)} />
      </PageHead>

      {rows.length === 0 && quick.total === 0 && (
        <Panel aria-labelledby="first-h" className="mb-6 p-5 sm:p-7" data-testid="first-scan">
          <h2 id="first-h" className="text-[1.375rem] font-semibold tracking-tight text-ink">Scan your site</h2>
          <p className="mb-4 mt-1 max-w-2xl text-pine-700">Paste the address of your site. You will land on its results, with the first thing to fix.</p>
          <ScanBar idPrefix="home" where="from your dashboard" align="start" terms={false} org={org} />
        </Panel>)}

      {/* A task visitors cannot finish outranks a page finding. */}
      {rows.some((r) => r.brokenJourney) ? <BrokenJourney root={root} rows={rows.filter((r) => r.brokenJourney)} /> : <NeedsAttention root={root} attention={attention} rows={rows} />}

      <Panel aria-labelledby="projects-h" className="mt-6 px-4 pb-2 pt-5 sm:px-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3"><IconBadge icon={Layers} tone="lilac" />
            <div><h2 id="projects-h" className="text-[1.375rem] font-semibold tracking-tight text-ink">Client projects</h2>
              <p className="text-sm text-pine-600">{rows.length ? `${rows.length > TOP ? `The ${TOP} most recently scanned of ${rows.length}` : `${rows.length} project${rows.length === 1 ? '' : 's'}`}, latest scan of each` : 'Each project is one client site.'}</p></div></div>
          <div className="flex flex-wrap items-center gap-3">{rows.length > TOP && <Link href={`${root}/projects`} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-1 text-[15px] font-semibold text-ink underline underline-offset-4 hover:text-vio">View all {rows.length}<span className="sr-only"> projects</span><ArrowRight aria-hidden className="size-4" /></Link>}
            <Link href={`${root}/projects#add-project`} className={btnOutline}><Plus aria-hidden className="size-4" />Add project</Link></div>
        </div>
        {rows.length ? <ProjectTable org={org} rows={rows.slice(0, TOP)} caption="Client projects, with recommended fixes and observations from each project's latest scan" />
          : <div className="pb-4"><EmptyNote>No client projects yet. Add one with its live or staging address to run its first scan.</EmptyNote></div>}
      </Panel>

      <Panel aria-labelledby="quick-h" className="mt-6 px-4 pb-2 pt-5 sm:px-6">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <IconBadge icon={Lock} tone="peach" />
            <div><h2 id="quick-h" className="text-[1.375rem] font-semibold tracking-tight text-ink">My quick scans</h2>
              <p className="text-sm text-pine-600">Outside client projects. Only you see these.</p></div>
          </div>
          {quick.total > QUICK && <Link href={`${root}/quick-scans`} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-1 text-[15px] font-semibold text-ink underline underline-offset-4 hover:text-vio">View all {quick.total}<span className="sr-only"> quick scans</span><ArrowRight aria-hidden className="size-4" /></Link>}
        </div>
        {quick.scans.length ? <QuickScanTable rows={quick.scans} caption={`Your ${Math.min(QUICK, quick.total)} most recent quick scans${quick.total > QUICK ? ` of ${quick.total}` : ''}`} />
          : <div className="pb-4"><EmptyNote>No quick scans yet. <Link href="/website-accessibility-checker" className="font-semibold text-ink underline underline-offset-4">Scan any page</Link> to check it without adding a project.</EmptyNote></div>}
      </Panel>
    </main>
  );
}

// One primary action. With projects, it asks which project to scan (each project's page has the scanner); a quick scan is always an option.
function NewScan({ root, projects, quiet }: { root: string; projects: ProjectRow[]; quiet: boolean }) {   // quiet: the page already has its one primary action
  if (!projects.length) return <Link href="/website-accessibility-checker" className={btnPrimary}><Plus aria-hidden className="size-5" />New scan</Link>;
  return (
    <details className="group relative">
      <summary className={cn(quiet ? btnOutline : btnPrimary, 'cursor-pointer list-none [&::-webkit-details-marker]:hidden')}><Plus aria-hidden className="size-5" />New scan<ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" /></summary>
      <div className="absolute right-0 z-20 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-stone-line bg-white p-1.5 shadow-[0_16px_40px_-16px_rgba(17,17,17,.3)]">
        <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-pine-600">Scan a client project</p>
        <ul>{projects.map((p) => <li key={p.id}><Link href={`${root}/projects/${p.id}`} className="flex min-h-11 items-center gap-2.5 rounded-lg px-2.5 text-sm text-ink hover:bg-pine-100"><Layers aria-hidden className="size-4 shrink-0 text-pine-600" /><span className="min-w-0 flex-1 truncate"><b className="font-semibold">{p.name}</b> <span className="text-pine-600">· {p.client}</span></span></Link></li>)}</ul>
        <Link href="/website-accessibility-checker" className="mt-1 flex min-h-11 items-center gap-2.5 rounded-lg border-t border-stone-line px-2.5 text-sm text-ink hover:bg-pine-100"><Globe aria-hidden className="size-4 shrink-0 text-pine-600" /><span><b className="font-semibold">Quick scan</b> <span className="text-pine-600">· any single page</span></span></Link>
      </div>
    </details>
  );
}

function BrokenJourney({ root, rows }: { root: string; rows: ProjectRow[] }) {
  const r = rows[0]; const j = r.brokenJourney!;
  return (
    <section aria-labelledby="attention-h" data-testid="attention-journey" className="flex flex-wrap items-center gap-x-5 gap-y-4 rounded-2xl border border-[#f4c4c0] bg-[#fdebec] p-5 sm:p-7">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-sm font-semibold text-[#8a1c14]">Needs attention · {r.name}</p>
        <h2 id="attention-h" className="mt-1 text-2xl font-semibold leading-tight tracking-tight text-ink [overflow-wrap:anywhere]">Visitors can’t finish “{j.name}”</h2>
        {rows.length > 1 && <p className="mt-1 text-[15px] text-ink">{rows.length - 1} more project{rows.length === 2 ? ' has' : 's have'} a broken journey.</p>}
      </div>
      <Link href={`${root}/projects/${r.id}${j.href ?? '/flows'}`} className={btnPrimary}>View failed step<ArrowRight aria-hidden className="size-4" /></Link>
    </section>
  );
}

function NeedsAttention({ root, attention: f, rows }: { root: string; attention: Attention | null; rows: ProjectRow[] }) {
  if (!f) {
    const scanned = rows.filter((r) => r.lastScanAt); const waiting = scanned.reduce((n, r) => n + (r.waiting ?? 0), 0);
    const firstWaiting = scanned.find((r) => (r.waiting ?? 0) > 0); const unscanned = rows.find((r) => !r.lastScanAt);
    const [title, body, cta] = !rows.length
      ? ['Nothing to review yet', 'Add a client project and scan it. The most serious confirmed issue will show up here.', <Link key="c" href={`${root}/projects#add-project`} className={btnPrimary}>Add your first project<ArrowRight aria-hidden className="size-4" /></Link>]
      : !scanned.length
        ? ['No scans yet', `None of your ${rows.length} project${rows.length === 1 ? ' has' : 's have'} been scanned. Run a scan to find what needs fixing first.`, unscanned && <Link key="c" href={`${root}/projects/${unscanned.id}`} className={btnPrimary}>Scan {unscanned.name}<ArrowRight aria-hidden className="size-4" /></Link>]
        : ['No recommended fixes', `The latest scan of each project found nothing to fix.${waiting ? ` ${waiting} observation${waiting === 1 ? ' is' : 's are'} worth a look.` : ''}`, firstWaiting && <Link key="c" href={`${root}/projects/${firstWaiting.id}`} className={btnOutline}>Check {firstWaiting.name}<ArrowRight aria-hidden className="size-4" /></Link>];
    return (
      <section aria-labelledby="attention-h" className="rounded-2xl border border-stone-line bg-white p-5 sm:p-7">
        <div className="flex items-start gap-3"><CheckCircle2 aria-hidden className="mt-1 size-6 shrink-0 text-pine-600" />
          <div><h2 id="attention-h" className="text-xl font-semibold text-ink">{title}</h2><p className="mt-1 max-w-2xl text-pine-700">{body}</p>{cta && <div className="mt-4">{cta}</div>}</div>
        </div>
      </section>
    );
  }
  const phone = !!f.shot && f.shot.viewport !== 'desktop';
  return (
    <section aria-labelledby="attention-h" className="overflow-hidden rounded-2xl border border-[#ddd2ff] bg-[linear-gradient(135deg,#f3efff_0%,#ebe4ff_100%)]">
      <div className={cn('grid gap-6 p-5 sm:p-7', f.shot && (phone ? 'md:grid-cols-[minmax(0,1fr)_17rem] md:items-center' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-center'))}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <MousePointerClick aria-hidden className="size-6 text-[#432099]" />
            <h2 id="attention-h" className="rounded-lg bg-[#ddd2ff] px-2.5 py-1 text-sm font-semibold text-[#2a1470]">Needs attention</h2>
            <span className="text-sm font-semibold text-[#432099]">{f.levelLabel}<span className="font-normal text-[#4a3d73]"> · the report’s first fix</span></span>
          </div>
          <h3 className="mt-4 text-[1.625rem] font-semibold leading-tight tracking-tight text-ink sm:text-[2.125rem]">{f.title}</h3>
          <p className="mt-2 text-[15px] text-[#3d3654] sm:text-base"><span className="font-semibold text-ink">{f.project.name}</span> · {f.page}</p>
          {f.location && <p className="mt-1 text-[15px] text-[#3d3654]">{f.location}</p>}
          {f.whatToChange && <p className="mt-3 line-clamp-3 max-w-2xl text-[15px] text-[#3d3654]"><span className="font-semibold text-ink">Why it matters: </span>{f.whatToChange}</p>}
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link href={f.issueId ? `/scans/${f.scanId}?issue=${f.issueId}` : `/scans/${f.scanId}`} className={btnPrimary}>Review the fix<ArrowRight aria-hidden className="size-4" /></Link>
            {f.completedAt && <p className="text-sm text-[#4a3d73]">Found <DayDate date={f.completedAt} lower />{f.environment !== 'adhoc' ? ` on ${f.environment}` : ''}{f.otherConfirmed > 0 ? ` · ${f.otherConfirmed} more recommended fixes across your projects` : ''}</p>}
          </div>
        </div>
        {f.shot && <div className={cn('justify-self-center', phone ? 'w-full max-w-[17rem]' : 'w-full max-w-[26rem]')}><ScreenshotCrop shot={f.shot} /></div>}
      </div>
    </section>
  );
}
