// Arcadia — Phase 4 acceptance: civilization/war determinism + the headline arc.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PLAN.md §Phase 4 acceptance:
//   - Regression: fixed seed -> identical world hash (incl. nations/cities/war)
//     + event digest at tick N across runs.
//   - The HEADLINE acceptance: across several seeds, a multi-minute run reliably
//     produces at least one legible dramatic arc — a polity forms AND goes to war,
//     a city is reached, and the Director features a coherent arc — within N ticks.
//   - Keep speed/pause hash-invariance (ADR-0005) with civilization active.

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

describe('civilization determinism regression (Phase 4)', () => {
  it('same seed yields identical world+civ+war hash and digest at tick N', () => {
    const N = 4000;
    const a = run('civ-det', N);
    const b = run('civ-det', N);
    expect(a.hash).toBe(b.hash);
    expect(a.digest).toBe(b.digest);
  });

  it('different seeds diverge (civilization landscape differs)', () => {
    const N = 4000;
    expect(run('civ-a', N).hash).not.toBe(run('civ-b', N).hash);
  });

  it('the realm-count curve is reproducible by seed', () => {
    const curve = (seed: string): number[] => {
      const world = new LivingWorld(seed);
      const out: number[] = [];
      for (let i = 0; i < 6000; i++) {
        world.update(FIXED_DT);
        if (i % 450 === 0) out.push(world.projectReadModel().polityCount);
      }
      return out;
    };
    expect(curve('civ-curve')).toEqual(curve('civ-curve'));
  });

  it('speed/pause hash-invariance still holds with civilization active (ADR-0005)', () => {
    const seed = 'civ-invariance';
    const N = 3000;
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
    expect(runAtSpeed(8)).toBe(reference);
  });
});

/**
 * THE HEADLINE ACCEPTANCE: a single multi-minute session reliably tells at least
 * one legible dramatic arc. We assert measurable proxies across several seeds:
 *   - >= 1 polity forms,
 *   - >= 1 war is declared AND resolved,
 *   - >= 1 city (ciudad) is reached,
 *   - the Director features a coherent macro arc (a war/nation/faith headline).
 */
describe('the headline acceptance (Phase 4): a legible dramatic arc per session', () => {
  const seeds = ['arc-1', 'arc-2', 'arc-3', 'arc-4'];
  const TICKS = 13000; // ~7 simulated minutes at 30 Hz

  for (const seed of seeds) {
    it(`seed "${seed}" tells a dramatic arc (realm + war + city + featured)`, () => {
      const world = new LivingWorld(seed);
      let polityFounded = 0;
      let warDeclared = 0;
      let warEnded = 0;
      let cityReached = 0;
      const featuredMacro = new Set<string>();
      let lastId = -1;

      for (let i = 0; i < TICKS; i++) {
        world.update(FIXED_DT);
        for (const e of world.eventLog.recent()) {
          if (e.id <= lastId) continue;
          lastId = e.id;
          if (e.kind === 'polity_founded') polityFounded++;
          else if (e.kind === 'war_declared') warDeclared++;
          else if (e.kind === 'war_ended') warEnded++;
          else if (e.kind === 'settlement_ciudad') cityReached++;
        }
        if (i % 300 === 0) {
          const key = world.projectReadModel().featuredArcKey;
          if (key !== 'calm') featuredMacro.add(key);
        }
      }

      // A nation formed.
      expect(polityFounded).toBeGreaterThanOrEqual(1);
      // A war was declared AND resolved (the core "war erupts and resolves" arc).
      expect(warDeclared).toBeGreaterThanOrEqual(1);
      expect(warEnded).toBeGreaterThanOrEqual(1);
      // A settlement reached city tier.
      expect(cityReached).toBeGreaterThanOrEqual(1);
      // The Director featured at least one coherent (non-calm) arc.
      expect(featuredMacro.size).toBeGreaterThanOrEqual(1);
    });
  }
});

describe('civilization emergence (Phase 4): coherent derived structures', () => {
  it('polities, settlements and wars appear with stable identity', () => {
    // Slice 2b (ADR-0018) gates war initiation by the aggressor realm's militance +
    // doctrine, so whether a given world reaches OPEN war now depends on its beliefs
    // (peaceful worlds are the point — see tests/belief-divergence.test.ts). This
    // structural test runs a militance-leaning civilization so a declared war
    // reliably appears alongside the derived realms + settlements. Open war is a
    // TRANSIENT phase (it resolves back to peace), so we detect it from the
    // `war_declared` EVENT stream (as the headline test does), not a phase snapshot.
    const world = new LivingWorld('civ-det', {
      ...DEFAULT_WORLD_CONFIG,
      founderBeliefBias: { militance: 0.4 },
    });
    let maxPolities = 0;
    let maxSettlements = 0;
    let sawWar = false;
    let lastEventId = -1;
    const polityFirstSeen = new Map<number, number>();
    const polityLastSeen = new Map<number, number>();
    for (let i = 0; i < 13000; i++) {
      world.update(FIXED_DT);
      for (const e of world.eventLog.recent()) {
        if (e.id <= lastEventId) continue;
        lastEventId = e.id;
        if (e.kind === 'war_declared' || e.kind === 'raid') sawWar = true;
      }
      if (i % 450 === 0 && i >= 1000) {
        const m = world.projectReadModel();
        maxPolities = Math.max(maxPolities, m.polityCount);
        maxSettlements = Math.max(maxSettlements, m.settlements.length);
        if (m.wars.some((w) => w.phase >= 3)) sawWar = true;
        for (const p of m.polities) {
          if (!polityFirstSeen.has(p.id)) polityFirstSeen.set(p.id, i);
          polityLastSeen.set(p.id, i);
        }
      }
    }
    expect(maxPolities).toBeGreaterThanOrEqual(1);
    expect(maxSettlements).toBeGreaterThanOrEqual(2);
    expect(sawWar).toBe(true);
    // At least one realm identity persisted for a meaningful span (no flicker).
    let persistent = 0;
    for (const [id, first] of polityFirstSeen) {
      const last = polityLastSeen.get(id) ?? first;
      if (last - first >= 1800) persistent++;
    }
    expect(persistent).toBeGreaterThanOrEqual(1);
  });
});
