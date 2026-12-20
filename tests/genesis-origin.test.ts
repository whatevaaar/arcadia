import { expect, it } from 'vitest';
import { createWorld, loadWorld, saveWorld, worldDigest } from '../src/sim/genesis/world.js';
import { stepWorld } from '../src/sim/genesis/life.js';
import { originForSeed } from '../src/sim/genesis/origin.js';
import { openingPremise } from '../src/app/genesis-opening.js';
import { generateGenesisSeed } from '../src/app/seed.js';
import { DAY_TICKS, alive, distanceSquared } from '../src/sim/genesis/model.js';

it('creates three deterministic and materially distinct new origins without changing legacy seeds', () => {
  const origins = new Map<string, string>();
  for (let i = 0; i < 36; i++) {
    const seed = generateGenesisSeed(i);
    const origin = originForSeed(seed)!;
    origins.set(origin.name, seed);
  }
  expect(origins.size).toBe(3);
  const legacy = createWorld('ogfbmuitc2hr', 8);
  expect(legacy.economy.villages[0]!.name).toBe('El Claro');
  expect(legacy.economy.villages[0]!.food).toBe(11);
  expect(originForSeed(legacy.seed)).toBeUndefined();
  const layouts = new Set<string>();
  for (const seed of origins.values()) {
    const s = createWorld(seed, 8),
      same = createWorld(seed, 8);
    expect(worldDigest(s)).toBe(worldDigest(same));
    const v = s.economy.villages[0]!;
    expect(openingPremise(s)).toContain(originForSeed(seed)!.premise);
    expect(openingPremise(s)).toContain(v.food + ' raciones');
    const distances = s.economy.sites.map((site) => distanceSquared(site, v));
    layouts.add(JSON.stringify([v.food, v.wood, distances]));
    for (let tick = 0; tick < DAY_TICKS * 7; tick++) stepWorld(s);
    expect(s.beings.filter(alive).length).toBeGreaterThan(0);
    expect(worldDigest(loadWorld(saveWorld(s))!)).toBe(worldDigest(s));
  }
  expect(layouts.size).toBe(3);
});
