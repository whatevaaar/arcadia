// Arcadia — deterministic PRNG (SFC32) with xmur3 string seeding and sub-streams.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// Implements ADR-0002: all simulation randomness flows through this injected,
// explicitly-seeded generator. It uses only bit-exact integer operations
// (Math.imul, >>> 0) so results are identical across JS engines.

import { ln, sqrt, sin, cos, TWO_PI } from './sim-math.js';

/** Number of warm-up outputs discarded after seeding, to diffuse the state. */
const WARMUP_ROUNDS = 15;

/**
 * xmur3 string hash: turns a seed string into a deterministic sequence of
 * 32-bit words used to initialise the SFC32 state. Public so other modules can
 * derive stable 32-bit values from strings (e.g. labels) the same way.
 */
export function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function next(): number {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

/** The four 32-bit state words of an SFC32 generator. */
export interface Sfc32State {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
}

/**
 * A deterministic random number generator. Instances are injected into systems
 * (never a global singleton) and can spawn independent, reproducible sub-streams
 * via {@link Rng.fork}.
 */
export class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  private constructor(a: number, b: number, c: number, d: number, warmup: boolean) {
    this.a = a >>> 0;
    this.b = b >>> 0;
    this.c = c >>> 0;
    this.d = d >>> 0;
    if (warmup) {
      for (let i = 0; i < WARMUP_ROUNDS; i++) this.nextUint32();
    }
  }

  /** Create an Rng by hashing a seed string (xmur3) into the SFC32 state. */
  static fromSeed(seed: string): Rng {
    const hash = xmur3(seed);
    return new Rng(hash(), hash(), hash(), hash(), true);
  }

  /** Create an Rng from explicit state words (used by clone/restore). */
  static fromState(state: Sfc32State): Rng {
    // No warm-up: the provided state is already diffused.
    return new Rng(state.a, state.b, state.c, state.d, false);
  }

  /** Snapshot the current state (for serialization / cloning). */
  getState(): Sfc32State {
    return { a: this.a, b: this.b, c: this.c, d: this.d };
  }

  /** The SFC32 core step. Returns a uint32 in [0, 2^32). */
  nextUint32(): number {
    const t = (this.a + this.b) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.d = (this.d + 1) | 0;
    const r = (t + this.d) | 0;
    this.c = (this.c + r) | 0;
    return r >>> 0;
  }

  /** A float in [0, 1) with 32 bits of entropy. */
  nextFloat(): number {
    return this.nextUint32() / 4294967296;
  }

  /** A float in [min, max). */
  nextRange(min: number, max: number): number {
    return min + this.nextFloat() * (max - min);
  }

  /** An integer in [minIncl, maxExcl). */
  nextInt(minIncl: number, maxExcl: number): number {
    const lo = Math.ceil(minIncl);
    const hi = Math.floor(maxExcl);
    if (hi <= lo) return lo;
    return lo + Math.floor(this.nextFloat() * (hi - lo));
  }

  /** Pick a uniformly-random element; throws on an empty array. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick: empty array');
    const index = this.nextInt(0, items.length);
    // index is in [0, length) by construction.
    return items[index] as T;
  }

  /** In-place deterministic Fisher–Yates shuffle. Returns the same array. */
  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = this.nextInt(0, i + 1);
      const tmp = items[i] as T;
      items[i] = items[j] as T;
      items[j] = tmp;
    }
    return items;
  }

  /**
   * A standard-normal (mean 0, variance 1) sample via the Box–Muller transform.
   * Box–Muller needs a logarithm and a cosine, both engine-variant
   * transcendentals banned by ADR-0002 — so it is built on the deterministic
   * `simMath` helpers (ln/sqrt/cos) instead of `Math.*`, keeping it bit-stable
   * across engines. One of the two Box–Muller outputs is cached and returned on
   * the next call, so two normals cost one pair of uniforms.
   */
  nextGaussian(): number {
    if (this.spareGaussian !== null) {
      const spare = this.spareGaussian;
      this.spareGaussian = null;
      return spare;
    }
    // Draw u1 in (0,1] so ln(u1) is finite; u2 in [0,1).
    let u1 = this.nextFloat();
    if (u1 <= 0) u1 = Number.MIN_VALUE;
    const u2 = this.nextFloat();
    const radius = sqrt(-2 * ln(u1));
    const angle = TWO_PI * u2;
    this.spareGaussian = radius * sin(angle);
    return radius * cos(angle);
  }

  /** The cached second Box–Muller output, or null if none is pending. */
  private spareGaussian: number | null = null;

  /**
   * Derive an independent, reproducible child stream labeled `label`. The child
   * is a pure function of (this state, label), so forking the same label from
   * the same parent state always yields the same stream — regardless of call
   * order elsewhere (ADR-0002). Forking does NOT advance the parent stream.
   */
  fork(label: string): Rng {
    const hash = xmur3(label);
    // Mix the label hash with the current parent state words. XOR keeps it
    // bit-exact and order-independent of the parent's own output consumption.
    const a = (this.a ^ hash()) >>> 0;
    const b = (this.b ^ hash()) >>> 0;
    const c = (this.c ^ hash()) >>> 0;
    const d = (this.d ^ hash()) >>> 0;
    return new Rng(a, b, c, d, true);
  }
}
