// History: every scan, journey rerun and preview-vs-published comparison for the project, newest first, each opening its own result. The page
// score (a scan) and the journey verdict (a run) are separate entries with separate wording, so a high score can never hide a broken task.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth.ts';
import { projectAccess } from '@/lib/access.ts';
import { projectHistory, projectChanges, type HistoryEntry } from '@/lib/project-results.ts';
import { siteStats } from '@/lib/dashboard.ts';
import { pageLabel } from '@/lib/overview.ts';
import { hasFeature } from '@/lib/plans.ts';
import { planForProject } from '@/lib/entitlements.ts';
import { ChangesPanel } from '@/components/dashboard/ChangesPanel.tsx';
import { FlowRun } from '@/packages/contracts/index.ts';
import { ProjectHead, projectMain } from '@/components/dashboard/ProjectHead.tsx';
import { StepList, Badge } from '@/components/dashboard/flow-steps.tsx';
import { Panel, btnOutline } from '@/components/dashboard/bits.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'History | Avara' };
const when = (d: Date) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(d) + ' UTC';
const KIND = { scan: 'Page scan', journey: 'Journey run', comparison: 'Preview vs published' } as const;
const summary = 'flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-[15px] marker:text-pine-600';

function Body({ e, base }: { e: HistoryEntry; base: string }) {
  if (e.kind === 'scan') return (<div className="px-4 pb-4 text-[15px] text-pine-700">
    {e.status === 'completed' ? <p>Page score <b className="text-ink">{e.score ?? 'not scored'}</b>{e.findings != null ? ` · ${e.findings} confirmed finding${e.findings === 1 ? '' : 's'}` : ''}.</p>
      : e.status === 'failed' ? <p>This scan could not finish: {e.error ?? 'unknown error'}.</p> : <p>This scan has not finished yet.</p>}
    {e.status === 'completed' && <Link href={`/scans/${e.id}`} className={`${btnOutline} mt-3`}>Open the report</Link>}</div>);
  if (e.kind === 'journey') { const r = FlowRun.safeParse(e.result); return (<div className="px-4 pb-4"><p className="text-[15px] text-pine-700">Version {e.version}{e.error ? `. ${e.error}` : ''}</p>
    {r.success ? <div className="mt-2"><StepList steps={r.data.steps as never} /></div> : <p className="mt-2 text-[15px] text-pine-700">{e.status === 'running' ? 'Still running.' : 'No step detail was recorded for this run.'}</p>}
    <Link href={`${base}/flows?flow=${e.flowId}`} className={`${btnOutline} mt-3`}>Open in Journeys</Link></div>); }
  return (<div className="px-4 pb-4 text-[15px] text-pine-700">
    {e.detail ? <p>{e.detail}</p> : <p>{e.status === 'done' ? 'No detail was recorded.' : 'Still comparing.'}</p>}
    {(e.sides.published || e.sides.preview) && <ul className="mt-2 list-disc pl-5">{e.sides.published && <li>Published: {e.sides.published}</li>}{e.sides.preview && <li>Preview: {e.sides.preview}</li>}</ul>}
    {e.deploymentId && <p className="mt-2" data-testid="history-deploy">Triggered by deployment {e.deploymentId}.</p>}
    <Link href={`${base}/flows?flow=${e.flowId}`} className={`${btnOutline} mt-3`}>Open in Journeys</Link></div>);
}

export default async function History({ params }: { params: Promise<{ org: string; projectId: string }> }) {
  const { org, projectId } = await params;
  const user = await requireUser(`/app/${org}/projects/${projectId}/history`);
  const pa = await projectAccess(user, projectId); if (!pa) notFound();
  const base = `/app/${org}/projects/${projectId}`; const [list, s] = await Promise.all([projectHistory(projectId), siteStats(projectId)]);
  const full = hasFeature(await planForProject(projectId), 'full_report'); const changes = full && s.latest ? await projectChanges(s.latest.id) : null;
  return (
    <main id="main" className={projectMain}>
      <ProjectHead org={org} project={pa.project} current="History" title="History" sub="Scans, journey runs and preview comparisons, newest first.">
        <Link href={`${base}/compare`} className={btnOutline}>Compare two scans</Link>
      </ProjectHead>
      {changes && <div className="mb-6 [&>section]:mt-0"><ChangesPanel changes={changes} pageLabel={pageLabel(s.latest!)} /></div>}
      <Panel aria-label="History" className="overflow-hidden" data-testid="history">
        {list.length === 0 ? <p className="p-6 text-pine-700" data-testid="history-empty">Nothing has happened yet. Run a scan to start the history.</p>
          : <ol className="divide-y divide-stone-line">{list.map((e) => (
            <li key={`${e.kind}-${e.id}`}><details data-testid="history-entry" data-kind={e.kind}>
              <summary className={summary}>
                <time dateTime={e.at.toISOString()} className="w-44 shrink-0 text-pine-700">{when(e.at)}</time>
                <span className="font-semibold text-ink">{KIND[e.kind]}</span>
                <span className="min-w-0 break-words text-pine-700 [overflow-wrap:anywhere]">{e.kind === 'scan' ? `${e.environment} · ${e.page}` : e.flowName}</span>
                {e.kind === 'scan' && (e.status === 'completed' ? <span data-testid="entry-score" className="rounded-full bg-pine-100 px-2.5 py-0.5 text-sm font-semibold text-ink">Page score {e.score ?? 'n/a'}</span> : <span className="rounded-full bg-pine-100 px-2.5 py-0.5 text-sm font-semibold text-ink">{e.status === 'failed' ? 'Scan failed' : 'In progress'}</span>)}
                {e.kind === 'journey' && <span data-testid="entry-verdict"><Badge s={e.status} /></span>}
                {e.kind === 'comparison' && <span data-testid="entry-verdict" className="rounded-full bg-pine-100 px-2.5 py-0.5 text-sm font-semibold text-ink">{e.headline ?? (e.status === 'done' ? 'Done' : 'Comparing')}</span>}
              </summary>
              <Body e={e} base={base} />
            </details></li>))}</ol>}
      </Panel>
    </main>
  );
}
