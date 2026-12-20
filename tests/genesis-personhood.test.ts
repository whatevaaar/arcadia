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

it('a fearful person refuses a costly promise, leaves a causal grievance, and can repair it only once', () => {
  const s = createWorld('refusal', 2);
  const [a, b] = s.beings;
  Object.assign(a!, { x: 100, y: 100, food: 1, hunger: 64, energy: 80 });
  Object.assign(b!, { x: 110, y: 100, hunger: 90, food: 0, mood: 60, energy: 90 });
  relationship(a!, b!.id).affection = 35;
  relationship(b!, a!.id).affection = 65;
  a!.person.guard = 80;
  b!.person.guard = 10;
  s.tick = 120;
  advancePersonhood(s, a!);
  const decision = chooseIntention(s, a!);
  expect(decision.kind).toBe('refuse');
  completeIntention(s, a!, decision);
  expect(a!.food).toBe(1);
  expect(b!.hunger).toBe(90);
  const refusal = s.history.find((e) => e.kind === 'refusal')!;
  expect(refusal.causes).toContain(a!.person.promise);
  expect(b!.person.guard).toBe(28);
  s.tick += DAY_TICKS;
  b!.hunger = 5;
  a!.hunger = 5;
  const repair = {
    kind: 'reconcile' as const,
    target: a!.id,
    point: a!,
    remaining: 0,
    reason: 'repair',
  };
  completeIntention(s, b!, repair);
  expect(s.history.find((e) => e.kind === 'reconciliation')?.causes).toContain(refusal.id);
  completeIntention(s, b!, repair);
  expect(s.history.filter((e) => e.kind === 'reconciliation')).toHaveLength(1);
});

it('habits select distinct downtime activities, with real comfort and a cooldown', async () => {
  const { personalIntention, personalCompletion } =
    await import('../src/sim/genesis/personhood.js');
  const { beingPose } = await import('../src/render/genesis-art.js');
  const s = createWorld('routine', 3);
  const [a, b, c] = s.beings;
  Object.assign(a!, { hunger: 10, energy: 90, mood: 40, lastSocial: -600 });
  relationship(a!, c!.id).affection = 50;
  for (const friend of [b!, c!]) Object.assign(friend, { hunger: 20, energy: 80 });
  const expected = [
    ['hearth', 'hearth-moment', 'warm'],
    ['solitude', 'quiet-moment', 'quiet'],
    ['company', 'company-moment', 'company'],
    ['craft', 'craft-moment', 'craft'],
  ] as const;
  s.tick = DAY_TICKS * 3;
  a!.person.anchor = { x: a!.x + 70, y: a!.y };
  for (const [habit, reason, pose] of expected) {
    a!.person.habit = habit;
    a!.person.lastVisit = -DAY_TICKS;
    a!.mood = 40;
    const intent = personalIntention(s, a!, [b!, c!])!;
    expect(intent.reason).toBe(reason);
    expect(beingPose({ ...a!, intention: intent })).toBe(pose);
    if (habit === 'company') expect(intent.target).toBe(c!.id);
    personalCompletion(s, a!, intent);
    expect(a!.mood).toBe(48);
    expect(a!.person.crafted).toBe(habit === 'craft' ? 1 : 0);
    expect(personalIntention(s, a!, [b!, c!])).toBeNull();
  }
  a!.person.lastVisit = -DAY_TICKS;
  a!.hunger = 90;
  expect(personalIntention(s, a!, [b!, c!])).toBeNull();
  expect(chooseIntention(s, a!).reason).not.toContain('-moment');
});

it('preserves personal craft across checkpoints and upgrades older saves', async () => {
  const { keepsakeLabel, personalCompletion } = await import('../src/sim/genesis/personhood.js');
  const s = createWorld('personal-objects', 8);
  expect(new Set(s.beings.map(keepsakeLabel)).size).toBe(8);
  const b = s.beings[0]!;
  personalCompletion(s, b, {
    kind: 'wander',
    target: null,
    point: b,
    remaining: 0,
    reason: 'craft-moment',
  });
  expect(loadWorld(saveWorld(s)).beings[0]!.person.crafted).toBe(1);
  const older = JSON.parse(saveWorld(s));
  delete older.beings[0].person.crafted;
  expect(loadWorld(JSON.stringify(older)).beings[0]!.person.crafted).toBe(0);
});

it('grief becomes a memory and a voluntary, repeatable memorial visit after mourning ends', async () => {
  const { rememberedLosses, personalIntention, personalCompletion } =
    await import('../src/sim/genesis/personhood.js');
  const s = createWorld('memorial', 2);
  const [a, b] = s.beings;
  relationship(a!, b!.id).affection = 80;
  die(s, b!, 'starvation');
  s.tick = DAY_TICKS * 8;
  Object.assign(a!, { x: b!.x + 60, y: b!.y, hunger: 10, energy: 80 });
  advancePersonhood(s, a!);
  expect(a!.person.grief).toHaveLength(0);
  expect(rememberedLosses(s, a!).map((p) => p.id)).toEqual([b!.id]);
  const i = personalIntention(s, a!, [])!;
  expect(i.reason).toBe('memorial');
  personalCompletion(s, a!, i);
  expect(a!.person.lastMemorial).toBe(s.tick);
  expect(personalIntention(s, a!, [])).toBeNull();
  expect(loadWorld(saveWorld(s)).beings[0]!.person.lastMemorial).toBe(s.tick);
});
