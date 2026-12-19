import { expect, it } from 'vitest';
import { layoutBeings, landscape } from '../src/render/genesis-art.js';
import { createWorld, worldDigest } from '../src/sim/genesis/world.js';
import { distanceSquared, DAY_TICKS } from '../src/sim/genesis/model.js';
it('declutters a crowd without mutating simulation or moving selected being', () => {
  const s = createWorld('art', 8);
  s.beings.forEach((b) => Object.assign(b, { x: 480, y: 320 }));
  const before = worldDigest(s);
  const layout = layoutBeings(s.beings, 1);
  expect(layout.get(1)).toEqual({ x: 480, y: 320 });
  const points = [...layout.values()];
  expect(
    points.every((p, i) => points.slice(0, i).every((q) => distanceSquared(p, q) >= 27 ** 2)),
  ).toBe(true);
  expect(worldDigest(s)).toBe(before);
  expect(layoutBeings(s.beings, 1)).toEqual(layout);
});
it('weather changes the actual terrain palette across the year', () => {
  const s = createWorld('art', 8);
  expect(landscape(s)).toBe('spring');
  s.tick = DAY_TICKS * 6;
  expect(['summer', 'frost']).toContain(landscape(s));
  s.tick = DAY_TICKS * 21;
  expect(['winter', 'dry']).toContain(landscape(s));
});
