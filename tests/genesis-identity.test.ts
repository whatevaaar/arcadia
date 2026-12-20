import { describe, expect, it } from 'vitest';
import {
  birth,
  createWorld,
  die,
  injure,
  loadWorld,
  saveWorld,
  worldDigest,
} from '../src/sim/genesis/world.js';
import { biography, recentHistory, record } from '../src/sim/genesis/history.js';

describe('persistent genesis history', () => {
  it('never reassigns a historical identity after 1000 births and deaths', () => {
    const world = createWorld('identity', 0);
    const original = birth(world, { x: 1, y: 1 });
    die(world, original, 'age');
    for (let i = 0; i < 1000; i++) die(world, birth(world, { x: 20, y: 20 }), 'starvation');
    expect(new Set(world.beings.map((b) => b.id)).size).toBe(1001);
    expect(biography(world, original.id).map((e) => e.kind)).toEqual(['birth', 'death']);
    expect(recentHistory(world)).toHaveLength(20);
    expect(world.beings[0]?.deathCause).toBe('age');
  });
  it('preserves family and checkpoint references, beyond a bounded feed', () => {
    const w = createWorld('family', 2);
    const [a, b] = w.beings;
    if (!a || !b) throw new Error('fixture');
    const child = birth(w, a, [a.id, b.id]);
    for (let i = 0; i < 320; i++) record(w, 'play', a, b, 'test');
    die(w, a, 'age');
    const loaded = loadWorld(saveWorld(w));
    expect(worldDigest(loaded)).toBe(worldDigest(w));
    expect(loaded.beings.find((x) => x.id === child.id)?.parents).toEqual([a.id, b.id]);
    expect(child.memories.some((m) => m.about === a.id)).toBe(true);
    expect(biography(loaded, a.id).length).toBeGreaterThan(300);
    expect(() => loadWorld(JSON.stringify({ ...w, version: 'v1' }))).toThrow();
  });
  it('rejects distant damage and records truthful injury/death cause', () => {
    const w = createWorld('hurt', 0);
    const a = birth(w, { x: 100, y: 100 });
    const b = birth(w, { x: 500, y: 500 });
    expect(injure(w, a, b, 100)).toBe(false);
    b.x = 110;
    b.y = 110;
    expect(injure(w, a, b, 100)).toBe(true);
    expect(b.deathCause).toBe('injury');
    expect(w.history.at(-1)?.causes).toContain(w.history.at(-2)?.id);
  });
});

describe('versioned checkpoint simulation', () => {
  it('resumes at the exact tick and produces the same future state', async () => {
    const { stepWorld } = await import('../src/sim/genesis/life.js');
    const a = createWorld('persist', 4);
    for (let i = 0; i < 751; i++) stepWorld(a);
    const b = loadWorld(saveWorld(a));
    for (let i = 0; i < 802; i++) {
      stepWorld(a);
      stepWorld(b);
    }
    expect(worldDigest(b)).toBe(worldDigest(a));
  });
});

it.each([
  ['hunger', 'broken'],
  ['energy', null],
  ['health', -1],
  ['age', 'old'],
  ['goal', 'unknown'],
  ['appearance', 999],
  ['intention', { kind: 'forage', point: null }],
  ['person', { habit: 'none', anchor: null, grief: [] }],
])('rejects corrupt being field %s before ticking', (field, value) => {
  const w = createWorld('malformed', 2);
  Object.assign(w.beings[0]!, { [field as string]: value });
  expect(() => loadWorld(saveWorld(w))).toThrow();
});

it('rejects corrupt domain metadata and event values', () => {
  const w = createWorld('malformed', 2);
  w.history[0]!.tick = -1;
  expect(() => loadWorld(saveWorld(w))).toThrow();
  w.history[0]!.tick = 0;
  w.economy.nextBuildingId = 0;
  expect(() => loadWorld(saveWorld(w))).toThrow();
});
