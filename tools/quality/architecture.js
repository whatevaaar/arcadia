// Explicit active/legacy boundary; all active source imports must stay active.
// Complexity debt is ratcheted, rather than claiming the entire codebase is clean.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { ESLint } from 'eslint';
import ts from 'typescript';

const ROOT = resolve('.');
const source = readdirSync('src', { recursive: true })
  .map((p) => 'src/' + p)
  .filter((p) => p.endsWith('.ts'));
const active = source.filter(
  (p) =>
    p === 'src/main.ts' ||
    /^src\/sim\/genesis\//.test(p) ||
    /^src\/app\/(genesis-.*|loop|observation|seed)\.ts$/.test(p) ||
    /^src\/render\/genesis-.*\.ts$/.test(p) ||
    /^src\/engine\/(hash|prng|sim-math|time)\.ts$/.test(p) ||
    p === 'src/ui/genesis-strings.ts',
);
const activeSet = new Set([...active, 'src/ui/genesis.css']);
const issues = [];
for (const file of active) {
  const parsed = ts.preProcessFile(readFileSync(file, 'utf8'), true, true);
  for (const { fileName } of parsed.importedFiles) {
    if (!fileName.startsWith('.')) continue;
    const target = relative(ROOT, resolve(dirname(file), fileName)).replace(/\.js$/, '.ts');
    if (!activeSet.has(target)) issues.push(file + ' imports outside active boundary: ' + target);
    if (/^src\/(sim|engine)\//.test(file) && /^src\/(app|ui|render)\//.test(target))
      issues.push(file + ' imports presentation: ' + target);
  }
}
if (issues.length) throw new Error(issues.join('\n'));

const lint = new ESLint({
  overrideConfig: {
    rules: {
      complexity: ['warn', 15],
      'max-lines-per-function': ['warn', { max: 100, skipBlankLines: true, skipComments: true }],
    },
  },
});
const results = await lint.lintFiles(active);
const current = {};
for (const result of results)
  for (const message of result.messages) {
    if (!['complexity', 'max-lines-per-function'].includes(message.ruleId)) continue;
    const match = message.message.match(/^(.+?) has (?:a complexity of |too many lines \()(\d+)/);
    if (!match) throw new Error('Unrecognized metric: ' + message.message);
    const key = relative(ROOT, result.filePath) + ' :: ' + message.ruleId + ' :: ' + match[1];
    (current[key] ??= []).push(Number(match[2]));
  }
for (const values of Object.values(current)) values.sort((a, b) => b - a);
const sorted = Object.fromEntries(Object.entries(current).sort(([a], [b]) => a.localeCompare(b)));
const baselinePath = join('tools', 'quality', 'complexity-baseline.json');
if (process.argv.includes('--write-baseline')) {
  writeFileSync(baselinePath, JSON.stringify(sorted, null, 2) + '\n');
  console.log('Wrote explicit reviewed complexity baseline.');
} else {
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  for (const [key, values] of Object.entries(sorted)) {
    const previous = baseline[key] ?? [];
    if (values.some((n, i) => n > (previous[i] ?? 0)))
      issues.push(key + ': ' + values + ' exceeds ' + previous);
  }
  if (issues.length) throw new Error('New complexity debt:\n' + issues.join('\n'));
  console.log(
    `Architecture gate: ${active.length} active TypeScript modules; no classic imports or increased measured debt.`,
  );
}
