// Arcadia — Phase 4 unit tests: settlement tiering + identity continuity.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Settlements are DERIVED density blobs that grow camp -> aldea -> ciudad by
// persistence + population (ADR-0007/0014). These tests pin the tiering + match
// logic on synthetic clusters, independent of the full sim.

import { describe, it, expect } from 'vitest';
import { SettlementRegistry, SettlementTier } from '../src/sim/settlement.js';
import type { SettlementConfig, DensityCluster, SettlementInputs } from '../src/sim/settlement.js';
import { Rng } from '../src/engine/prng.js';

const CONFIG: SettlementConfig = {
  settlementMatchRadius: 60,
  aldeaMinAge: 2,
  aldeaMinPopulation: 10,
  ciudadMinAge: 4,
  ciudadMinPopulation: 16,
  // The base tiering tests pin the DETERMINISTIC ladder, so jitter is 0 here; the
  // Wave-3 jitter is exercised in its own describe block below.
  settlementPromoteJitter: 0,
  settlementHistoryCap: 16,
  sackDurationTicks: 100,
};

function cluster(x: number, y: number, pop: number): DensityCluster {
  const members: number[] = [];
  for (let i = 0; i < pop; i++) members.push(i);
  return { x, y, members, cultureId: 0, representative: 0 };
}

function inputs(clusters: DensityCluster[], tick: number): SettlementInputs {
  return {
    clusters,
    rng: Rng.fromSeed(`s:${tick}`),
    nameSettlement: (id) => `Place${id}`,
    tick,
  };
}

describe('settlement tiering (Phase 4)', () => {
  it('a new blob is founded as a camp', () => {
    const reg = new SettlementRegistry(CONFIG);
    const events = reg.recompute(inputs([cluster(100, 100, 12)], 0));
    expect(reg.all.length).toBe(1);
    expect(reg.all[0]?.tier).toBe(SettlementTier.Camp);
    expect(events.some((e) => e.kind === 'founded')).toBe(true);
  });

  it('a persistent, populous blob grows camp -> aldea -> ciudad', () => {
    const reg = new SettlementRegistry(CONFIG);
    const grew: string[] = [];
    for (let t = 0; t <= 6; t++) {
      // Same spot, growing population, every cadence.
      const pop = 12 + t * 2;
      const events = reg.recompute(inputs([cluster(100, 100, pop)], t * 300));
      for (const e of events) grew.push(e.kind);
    }
    expect(grew).toContain('grewAldea');
    expect(grew).toContain('grewCiudad');
    expect(reg.all[0]?.tier).toBe(SettlementTier.Ciudad);
  });

  it('a blob that disperses is abandoned', () => {
    const reg = new SettlementRegistry(CONFIG);
    reg.recompute(inputs([cluster(100, 100, 12)], 0));
    const events = reg.recompute(inputs([], 300));
    expect(events.some((e) => e.kind === 'abandoned')).toBe(true);
    expect(reg.all.length).toBe(0);
  });

  it('matches a nearby blob to the same settlement (identity continuity)', () => {
    const reg = new SettlementRegistry(CONFIG);
    reg.recompute(inputs([cluster(100, 100, 12)], 0));
    const id0 = reg.all[0]?.id;
    // The blob drifts slightly (within the match radius): same id.
    reg.recompute(inputs([cluster(130, 110, 12)], 300));
    expect(reg.all[0]?.id).toBe(id0);
    expect(reg.all[0]?.age).toBe(1);
  });

  it('a far blob is a NEW settlement (beyond the match radius)', () => {
    const reg = new SettlementRegistry(CONFIG);
    reg.recompute(inputs([cluster(100, 100, 12)], 0));
    const id0 = reg.all[0]?.id;
    reg.recompute(inputs([cluster(500, 500, 12)], 300));
    expect(reg.all[0]?.id).not.toBe(id0);
  });

  it('sacking marks a settlement for the configured duration', () => {
    const reg = new SettlementRegistry(CONFIG);
    reg.recompute(inputs([cluster(100, 100, 12)], 0));
    const id = reg.all[0]?.id as number;
    const ev = reg.sack(id, 50);
    expect(ev?.kind).toBe('sacked');
    expect(reg.settlementById(id)?.sackedUntilTick).toBe(150);
  });

  it('capitalNear prefers a ciudad over an aldea over a camp', () => {
    const reg = new SettlementRegistry(CONFIG);
    // Grow one blob to ciudad, keep another as a camp, both near the probe.
    for (let t = 0; t <= 6; t++) {
      reg.recompute(inputs([cluster(100, 100, 18), cluster(160, 100, 12)], t * 300));
    }
    const capital = reg.capitalNear(120, 100, 200);
    const city = reg.all.find((s) => s.tier === SettlementTier.Ciudad);
    expect(capital.id).toBe(city?.id);
  });

  it('is deterministic', () => {
    const run = (): string => {
      const reg = new SettlementRegistry(CONFIG);
      const parts: string[] = [];
      for (let t = 0; t <= 5; t++) {
        const events = reg.recompute(inputs([cluster(100, 100, 14 + t)], t * 300));
        parts.push(events.map((e) => e.kind).join(','));
      }
      return parts.join('|');
    };
    expect(run()).toBe(run());
  });
});

describe('Wave 3 — seeded promotion jitter varies city timing', () => {
  // With a non-zero jitter the promotion-age floor is nudged per settlement by a
  // stable, seeded amount, so otherwise-identical blobs reach ciudad at DIFFERENT
  // recomputes depending on their id/seed — city timing becomes emergent, not a
  // fixed deterministic tick (the Wave-3 de-boring goal for settlements).
  const JITTER_CONFIG: SettlementConfig = { ...CONFIG, settlementPromoteJitter: 4 };

  /** The recompute age at which a steadily-growing single blob first reaches
   * ciudad, given a settlement seed stream. Grows population every recompute so
   * the population floor is never the binding constraint — only the age floor. */
  function ciudadAge(seed: string): number {
    const reg = new SettlementRegistry(JITTER_CONFIG);
    for (let t = 0; t <= 40; t++) {
      const in_ = {
        clusters: [cluster(100, 100, 18)],
        rng: Rng.fromSeed(`${seed}:${t}`),
        nameSettlement: (id: number) => `Place${id}`,
        tick: t * 200,
      };
      reg.recompute(in_);
      if (reg.all[0]?.tier === SettlementTier.Ciudad) return t;
    }
    return Infinity;
  }

  it('is still deterministic (same seed -> same timing)', () => {
    expect(ciudadAge('jit-x')).toBe(ciudadAge('jit-x'));
  });

  it('the jitter never lets a city rise before the base ciudad age floor', () => {
    // age floor is ciudadMinAge (4) + jitter (0..4); never earlier than 4.
    for (const seed of ['a', 'b', 'c', 'd', 'e']) {
      expect(ciudadAge(seed)).toBeGreaterThanOrEqual(JITTER_CONFIG.ciudadMinAge);
    }
  });

  it('the jitter is bounded (never later than ciudadMinAge + max jitter)', () => {
    for (const seed of ['a', 'b', 'c', 'd', 'e']) {
      expect(ciudadAge(seed)).toBeLessThanOrEqual(
        JITTER_CONFIG.ciudadMinAge + JITTER_CONFIG.settlementPromoteJitter,
      );
    }
  });

  it('different seeds can yield DIFFERENT city timing (emergent, not pinned)', () => {
    const timings = new Set<number>();
    for (const seed of ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']) {
      timings.add(ciudadAge(seed));
    }
    // At least two distinct first-ciudad ages across seeds — city timing varies.
    expect(timings.size).toBeGreaterThanOrEqual(2);
  });
});
