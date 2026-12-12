// Arcadia — time-model constants and the pure fixed-timestep accumulator.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// ADR-0005: the sim runs at a FIXED timestep (30 Hz). This module holds the
// committed constants and a pure, clock-free accumulator. The accumulator takes
// an already-measured elapsed time and reports how many fixed ticks to run and
// the interpolation alpha. The real clock lives only in the app loop driver
// (src/app/**), never here — keeping this module deterministic and testable.

/** Simulation rate: 30 ticks per simulated second (ADR-0005, committed). */
export const SIM_HZ = 30;

/** The fixed simulation timestep, in seconds: 1/30 s (≈ 33.333 ms). */
export const FIXED_DT = 1 / SIM_HZ;

/** The fixed simulation timestep, in milliseconds. */
export const FIXED_DT_MS = 1000 / SIM_HZ;

/**
 * Upper bound on real elapsed time folded into the accumulator per frame, to
 * guard against the "spiral of death" after a tab stall (ADR-0005). 250 ms.
 */
export const MAX_FRAME_MS = 250;

/**
 * Hard cap on fixed ticks executed per frame, so extreme speed on a slow frame
 * degrades gracefully (advances sim-time slower than requested) instead of
 * stalling (ADR-0005).
 */
export const MAX_TICKS_PER_FRAME = 240;

/** The allowed speed multipliers (ticks consumed per frame scale). */
export const SPEED_STEPS = [1, 2, 4, 8] as const;
export type SpeedStep = (typeof SPEED_STEPS)[number];

/** The result of folding one frame's elapsed time into the accumulator. */
export interface AccumulatorStep {
  /** How many fixed ticks to run this frame. */
  readonly ticks: number;
  /** The accumulator remainder (sub-tick time), in milliseconds. */
  readonly remainderMs: number;
  /** Interpolation factor in [0, 1): remainderMs / FIXED_DT_MS. */
  readonly alpha: number;
}

/**
 * Pure accumulator: given the current accumulator (ms), the real elapsed time
 * since the last frame (ms), and a speed multiplier, compute how many fixed
 * ticks to run and the leftover remainder / interpolation alpha.
 *
 * Determinism note (ADR-0005): the number of ticks depends only on elapsed real
 * time; each tick is the identical FIXED_DT, so the *sequence* of sim states is
 * independent of frame rate and speed. Speed only changes how fast we walk it.
 */
export function accumulate(
  accumulatorMs: number,
  elapsedMs: number,
  speed: number,
): AccumulatorStep {
  const clampedElapsed = Math.min(Math.max(elapsedMs, 0), MAX_FRAME_MS);
  let acc = accumulatorMs + clampedElapsed * speed;

  // FIXED_DT_MS (1000/30) is not exactly representable, so `n * FIXED_DT_MS`
  // can land a hair below `n` tick-lengths. A fixed, machine-independent epsilon
  // (a tiny fraction of one tick) absorbs that rounding so a whole number of
  // ticks' worth of time yields exactly that many ticks — deterministically.
  const epsilon = FIXED_DT_MS * 1e-9;

  let ticks = 0;
  while (acc + epsilon >= FIXED_DT_MS && ticks < MAX_TICKS_PER_FRAME) {
    acc -= FIXED_DT_MS;
    ticks++;
  }
  // Clamp a tiny negative remainder introduced by the epsilon back to zero.
  if (acc < 0) acc = 0;

  // If we hit the per-frame cap, drop the unspent backlog so it does not spiral.
  if (ticks >= MAX_TICKS_PER_FRAME && acc >= FIXED_DT_MS) {
    acc = acc % FIXED_DT_MS;
  }

  const alpha = acc / FIXED_DT_MS;
  return { ticks, remainderMs: acc, alpha };
}
