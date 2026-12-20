import { expect, it } from 'vitest';
import { readCheckpoint, writeCheckpoint, SAVE_KEY } from '../src/app/genesis-checkpoint.js';
import { createWorld, saveWorld, worldDigest } from '../src/sim/genesis/world.js';

function storage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

it('restores state and observer preferences without changing canonical simulation', () => {
  const state = createWorld('store', 4);
  const store = storage();
  writeCheckpoint(store, { state, favorites: new Set([2, 3]), trackedThread: null });
  const candidate = readCheckpoint(store);
  expect(worldDigest(candidate.state)).toBe(worldDigest(state));
  expect([...candidate.favorites]).toEqual([2, 3]);
  expect(candidate.trackedThread).toBeNull();
});

it('rejects missing or corrupt worlds but tolerates separate malformed preferences', () => {
  const store = storage();
  expect(() => readCheckpoint(store)).toThrow();
  store.setItem(SAVE_KEY, '{}');
  expect(() => readCheckpoint(store)).toThrow();
  store.setItem(SAVE_KEY, saveWorld(createWorld('store', 8)));
  store.setItem(SAVE_KEY + '-watch', 'bad json');
  expect(readCheckpoint(store).favorites.size).toBe(0);
  store.setItem(SAVE_KEY + '-watch', JSON.stringify([1, 1, 999, 2, 3, 4]));
  expect([...readCheckpoint(store).favorites]).toEqual([1, 2, 3]);
});

it('migrates omitted optional fields before validating domain references', async () => {
  const { loadWorld } = await import('../src/sim/genesis/world.js');
  const s = createWorld('older-save', 4);
  const b = s.beings[0]!;
  for (const key of ['economy', 'director', 'culture', 'civilization'])
    Reflect.deleteProperty(s, key);
  for (const key of [
    'person',
    'guardian',
    'wood',
    'home',
    'lastRitual',
    'lastBirth',
    'harvestSkill',
    'explored',
    'social',
    'lastSocial',
  ])
    Reflect.deleteProperty(b, key);
  Reflect.deleteProperty(s.beings[1]!.person, 'guard');
  const restored = loadWorld(saveWorld(s));
  expect(restored.beings[0]).toMatchObject({
    guardian: null,
    wood: 0,
    home: 1,
    lastRitual: 0,
    lastBirth: -6000,
    harvestSkill: 0,
    explored: [],
    social: 50,
    lastSocial: -240,
    person: { lastMemorial: -3600, crafted: 0, guard: 11 },
  });
  expect(restored.beings[1]!.person.guard).toBe(25);
  expect(restored.economy.villages[0]?.id).toBe(1);
  expect(saveWorld(loadWorld(saveWorld(restored)))).toEqual(saveWorld(restored));
});

it('rejects corrupt checkpoint references at each validation stage', async () => {
  const { loadWorld } = await import('../src/sim/genesis/world.js');
  const { record } = await import('../src/sim/genesis/history.js');
  const source = createWorld('bad-references', 4);
  record(source, 'play', source.beings[0]!, source.beings[1]!, 'fixture');
  const fixtures = [
    [
      (s: typeof source) => {
        s.tick = -1;
      },
      'Unsupported or corrupt world checkpoint',
    ],
    [
      (s: typeof source) => {
        s.beings[0]!.parents.push(999);
      },
      'Corrupt historical references',
    ],
    [
      (s: typeof source) => {
        s.history[0]!.causes.push(999);
      },
      'Corrupt historical references',
    ],
    [
      (s: typeof source) => {
        s.beings[0]!.guardian = 999;
      },
      'Unknown guardian',
    ],
    [
      (s: typeof source) => {
        s.beings[0]!.person.promise = 999;
      },
      'Corrupt personal history',
    ],
    [
      (s: typeof source) => {
        Reflect.deleteProperty(s.director, 'threads');
      },
      'Invalid domain checkpoint',
    ],
    [
      (s: typeof source) => {
        s.beings[0]!.home = 999;
      },
      'Invalid economic or institutional references',
    ],
    [
      (s: typeof source) => {
        s.economy.sites[0]!.amount = s.economy.sites[0]!.capacity + 1;
      },
      'Invalid economic or institutional references',
    ],
  ] as const;
  for (const [mutate, error] of fixtures) {
    const candidate = loadWorld(saveWorld(source));
    mutate(candidate);
    expect(() => loadWorld(saveWorld(candidate))).toThrow(error);
  }
});
