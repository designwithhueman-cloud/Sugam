'use client';
// The scan's automatic journey check as both the Overview and Journeys read it: the shape, the verdict words, and one hook that polls while the
// check is still working or a repair is being verified. It never starts anything.
import * as React from 'react';
import type { RepairJourney } from '@/components/dashboard/JourneyRepair.tsx';

type Watch = { status: string; nextCheckAt: string | Date | null; lastOutcome: string | null } | null;
type Found = { id: string; title: string; purpose: string; observed: string[]; external: { label: string; destination: string; foundIn: string[]; occurrences: number } | null };
export type JourneyView = {
  id: string; key: string; position: number; status: string; reason: string | null; message: string | null; verdict: string | null; verified: string[]; untested: string[];
  journey: Found; expected: string[]; observed: string | null; failedStep: string | null; steps: unknown[]; savedFlow: { id: string; name: string } | null; approvedVersion: number | null; watch: Watch; finishedAt?: string | Date | null;
} & Partial<Pick<RepairJourney, 'runId' | 'failure' | 'adjacent' | 'repair' | 'builder'>>;
export type CheckView = {
  id: string; scanId: string; status: string; reason: string | null; message: string | null; busyRetries: number; verdict: string | null; verified: string[]; untested: string[]; at?: string | Date | null;
  journey: Found | null;
  candidates: { id: string; title: string; purpose: string; external: boolean }[]; skippedLinks: { skipped: { reason: string; count: number }[]; limits: string[] } | null;
  coverage: { found: number; eligible: number; checked: number; cap: number; partial: boolean; skippedPaths: { title: string; reason: string; text: string }[]; notRun?: { title: string; reason: string | null; text: string | null }[] } | null;
  journeys: JourneyView[]; projectId?: string | null; builders?: { project: string | null; findings: Record<string, string> };
  expected: string[]; observed: string | null; failedStep: string | null; steps: unknown[]; savedFlow: { id: string; name: string } | null; watch?: Watch;
};
export const VERDICT: Record<string, { label: string; cls: string }> = {
  works: { label: 'Works', cls: 'bg-[#dcf3e7] text-[#174a32]' }, broken: { label: 'Broken', cls: 'bg-[#fde7e1] text-[#7a1f0b]' },
  could_not_verify: { label: 'Could not verify', cls: 'bg-[#ffecc7] text-[#6b3b00]' }, unreliable: { label: 'Unreliable: different answers each time', cls: 'bg-[#ffecc7] text-[#6b3b00]' },
};
export const PENDING = 'bg-[#f1f0ec] text-ink';
export const pendingLabel = (status: string) => (status === 'skipped' ? 'Not checked' : status === 'running' ? 'Checking…' : 'Waiting');
const WORKING = ['queued', 'discovering', 'running'];
export const isWorking = (c: CheckView) => WORKING.includes(c.status);
/** A check made before several journeys were stored has none of its own: show its single journey the same way. */
export const journeysOf = (c: CheckView): JourneyView[] => (c.journeys?.length ? c.journeys : c.journey && c.status === 'done' ? [{ id: c.journey.id, key: c.journey.id, position: 0, status: 'done', reason: null, message: null, verdict: c.verdict, verified: c.verified, untested: c.untested, journey: c.journey, expected: c.expected, observed: c.observed, failedStep: c.failedStep, steps: c.steps, savedFlow: c.savedFlow, approvedVersion: null, watch: c.watch ?? null }] : []);

export function useCheck(initial: CheckView | null) {
  const [c, setC] = React.useState<CheckView | null>(initial); const scanId = initial?.scanId;
  const repairing = !!c?.journeys?.some((x) => x.repair?.status === 'running'); const working = !!c && isWorking(c);
  const refresh = React.useCallback(async () => { if (!scanId) return; const r = await fetch(`/api/scans/${scanId}/journey-check`).then((x) => x.json()).catch(() => null); if (r?.check) setC(r.check); }, [scanId]);
  React.useEffect(() => { if (!repairing && !working) return; const t = setInterval(() => { void refresh(); }, 2000); return () => clearInterval(t); }, [repairing, working, refresh]);
  return { check: c, refresh };
}

/** "Checked 6 of 7 journeys." and whether that is all of them: the same words on both pages. */
export function Coverage({ c }: { c: CheckView }) {
  const cov = c.coverage; const working = isWorking(c); if (!cov || cov.eligible <= 0 || !(c.status === 'done' || working)) return null;
  const ran = journeysOf(c).filter((x) => x.status === 'done').length;
  return React.createElement('p', { 'data-testid': 'aj-coverage', 'data-partial': cov.partial ? 'true' : 'false', className: 'text-sm text-pine-600' },
    working ? `Found ${cov.eligible} journey${cov.eligible === 1 ? '' : 's'} to check.` : `Checked ${ran} of ${cov.eligible} journey${cov.eligible === 1 ? '' : 's'}.`,
    cov.partial && !working ? React.createElement('span', { 'data-testid': 'aj-partial', className: 'font-semibold text-[#6b3b00]' }, ` Partial coverage: up to ${cov.cap} per scan on your plan, and some could not run.`) : null);
}
