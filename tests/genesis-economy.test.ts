import { describe, expect, it } from 'vitest';
import { createWorld, die } from '../src/sim/genesis/world.js';
import { advanceEconomy, capacity, completeWork, ruin } from '../src/sim/genesis/economy.js';
import { stepWorld } from '../src/sim/genesis/life.js';

describe('physical settlement economy', () => {
  it('spends finite resources, transports them and consumes actual stock', () => {
    const w = createWorld('economy', 1),
      b = w.beings[0]!,
      v = w.economy.villages[0]!,
      p = w.economy.sites[0]!;
    Object.assign(b, { x: p.x, y: p.y, food: 0, hunger: 10 });
    const before = p.amount;
    completeWork(w, b, {
      kind: 'forage',
      target: null,
      point: p,
      object: p.id,
      remaining: 0,
      reason: 'test',
    });
    expect(p.amount).toBe(before - 3);
    expect(b.food).toBe(3);
    Object.assign(b, { x: v.x, y: v.y });
    v.food = 0;
    completeWork(w, b, { kind: 'deposit', target: null, point: v, remaining: 0, reason: 'test' });
    expect(v.food).toBe(2);
    expect(b.food).toBe(1);
    b.food = 0;
    b.hunger = 80;
    completeWork(w, b, { kind: 'eat', target: null, point: v, remaining: 0, reason: 'test' });
    expect(v.food).toBe(1);
    expect(b.hunger).toBe(32);
  });
  it('takes materials and labor, records builders, and retains abandoned structures', () => {
    const w = createWorld('village', 16);
    for (let i = 0; i < 7200; i++) stepWorld(w);
    const v = w.economy.villages[0]!,
      granary = v.buildings.find((b) => b.kind === 'granary')!;
    expect(granary.status).toBe('complete');
    expect(granary.builders.length).toBeGreaterThan(0);
    expect(w.history.some((e) => e.kind === 'construction' && e.causes.length > 0)).toBe(true);
    expect(capacity(v)).toBe(68);
    v.food = 68;
    ruin(v, granary);
    expect(capacity(v)).toBe(20);
    expect(v.food).toBe(20);
    for (const b of w.beings) die(w, b, 'age');
    w.tick = 7200;
    advanceEconomy(w);
    expect(v.abandoned).toBe(7200);
    expect(v.buildings).toContain(granary);
  });
});
