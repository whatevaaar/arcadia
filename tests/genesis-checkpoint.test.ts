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
