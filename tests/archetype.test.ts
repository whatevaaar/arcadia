// Arcadia — archetype derivation from genes (Tanda 1, ADR-0016).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Pure, deterministic classification of a personality archetype + traits + mood
// from a gene vector / need vector. These are the testable core of the visual-
// language + ficha features (no rendering tested).

import { describe, it, expect } from 'vitest';
import {
  classifyArchetype,
  deriveTraits,
  deriveArchetype,
  personalityIntensity,
  deriveMood,
  archetypeId,
  archetypeKeyOf,
  ARCHETYPE_KEYS,
} from '../src/sim/archetype.js';
import type { GeneVector } from '../src/sim/genes.js';

/** Build a gene vector from partial overrides (defaults neutral 0.5). */
function genes(over: Partial<GeneVector>): GeneVector {
  return {
    aggression: 0.5,
    curiosity: 0.5,
    piety: 0.5,
    sociability: 0.5,
    ambition: 0.5,
    loyalty: 0.5,
    ...over,
  };
}

describe('classifyArchetype', () => {
  it('a devout, ambitious being is El Zelote (zealot)', () => {
    expect(classifyArchetype(genes({ piety: 0.9, ambition: 0.8 }))).toBe('zealot');
  });

  it('an aggressive, ambitious being is a warlord', () => {
    expect(classifyArchetype(genes({ aggression: 0.85, ambition: 0.75, piety: 0.3 }))).toBe(
      'warlord',
    );
  });

  it('a curious, pious, gentle being is a sage', () => {
    expect(classifyArchetype(genes({ curiosity: 0.8, piety: 0.7, aggression: 0.2 }))).toBe('sage');
  });

  it('an ambitious, disloyal being is a schemer', () => {
    expect(classifyArchetype(genes({ ambition: 0.8, loyalty: 0.2, piety: 0.3 }))).toBe('schemer');
  });

  it('a sociable, loyal being is a matriarch', () => {
    expect(classifyArchetype(genes({ sociability: 0.8, loyalty: 0.8 }))).toBe('matriarch');
  });

  it('a neutral being is an everyperson', () => {
    expect(classifyArchetype(genes({}))).toBe('everyperson');
  });

  it('is deterministic (same genes → same archetype)', () => {
    const g = genes({ curiosity: 0.9, loyalty: 0.1 });
    expect(classifyArchetype(g)).toBe(classifyArchetype(g));
  });
});

describe('deriveTraits', () => {
  it('surfaces the strongest poles first, strongest-first', () => {
    const traits = deriveTraits(genes({ aggression: 0.95, piety: 0.1, loyalty: 0.8 }));
    // aggression dev 0.45 (fierce) strongest, piety dev 0.4 (impious), loyalty 0.3 (loyal).
    expect(traits[0]).toBe('fierce');
    expect(traits).toContain('impious');
    expect(traits.length).toBeLessThanOrEqual(3);
  });

  it('returns no traits for a neutral being', () => {
    expect(deriveTraits(genes({}))).toEqual([]);
  });
});

describe('personalityIntensity', () => {
  it('is 0 for a fully-neutral being and ~1 for a fully-extreme one', () => {
    expect(personalityIntensity(genes({}))).toBe(0);
    const extreme = genes({
      aggression: 1,
      curiosity: 0,
      piety: 1,
      sociability: 0,
      ambition: 1,
      loyalty: 0,
    });
    expect(personalityIntensity(extreme)).toBeCloseTo(1, 5);
  });
});

describe('deriveArchetype (full projection)', () => {
  it('bundles key + icon + traits + intensity deterministically', () => {
    const a = deriveArchetype(genes({ piety: 0.9, ambition: 0.85, aggression: 0.1 }));
    expect(a.key).toBe('zealot');
    expect(a.icon).toBe('zealot');
    expect(a.intensity).toBeGreaterThan(0);
    expect(a.traits).toContain('devout');
  });
});

describe('archetype id round-trip', () => {
  it('every key round-trips through its compact id', () => {
    for (const key of ARCHETYPE_KEYS) {
      expect(archetypeKeyOf(archetypeId(key))).toBe(key);
    }
  });

  it('an out-of-range id falls back to everyperson', () => {
    expect(archetypeKeyOf(999)).toBe('everyperson');
  });
});

describe('deriveMood', () => {
  const base = {
    hunger: 0.2,
    rest: 0.2,
    safety: 0.1,
    reproduction: 0.2,
    belonging: 0.2,
    status: 0.2,
    health: 1,
  };
  it('a starving being reads as starving', () => {
    expect(deriveMood({ ...base, hunger: 0.9 })).toBe('starving');
  });
  it('a being fleeing danger reads as afraid (high safety need)', () => {
    expect(deriveMood({ ...base, safety: 0.8 })).toBe('afraid');
  });
  it('an amorous being reads as amorous', () => {
    expect(deriveMood({ ...base, reproduction: 0.85 })).toBe('amorous');
  });
  it('a calm being reads as content', () => {
    expect(deriveMood(base)).toBe('content');
  });
  it('the most pressing need wins when several are high', () => {
    expect(deriveMood({ ...base, hunger: 0.95, reproduction: 0.8 })).toBe('starving');
  });
});
