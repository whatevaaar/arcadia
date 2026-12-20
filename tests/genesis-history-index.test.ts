import { expect, it } from 'vitest';
import { createWorld, loadWorld, saveWorld, worldDigest } from '../src/sim/genesis/world.js';
import { record, historyAfter, eventById } from '../src/sim/genesis/history.js';
import { DAY_TICKS } from '../src/sim/genesis/model.js';
import { stepWorld } from '../src/sim/genesis/life.js';

it('history index matches the linear reference at boundaries and with ID gaps', () => {
  const s = createWorld('history-search', 2);
  for (let i = 0; i < 100; i++) {
    s.nextEventId += i % 3;
    record(s, 'play', s.beings[0]!, s.beings[1]!, 'fixture');
  }
  for (const id of [-1, 0, 1, 10, 50, 99, 100, 150, 200, 999]) {
    expect(historyAfter(s.history, id)).toEqual(s.history.filter((e) => e.id > id));
    expect(eventById(s.history, id)).toEqual(s.history.find((e) => e.id === id));
  }
  const original = worldDigest(s);
  expect(worldDigest(loadWorld(saveWorld(s)))).toBe(original);
  s.history.reverse();
  expect(() => loadWorld(saveWorld(s))).toThrow();
});

it.each([
  ['ogfbmuitc2hr', '115fff84'],
  ['abc', '8c200a9d'],
  ['mild', '6891ff93'],
])('preserves 180-day replay and restores %s', (seed, expected) => {
  const s = createWorld(seed, 8);
  while (s.tick < DAY_TICKS * 180) stepWorld(s);
  expect(worldDigest(s)).toBe(expected);
  expect(worldDigest(loadWorld(saveWorld(s)))).toBe(expected);
});
