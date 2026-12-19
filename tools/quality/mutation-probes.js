// Small, targeted mutation gate. Each mutant runs in an isolated temporary copy;
// a compile/setup failure is NOT evidence that a behavioral mutant was killed.
import { mkdtempSync, cpSync, symlinkSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { strict as assert } from 'node:assert';

const root = resolve('.');
const temp = mkdtempSync(join(tmpdir(), 'arcadia-mutations-'));
const file = 'tests/genesis-invariants.test.ts';
function run(filter) {
  const args = [join(root, 'node_modules/vitest/vitest.mjs'), 'run', '--project', 'fast', file];
  if (filter) args.push('-t', filter);
  return spawnSync(process.execPath, args, {
    cwd: temp,
    encoding: 'utf8',
    timeout: 60000,
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
  });
}
try {
  for (const name of [
    'src',
    'tests',
    'vitest.config.ts',
    'vitest.workspace.ts',
    'package.json',
    'tsconfig.json',
  ])
    cpSync(join(root, name), join(temp, name), { recursive: true });
  symlinkSync(join(root, 'node_modules'), join(temp, 'node_modules'), 'dir');
  const healthy = run();
  assert.equal(healthy.status, 0, healthy.stdout + healthy.stderr);
  const mutants = [
    {
      file: 'src/sim/genesis/model.ts',
      from: 'Math.max(min, Math.min(max, value))',
      to: 'value',
      test: 'bounded clamp',
    },
    {
      file: 'src/sim/genesis/observer.ts',
      from: 'v.food--;',
      to: 'v.food++;',
      test: 'ration conservation',
    },
    {
      file: 'src/sim/genesis/history.ts',
      from: "throw new Error('History cause must reference an existing event');",
      to: '// mutation: omit validation',
      test: 'causal integrity',
    },
  ];
  for (const m of mutants) {
    const path = join(temp, m.file);
    const original = readFileSync(path, 'utf8');
    assert.equal(
      original.split(m.from).length,
      2,
      'Mutation target missing or ambiguous: ' + m.file,
    );
    writeFileSync(path, original.replace(m.from, m.to));
    const result = run(m.test);
    writeFileSync(path, original);
    const output = result.stdout + result.stderr;
    assert.equal(result.status, 1, 'Mutant survived or did not run: ' + m.test + '\n' + output);
    assert.match(
      output,
      /AssertionError/,
      'Failure must be an assertion: ' + m.test + '\n' + output,
    );
    console.log('KILLED: ' + m.test);
  }
  console.log('3/3 targeted behavioral mutants killed');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
