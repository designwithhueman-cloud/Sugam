// The accessibility findings of the latest scan by who they affect, who fixes them and how serious they are. On Findings, closed until asked for.
import Link from 'next/link';
import { AudioLines, Contrast, Keyboard, Mic } from 'lucide-react';
import { PILLARS, PILLAR_KEYS } from '@/lib/groups.ts';
import { SegmentedBar, FIX_COLORS, FIX_LABELS, SEV_STATUS, SEV_ICON } from '@/components/dashboard/SegmentedBar.tsx';
import type { siteStats } from '@/lib/dashboard.ts';

type S = Awaited<ReturnType<typeof siteStats>>;
const PILLAR_ICON = { visual: Contrast, voice: Mic, keyboard: Keyboard, screen_reader: AudioLines } as const;

export function AccessibilityBreakdown({ base, byPillar, byFix, bySeverity }: { base: string; byPillar: NonNullable<S['byPillar']>; byFix: NonNullable<S['byFix']>; bySeverity: NonNullable<S['bySeverity']> }) {
  const max = Math.max(1, ...Object.values(byPillar));
  return (
    <details className="mt-4 rounded-2xl border border-stone-line bg-white px-5 sm:px-7" data-testid="a11y-breakdown">
      <summary className="flex min-h-14 cursor-pointer items-center font-semibold text-ink">Accessibility findings: who they affect, who fixes them, how serious</summary>
      <div className="grid gap-6 pb-5 md:grid-cols-3">
        <div><h3 className="mb-2 font-semibold text-ink">Who it affects</h3>
          <ul className="space-y-1">{PILLAR_KEYS.map((k) => { const Icon = PILLAR_ICON[k]; const v = byPillar[k]; return (
            <li key={k}><Link href={`${base}/reports?pillar=${k}`} className="group block rounded-lg p-1.5 hover:bg-pine-50">
              <span className="flex items-center gap-2 text-[15px]"><Icon aria-hidden className="size-4 text-pine-600" /><span className="flex-1 font-medium text-ink group-hover:underline">{PILLARS[k].label}</span><span className="font-semibold tabular-nums text-ink">{v}</span></span>
              <span aria-hidden className="mt-1 block h-1.5 rounded-full bg-pine-100"><span className="block h-1.5 rounded-full bg-ink" style={{ width: `${(v / max) * 100}%` }} /></span>
            </Link></li>); })}</ul></div>
        <div><h3 className="mb-2 font-semibold text-ink">Who fixes it</h3><SegmentedBar title="Accessibility findings by who fixes them" parts={(['design', 'no_code', 'dev'] as const).map((k) => ({ key: k, label: FIX_LABELS[k], value: byFix[k], color: FIX_COLORS[k] }))} /></div>
        <div><h3 className="mb-2 font-semibold text-ink">How serious</h3><SegmentedBar title="Accessibility findings by severity" parts={(['critical', 'serious', 'moderate', 'minor'] as const).map((k) => ({ key: k, label: k[0].toUpperCase() + k.slice(1), icon: SEV_ICON[k], value: bySeverity[k], color: SEV_STATUS[k] }))} /></div>
      </div>
    </details>
  );
}
