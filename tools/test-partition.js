import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { strict as assert } from 'node:assert';

const list = (project) =>
  execFileSync(
    process.execPath,
    ['node_modules/vitest/vitest.mjs', 'list', '--project', project, '--filesOnly'],
    { encoding: 'utf8' },
  )
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => line.replace(/^\[\w+\]\s+/, ''));
const fast = list('fast');
const slow = list('slow');
const expected = readdirSync('tests', { recursive: true })
  .filter((file) => file.endsWith('.test.ts') && !file.split('/').at(-1).startsWith('zzz-'))
  .map((file) => 'tests/' + file)
  .sort();
assert.equal(new Set([...fast, ...slow]).size, fast.length + slow.length, 'FAST/SLOW overlap');
assert.deepEqual([...fast, ...slow].sort(), expected, 'Missing or unexpected test files');
assert.ok(fast.length && slow.length, 'Empty test project');
console.log(`Suite partition verified: ${fast.length} fast, ${slow.length} slow.`);
