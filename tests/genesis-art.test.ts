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
  expect(landscape(s)).toBe('winter');
});

it('uses different stable silhouettes and action-dependent poses without mutating a life', async () => {
  const { drawBeing, beingPose } = await import('../src/render/genesis-art.js');
  const s = createWorld('visual', 2);
  const b = s.beings[0]!;
  const art = (subject: typeof b, frame = 0) => {
    const calls: unknown[] = [];
    const ctx = {
      fillStyle: '',
      fillRect(...coords: number[]) {
        calls.push([this.fillStyle, ...coords]);
      },
    };
    drawBeing(ctx as unknown as CanvasRenderingContext2D, subject, 0, 0, 2, frame);
    return JSON.stringify(calls);
  };
  const before = worldDigest(s);
  expect(
    new Set(Array.from({ length: 8 }, (_, appearance) => art({ ...b, appearance }))).size,
  ).toBe(8);
  expect(beingPose({ ...b, hunger: 95 })).toBe('hungry');
  expect(art({ ...b, hunger: 95 })).not.toEqual(art(b));
  expect(art(b, 1)).not.toEqual(art(b, 0));
  expect(worldDigest(s)).toBe(before);
});

it('shows charter changes, prosperity, crisis and individual memorials from facts without modifying the world', async () => {
  const { settlementLook, graveLayout } = await import('../src/render/genesis-settlement-art.js');
  const { die } = await import('../src/sim/genesis/world.js');
  const s = createWorld('place', 4);
  const v = s.economy.villages[0]!;
  const looks = ['commons', 'reserve', 'mutual-aid', 'memory'].map((policy) => {
    v.charter = {
      policy: policy as 'commons' | 'reserve' | 'mutual-aid' | 'memory',
      since: 0,
      event: 1,
    };
    return settlementLook(s, v).roof;
  });
  expect(new Set(looks).size).toBe(4);
  expect(settlementLook(s, v).crisis).toBe(false);
  v.food = 0;
  s.beings.forEach((b) => {
    b.food = 0;
    b.x = 480;
    b.y = 320;
  });
  expect(settlementLook(s, v).crisis).toBe(true);
  s.beings.forEach((b) => die(s, b, 'age'));
  const before = worldDigest(s);
  const graves = graveLayout(s);
  expect(graves.size).toBe(4);
  expect(new Set([...graves.values()].map((p) => JSON.stringify(p))).size).toBe(4);
  expect(settlementLook(s, v).abandoned).toBe(true);
  expect(worldDigest(s)).toBe(before);
});

it('prioritizes non-overlapping map labels and does not move authoritative subjects', async () => {
  const { placeMapLabel } = await import('../src/render/genesis-renderer.js');
  const village = { x: 450, y: 336, w: 90, h: 18 };
  const occupied = [village];
  for (let i = 0; i < 12; i++) {
    const label = placeMapLabel({ x: 480, y: 320 }, 52, occupied);
    if (label) occupied.push(label);
  }
  expect(occupied.length).toBeGreaterThan(2);
  for (let i = 0; i < occupied.length; i++) {
    const a = occupied[i]!;
    for (const b of occupied.slice(0, i))
      expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(
        true,
      );
  }
});
it('settlement in mourning is distinguishable from a living prosperous village and recovers over time', async () => {
  const { die } = await import('../src/sim/genesis/world.js');
  const { villageCondition } = await import('../src/sim/genesis/society.js');
  const { settlementLook } = await import('../src/render/genesis-settlement-art.js');
  const s = createWorld('mourning-map', 4);
  const v = s.economy.villages[0]!;
  s.tick = DAY_TICKS;
  die(s, s.beings[0]!, 'age');
  expect(villageCondition(s, v)).toBe('Aldea en duelo');
  expect(settlementLook(s, v).mourning).toBe(true);
  die(s, s.beings[1]!, 'age');
  expect(villageCondition(s, v)).toBe('Aldea diezmada');
  s.tick += DAY_TICKS * 6;
  expect(settlementLook(s, v).mourning).toBe(false);
  expect(villageCondition(s, v)).toBe('Campamento');
});

it('keeps depopulation visually distinguishable from a prosperous village after harvest returns', async () => {
  const { settlementLook } = await import('../src/render/genesis-settlement-art.js');
  const { die } = await import('../src/sim/genesis/world.js');
  const s = createWorld('empty-square', 8);
  const v = s.economy.villages[0]!;
  for (const b of s.beings.slice(0, 7)) die(s, b, 'starvation');
  s.tick = DAY_TICKS * 14;
  v.food = 60;
  Object.assign(s.beings[7]!, { hunger: 10, food: 2 });
  const look = settlementLook(s, v);
  expect(look.crisis).toBe(false);
  expect(look.mourning).toBe(false);
  expect(look.recovering).toBe(true);
});
