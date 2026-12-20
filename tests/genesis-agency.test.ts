import { describe, it, expect } from 'vitest';
import { createWorld, birth, worldDigest, loadWorld, saveWorld } from '../src/sim/genesis/world.js';
import { chooseIntention, completeIntention } from '../src/sim/genesis/agency.js';
import { stepWorld } from '../src/sim/genesis/life.js';

describe('individual agency', () => {
  it('same pressure different personality; actual gift costs a resource and builds trust', () => {
    const state = createWorld('care', 0);
    const a = birth(state, { x: 100, y: 100 }),
      b = birth(state, { x: 112, y: 100 });
    a.trait = 'kind';
    a.goal = 'belong';
    a.hunger = 10;
    a.energy = 90;
    a.food = 2;
    b.hunger = 80;
    b.mood = 20;
    const generous = chooseIntention(state, a);
    expect(generous.kind).toBe('share');
    a.trait = 'curious';
    expect(chooseIntention(state, a).kind).not.toBe('share');
    completeIntention(state, a, generous);
    expect(a.food).toBe(1);
    expect(b.hunger).toBe(40);
    expect(b.relationships.find((r) => r.other === a.id)?.trust).toBe(25);
    expect(b.memories.at(-1)?.about).toBe(a.id);
    expect(state.history.at(-1)?.kind).toBe('help');
  });
  it('runs reproducibly and produces social history without scripting the outcome', () => {
    const w = createWorld('ogfbmuitc2hr', 16);
    for (let i = 0; i < 3600; i++) stepWorld(w);
    expect(w.beings.filter((b) => b.died === null).length).toBeGreaterThan(10);
    expect(w.history.some((e) => e.kind === 'play' || e.kind === 'help' || e.kind === 'bond')).toBe(
      true,
    );
    const b = loadWorld(saveWorld(w));
    for (let i = 0; i < 600; i++) {
      stepWorld(w);
      stepWorld(b);
    }
    expect(worldDigest(w)).toBe(worldDigest(b));
  });
});

it('preserves action outcomes, early returns and all event ordering across encounter fixtures', async () => {
  const { createHash } = await import('node:crypto');
  const { record } = await import('../src/sim/genesis/history.js');
  const { relationship } = await import('../src/sim/genesis/world.js');
  const actions = [
    'rest',
    'migrate',
    'trade',
    'ritual',
    'eat',
    'forage',
    'chop',
    'deposit',
    'build',
    'wander',
    'refuse',
    'request',
    'share',
    'comfort',
    'reconcile',
    'argue',
    'play',
  ] as const;
  const result = actions.map((kind) => {
    const hash = createHash('sha256');
    for (const mode of [
      'adult',
      'child',
      'distant',
      'unable',
      'refusal',
      'values',
      'no-target',
      'existing-friend',
    ] as const) {
      const state = createWorld('completion-contract', 2);
      const [a, b] = state.beings;
      if (!a || !b) throw new Error('Missing fixture');
      state.tick = 2400;
      Object.assign(a, {
        x: 480,
        y: 320,
        age: mode === 'child' ? 3 : 28,
        hunger: kind === 'request' ? 80 : 55,
        food: kind === 'request' ? 0 : 1,
        energy: 90,
        goal: 'provide',
        trait: 'kind',
      });
      Object.assign(b, {
        x: mode === 'distant' ? 900 : 490,
        y: 320,
        age: 28,
        hunger: 90,
        food: 2,
        mood: 35,
        trait: 'bold',
      });
      a.person.lastDilemma = -3600;
      b.person.guard = mode === 'refusal' ? 100 : 0;
      b.trait = mode === 'refusal' ? 'bold' : 'kind';
      const rel = relationship(a, b.id);
      const back = relationship(b, a.id);
      rel.affection = mode === 'existing-friend' ? 50 : 25;
      back.trust = mode === 'existing-friend' ? 85 : 10;
      if (mode === 'unable') {
        a.energy = 0;
        a.hunger = 0;
        b.hunger = 0;
        b.food = 0;
      }
      const grievance = record(state, 'refusal', b, a, 'last-ration');
      a.memories.push({ event: grievance.id, about: b.id, feeling: -35 });
      if (mode === 'values') a.person.promise = grievance.id;
      const reason =
        mode === 'values'
          ? 'values'
          : kind === 'share'
            ? 'sacrifice'
            : mode === 'child'
              ? 'craft-moment'
              : 'fixture';
      completeIntention(state, a, {
        kind,
        point: { x: b.x, y: b.y },
        target: mode === 'no-target' ? null : b.id,
        remaining: 0,
        reason,
      });
      hash.update(saveWorld(state));
    }
    return [kind, hash.digest('hex')];
  });
  expect(result).toMatchInlineSnapshot(`
    [
      [
        "rest",
        "5d66cbf06d1d8abb82c97a020d03c28e0c0037774e6a6ab35f636f0f534039a1",
      ],
      [
        "migrate",
        "48169c42d69c72f2566c8581dade66eeabf97014add79b46ad364fbb8aaeab31",
      ],
      [
        "trade",
        "48169c42d69c72f2566c8581dade66eeabf97014add79b46ad364fbb8aaeab31",
      ],
      [
        "ritual",
        "48169c42d69c72f2566c8581dade66eeabf97014add79b46ad364fbb8aaeab31",
      ],
      [
        "eat",
        "1ee8e718071ee9173fbbf1bbfc6900cbb96094a67c3ce7c237023585a1e2fe73",
      ],
      [
        "forage",
        "48169c42d69c72f2566c8581dade66eeabf97014add79b46ad364fbb8aaeab31",
      ],
      [
        "chop",
        "48169c42d69c72f2566c8581dade66eeabf97014add79b46ad364fbb8aaeab31",
      ],
      [
        "deposit",
        "48169c42d69c72f2566c8581dade66eeabf97014add79b46ad364fbb8aaeab31",
      ],
      [
        "build",
        "48169c42d69c72f2566c8581dade66eeabf97014add79b46ad364fbb8aaeab31",
      ],
      [
        "wander",
        "58ca6aa567d24e1324cb39af8aab08bf40718f38b249ed4790731e5aa20b4131",
      ],
      [
        "refuse",
        "95023d461d0c8b5bbf113ef6cfe20d09402aea613474c33ca3ff7c1bd965a3c5",
      ],
      [
        "request",
        "d51424b935ca94ee6a74016b9f35061c403eacc0482c22fbbcfeedc53a357659",
      ],
      [
        "share",
        "c2301629136207253c7b108b384cda49d0fc586c11580eed441722a3be3d3152",
      ],
      [
        "comfort",
        "746468d66a6d2cb5852ce456ab48aa57f8e013ea89a108dfafe97aec9d64ab2c",
      ],
      [
        "reconcile",
        "8b930e1230c8d21d1e637a82a95e7d721cb43567a08141bcab2f2d9b6cfe7b3b",
      ],
      [
        "argue",
        "8b930e1230c8d21d1e637a82a95e7d721cb43567a08141bcab2f2d9b6cfe7b3b",
      ],
      [
        "play",
        "b51377bd3c066db10993ec1b1f9d28be8d217605f45e0e9d2551fde869a9850e",
      ],
    ]
  `);
});
