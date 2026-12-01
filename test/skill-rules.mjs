// The Accessibility skill must agree with the rules it describes: its table is exactly what the generator makes from the rule file, its counts and
// score marks match the rule and admission records, everything it names exists, and only the project's own skills are tracked by git.
// Run: node --experimental-strip-types test/skill-rules.mjs
import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
import { SKILLS, render, readRules } from '../scripts/gen-skill-rules.mjs';
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const { ruleLoader } = await import('../src/engines/rule-engine/RuleLoader.ts');

const [{ rules: source, skill }] = SKILLS; const rules = readRules(source); const table = fs.readFileSync(`${skill}/rules.md`, 'utf8'); const text = fs.readFileSync(`${skill}/SKILL.md`, 'utf8');
check('rules.md is exactly what the generator makes from the rule file (run node scripts/gen-skill-rules.mjs)', table === render(rules, source));
const edited = rules.map((r, i) => (i ? r : { ...r, severity: r.severity === 'low' ? 'high' : 'low' }));
check('a changed rule would make rules.md out of date', render(edited, source) !== table);
const rows = table.split('\n').filter((l) => /^\| [A-Z0-9]+-\d{3} \|/.test(l)).map((l) => l.split('|').map((c) => c.trim()));
check('every rule has exactly one row, and there are no others', rows.length === rules.length && new Set(rows.map((r) => r[1])).size === rules.length && rules.every((r) => rows.some((x) => x[1] === r.ruleId)), `${rows.length}/${rules.length}`);
const who = rows.reduce((n, r) => ({ ...n, [r[3]]: (n[r[3]] ?? 0) + 1 }), {});
check('19 decided by code, 2 by the AI review, 1 by a person', who.Code === 19 && who['AI review'] === 2 && who.Person === 1, JSON.stringify(who));
const marked = rows.filter((r) => r[5] === 'Yes').map((r) => r[1]).sort();
const admitted = JSON.parse(fs.readFileSync('src/rules/_admissions.json', 'utf8')).rules.map((a) => a.ruleId).filter((id) => rules.some((r) => r.ruleId === id)).sort();
const loaded = ruleLoader().loadAllRules({ includeDisabled: true }).filter((r) => r.scoreEligible && rules.some((x) => x.ruleId === r.ruleId)).map((r) => r.ruleId).sort();
check('the 12 rules marked as counting are the ones with an admission, and the ones the loader scores', marked.length === 12 && String(marked) === String(admitted) && String(marked) === String(loaded), `${marked.length} marked, ${admitted.length} admitted, ${loaded.length} loaded`);

const ids = [...new Set(text.match(/A11Y-\d{3}/g) ?? [])];
check('every rule ID named in SKILL.md exists', ids.length > 0 && ids.every((id) => rules.some((r) => r.ruleId === id)), ids.join());
const paths = [...new Set([...text.matchAll(/`(?:node )?((?:src|lib|test|scripts|docs|skills|fixture)\/[A-Za-z0-9_.\/-]+)`/g)].map((m) => m[1]))];
check('every file path named in SKILL.md exists', paths.length >= 10 && paths.every((p) => fs.existsSync(p)), paths.filter((p) => !fs.existsSync(p)).join() || `${paths.length} paths`);
const front = /^---\nname: avara-accessibility\ndescription: .{40,}\n---\n/.test(text); const lines = text.trimEnd().split('\n').length;
check('SKILL.md has its name and description, stays within 80 lines and copies no table', front && lines <= 80 && !/^\|/m.test(text), `${lines} lines`);

const ignored = (p) => spawnSync('git', ['check-ignore', '-q', '--no-index', p]).status === 0;
check('the skill is tracked by git', !ignored(`${skill}/SKILL.md`) && !ignored(`${skill}/rules.md`));
check('everything else under .claude stays ignored', ['.claude/launch.json', '.claude/settings.local.json', '.claude/worktrees/x/file.ts', '.claude/skills/someone-elses/SKILL.md'].every(ignored));
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
