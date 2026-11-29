// The four views of one project's results. Every project page shows it, so a person always knows where they are and can move between
// what the page found, whether their journeys work, and what happened over time. Older pages (Reports, Scanner, Launch check, Before and after)
// keep their addresses and sit under the tab they belong to.
import Link from 'next/link';
import { cn } from '@/lib/utils.ts';

export type Tab = 'overview' | 'page-security' | 'journeys' | 'history';
const TABS: [Tab, string, string][] = [['overview', 'Overview', ''], ['page-security', 'Page & security', '/page-security'], ['journeys', 'Journeys', '/flows'], ['history', 'History', '/history']];
/** Which tab each older page belongs to, by the name it passes to ProjectHead. */
export const TAB_OF: Record<string, Tab> = { 'Ready to launch?': 'overview', Scanner: 'page-security', Reports: 'page-security', 'Launch check': 'page-security', 'Page & security': 'page-security', Flows: 'journeys', Journeys: 'journeys', 'Before and after': 'history', History: 'history' };

export function ProjectTabs({ base, active, free = false }: { base: string; active: Tab; free?: boolean }) {
  // Free: Overview, Findings and History. Journeys are part of the paid plans, so the tab is not offered (the address still explains why).
  const tabs = TABS.filter(([k]) => !(free && k === 'journeys')).map(([k, l, p]) => [k, free && k === 'page-security' ? 'Findings' : l, p] as [Tab, string, string]);
  return (
    <nav aria-label="Project results" data-testid="project-tabs" className="-mt-2 mb-6 border-b border-stone-line">
      <ul className="flex flex-wrap gap-x-1">
        {tabs.map(([key, label, path]) => (
          <li key={key}><Link href={base + path} aria-current={key === active ? 'page' : undefined} className={cn('inline-flex min-h-11 items-center border-b-[3px] px-3 text-[15px] font-semibold', key === active ? 'border-ink text-ink' : 'border-transparent text-pine-700 hover:text-ink')}>{label}</Link></li>
        ))}
      </ul>
    </nav>
  );
}
