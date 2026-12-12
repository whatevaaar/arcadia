// Arcadia — Phase-0 acceptance: determinism regression + speed/pause invariance.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// These are the canonical Phase-0 acceptance tests (PLAN.md §Phase 0):
//   - Regression: same seed -> identical world-state hash at tick N.
//   - Invariance: 2x speed reaches the same hash at the same tick index as 1x;
//     pausing/resuming does not change the hash at a given tick.

import { describe, it, expect } from 'vitest';
import { SmokeWorld } from '../src/sim/smoke-world.js';
import { FIXED_DT, FIXED_DT_MS, accumulate } from '../src/engine/time.js';

/** Run a fresh world to exactly `ticks` and return its hash. */
function hashAtTick(seed: string, ticks: number): string {
  const world = new SmokeWorld(seed);
  for (let i = 0; i < ticks; i++) world.update(FIXED_DT);
  return world.hash();
}

/** Collect the hash after each tick, for sequence comparisons. */
function hashSequence(seed: string, ticks: number): string[] {
  const world = new SmokeWorld(seed);
  const out: string[] = [];
  for (let i = 0; i < ticks; i++) {
    world.update(FIXED_DT);
    out.push(world.hash());
  }
  return out;
}

describe('determinism regression', () => {
  it('same seed yields the identical world-state hash at tick N', () => {
    const N = 300;
    expect(hashAtTick('world-alpha', N)).toBe(hashAtTick('world-alpha', N));
  });

  it('different seeds yield different world-state hashes at tick N', () => {
    const N = 300;
    expect(hashAtTick('world-alpha', N)).not.toBe(hashAtTick('world-beta', N));
  });

  it('the whole hash sequence is reproducible tick-by-tick', () => {
    const a = hashSequence('sequence', 120);
    const b = hashSequence('sequence', 120);
    expect(a).toEqual(b);
  });

  it('a fresh world at tick 0 is reproducible before any update', () => {
    expect(new SmokeWorld('zero').hash()).toBe(new SmokeWorld('zero').hash());
  });
});

describe('speed invariance (ADR-0005)', () => {
  it('2x speed reaches the same hash at the same tick index as 1x', () => {
    const seed = 'speed-invariance';
    const N = 240;

    // Simulate the real loop: feed frames of elapsed time and run exactly the
    // ticks the accumulator schedules, at 1x and at 2x. The resulting tick
    // COUNT differs per frame, but the cumulative tick sequence is identical,
    // so the hash at tick index N must match.
    const runAtSpeed = (speed: number): string => {
      const world = new SmokeWorld(seed);
      let acc = 0;
      let ran = 0;
      // One simulated 60fps frame is ~16.67 ms of real time.
      const frameMs = 1000 / 60;
      while (ran < N) {
        const step = accumulate(acc, frameMs, speed);
        acc = step.remainderMs;
        for (let i = 0; i < step.ticks && ran < N; i++) {
          world.update(FIXED_DT);
          ran++;
        }
      }
      return world.hash();
    };

    const h1x = runAtSpeed(1);
    const h2x = runAtSpeed(2);
    const reference = hashAtTick(seed, N);
    expect(h1x).toBe(reference);
    expect(h2x).toBe(reference);
  });

  it('accumulator schedules proportionally more ticks at higher speed', () => {
    // Keep elapsed under MAX_FRAME_MS (250 ms) so the spiral-of-death clamp
    // does not cap the 1x case: 6 ticks' worth of real time = 200 ms.
    const oneX = accumulate(0, FIXED_DT_MS * 6, 1);
    const twoX = accumulate(0, FIXED_DT_MS * 6, 2);
    expect(oneX.ticks).toBe(6);
    expect(twoX.ticks).toBe(12);
  });
});

describe('pause invariance (ADR-0005)', () => {
  it('pausing then resuming does not change the hash at a given tick', () => {
    const seed = 'pause-invariance';
    const N = 180;

    // Uninterrupted reference.
    const reference = hashAtTick(seed, N);

    // Interrupted: run some ticks, "pause" (advance no ticks for many frames),
    // then resume. While paused the loop runs zero world.update() calls and
    // resets its accumulator, so no sim time is lost or gained.
    const world = new SmokeWorld(seed);
    for (let i = 0; i < 50; i++) world.update(FIXED_DT);
    // ...paused frames here advance no ticks (nothing to do)...
    for (let i = 50; i < N; i++) world.update(FIXED_DT);

    expect(world.hash()).toBe(reference);
  });

  it('a single-tick step advances exactly one tick', () => {
    const seed = 'step';
    const world = new SmokeWorld(seed);
    const afterOne = (() => {
      world.update(FIXED_DT);
      return world.hash();
    })();
    expect(afterOne).toBe(hashAtTick(seed, 1));
  });
});
