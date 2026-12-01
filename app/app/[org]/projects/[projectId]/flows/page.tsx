import { notFound } from 'next/navigation';
import Link from 'next/link';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db/index.ts';
import { requireUser } from '@/lib/auth.ts';
import { projectAccess, canManage } from '@/lib/access.ts';
import { hasFeature } from '@/lib/plans.ts';
import { listFlows } from '@/lib/flows/service.ts';
import { pendingProposals } from '@/lib/flows/discovery.ts';
import { ProjectHead, projectMain } from '@/components/dashboard/ProjectHead.tsx';
import { FlowsPanel } from '@/components/dashboard/FlowsPanel.tsx';
import { monitoringView } from '@/lib/flows/monitoring-view.ts';
import { latestCheck, checkView } from '@/lib/flows/auto.ts';
import { handoffNoun, successOf } from '@/packages/flow-engine/journeys.ts';

export const dynamic = 'force-dynamic';
export default async function Flows({ params, searchParams }: { params: Promise<{ org: string; projectId: string }>; searchParams: Promise<{ flow?: string; journey?: string }> }) {
  const { org, projectId } = await params; const { flow: openFlow, journey: journeyKey } = await searchParams;
  const user = await requireUser(`/app/${org}/projects/${projectId}/flows`);
  const pa = await projectAccess(user, projectId); if (!pa) notFound();
  const [o] = await (await getDb()).select({ plan: schema.organizations.plan }).from(schema.organizations).where(eq(schema.organizations.id, pa.project.organizationId));
  const allowed = hasFeature(o?.plan ?? 'free', 'saved_flows');
  const list = allowed ? await listFlows(projectId) : []; const proposals = (await pendingProposals(list.map((f) => f.id))).map((x) => ({ id: x.id, flowId: x.flowId, kind: x.kind, reason: x.reason }));
  const flows = list.map((f) => ({ id: f.id, name: f.name, version: f.version, steps: ((f.definition as { steps?: unknown[] }).steps ?? []).length, startUrl: String((f.definition as { startUrl?: string }).startUrl ?? ''), success: successOf(f.definition as never), handoff: handoffNoun(f.journeyKey), lastRun: f.lastRun ? { status: f.lastRun.status, at: f.lastRun.startedAt.toISOString(), environment: f.lastRun.environment } : null }));
  const monitoring = allowed ? JSON.parse(JSON.stringify(await monitoringView(projectId))) : null;
  const autoRow = allowed ? await latestCheck(projectId) : null; const autoView = autoRow ? await checkView(autoRow) : null;
  return (
    <main id="main" className={projectMain}>
      <ProjectHead org={org} project={pa.project} current="Journeys" title="Journeys" sub="Can visitors finish the tasks on your site?" />
      {allowed && monitoring
        ? <FlowsPanel openId={openFlow ?? null} journeyKey={journeyKey ?? null} auto={autoView ? JSON.parse(JSON.stringify(autoView)) : null} monitoring={monitoring} canManage={canManage(pa.role)} projectId={projectId} canDelete={canManage(pa.role)} initial={flows} initialProposals={proposals} siteUrl={pa.project.liveUrl || pa.project.stagingUrl} canCompare={!!pa.project.liveUrl && !!pa.project.stagingUrl} />
        : <div className="rounded-xl border border-slate-200 bg-white p-6"><h2 className="text-lg font-semibold text-ink">Saved flows are part of Creator and Agency</h2><p className="mt-2 max-w-prose text-slate-600">Free scans check one page with built-in checks. Saved flows replay several steps in a real browser. <Link className="font-semibold text-pine-800 underline" href="/upgrade">See plans</Link></p></div>}
    </main>
  );
}
