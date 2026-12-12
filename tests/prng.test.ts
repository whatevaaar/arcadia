// Arcadia — PRNG determinism and fork-independence tests (ADR-0002).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).

import { describe, it, expect } from 'vitest';
import { Rng, xmur3 } from '../src/engine/prng.js';

describe('Rng (SFC32 + xmur3)', () => {
  it('is deterministic: same seed yields the same sequence', () => {
    const a = Rng.fromSeed('arcadia');
    const b = Rng.fromSeed('arcadia');
    const seqA = Array.from({ length: 16 }, () => a.nextUint32());
    const seqB = Array.from({ length: 16 }, () => b.nextUint32());
    expect(seqA).toEqual(seqB);
  });

  it('produces different sequences for different seeds', () => {
    const a = Rng.fromSeed('seed-one');
    const b = Rng.fromSeed('seed-two');
    const seqA = Array.from({ length: 16 }, () => a.nextUint32());
    const seqB = Array.from({ length: 16 }, () => b.nextUint32());
    expect(seqA).not.toEqual(seqB);
  });

  it('nextFloat is in [0, 1)', () => {
    const rng = Rng.fromSeed('floats');
    for (let i = 0; i < 10000; i++) {
      const f = rng.nextFloat();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
    }
  });

  it('nextInt respects the half-open range [min, max)', () => {
    const rng = Rng.fromSeed('ints');
    for (let i = 0; i < 10000; i++) {
      const n = rng.nextInt(3, 7);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThan(7);
      expect(Number.isInteger(n)).toBe(true);
    }
  });

  it('shuffle is deterministic and a permutation', () => {
    const base = Array.from({ length: 20 }, (_, i) => i);
    const a = Rng.fromSeed('shuf').shuffle([...base]);
    const b = Rng.fromSeed('shuf').shuffle([...base]);
    expect(a).toEqual(b);
    expect([...a].sort((x, y) => x - y)).toEqual(base);
  });

  it('is reproducible from a saved state', () => {
    const rng = Rng.fromSeed('state');
    for (let i = 0; i < 5; i++) rng.nextUint32();
    const snapshot = rng.getState();
    const continued = Array.from({ length: 8 }, () => rng.nextUint32());

    const restored = Rng.fromState(snapshot);
    const replayed = Array.from({ length: 8 }, () => restored.nextUint32());
    expect(replayed).toEqual(continued);
  });

  describe('fork(label)', () => {
    it('is reproducible from (parent, label)', () => {
      const parentA = Rng.fromSeed('master');
      const parentB = Rng.fromSeed('master');
      const childA = parentA.fork('systemX');
      const childB = parentB.fork('systemX');
      const seqA = Array.from({ length: 12 }, () => childA.nextUint32());
      const seqB = Array.from({ length: 12 }, () => childB.nextUint32());
      expect(seqA).toEqual(seqB);
    });

    it('produces independent streams for different labels', () => {
      const parent = Rng.fromSeed('master');
      const childX = parent.fork('systemX');
      const childY = parent.fork('systemY');
      const seqX = Array.from({ length: 12 }, () => childX.nextUint32());
      const seqY = Array.from({ length: 12 }, () => childY.nextUint32());
      expect(seqX).not.toEqual(seqY);
    });

    it('does not advance the parent stream (order independence)', () => {
      const p1 = Rng.fromSeed('master');
      const beforeFork = Array.from({ length: 4 }, () => p1.nextUint32());

      const p2 = Rng.fromSeed('master');
      p2.fork('irrelevant'); // forking must not consume parent output
      const afterFork = Array.from({ length: 4 }, () => p2.nextUint32());

      expect(afterFork).toEqual(beforeFork);
    });

    it('forking the same label twice yields identical child streams', () => {
      const parent = Rng.fromSeed('master');
      const c1 = parent.fork('same');
      const c2 = parent.fork('same');
      const s1 = Array.from({ length: 8 }, () => c1.nextUint32());
      const s2 = Array.from({ length: 8 }, () => c2.nextUint32());
      expect(s1).toEqual(s2);
    });
  });

  describe('xmur3', () => {
    it('is deterministic for a given string', () => {
      const h1 = xmur3('label');
      const h2 = xmur3('label');
      expect([h1(), h1(), h1()]).toEqual([h2(), h2(), h2()]);
    });
  });

  describe('nextGaussian (Box–Muller on simMath)', () => {
    it('is deterministic: same seed yields the same normal sequence', () => {
      const a = Rng.fromSeed('gauss');
      const b = Rng.fromSeed('gauss');
      const seqA = Array.from({ length: 16 }, () => a.nextGaussian());
      const seqB = Array.from({ length: 16 }, () => b.nextGaussian());
      expect(seqA).toEqual(seqB);
    });

    it('has approximately zero mean and unit variance over many samples', () => {
      const rng = Rng.fromSeed('stats');
      const N = 20000;
      let sum = 0;
      let sumSq = 0;
      for (let i = 0; i < N; i++) {
        const g = rng.nextGaussian();
        sum += g;
        sumSq += g * g;
      }
      const mean = sum / N;
      const variance = sumSq / N - mean * mean;
      expect(Math.abs(mean)).toBeLessThan(0.05);
      expect(Math.abs(variance - 1)).toBeLessThan(0.1);
    });

    it('produces finite values (no log(0) blow-ups)', () => {
      const rng = Rng.fromSeed('finite');
      for (let i = 0; i < 5000; i++) {
        expect(Number.isFinite(rng.nextGaussian())).toBe(true);
      }
    });
  });
});
