// Arcadia — fixed-timestep accumulator tests (ADR-0005).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).

import { describe, it, expect } from 'vitest';
import {
  accumulate,
  FIXED_DT,
  FIXED_DT_MS,
  MAX_TICKS_PER_FRAME,
  SIM_HZ,
} from '../src/engine/time.js';

describe('time model', () => {
  it('commits to 30 Hz / FIXED_DT = 1/30 s', () => {
    expect(SIM_HZ).toBe(30);
    expect(FIXED_DT).toBeCloseTo(1 / 30, 12);
    expect(FIXED_DT_MS).toBeCloseTo(1000 / 30, 9);
  });

  it('runs one tick per FIXED_DT_MS of elapsed time at 1x', () => {
    const step = accumulate(0, FIXED_DT_MS, 1);
    expect(step.ticks).toBe(1);
    expect(step.remainderMs).toBeCloseTo(0, 9);
  });

  it('accumulates sub-tick remainders across frames', () => {
    // Half a tick, twice, should yield exactly one tick total.
    const first = accumulate(0, FIXED_DT_MS / 2, 1);
    expect(first.ticks).toBe(0);
    const second = accumulate(first.remainderMs, FIXED_DT_MS / 2, 1);
    expect(second.ticks).toBe(1);
  });

  it('exposes an interpolation alpha in [0, 1)', () => {
    const step = accumulate(0, FIXED_DT_MS * 0.25, 1);
    expect(step.ticks).toBe(0);
    expect(step.alpha).toBeGreaterThanOrEqual(0);
    expect(step.alpha).toBeLessThan(1);
    expect(step.alpha).toBeCloseTo(0.25, 6);
  });

  it('speed multiplier runs proportionally more ticks for the same elapsed time', () => {
    const at1x = accumulate(0, FIXED_DT_MS * 4, 1);
    const at4x = accumulate(0, FIXED_DT_MS * 4, 4);
    expect(at1x.ticks).toBe(4);
    expect(at4x.ticks).toBe(16);
  });

  it('clamps huge frame gaps (spiral-of-death guard)', () => {
    // A 10-second stall must not try to run 300 ticks; elapsed is clamped.
    const step = accumulate(0, 10000, 1);
    expect(step.ticks).toBeLessThanOrEqual(MAX_TICKS_PER_FRAME);
    // 250 ms clamp / (1000/30) ms ≈ 7 ticks.
    expect(step.ticks).toBe(7);
  });

  it('caps ticks per frame and drops backlog at extreme speed', () => {
    const step = accumulate(0, 250, 8); // clamped elapsed 250ms * 8 speed
    expect(step.ticks).toBeLessThanOrEqual(MAX_TICKS_PER_FRAME);
  });
});
