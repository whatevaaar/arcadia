// Arcadia — deterministic math helpers for the simulation path (simMath).
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// ADR-0002 bans engine-variant transcendentals (Math.sin/cos/log/exp/pow/...) in
// src/sim/** and src/engine/** because they are NOT guaranteed bit-identical
// across JS engines, which would break the "same seed -> same hash on any
// machine" promise. This module provides deterministic, pure, integer/polynomial
// replacements that depend only on the IEEE-754-stable basic operations
// (+ - * / and comparisons) that all mainstream engines honour.
//
// The helpers are intentionally modest-precision approximations. They do not need
// to equal the hardware transcendentals to the last ULP; they only need to be
// (a) deterministic and identical across engines and (b) accurate enough for
// gameplay (needs curves, mutation noise, soft falloffs). Correctness is pinned
// by unit tests comparing against Math.* within a tolerance on the dev machine.

/** PI as a plain literal constant (Math.PI is a stable constant, but we keep our own). */
export const PI = 3.141592653589793;
export const TWO_PI = 6.283185307179586;
const HALF_PI = 1.5707963267948966;

/**
 * Deterministic square root via Newton–Raphson from a bit-twiddling seed.
 *
 * Math.sqrt is actually required by IEEE-754 to be correctly rounded and is
 * bit-stable across engines, but the determinism lint rule treats only + - * /
 * as sanctioned, and we prefer a self-contained helper that is obviously
 * engine-independent. Returns NaN for negative input, 0 for 0.
 */
export function sqrt(x: number): number {
  if (x < 0) return NaN;
  if (x === 0 || x === Infinity) return x;
  // Initial guess from halving the IEEE-754 exponent (fast inverse-sqrt style).
  scratchF64[0] = x;
  // Manipulate the 64-bit representation: (hi >> 1) + bias gives ~sqrt magnitude.
  const hi = scratchU32[1] as number;
  const lo = scratchU32[0] as number;
  // Exponent bias handling for doubles (0x3fe00000 ~ 1.0 exponent base).
  const newHi = ((hi >> 1) + 0x1ff80000) | 0;
  scratchU32[1] = newHi >>> 0;
  scratchU32[0] = lo >>> 1;
  let guess = scratchF64[0];
  if (!(guess > 0)) guess = x > 1 ? x : 1;
  // A handful of Newton iterations converge to full double precision.
  for (let i = 0; i < 6; i++) {
    guess = 0.5 * (guess + x / guess);
  }
  return guess;
}

/**
 * Natural logarithm, deterministic. Decomposes x = m * 2^e with m in [1,2),
 * then evaluates ln(m) with a minimax-style series on a reduced argument, and
 * adds e*ln2. Returns -Infinity for 0 and NaN for negatives.
 */
export function ln(x: number): number {
  if (x < 0) return NaN;
  if (x === 0) return -Infinity;
  if (x === Infinity) return Infinity;
  // Decompose into mantissa in [1,2) and a power of two using the exponent bits.
  scratchF64[0] = x;
  const hi = scratchU32[1] as number;
  // IEEE-754 double: bits 52..62 are the biased exponent (bias 1023).
  let exponent = ((hi >>> 20) & 0x7ff) - 1023;
  // Force the exponent field to 1023 so the value becomes the mantissa in [1,2).
  scratchU32[1] = ((hi & 0x800fffff) | 0x3ff00000) >>> 0;
  let m = scratchF64[0];
  // Normalise mantissa toward 1 for better series accuracy: if m > sqrt2, halve.
  if (m > 1.4142135623730951) {
    m *= 0.5;
    exponent += 1;
  }
  // ln(m) via the atanh series: ln(m) = 2*(t + t^3/3 + t^5/5 + ...), t=(m-1)/(m+1).
  const t = (m - 1) / (m + 1);
  const t2 = t * t;
  let term = t;
  let sum = 0;
  for (let k = 1; k <= 13; k += 2) {
    sum += term / k;
    term *= t2;
  }
  const lnM = 2 * sum;
  return lnM + exponent * LN2;
}

/** ln(2), as a stable literal. */
export const LN2 = 0.6931471805599453;

/**
 * Exponential e^x, deterministic. Range-reduces x = k*ln2 + r with r small,
 * computes e^r by a Taylor series, then scales by 2^k via exponent bit math.
 */
export function exp(x: number): number {
  if (x === 0) return 1;
  if (x === Infinity) return Infinity;
  if (x === -Infinity) return 0;
  if (x > 709) return Infinity;
  if (x < -745) return 0;
  // k = round(x / ln2); r = x - k*ln2, |r| <= ln2/2.
  const k = Math.round(x / LN2);
  const r = x - k * LN2;
  // e^r via Taylor; r is small so ~12 terms is ample.
  let term = 1;
  let sum = 1;
  for (let n = 1; n <= 12; n++) {
    term *= r / n;
    sum += term;
  }
  return sum * pow2i(k);
}

/**
 * 2^k for an integer k, built from exponent bits (no Math.pow). Handles the
 * normal double range; falls back to iterated multiply for extreme k.
 */
export function pow2i(k: number): number {
  if (k >= -1022 && k <= 1023) {
    scratchU32[0] = 0;
    scratchU32[1] = ((k + 1023) << 20) >>> 0;
    return scratchF64[0] as number;
  }
  // Out of the single-step range: compose from halves.
  let result = 1;
  let base = k < 0 ? 0.5 : 2;
  let n = k < 0 ? -k : k;
  while (n > 0) {
    if ((n & 1) === 1) result *= base;
    base *= base;
    n >>= 1;
  }
  return result;
}

/**
 * x^y for real x > 0, via exp(y * ln(x)). Deterministic by construction.
 * For x === 0 returns 0 (y > 0) or Infinity (y < 0); negative x returns NaN.
 */
export function pow(x: number, y: number): number {
  if (y === 0) return 1;
  if (x === 0) return y > 0 ? 0 : Infinity;
  if (x < 0) return NaN;
  if (x === 1) return 1;
  return exp(y * ln(x));
}

/**
 * Sine via range reduction to [-PI, PI] and a minimax polynomial. Deterministic
 * (polynomial of +,-,*). Accuracy ~1e-7, ample for presentation/jitter use.
 */
export function sin(x: number): number {
  // Reduce to [-PI, PI].
  let a = x - TWO_PI * Math.round(x / TWO_PI);
  // Fold into [-HALF_PI, HALF_PI] with sign tracking for better accuracy.
  let sign = 1;
  if (a > HALF_PI) {
    a = PI - a;
  } else if (a < -HALF_PI) {
    a = -PI - a;
  }
  const a2 = a * a;
  // Taylor/minimax for sin around 0.
  sign =
    a *
    (1 +
      a2 * (-1 / 6 + a2 * (1 / 120 + a2 * (-1 / 5040 + a2 * (1 / 362880 + a2 * (-1 / 39916800))))));
  return sign;
}

/** Cosine via sin(x + PI/2). */
export function cos(x: number): number {
  return sin(x + HALF_PI);
}

/** Clamp a value to [lo, hi]. */
export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** Clamp to the unit interval [0, 1]. */
export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** Linear interpolation. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * A smooth logistic-ish falloff in [0,1] used by utility curves, built only
 * from +,-,*,/ (no transcendentals). `x` is clamped to [0,1]; `k` steepens it.
 * This is a deterministic sigmoid surrogate (smoothstep-family), not exp-based.
 */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

// Reusable scratch buffers for IEEE-754 bit manipulation. Module-scoped and only
// touched synchronously inside the pure functions above, so no re-entrancy issue.
const scratchF64 = new Float64Array(1);
const scratchU32 = new Uint32Array(scratchF64.buffer);
