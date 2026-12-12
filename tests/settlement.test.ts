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
