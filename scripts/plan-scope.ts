// The plan-scope audit, generated from the live rule library: every rule id, its category, how it is answered, whether it can move a score, and whether it
// runs on Free. Writes docs/plan-scope.md between the markers (`npm run plan-scope`); test/plan-policy.mjs fails when the file is out of date.
// Usage: node --experimental-strip-types scripts/plan-scope.ts [--check]
import fs from 'node:fs'; import path from 'node:path';
import { ruleLoader } from '../src/engines/rule-engine/RuleLoader.ts';
import { scanScope } from '../lib/plans.ts';
import { CATEGORIES } from '../lib/avara/catalog.ts';

const START = '<!-- plan-scope:start -->', END = '<!-- plan-scope:end -->';
export function table(): string {
  const free = scanScope('free'); const outside = new Set(free.outside.map((id) => CATEGORIES[id as keyof typeof CATEGORIES].label));
  const rules = ruleLoader().loadAllRules().filter((r) => r.enabled !== false).sort((a, b) => a.category.localeCompare(b.category) || a.ruleId.localeCompare(b.ruleId, 'en', { numeric: true }));
  const how = (r: (typeof rules)[number]) => { const t = r.evaluator?.type ?? (r.mode === 'H' ? 'llm' : r.mode === 'U' ? 'human' : r.mode === 'R' ? 'rollup' : 'detector'); return t === 'llm' ? 'AI' : t === 'human' ? 'a person' : t === 'rollup' ? 'summary' : 'detector'; };
  const freeRuns = (r: (typeof rules)[number]) => (outside.has(r.category) ? 'outside plan' : how(r) === 'AI' ? 'no (AI is paid)' : how(r) === 'a person' ? 'no (needs a person)' : how(r) === 'summary' ? 'summary' : 'runs');
  const rows = rules.map((r) => `| ${r.ruleId} | ${r.category} | ${how(r)} | ${r.scoreEligible && r.weight > 0 && how(r) !== 'summary' ? 'yes' : 'no'} | ${freeRuns(r)} | ${how(r) === 'AI' ? 'Creator, Agency (with AI on)' : how(r) === 'a person' ? 'a person' : 'yes'} |`);
  const counts = new Map<string, { free: number; all: number }>(); for (const r of rules) { const c = counts.get(r.category) ?? { free: 0, all: 0 }; c.all++; if (freeRuns(r) === 'runs') c.free++; counts.set(r.category, c); }
  const sum = [...counts].map(([c, n]) => `| ${c} | ${outside.has(c) ? 'outside the Free plan' : 'in the Free plan'} | ${n.all} | ${n.free} |`);
  return [`${rules.length} enabled rules, generated from \`src/rules/*.json\` and \`lib/plans.ts\`. Do not edit by hand: run \`npm run plan-scope\`.`, '', '| Category | Free plan | Rules | Rules that run on Free |', '|---|---|---|---|', ...sum, '', '| Rule | Category | Answered by | Can score | Free | Creator / Agency |', '|---|---|---|---|---|---|', ...rows].join('\n');
}
const file = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'docs', 'plan-scope.md');
export const generated = (current: string) => { const i = current.indexOf(START), j = current.indexOf(END); return `${current.slice(0, i + START.length)}\n${table()}\n${current.slice(j)}`; };
if (process.argv[1]?.endsWith('plan-scope.ts')) { const cur = fs.readFileSync(file, 'utf8'); const next = generated(cur); if (process.argv.includes('--check')) { if (next !== cur) { console.error('docs/plan-scope.md is out of date: run npm run plan-scope'); process.exit(1); } } else { fs.writeFileSync(file, next); console.log('docs/plan-scope.md written'); } }
