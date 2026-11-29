// Pure rules for the automatic first journey check: which discovered journey to replay, and what the replay verified and did not. No browser, no I/O.
import type { Journey, FlowRun } from '../../packages/contracts/index.ts';
import { describeAssertion, handoffNoun, HANDOFF, isLowValue } from '../../packages/flow-engine/journeys.ts';
import { blockedSummary } from '../../packages/flow-engine/insights.ts';

/** The one journey to replay: the highest-ranked primary visitor task (booking, sign-up, pricing, contact, sign-in), else the first other page that is not a legal or
 *  blog page. Read-only only: a journey with any step other than a click or a wait is never chosen. Discovery already ranks; this only filters and picks. */
export function pickJourney(journeys: Journey[]): Journey | null {
  const eligible = journeys.filter((j) => j.steps.length > 0 && j.steps.every((s) => s.action === 'click' || s.action === 'wait_for') && !isLowValue(j));
  return eligible.find((j) => j.purpose !== 'other') ?? eligible[0] ?? null;
}

export type Verdict = 'works' | 'broken' | 'could_not_verify' | 'unreliable';
export type Explained = { verdict: Verdict; verified: string[]; untested: string[]; expected: string[]; observed: string | null; failedStep: string | null };

/** What the replay proved, in the owner's words. `verified` only ever lists what the run actually observed; `untested` always says what a read-only replay cannot. */
export function explain(journey: Journey, run: FlowRun): Explained {
  const last = journey.steps[journey.steps.length - 1]; const expected = (last?.expect ?? []).map(describeAssertion);
  const failed = run.steps.find((s) => s.status === 'failed'); const bad = failed?.assertions.find((a) => !a.passed);
  const verdict: Verdict = run.status === 'blocked' ? 'could_not_verify' : run.flaky ? 'unreliable' : run.status === 'passed' ? 'works' : 'broken';
  const failedStep = failed ? (journey.steps.find((s) => s.id === failed.stepId)?.label ?? failed.stepId) : null;
  const observed = run.status === 'blocked' ? (blockedSummary(run)?.sentence ?? 'A safety rule stopped the run before it finished.') : bad ? bad.observed : failed?.error ?? null;
  if (journey.external) {
    const noun = handoffNoun(journey.key) ?? 'Link'; const ok = run.status === 'passed' && !run.flaky;
    return { verdict, expected: [`The “${journey.external.label}” link is on the page and points to ${journey.external.destination}.`],
      verified: ok ? journey.external.verified : [`${noun} link not verified.`, run.status === 'blocked' ? 'The check could not finish.' : `No visible “${journey.external.label}” link to that destination was found on the page.`],
      untested: journey.external.unverified, observed, failedStep };
  }
  const verified: string[] = [];
  if (run.steps.some((s) => s.stepId === 'start' && s.status === 'passed')) verified.push('The page opened.');
  for (const s of run.steps) {
    if (s.stepId === 'start' || s.status !== 'passed') continue;
    const label = journey.steps.find((x) => x.id === s.stepId)?.label; if (label) verified.push(`Clicked ‘${label.replace(/^Click ‘?|’$/g, '')}’ and the page responded.`);
    for (const a of s.assertions.filter((x) => x.passed)) verified.push(`${describeAssertion(a.assertion)}.`);
  }
  const noun = ['booking', 'signup', 'contact'].includes(journey.purpose) ? HANDOFF[journey.purpose] : null;
  return { verdict, verified, untested: ['Nothing was typed or submitted: only the click path and the success conditions were checked.', ...(noun ? [`${noun} completion untested.`] : [])], expected, observed, failedStep };
}

/** Why a check did not run or finish, in one sentence for the owner. The page report is never affected. */
export const SKIP_TEXT: Record<string, string> = {
  worker_busy: 'The browser that runs journeys was busy and stayed busy. Your page report is not affected.',
  worker_unavailable: 'The browser that runs journeys is not available right now. Your page report is not affected.',
  no_journey: 'No journey to check: none of the links found on this page leads to a primary visitor task such as booking, signing up, pricing or contact.',
  not_your_site: 'Journeys can only be checked on this project’s own address.',
  rate_limited: 'You have used your journey searches or runs for the moment. Your page report is not affected.',
  blocked_url: 'This address cannot be checked.',
  interrupted: 'The check was interrupted by a restart and was not repeated. Your page report is not affected.',
  error: 'The journey check could not run. Your page report is not affected.',
};
