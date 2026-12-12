// Arcadia — culturegen determinism tests (ADR-0006, Phase 1 acceptance).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).

import { describe, it, expect } from 'vitest';
import { Rng } from '../src/engine/prng.js';
import { makePhonology, generateName, nameForContext } from '../src/sim/culturegen.js';

describe('culturegen', () => {
  it('produces identical phonologies for the same (seed, cultureId)', () => {
    const a = makePhonology(Rng.fromSeed('world'), 0);
    const b = makePhonology(Rng.fromSeed('world'), 0);
    expect(a).toEqual(b);
  });

  it('produces different phonologies for different cultures', () => {
    const master = Rng.fromSeed('world');
    const a = makePhonology(master, 0);
    const b = makePhonology(master, 1);
    expect(a).not.toEqual(b);
  });

  it('generates the same name from the same phonology + RNG state', () => {
    const phon = makePhonology(Rng.fromSeed('world'), 0);
    const n1 = generateName(phon, Rng.fromSeed('being-42'));
    const n2 = generateName(phon, Rng.fromSeed('being-42'));
    expect(n1).toBe(n2);
    expect(n1.length).toBeGreaterThan(1);
    // Capitalised first letter.
    expect(n1.charAt(0)).toBe(n1.charAt(0).toUpperCase());
  });

  it('nameForContext is reproducible from (master seed, context)', () => {
    const phon = makePhonology(Rng.fromSeed('world'), 0);
    const a = nameForContext(Rng.fromSeed('world'), phon, 'being:7@100');
    const b = nameForContext(Rng.fromSeed('world'), phon, 'being:7@100');
    expect(a).toBe(b);
    const c = nameForContext(Rng.fromSeed('world'), phon, 'being:8@100');
    expect(a).not.toBe(c);
  });

  it('generates a spread of distinct names', () => {
    const phon = makePhonology(Rng.fromSeed('world'), 2);
    const rng = Rng.fromSeed('names');
    const names = new Set<string>();
    for (let i = 0; i < 50; i++) names.add(generateName(phon, rng));
    // Expect good variety (not all collapsing to one or two forms).
    expect(names.size).toBeGreaterThan(30);
  });
});
