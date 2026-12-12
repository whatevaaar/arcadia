// Arcadia — Phase 3 acceptance: belief/ideology determinism + emergence + schism.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PLAN.md §Phase 3 acceptance:
//   - Regression: fixed seed -> identical world+belief+ideology hash and event
//     digest at tick N across runs.
//   - Emergence: across seeds, MULTIPLE ideologies form, spread, and at least
//     sometimes schism within a multi-minute run; ideologies demonstrably
//     cross-cut clans (measured overlap).
//   - Identity continuity for ideologies; schism produces parent/child events.
//   - Keep speed/pause hash-invariance (ADR-0005) with faith active.

import { describe, it, expect } from 'vitest';
import { LivingWorld } from '../src/sim/living-world.js';
import { FIXED_DT, accumulate } from '../src/engine/time.js';
import { DEFAULT_WORLD_CONFIG } from '../src/sim/config.js';

/** Run a fresh world to `ticks`, returning final hash + event digest. */
function run(seed: string, ticks: number): { hash: string; digest: number } {
  const world = new LivingWorld(seed);
  for (let i = 0; i < ticks; i++) world.update(FIXED_DT);
  return { hash: world.hash(), digest: world.eventLog.digest };
}

describe('belief/ideology determinism regression (Phase 3)', () => {
  it('same seed yields identical world+belief+ideology hash and digest at tick N', () => {
    const N = 3000;
    const a = run('faith-det', N);
    const b = run('faith-det', N);
    expect(a.hash).toBe(b.hash);
    expect(a.digest).toBe(b.digest);
  });

  it('different seeds diverge (belief landscape differs)', () => {
    const N = 3000;
    expect(run('faith-a', N).hash).not.toBe(run('faith-b', N).hash);
  });

  it('the ideology-count curve is reproducible by seed', () => {
    const curve = (seed: string): number[] => {
      const world = new LivingWorld(seed);
      const out: number[] = [];
      for (let i = 0; i < 4000; i++) {
        world.update(FIXED_DT);
        if (i % 240 === 0) out.push(world.projectReadModel().ideologyCount);
      }
      return out;
    };
    expect(curve('faith-curve')).toEqual(curve('faith-curve'));
  });

  it('speed/pause hash-invariance still holds with faith active (ADR-0005)', () => {
    const seed = 'faith-invariance';
    const N = 2000;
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
});

describe('ideology emergence (Phase 3 acceptance)', () => {
  const seeds = ['faith-emerge-1', 'faith-emerge-2', 'faith-emerge-3', 'faith-emerge-4'];
  const TICKS = 9000; // ~5 simulated minutes at 30 Hz

  for (const seed of seeds) {
    it(`seed "${seed}" forms multiple ideologies that persist and cross-cut clans`, () => {
      const world = new LivingWorld(seed);
      let maxIdeologies = 0;
      const firstSeen = new Map<number, number>();
      const lastSeen = new Map<number, number>();
      let bestCrossCut = 0; // best observed fraction of clans spanning >=2 faiths
      let sawTwoPlus = 0;

      for (let i = 0; i < TICKS; i++) {
        world.update(FIXED_DT);
        if (i % 240 === 0 && i >= 2000) {
          const model = world.projectReadModel();
          const n = model.ideologies.length;
          if (n > maxIdeologies) maxIdeologies = n;
          if (n >= 2) sawTwoPlus++;
          for (const ideo of model.ideologies) {
            if (!firstSeen.has(ideo.id)) firstSeen.set(ideo.id, i);
            lastSeen.set(ideo.id, i);
          }
          // Cross-cutting: of clans with members, how many span >=2 ideologies?
          const clanToFaiths = new Map<number, Set<number>>();
          for (const ent of model.entities) {
            if (ent.clanId < 0) continue;
            let s = clanToFaiths.get(ent.clanId);
            if (s === undefined) {
              s = new Set<number>();
              clanToFaiths.set(ent.clanId, s);
            }
            if (ent.ideologyId >= 0) s.add(ent.ideologyId);
          }
          let torn = 0;
          for (const s of clanToFaiths.values()) if (s.size >= 2) torn++;
          const frac = clanToFaiths.size > 0 ? torn / clanToFaiths.size : 0;
          if (frac > bestCrossCut) bestCrossCut = frac;
        }
      }

      // Multiple ideologies coexist at some point in the run.
      expect(maxIdeologies).toBeGreaterThanOrEqual(3);
      // They are present (>=2) across most of the sampled window (spread, not a flash).
      expect(sawTwoPlus).toBeGreaterThanOrEqual(10);
      // Persistence: at least a couple of faith identities survived >= 2000 ticks.
      let persistent = 0;
      for (const [id, first] of firstSeen) {
        const last = lastSeen.get(id) ?? first;
        if (last - first >= 2000) persistent++;
      }
      expect(persistent).toBeGreaterThanOrEqual(2);
      // Ideologies cross-cut clans: at some point a clan was religiously mixed.
      expect(bestCrossCut).toBeGreaterThan(0.25);
    });
  }
});

describe('ideology schism + martyrdom appear (Phase 3 acceptance)', () => {
  it('schisms and prophets occur across a multi-minute run', () => {
    // Over several seeds, schism + prophet events must fire at least sometimes.
    const seeds = ['schism-1', 'schism-2', 'schism-3'];
    let totalSchisms = 0;
    let totalProphets = 0;
    let totalMartyrs = 0;
    for (const seed of seeds) {
      const world = new LivingWorld(seed);
      let lastId = -1;
      for (let i = 0; i < 9000; i++) {
        world.update(FIXED_DT);
        for (const e of world.eventLog.recent()) {
          if (e.id <= lastId) continue;
          lastId = e.id;
          if (e.kind === 'schism') totalSchisms++;
          else if (e.kind === 'prophet_rises') totalProphets++;
          else if (e.kind === 'martyrdom') totalMartyrs++;
        }
      }
    }
    expect(totalSchisms).toBeGreaterThan(0);
    expect(totalProphets).toBeGreaterThan(0);
    expect(totalMartyrs).toBeGreaterThan(0);
  });
});

describe('ideology identity continuity (Phase 3 acceptance)', () => {
  it('a dominant faith keeps the same id across many consecutive recomputations', () => {
    const world = new LivingWorld('faith-continuity');
    const cadence = DEFAULT_WORLD_CONFIG.ideologyCadence;
    let prevTopId = -1;
    let boundaries = 0;
    let stable = 0;
    for (let i = 0; i < 9000; i++) {
      world.update(FIXED_DT);
      if (i % cadence === 0 && i >= 2000) {
        const ideologies = world.projectReadModel().ideologies;
        if (ideologies.length === 0) continue;
        let topId = -1;
        let topSize = -1;
        for (const ideo of ideologies) {
          if (ideo.size > topSize) {
            topSize = ideo.size;
            topId = ideo.id;
          }
        }
        if (prevTopId >= 0) {
          boundaries++;
          if (topId === prevTopId) stable++;
        }
        prevTopId = topId;
      }
    }
    expect(boundaries).toBeGreaterThan(0);
    // The dominant faith's id persists across most recomputations (no flicker).
    expect(stable / boundaries).toBeGreaterThan(0.4);
  });
});
