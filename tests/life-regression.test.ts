// Arcadia — Phase 1 acceptance: life regression + homeostasis + determinism.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PLAN.md §Phase 1 acceptance:
//   - Regression: a world runs N ticks from a fixed seed and the population
//     curve + state hash at tick N are stable across runs.
//   - Homeostasis: for a set of seeds, population neither hits 0 nor explodes
//     past a bound within a multi-thousand-tick run.
//   - Determinism preserved end-to-end (same seed -> same hash at tick N).

import { describe, it, expect } from 'vitest';
import { LivingWorld } from '../src/sim/living-world.js';
import { FIXED_DT, accumulate } from '../src/engine/time.js';
import { DEFAULT_WORLD_CONFIG } from '../src/sim/config.js';

/** Run a fresh world to `ticks`, returning final hash + population. */
function run(seed: string, ticks: number): { hash: string; population: number } {
  const world = new LivingWorld(seed);
  for (let i = 0; i < ticks; i++) world.update(FIXED_DT);
  return { hash: world.hash(), population: world.countBeings() };
}

/** Sample the population curve every `every` ticks over `ticks`. */
function populationCurve(seed: string, ticks: number, every: number): number[] {
  const world = new LivingWorld(seed);
  const curve: number[] = [];
  for (let i = 0; i < ticks; i++) {
    world.update(FIXED_DT);
    if (i % every === 0) curve.push(world.countBeings());
  }
  return curve;
}

describe('life determinism regression (Phase 1)', () => {
  it('same seed yields the identical world hash at tick N', () => {
    const N = 600;
    expect(run('vida-alpha', N).hash).toBe(run('vida-alpha', N).hash);
  });

  it('different seeds diverge', () => {
    const N = 600;
    expect(run('vida-alpha', N).hash).not.toBe(run('vida-beta', N).hash);
  });

  it('the population curve is reproducible by seed', () => {
    const a = populationCurve('vida-curve', 1500, 100);
    const b = populationCurve('vida-curve', 1500, 100);
    expect(a).toEqual(b);
  });

  it('a fresh world at tick 0 is reproducible before any update', () => {
    expect(new LivingWorld('vida-zero').hash()).toBe(new LivingWorld('vida-zero').hash());
    expect(new LivingWorld('vida-zero').countBeings()).toBe(DEFAULT_WORLD_CONFIG.initialPopulation);
  });

  it('speed/pause hash-invariance holds for the living world (ADR-0005)', () => {
    // The sequence of sim states is defined by tick count, not by frame rate or
    // speed. Running the living world through the accumulator at 1x and 4x must
    // reach the same hash at the same tick index as a plain tick loop.
    const seed = 'vida-invariance';
    const N = 400;

    const reference = run(seed, N).hash;

    const runAtSpeed = (speed: number): string => {
      const world = new LivingWorld(seed);
      let acc = 0;
      let ran = 0;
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

    expect(runAtSpeed(1)).toBe(reference);
    expect(runAtSpeed(4)).toBe(reference);
  });

  it('emits events deterministically (same event-stream digest per seed)', () => {
    const a = new LivingWorld('vida-events');
    const b = new LivingWorld('vida-events');
    for (let i = 0; i < 1200; i++) {
      a.update(FIXED_DT);
      b.update(FIXED_DT);
    }
    expect(a.eventLog.digest).toBe(b.eventLog.digest);
    expect(a.eventLog.count).toBe(b.eventLog.count);
    // The world should actually produce events (births, coming-of-age, etc.).
    expect(a.eventLog.count).toBeGreaterThan(0);
  });
});

describe('homeostasis (Phase 1 acceptance)', () => {
  // A multi-thousand-tick headless run across several seeds: the population must
  // never collapse to 0 and never explode past the capacity bound. With the
  // tuned knobs the population grows from the initial ~120, approaches the
  // carrying capacity, and settles into a sustained oscillation (see the tuning
  // notes in config.ts). We assert a healthy floor well above extinction and a
  // ceiling comfortably below the hard ECS capacity.
  const seeds = ['homeo-1', 'homeo-2', 'homeo-3', 'homeo-4'];
  const TICKS = 9000; // ~5 simulated minutes at 30 Hz
  // Generous bounds (the demo lives at ~230-320); these catch a die-off or a
  // runaway, not the normal oscillation.
  const EXTINCTION_FLOOR = 20;
  const EXPLOSION_BOUND = Math.floor(DEFAULT_WORLD_CONFIG.carryingCapacity * 1.6);

  for (const seed of seeds) {
    it(`seed "${seed}" stays alive and bounded over ${TICKS} ticks`, () => {
      const world = new LivingWorld(seed);
      let min = Infinity;
      let max = 0;
      for (let i = 0; i < TICKS; i++) {
        world.update(FIXED_DT);
        if (i % 50 === 0) {
          const pop = world.countBeings();
          if (pop < min) min = pop;
          if (pop > max) max = pop;
          // Hard assertions inside the loop so a mid-run extinction is caught.
          expect(pop).toBeGreaterThan(0);
          expect(pop).toBeLessThan(DEFAULT_WORLD_CONFIG.maxBeings);
        }
      }
      // Over the whole run the population stayed healthy and bounded.
      expect(min).toBeGreaterThan(EXTINCTION_FLOOR);
      expect(max).toBeLessThan(EXPLOSION_BOUND);
      // And it grew past its start — life flourished, not merely survived.
      expect(max).toBeGreaterThan(DEFAULT_WORLD_CONFIG.initialPopulation);
    });
  }
});
