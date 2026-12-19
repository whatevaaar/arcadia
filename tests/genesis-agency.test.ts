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
