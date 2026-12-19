import { expect, it } from 'vitest';
import { createWorld, saveWorld, loadWorld, worldDigest } from '../src/sim/genesis/world.js';
import { advanceEconomy, completeWork, foodIntention } from '../src/sim/genesis/economy.js';
import { foundInstitution } from '../src/sim/genesis/culture.js';
import { record } from '../src/sim/genesis/history.js';
import { govern, policyOf, buildingOrder, canWithdraw } from '../src/sim/genesis/society.js';
import { DAY_TICKS } from '../src/sim/genesis/model.js';

it('different actual beliefs produce different construction plans and ration access', () => {
  const run = (creed: 'keepers' | 'open-hand' | 'remembrance') => {
    const s = createWorld(creed, 4);
    const [leader, follower] = s.beings;
    follower!.trait =
      creed === 'keepers' ? 'steadfast' : creed === 'open-hand' ? 'kind' : 'curious';
    follower!.x = leader!.x;
    follower!.y = leader!.y;
    leader!.trait = 'steadfast';
    const origin = record(s, 'help', leader!, follower!, 'food');
    expect(foundInstitution(s, leader!, creed, origin)).toBeDefined();
    const v = s.economy.villages[0]!;
    v.wood = 35;
    s.tick = DAY_TICKS * 6;
    govern(s, v, leader!, s.beings);
    const law = s.history.find((e) => e.kind === 'law');
    expect(law?.causes).toContain(origin.id);
    advanceEconomy(s);
    expect(v.buildings.find((b) => b.status === 'planned')?.kind).toBe(buildingOrder(v)[0]);
    expect(worldDigest(loadWorld(saveWorld(s)))).toBe(worldDigest(s));
    Object.assign(leader!, { x: v.x, y: v.y, hunger: 65, food: 0 });
    v.food = 5;
    const before = v.food;
    const intent = { kind: 'eat' as const, point: v, target: null, remaining: 0, reason: 'store' };
    completeWork(s, leader!, intent);
    expect(v.food).toBe(policyOf(v) === 'reserve' ? before : before - 1);
    if (policyOf(v) === 'reserve') {
      expect(canWithdraw(v, leader!)).toBe(false);
      expect(foodIntention(s, leader!).kind).not.toBe('eat');
      expect(s.history.find((e) => e.kind === 'rationing')?.causes).toContain(law?.id);
      leader!.hunger = 90;
      completeWork(s, leader!, intent);
      expect(v.food).toBe(before - 1);
    }
    return v.buildings.find((b) => b.status === 'planned')?.kind;
  };
  expect(
    new Set(
      ['keepers', 'open-hand', 'remembrance'].map((c) =>
        run(c as 'keepers' | 'open-hand' | 'remembrance'),
      ),
    ).size,
  ).toBe(3);
});

it('a desperate request has different outcomes depending on actual donor and resources', async () => {
  const { chooseIntention, completeIntention } = await import('../src/sim/genesis/agency.js');
  const s = createWorld('asking', 2);
  const [a, b] = s.beings;
  Object.assign(a!, { x: 100, y: 100, hunger: 80, food: 0 });
  Object.assign(b!, { x: 105, y: 100, hunger: 50, food: 1, trait: 'steadfast', goal: 'discover' });
  b!.person.guard = 90;
  s.economy.villages[0]!.food = 0;
  const request = chooseIntention(s, a!);
  expect(request.kind).toBe('request');
  completeIntention(s, a!, request);
  expect(s.history.find((e) => e.kind === 'refusal')?.causes).toContain(
    s.history.find((e) => e.kind === 'request')?.id,
  );
  expect(b!.food).toBe(1);
  expect(a!.hunger).toBe(80);
  expect(chooseIntention(s, a!).kind).not.toBe('request');
  b!.trait = 'kind';
  b!.person.guard = 0;
  b!.hunger = 5;
  s.tick += DAY_TICKS * 3;
  completeIntention(s, a!, chooseIntention(s, a!));
  expect(b!.food).toBe(0);
  expect(a!.hunger).toBe(40);
});

it('the actual eight-founder worlds generate varied charters, requests, and material histories', async () => {
  const { stepWorld } = await import('../src/sim/genesis/life.js');
  const results = ['ogfbmuitc2hr', 'care', 'winter', 'abc', 'story', 'test', 'mild', 'garden'].map(
    (seed) => {
      const s = createWorld(seed, 8);
      for (let i = 0; i < DAY_TICKS * 48; i++) stepWorld(s);
      return {
        policies: s.economy.villages.map(policyOf),
        paths: s.economy.villages.map((v) => v.buildings.map((b) => b.kind).join('/')),
        refusal: s.history.some((e) => e.kind === 'refusal'),
        request: s.history.some((e) => e.kind === 'request'),
        deaths: s.beings.filter((b) => b.died !== null).length,
      };
    },
  );
  expect(new Set(results.flatMap((r) => r.policies)).size).toBeGreaterThanOrEqual(3);
  expect(new Set(results.flatMap((r) => r.paths)).size).toBeGreaterThanOrEqual(4);
  expect(results.filter((r) => r.request && r.refusal).length).toBeGreaterThanOrEqual(3);
  expect(results.some((r) => r.deaths === 0)).toBe(true);
  expect(results.some((r) => r.deaths >= 3)).toBe(true);
});

it('an early founder consensus changes the first investment before a religion dominates the vote', async () => {
  const { stepWorld } = await import('../src/sim/genesis/life.js');
  const paths = ['ogfbmuitc2hr', 'mild'].map((seed) => {
    const s = createWorld(seed, 8);
    for (let i = 0; i < DAY_TICKS * 6; i++) stepWorld(s);
    const law = s.history.find((e) => e.kind === 'law')!;
    expect(law.tick).toBeLessThan(DAY_TICKS * 6);
    expect(law.causes.some((id) => s.history.find((e) => e.id === id)?.kind === 'council')).toBe(
      true,
    );
    return { policy: law.detail, first: s.economy.villages[0]!.buildings[1]?.kind };
  });
  expect(paths).toEqual([
    { policy: 'reserve', first: 'granary' },
    { policy: 'mutual-aid', first: 'farm' },
  ]);
});

it('does not call a post-famine ghost town consolidated simply because food returns', async () => {
  const { villageCondition } = await import('../src/sim/genesis/society.js');
  const { die } = await import('../src/sim/genesis/world.js');
  const s = createWorld('after-famine', 8);
  const v = s.economy.villages[0]!;
  s.tick = DAY_TICKS;
  for (const b of s.beings.slice(0, 6)) die(s, b, 'starvation');
  s.tick += DAY_TICKS * 12;
  v.food = 68;
  expect(villageCondition(s, v)).toBe('Aldea en reconstrucción');
  die(s, s.beings[6]!, 'age');
  s.tick += DAY_TICKS * 8;
  expect(villageCondition(s, v)).toBe('Último habitante');
});
