import { describe, expect, it } from 'vitest';
import { createWorld, die } from '../src/sim/genesis/world.js';
import { advanceStories, drought } from '../src/sim/genesis/stories.js';
import { completeIntention, chooseIntention } from '../src/sim/genesis/agency.js';

describe('grounded stories', () => {
  it('branches into rescue or loss with the same setup and actual choices', () => {
    function scenario(rescue: boolean) {
      const s = createWorld('same-pressure', 2),
        a = s.beings[0]!,
        b = s.beings[1]!;
      Object.assign(a, {
        x: 100,
        y: 100,
        hunger: 10,
        energy: 90,
        trait: 'kind',
        goal: 'belong',
        food: 2,
      });
      Object.assign(b, { x: 112, y: 100, hunger: 80, food: 0 });
      s.economy.villages[0]!.food = 0;
      s.tick = 60;
      advanceStories(s);
      const t = s.director.threads.find((t) => t.actor === b.id)!;
      expect(t.state).toBe('pressure');
      if (rescue) {
        completeIntention(s, a, chooseIntention(s, a));
        expect(s.history.at(-1)?.causes).toContain(t.events[0]);
      } else die(s, b, 'starvation');
      s.tick = 120;
      advanceStories(s);
      return t;
    }
    expect(scenario(true).state).toBe('resolved');
    expect(scenario(false).state).toBe('loss');
  });
  it('forecasts vary with seed but replay exactly', () => {
    const states = Array.from({ length: 12 }, (_, i) => createWorld('climate' + i, 0));
    expect(new Set(states.map((s) => drought(s))).size).toBe(2);
    expect(drought(states[0]!)).toBe(drought(states[0]!));
  });
});

it('48 days across eight worlds create unequal outcomes and actual food crises', async () => {
  const { stepWorld } = await import('../src/sim/genesis/life.js');
  const results = ['ogfbmuitc2hr', 'care', 'winter', 'abc', 'story', 'test', 'mild', 'garden'].map(
    (seed) => {
      const s = createWorld(seed);
      for (let i = 0; i < 28800; i++) stepWorld(s);
      const hunger = s.director.threads.some((t) => t.kind === 'hunger');
      return {
        hunger,
        founders: s.beings.filter((b) => b.died === null && b.parents.length === 0).length,
        population: s.beings.filter((b) => b.died === null).length,
        villages: s.economy.villages.length,
        trade: s.civilization.agreements.filter((a) => a.status === 'fulfilled').length,
      };
    },
  );
  // Competent care can prevent a crisis; the ensemble must still produce real pressure.
  expect(results.filter((r) => r.hunger).length).toBeGreaterThanOrEqual(6);
  const founders = results.map((r) => r.founders);
  expect(new Set(founders).size).toBeGreaterThan(2);
  expect(Math.min(...founders)).toBeGreaterThan(0);
  expect(Math.min(...founders)).toBeLessThan(12);
  expect(Math.max(...founders)).toBe(16);
  expect(new Set(results.map((r) => r.villages)).size).toBeGreaterThan(1);
  expect(results.some((r) => r.population > 16 && r.trade > 0)).toBe(true);
});
