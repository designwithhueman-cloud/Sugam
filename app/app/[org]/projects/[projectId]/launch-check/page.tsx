import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth.ts';
import { projectAccess, canManage } from '@/lib/access.ts';
import { isVerified, metaTag, originOf, ownershipToken } from '@/lib/security/ownership.ts';
import { latestRuns } from '@/lib/security/service.ts';
import { verdict } from '@/packages/security-exposure/index.ts';
import { ProjectHead, projectMain } from '@/components/dashboard/ProjectHead.tsx';
import { LaunchCheckPanel } from '@/components/dashboard/LaunchCheckPanel.tsx';
import { hasFeature } from '@/lib/plans.ts';
import { planForProject } from '@/lib/entitlements.ts';

export const dynamic = 'force-dynamic';
export default async function LaunchCheck({ params }: { params: Promise<{ org: string; projectId: string }> }) {
  const { org, projectId } = await params;
  const user = await requireUser(`/app/${org}/projects/${projectId}/launch-check`);
  const pa = await projectAccess(user, projectId); if (!pa) notFound();
  if (!hasFeature(await planForProject(projectId), 'exposure_checks')) return (
    <main id="main" className={projectMain}>
      <ProjectHead org={org} project={pa.project} current="Launch check" title="Launch check" sub="Leaked keys, public private files and open customer data." />
      <p data-testid="outside-plan" className="max-w-2xl rounded-xl border border-stone-line bg-white p-5 text-pine-700">The Launch check is part of the Creator and Agency plans. It is outside the Free plan, which reviews one page across the built-in categories and runs no AI or journey jobs. Paid plans are on the waitlist while billing is being set up.</p>
    </main>);
  const origin = originOf(pa.project.liveUrl); const token = origin ? ownershipToken(pa.project.organizationId, origin) : null;
  const runs = await latestRuns(projectId, 2);
  return (
    <main id="main" className={projectMain}>
      <ProjectHead org={org} project={pa.project} current="Launch check" title="Launch check" sub="Look for leaked keys, public private files and open customer data before real people use your product." />
      <LaunchCheckPanel projectId={projectId} liveUrl={pa.project.liveUrl} verified={await isVerified(pa.project.organizationId, origin)} token={token} origin={origin} tag={token ? metaTag(token) : null} canVerify={canManage(pa.role)}
        initial={runs[0] ? { at: runs[0].at, active: runs[0].active, results: runs[0].results, verdict: verdict(runs[0].results) } : null} />
    </main>
  );
}
