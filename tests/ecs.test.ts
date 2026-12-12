// Arcadia — ECS core tests: handles/generations, queries, hashing (ADR-0003).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).

import { describe, it, expect } from 'vitest';
import { World } from '../src/engine/ecs.js';
import type { ComponentSchema } from '../src/engine/ecs.js';
import { Rng } from '../src/engine/prng.js';

const POSITION: ComponentSchema = {
  name: 'position',
  fields: [
    { name: 'x', type: 'f64' },
    { name: 'y', type: 'f64' },
  ],
};
const TAG: ComponentSchema = { name: 'tag', fields: [{ name: 'value', type: 'u32' }] };

function makeWorld(capacity = 8): World {
  const w = new World(capacity);
  w.registerComponent(POSITION);
  w.registerComponent(TAG);
  return w;
}

describe('World (ECS)', () => {
  it('allocates entities and tracks liveness', () => {
    const w = makeWorld();
    const e = w.createEntity();
    expect(w.isAlive(e)).toBe(true);
    w.destroyEntity(e);
    expect(w.isAlive(e)).toBe(false);
  });

  it('detects stale handles via generations after slot reuse', () => {
    const w = makeWorld();
    const first = w.createEntity();
    w.destroyEntity(first);
    const second = w.createEntity(); // reuses the freed slot
    expect(second.index).toBe(first.index);
    expect(second.generation).not.toBe(first.generation);
    expect(w.isAlive(first)).toBe(false); // stale handle
    expect(w.isAlive(second)).toBe(true);
  });

  it('reads and writes component fields', () => {
    const w = makeWorld();
    const e = w.createEntity();
    w.addComponent(e, 'position');
    w.set(e, 'position', 'x', 12.5);
    w.set(e, 'position', 'y', -3.25);
    expect(w.get(e, 'position', 'x')).toBe(12.5);
    expect(w.get(e, 'position', 'y')).toBe(-3.25);
  });

  it('queries by component signature in deterministic (ascending) order', () => {
    const w = makeWorld();
    const ids: number[] = [];
    for (let i = 0; i < 5; i++) {
      const e = w.createEntity();
      w.addComponent(e, 'position');
      if (i % 2 === 0) w.addComponent(e, 'tag');
      ids.push(e.index);
    }
    const posOnly: number[] = [];
    w.query(['position'], (e) => posOnly.push(e.index));
    expect(posOnly).toEqual([0, 1, 2, 3, 4]);

    const tagged: number[] = [];
    w.query(['position', 'tag'], (e) => tagged.push(e.index));
    expect(tagged).toEqual([0, 2, 4]);
  });

  it('counts live entities', () => {
    const w = makeWorld();
    const a = w.createEntity();
    w.createEntity();
    expect(w.countLive()).toBe(2);
    w.destroyEntity(a);
    expect(w.countLive()).toBe(1);
  });

  it('produces a stable hash for identical state and detects changes', () => {
    const build = (): World => {
      const w = makeWorld();
      const e = w.createEntity();
      w.addComponent(e, 'position');
      w.set(e, 'position', 'x', 1.5);
      w.set(e, 'position', 'y', 2.5);
      return w;
    };
    const h1 = build().hash();
    const h2 = build().hash();
    expect(h1).toBe(h2);

    const changed = build();
    changed.query(['position'], (e) => changed.set(e, 'position', 'x', 99));
    expect(changed.hash()).not.toBe(h1);
  });

  it('steps advance the tick counter', () => {
    const w = makeWorld();
    expect(w.tick).toBe(0);
    const rng = Rng.fromSeed('t');
    w.addSystem('noop', () => {});
    w.step(rng, 1 / 30);
    w.step(rng, 1 / 30);
    expect(w.tick).toBe(2);
  });
});
