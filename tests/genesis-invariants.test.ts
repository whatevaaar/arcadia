import { expect, it } from 'vitest';
import { createWorld, loadWorld, saveWorld, worldDigest } from '../src/sim/genesis/world.js';
import { bound, DAY_TICKS } from '../src/sim/genesis/model.js';
import { stepWorld } from '../src/sim/genesis/life.js';
import { record } from '../src/sim/genesis/history.js';
import { rationCandidates, reserveRation } from '../src/sim/genesis/observer.js';
import { rankedThreads, villageRisks } from '../src/sim/genesis/chronicle.js';
import { sceneMoments } from '../src/app/observation.js';

it('bounded clamp preserves finite stats in the legal range', () => {
  expect([-100, -1, 0, 30, 100, 101, 1e6].map((n) => bound(n))).toEqual([
    0, 0, 0, 30, 100, 100, 100,
  ]);
  expect(bound(12, 10, 11)).toBe(11);
});

it('ration conservation: intervention transfers exactly one existing ration', () => {
  const state = createWorld('ration-property', 8);
  const b = state.beings[0]!,
    village = state.economy.villages[0]!;
  Object.assign(b, { hunger: 90, food: 0 });
  village.food = 2;
  const total = village.food + b.food;
  expect(rationCandidates(state).map((b) => b.id)).toContain(b.id);
  expect(reserveRation(state, b.id)?.kind).toBe('observer-ration');
  expect(village.food + b.food).toBe(total);
  expect(b.food).toBe(1);
  expect(reserveRation(state, b.id)).toBeUndefined();
});

it('causal integrity: invalid references cannot be committed', () => {
  const state = createWorld('causal-property', 2);
  const before = worldDigest(state);
  expect(() =>
    record(state, 'help', state.beings[0]!, state.beings[1]!, 'invalid', [99999]),
  ).toThrow();
  expect(worldDigest(state)).toBe(before);
});

it.each(Array.from({ length: 12 }, (_, n) => 'invariant-seed-' + n))(
  'generated world %s maintains state and checkpoint invariants',
  (seed) => {
    let state = createWorld(seed, 8);
    for (let day = 0; day < 21; day++) {
      for (let tick = 0; tick < DAY_TICKS; tick++) stepWorld(state);
      if (day % 7 !== 6) continue;
      const ids = new Set(state.beings.map((b) => b.id));
      expect(ids.size).toBe(state.beings.length);
      expect(
        state.beings.every((b) =>
          [b.hunger, b.energy, b.health, b.mood, b.social].every(
            (n) => Number.isFinite(n) && n >= 0 && n <= 100,
          ),
        ),
      ).toBe(true);
      expect(state.economy.villages.every((v) => v.food >= 0 && v.wood >= 0)).toBe(true);
      const seen = new Set<number>();
      expect(
        state.history.every((e) => {
          const valid =
            !seen.has(e.id) &&
            ids.has(e.actor) &&
            (e.target === null || ids.has(e.target)) &&
            [...e.causes, ...(e.context ?? [])].every((id) => seen.has(id));
          seen.add(e.id);
          return valid;
        }),
      ).toBe(true);
      const before = worldDigest(state);
      rankedThreads(state, new Set([1]));
      villageRisks(state);
      rationCandidates(state);
      sceneMoments(state.history, 0, new Set([1]));
      expect(worldDigest(state)).toBe(before);
      const resumed = loadWorld(saveWorld(state));
      expect(worldDigest(resumed)).toBe(before);
      state = resumed;
    }
  },
);
