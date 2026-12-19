import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';
import { strict as assert } from 'node:assert';

const track = process.argv[2];
assert.ok(['genesis', 'classic'].includes(track), 'Use genesis or classic');
const cli = 'node_modules/vitest/vitest.mjs';
const files = execFileSync(process.execPath, [cli, 'list', '--project', 'fast', '--filesOnly'], {
  encoding: 'utf8',
})
  .trim()
  .split('\n')
  .map((line) => line.replace(/^\[fast\]\s+/, ''));
const isActive = (file) =>
  basename(file).startsWith('genesis-') ||
  ['prng.test.ts', 'sim-math.test.ts', 'time.test.ts', 'lint-rule.test.ts'].includes(
    basename(file),
  );
const selected = files.filter((file) => isActive(file) === (track === 'genesis'));
assert.ok(selected.length, 'Empty track');
console.log(`${track}: ${selected.length} FAST files`);
execFileSync(process.execPath, [cli, 'run', '--project', 'fast', ...selected], {
  stdio: 'inherit',
});
