// Arcadia — deterministic simMath helpers vs. Math.* within tolerance (ADR-0002).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// These pin the in-house transcendental approximations (which replace the
// engine-variant Math.* banned from the sim path) to acceptable accuracy, and
// confirm they are deterministic (identical on repeated calls).

import { describe, it, expect } from 'vitest';
import { sqrt, ln, exp, pow, sin, cos, pow2i } from '../src/engine/sim-math.js';

/** Assert |a - b| <= tol. */
function close(a: number, b: number, tol: number): void {
  expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);
}

describe('simMath', () => {
  it('sqrt matches Math.sqrt across a range', () => {
    for (const x of [0, 1, 2, 3, 7.5, 100, 1e6, 0.25, 0.001]) {
      close(sqrt(x), Math.sqrt(x), 1e-9 * Math.max(1, x));
    }
    expect(sqrt(0)).toBe(0);
    expect(Number.isNaN(sqrt(-1))).toBe(true);
  });

  it('ln matches Math.log across a range', () => {
    for (const x of [1, 2, Math.E, 10, 0.5, 0.001, 1e6, 123.456]) {
      close(ln(x), Math.log(x), 1e-7 * Math.max(1, Math.abs(Math.log(x))));
    }
    expect(ln(1)).toBe(0);
    expect(ln(0)).toBe(-Infinity);
    expect(Number.isNaN(ln(-2))).toBe(true);
  });

  it('exp matches Math.exp across a range', () => {
    for (const x of [0, 1, -1, 2.5, -3.2, 5, -7]) {
      close(exp(x), Math.exp(x), 1e-6 * Math.max(1, Math.exp(x)));
    }
    expect(exp(0)).toBe(1);
  });

  it('pow matches Math.pow for positive bases', () => {
    for (const [b, e] of [
      [2, 10],
      [3, 0.5],
      [10, -2],
      [1.5, 3.3],
    ] as const) {
      close(pow(b, e), Math.pow(b, e), 1e-6 * Math.max(1, Math.pow(b, e)));
    }
    expect(pow(5, 0)).toBe(1);
  });

  it('pow2i gives exact powers of two', () => {
    for (const k of [0, 1, 2, 10, -1, -5, 20]) {
      expect(pow2i(k)).toBe(Math.pow(2, k));
    }
  });

  it('sin/cos match Math within tolerance', () => {
    for (let i = 0; i < 64; i++) {
      const x = -Math.PI * 2 + (i / 64) * Math.PI * 4;
      close(sin(x), Math.sin(x), 1e-6);
      close(cos(x), Math.cos(x), 1e-6);
    }
  });

  it('is deterministic (identical on repeated calls)', () => {
    expect(ln(7.3)).toBe(ln(7.3));
    expect(exp(2.1)).toBe(exp(2.1));
    expect(sin(1.234)).toBe(sin(1.234));
    expect(sqrt(42)).toBe(sqrt(42));
  });
});
