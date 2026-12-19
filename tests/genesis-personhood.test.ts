import { describe, it, expect } from 'vitest';
import {
  createWorld,
  die,
  relationship,
  loadWorld,
  saveWorld,
  worldDigest,
} from '../src/sim/genesis/world.js';
import {
  advancePersonhood,
  meaningfulMemories,
  emotionalCeiling,
} from '../src/sim/genesis/personhood.js';
import { chooseIntention, completeIntention } from '../src/sim/genesis/agency.js';
import { stepWorld } from '../src/sim/genesis/life.js';
import { DAY_TICKS } from '../src/sim/genesis/model.js';
import { record } from '../src/sim/genesis/history.js';
describe('lived individual identity', () => {
  it('a promise can outweigh hunger and costs the actual last ration', () => {
    const s = createWorld('costly', 2);
    const [a, b] = s.beings;
    Object.assign(a!, { x: 100, y: 100, food: 1, hunger: 60, energy: 80 });
    Object.assign(b!, { x: 110, y: 100, hunger: 92, food: 0 });
    relationship(a!, b!.id).affection = 65;
    s.tick = 120;
    advancePersonhood(s, a!);
    const decision = chooseIntention(s, a!);
    expect(decision.reason).toBe('sacrifice');
    completeIntention(s, a!, decision);
    expect(a!.food).toBe(0);
    expect(s.history.some((e) => e.kind === 'sacrifice')).toBe(true);
    expect(b!.hunger).toBe(52);
  });
  it('death produces persistent grief and significant memories survive routine spam', () => {
    const s = createWorld('loss', 2);
    const [a, b] = s.beings;
    relationship(a!, b!.id).affection = 80;
    s.tick = 120;
    advancePersonhood(s, a!);
    die(s, b!, 'age');
    expect(a!.person.grief[0]?.about).toBe(b!.id);
    a!.hunger = 100;
    a!.health = 7;
    a!.mood = 100;
    advancePersonhood(s, a!);
    expect(a!.mood).toBeLessThan(60);
    expect(a!.mood).toBeLessThanOrEqual(emotionalCeiling(a!));
    for (let i = 0; i < 50; i++) record(s, 'play', a!, a!, 'company');
    expect(meaningfulMemories(s, a!).some((e) => e.kind === 'mourning')).toBe(true);
    expect(worldDigest(loadWorld(saveWorld(s)))).toBe(worldDigest(s));
  });
  it('the eight-founder cast creates relationships and survives replay across seeds', () => {
    for (const seed of ['ogfbmuitc2hr', 'winter', 'small-cast']) {
      const s = createWorld(seed, 8);
      for (let i = 0; i < DAY_TICKS * 12; i++) stepWorld(s);
      expect(s.beings.filter((b) => b.died === null).length).toBeGreaterThan(3);
      expect(s.history.some((e) => e.kind === 'commitment')).toBe(true);
      expect(worldDigest(loadWorld(saveWorld(s)))).toBe(worldDigest(s));
    }
  });
});

it('spring frost is forecast before a genuine resource loss, with a mild alternate seed', async () => {
  const { springFrost, advanceStories, frostActive } =
    await import('../src/sim/genesis/stories.js');
  const { advanceEconomy } = await import('../src/sim/genesis/economy.js');
  const s = createWorld('ogfbmuitc2hr', 8);
  const mild = createWorld('mild', 8);
  expect(springFrost(s)).toBe(true);
  expect(springFrost(mild)).toBe(false);
  s.tick = 2 * DAY_TICKS;
  advanceStories(s);
  expect(s.history.some((e) => e.kind === 'forecast' && e.detail === 'frost')).toBe(true);
  expect(frostActive(s)).toBe(false);
  s.tick = 4 * DAY_TICKS;
  const berry = s.economy.sites.find((p) => p.kind === 'food')!;
  const amount = berry.amount;
  advanceEconomy(s);
  expect(berry.amount).toBe(amount - 3);
});
