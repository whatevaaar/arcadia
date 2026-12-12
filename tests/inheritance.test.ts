// Arcadia — inheritance + mutation determinism (ADR-0002, Phase 1 acceptance).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Children inherit the per-gene average of their parents plus a small seeded
// Gaussian mutation. We verify (1) the mutation draw itself is deterministic and
// bounded, and (2) end-to-end, two worlds from the same seed produce bit-
// identical offspring genes (captured in the world hash + event stream), which
// is the real guarantee the biography/lineage features rely on.

import { describe, it, expect } from 'vitest';
import { Rng } from '../src/engine/prng.js';
import { LivingWorld } from '../src/sim/living-world.js';
import { FIXED_DT } from '../src/engine/time.js';
import { clamp01 } from '../src/engine/sim-math.js';
import { GENE_KEYS } from '../src/sim/genes.js';

/** Reproduce the sim's child-gene formula to pin its determinism in isolation. */
function childGene(parentA: number, parentB: number, rng: Rng, sigma: number): number {
  const avg = 0.5 * (parentA + parentB);
  return clamp01(avg + rng.nextGaussian() * sigma);
}

describe('inheritance + mutation', () => {
  it('the child-gene draw is deterministic for a fixed RNG', () => {
    const a = childGene(0.4, 0.6, Rng.fromSeed('child'), 0.05);
    const b = childGene(0.4, 0.6, Rng.fromSeed('child'), 0.05);
    expect(a).toBe(b);
  });

  it('children stay within [0,1] even with extreme parents + mutation', () => {
    const rng = Rng.fromSeed('bounds');
    for (let i = 0; i < 1000; i++) {
      const g = childGene(1, 1, rng, 0.2);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(1);
    }
  });

  it('mutation stays close to the parental average on average', () => {
    const rng = Rng.fromSeed('drift');
    let sum = 0;
    const N = 5000;
    for (let i = 0; i < N; i++) sum += childGene(0.5, 0.5, rng, 0.05);
    const mean = sum / N;
    // Mean should sit near the parental average (0.5) within a small tolerance.
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.02);
  });

  it('end-to-end: same seed -> identical lineage (hash + event stream)', () => {
    // Run two worlds far enough that many births occur; the full hash (which
    // includes every being's genes) and the event-stream digest must match.
    const a = new LivingWorld('lineage-seed');
    const b = new LivingWorld('lineage-seed');
    for (let i = 0; i < 2000; i++) {
      a.update(FIXED_DT);
      b.update(FIXED_DT);
    }
    expect(a.hash()).toBe(b.hash());
    expect(a.eventLog.digest).toBe(b.eventLog.digest);
    // Sanity: the GENE_KEYS layout the hash depends on is the expected length.
    expect(GENE_KEYS.length).toBe(6);
  });
});
