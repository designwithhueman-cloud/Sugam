'use client';
// Every tool, one view: the same fix panel the report uses (components/report/FixPanel.tsx).
import type { AvaraFix } from '@/lib/report-types.ts';
import { FixPanel } from './FixPanel.tsx';

export function AvaraFixTabs({ fixes, id, findingId }: { fixes: AvaraFix[]; id: string; findingId?: string }) {
  return <FixPanel fixes={fixes} id={id} findingId={findingId} />;
}
