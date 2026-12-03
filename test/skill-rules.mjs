// The project skills must agree with the code they describe: each rule summary is exactly what the generator makes, every ID and path they name
// exists, borrowed ideas are pinned to a repository, commit and licence, no skill tells an agent to fetch or install anything, and only these
// skill folders are tracked under .claude. Run: node --experimental-strip-types test/skill-rules.mjs
import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
import { SKILLS, SECURITY, render, withBlock, readRules, securityChecks } from '../scripts/gen-skill-rules.mjs';
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };

const ruleFiles = fs.readdirSync('src/rules').filter((f) => f.endsWith('.json') && !f.startsWith('_')).map((f) => `src/rules/${f}`);
const { passive, launch } = securityChecks();
const known = new Set([...ruleFiles.flatMap((f) => readRules(f).map((r) => r.ruleId)), ...passive.map((c) => c.id), ...launch.map((c) => c.id)]);
const admitted = new Set(JSON.parse(fs.readFileSync('src/rules/_admissions.json', 'utf8')).rules.map((a) => a.ruleId));
const covered = SKILLS.flatMap((s) => s.files);
check('no rule file is covered twice', new Set(covered).size === covered.length);
check('the folders under .claude/skills are exactly the listed skills', String(fs.readdirSync('.claude/skills').sort()) === String(SKILLS.map((s) => s.name).sort()), fs.readdirSync('.claude/skills').join());
check('every rule file and the security checks belong to a skill', [...ruleFiles, SECURITY[0]].every((f) => covered.includes(f)), [...ruleFiles, SECURITY[0]].filter((f) => !covered.includes(f)).join());
check('the security summary lists SEC-001 to SEC-014', passive.length === 10 && launch.length === 4, `${passive.length}+${launch.length}`);
const ignored = (p) => spawnSync('git', ['check-ignore', '-q', '--no-index', p]).status === 0;

for (const s of SKILLS) {
  const dir = `.claude/skills/${s.name}`; const text = fs.readFileSync(`${dir}/SKILL.md`, 'utf8'); const t = (n, ok, x) => check(`${s.name}: ${n}`, ok, x);
  t('the rule summary is exactly what the generator makes (run node scripts/gen-skill-rules.mjs)', text === withBlock(text, render(s)));
  const files = s.files.filter((f) => f !== SECURITY[0]);
  if (files.length) {
    const edited = (f) => readRules(f).map((r, i) => (i ? r : { ...r, scoreEligible: !r.scoreEligible }));
    t('a changed rule would make the summary out of date', withBlock(text, render(s, edited)) !== text);
    const marked = files.flatMap((f) => readRules(f).filter((r) => r.scoreEligible).map((r) => r.ruleId));
    t('every rule shown as counting toward the score has an admission', marked.every((id) => admitted.has(id)) && files.flatMap((f) => readRules(f)).filter((r) => admitted.has(r.ruleId)).every((r) => marked.includes(r.ruleId)), `${marked.length}`);
  }
  const ids = [...new Set(text.match(/\b(?:A11Y|PC|UX|MOB|TRUST|DESIGN|CONV|PERF|DIFF|SEC)-\d{3}\b/g) ?? [])];
  t('every rule ID it names exists', (ids.length > 0 || !s.files.length) && ids.every((id) => known.has(id)), ids.filter((id) => !known.has(id)).join());
  const paths = [...new Set([...text.matchAll(/`(?:node )?((?:src|lib|test|scripts|docs|skills|fixture|packages|scanner|vendor|analysis)\/[A-Za-z0-9_.\/-]+)`/g)].map((m) => m[1]))];
  t('every file path it names exists', paths.length >= 3 && paths.every((p) => fs.existsSync(p)), paths.filter((p) => !fs.existsSync(p)).join() || `${paths.length} paths`);
  const lines = text.trimEnd().split('\n').length;
  t('it has its folder’s name and a description, and stays within 80 lines', new RegExp(`^---\\nname: ${s.name}\\ndescription: .{40,}\\n---\\n`).test(text) && lines <= 80, `${lines} lines`);
  const borrowed = text.split('\n').filter((l) => /^- Borrowed/.test(l));
  t('each borrowed idea names the repository, commit and licence', borrowed.every((l) => /[\w.-]+\/[\w.-]+@[0-9a-f]{40} \((MIT|Apache-2\.0|CC-BY-4\.0)\)/.test(l)), `${borrowed.length} borrowed`);
  t('its description fits Claude Code’s listing limit', (text.match(/^description: (.*)$/m)?.[1].length ?? 9999) <= 1536);
  t('it tells no one to fetch instructions or install anything', !/\bnpx |\bnpm (i|install)\b|\bpip install\b|\bcurl |WebFetch|fetch the latest/i.test(text));
  const claims = text.split('\n').filter((l) => /\b(compliant|compliance|complies|conforms|conformance|secure|safe)\b/i.test(l) && !/\b(never|not|no)\b/i.test(l));
  t('it makes no compliance or safety claim', claims.length === 0, claims.join(' | ').slice(0, 160));
  t('it is tracked by git', !ignored(`${dir}/SKILL.md`));
}
for (const s of SKILLS) {
  const dir = `.claude/skills/${s.name}`; const list = fs.readFileSync(`${dir}/references/checklist.md`, 'utf8'); const t = (n, ok, x) => check(`${s.name} checklist: ${n}`, ok, x);
  t('linked from SKILL.md, tracked, and says the rule files decide', fs.readFileSync(`${dir}/SKILL.md`, 'utf8').includes('(references/checklist.md)') && !ignored(`${dir}/references/checklist.md`) && /The rule files decide/.test(list));
  const ids = [...new Set(list.match(/\b(?:A11Y|PC|UX|MOB|TRUST|DESIGN|CONV|PERF|DIFF|SEC)-\d{3}\b/g) ?? [])];
  t('every rule ID it names exists, and it cites its sources', (ids.length >= 5 || !s.files.length) && ids.every((id) => known.has(id)) && /https:\/\//.test(list), ids.filter((id) => !known.has(id)).join() || `${ids.length} IDs`);
  const lines = list.trimEnd().split('\n').length; const claims = list.split('\n').filter((l) => /\b(compliant|compliance|complies|conforms|conformance|secure|safe)\b/i.test(l) && !/\b(never|not|no)\b/i.test(l));
  t('short, with no fetch or install instructions and no compliance or safety claim', lines <= 80 && !/\bnpx |\bnpm (i|install)\b|\bpip install\b|\bcurl |WebFetch|fetch the latest/i.test(list) && !claims.length, claims.join(' | ').slice(0, 120) || `${lines} lines`);
}
const heuristics = fs.readFileSync('.claude/skills/ux-workflow/references/checklist.md', 'utf8'); const wrong = [];
for (let n = 1; n <= 10; n++) {
  const line = heuristics.split('\n').find((l) => l.startsWith(`- H${n} `)) ?? '';
  const cited = readRules('src/rules/ux.json').filter((r) => r.source === `Nielsen usability heuristic ${n}`).map((r) => r.ruleId).sort();
  const listed = (line.match(/UX-\d{3}/g) ?? []).sort(); if (!line || String(cited) !== String(listed)) wrong.push(`H${n}: rules ${cited} / listed ${listed}`);
}
check('each heuristic lists exactly the UX rules whose recorded source is that heuristic', !wrong.length, wrong.join('; '));
check('everything else under .claude stays ignored', ['.claude/launch.json', '.claude/settings.local.json', '.claude/worktrees/x/file.ts', '.claude/skills/someone-elses/SKILL.md'].every(ignored));
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
