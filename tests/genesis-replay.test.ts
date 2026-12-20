import { expect, it } from 'vitest';
import { createWorld, loadWorld, saveWorld, worldDigest } from '../src/sim/genesis/world.js';
import { stepWorld } from '../src/sim/genesis/life.js';
import { DAY_TICKS } from '../src/sim/genesis/model.js';

// Phase 38 pre-refactor golden digests, actual eight-founder active game.
it.each([
  ['ogfbmuitc2hr', '8c836a34'],
  ['abc', 'c39a4c8c'],
  ['mild', '005dd7bc'],
])('preserves 28-day canonical replay for %s', (seed, expected) => {
  const state = createWorld(seed, 8);
  for (let tick = 0; tick < DAY_TICKS * 28; tick++) stepWorld(state);
  expect(worldDigest(state)).toBe(expected);
  expect(worldDigest(loadWorld(saveWorld(state)))).toBe(expected);
});

it('accepts the zero-indexed exploration cell in a valid checkpoint', () => {
  const s = createWorld('cell-zero', 1);
  s.beings[0]!.explored = [0, 1];
  expect(loadWorld(saveWorld(s)).beings[0]!.explored).toEqual([0, 1]);
});
