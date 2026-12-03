// Runs the passive checks on one observation and returns the only thing that may be kept: results whose every string is masked, or nothing (fail closed). The verdict is one of three fixed
// sentences, decided here from the findings. Low and informational items are listed but never make an exposure.
import { safeToStore, type MaskOptions } from './mask.ts';
import { PATTERNS_VERSION } from './patterns.ts';
import type { Check, CheckResult, Context } from './finding.ts';
import type { Observation } from './observation.ts';
import { sec015, sec016 } from './secrets.ts';
import { sec017, sec018, sec019 } from './exposed.ts';
import { sec020, sec021, sec022 } from './transport.ts';
import { sec023, sec024, sec025, sec026, sec027, sec028, sec029 } from './account.ts';
import { sec030, sec031, sec032, sec033, sec034 } from './payment.ts';
import { sec035, sec036, sec037, sec038, sec039, sec040, sec041 } from './privacy.ts';
import { sec042 } from './abuse.ts';

export const VERDICTS = ['Exposure found', 'No exposure found in checks run', 'Could not check'] as const;
export type Verdict = (typeof VERDICTS)[number];
export const CHECKS: Check[] = [sec015, sec016, sec017, sec018, sec019, sec020, sec021, sec022, sec023, sec024, sec025, sec026, sec027, sec028, sec029, sec030, sec031, sec032, sec033, sec034, sec035, sec036, sec037, sec038, sec039, sec040, sec041, sec042];
/** Said on every report, whatever was found. */
export const ALWAYS_NOT_CHECKED = ['Not checked: database and storage exposure (requires ownership verification)', 'Not checked: fixed private files such as /.env and /.git (requires ownership verification)'];
export type PassiveReport = { patternsVersion: string; verdict: Verdict; results: CheckResult[]; notChecked: string[]; limits: string[] };

export function verdictOf(results: CheckResult[], pagesRead: number): Verdict {
  if (results.some((r) => r.status === 'found' && r.findings.some((f) => f.severity !== 'low' && f.severity !== 'info'))) return 'Exposure found';
  return !pagesRead || results.every((r) => r.status === 'could_not_check') ? 'Could not check' : 'No exposure found in checks run';
}

export function runChecks(obs: Observation, ctx: Context, o: { checks?: Check[]; mask?: MaskOptions } = {}): { ok: true; report: PassiveReport } | { ok: false; reason: string } {
  const results = (o.checks ?? CHECKS).map((check) => check(obs, ctx));
  const report: PassiveReport = { patternsVersion: PATTERNS_VERSION, verdict: verdictOf(results, obs.pages.length), results,
    notChecked: [...ALWAYS_NOT_CHECKED, ...results.filter((r) => r.status === 'could_not_check').map((r) => `Not checked: ${r.title.toLowerCase()} (${r.why ?? 'could not be checked'})`), ...results.flatMap((r) => r.verifyWithBuilder ?? [])], limits: obs.limits };
  const safe = safeToStore(report, o.mask);
  return safe.ok ? { ok: true, report: safe.value } : { ok: false, reason: safe.reason };
}
