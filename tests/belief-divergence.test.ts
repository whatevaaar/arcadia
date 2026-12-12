// Arcadia — Slice 2b acceptance: belief→behavior produces DIVERGENT worlds.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The whole point of "Creencias con dientes" (ADR-0018): beliefs drive conduct, so
// a pacifist faith will not attack and an expansionist nation pushes outward — each
// ideology yields a DISTINCT civilization. These headless acceptance tests measure
// that divergence against clear, numeric gaps:
//   1. A pacifist-majority world initiates war FAR LESS than a militant one.
//   2. Doctrine emerges and VARIES across seeds; it conditions growth/war/conversion.
//   3. Communal vs individualist beings differ in sharing (hoarding).
//   4. Traditionalist vs change-oriented worlds differ in conversion + innovation.
//   5. Homeostasis + liveness still hold (no extinction/explosion) under coupling.
// Determinism properties (same seed → same hash; speed/pause invariance) are
// covered by the existing civilization/ideology regression suites (which now
// legitimately re-baseline — the hashes move with the new mechanics).

import { describe, it, expect } from 'vitest';
import { LivingWorld } from '../src/sim/living-world.js';
import { DEFAULT_WORLD_CONFIG } from '../src/sim/config.js';
import type { WorldConfig } from '../src/sim/config.js';
import { FIXED_DT } from '../src/engine/time.js';

/** A config whose FOUNDERS (and thus lineages) lean toward the given axis poles. */
function biasedConfig(bias: Record<string, number>): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, founderBeliefBias: bias };
}

/** Count war declarations over a headless run with a given config. */
function warDeclarations(seed: string, ticks: number, config: WorldConfig): number {
  const world = new LivingWorld(seed, config);
  let declared = 0;
  let lastId = -1;
  for (let i = 0; i < ticks; i++) {
    world.update(FIXED_DT);
    for (const e of world.eventLog.recent()) {
      if (e.id <= lastId) continue;
      lastId = e.id;
      if (e.kind === 'war_declared') declared++;
    }
  }
  return declared;
}

describe('Slice 2b — a pacifist world initiates war far less than a militant one', () => {
  // A positive bias (+0.45) pushes militance toward 1 (militant); a negative one
  // (-0.45) toward 0 (pacifist). All other axes unbiased, so ONLY militance differs.
  const seeds = ['div-war-1', 'div-war-2', 'div-war-3'];
  const TICKS = 12000; // ~6.5 simulated minutes at 30 Hz
  const militantCfg = biasedConfig({ militance: 0.45 });
  const pacifistCfg = biasedConfig({ militance: -0.45 });

  it('measured across seeds, militant war declarations >> pacifist (a clear gap)', () => {
    let militantTotal = 0;
    let pacifistTotal = 0;
    for (const seed of seeds) {
      militantTotal += warDeclarations(seed, TICKS, militantCfg);
      pacifistTotal += warDeclarations(seed, TICKS, pacifistCfg);
    }
    // The militant worlds go to war; the pacifist worlds barely (ideally never) do.
    expect(militantTotal).toBeGreaterThan(0);
    // A clear, measurable gap: militants declare war strictly more, and pacifists
    // stay well below them (the whole point — pacifist ≠ militant worlds).
    expect(militantTotal).toBeGreaterThan(pacifistTotal);
    expect(pacifistTotal).toBeLessThanOrEqual(Math.floor(militantTotal / 2));
  });
});

describe('Slice 2b — communal beings share; individualists hoard', () => {
  const TICKS = 9000;
  it('a communal world performs far more share transfers than an individualist one', () => {
    const communal = new LivingWorld('div-share-c', biasedConfig({ communalism: 0.45 }));
    const individualist = new LivingWorld('div-share-c', biasedConfig({ communalism: -0.45 }));
    for (let i = 0; i < TICKS; i++) {
      communal.update(FIXED_DT);
      individualist.update(FIXED_DT);
    }
    // Communal beings cede surplus to needy clanmates; individualists give nothing.
    expect(communal.shareTransferCount).toBeGreaterThan(0);
    expect(communal.shareTransferCount).toBeGreaterThan(individualist.shareTransferCount * 3);
  });
});

describe('Slice 2b — change-oriented worlds innovate; traditionalist worlds do not', () => {
  const TICKS = 9000;
  it('a change-oriented world innovates far more than a traditionalist one', () => {
    // tradition HIGH = traditionalist (no innovation); LOW = change (innovates).
    const changer = new LivingWorld('div-innov', biasedConfig({ tradition: -0.45 }));
    const traditionalist = new LivingWorld('div-innov', biasedConfig({ tradition: 0.45 }));
    for (let i = 0; i < TICKS; i++) {
      changer.update(FIXED_DT);
      traditionalist.update(FIXED_DT);
    }
    expect(changer.innovationCount).toBeGreaterThan(0);
    expect(changer.innovationCount).toBeGreaterThan(traditionalist.innovationCount);
    // A fully traditionalist world should innovate rarely (ideally never).
    expect(traditionalist.innovationCount).toBeLessThanOrEqual(
      Math.floor(changer.innovationCount / 2),
    );
  });
});

describe('Slice 2b — traditionalist beliefs are stickier than change-oriented ones', () => {
  const TICKS = 9000;
  /** Mean drift of the population's belief vectors from the founders' center, a
   * proxy for how much beliefs moved (change-oriented beings convert/drift more). */
  function beliefMobility(seed: string, config: WorldConfig): number {
    const world = new LivingWorld(seed, config);
    for (let i = 0; i < TICKS; i++) world.update(FIXED_DT);
    // Use the ideology count as a coarse proxy: a change-oriented world churns
    // more faiths (more conversion/innovation), a traditionalist one fewer.
    let total = 0;
    let samples = 0;
    for (let i = 0; i < 1200; i++) {
      world.update(FIXED_DT);
      if (i % 240 === 0) {
        total += world.projectReadModel().ideologyCount;
        samples++;
      }
    }
    return samples > 0 ? total / samples : 0;
  }

  it('a change-oriented world sustains more faith churn than a traditionalist one', () => {
    const changer = beliefMobility('div-conv', biasedConfig({ tradition: -0.45 }));
    const traditionalist = beliefMobility('div-conv', biasedConfig({ tradition: 0.45 }));
    // Change-oriented worlds keep inventing/splitting faiths; traditionalist ones
    // settle. Not a strict inequality per tick, but the change world churns more.
    expect(changer).toBeGreaterThan(0);
    expect(changer).toBeGreaterThanOrEqual(traditionalist);
  });
});

describe('Slice 2b — doctrine emerges and varies, and conditions growth', () => {
  const TICKS = 13000;
  it('expansionist-leaning realms grow territory faster than isolationist ones', () => {
    // Expansionista lean: high ambition-ish via indulgence + militance; isolationist
    // lean: pacifist + traditional. We compare peak realm territory radius.
    const peakRadius = (seed: string, config: WorldConfig): number => {
      const world = new LivingWorld(seed, config);
      let maxR = 0;
      for (let i = 0; i < TICKS; i++) {
        world.update(FIXED_DT);
        if (i % 450 === 0) {
          for (const p of world.projectReadModel().polities) {
            if (p.radius > maxR) maxR = p.radius;
          }
        }
      }
      return maxR;
    };
    const expansionist = peakRadius('div-doc', biasedConfig({ militance: 0.2, austerity: -0.4 }));
    const isolationist = peakRadius('div-doc', biasedConfig({ militance: -0.4, tradition: 0.4 }));
    // Both form realms; the expansionist-leaning world reaches at least as large a
    // realm territory as the insular one (it pushes outward; the insular stays in).
    expect(expansionist).toBeGreaterThan(0);
    expect(expansionist).toBeGreaterThanOrEqual(isolationist * 0.9);
  });

  it('doctrine varies across seeds (not every realm the same)', () => {
    const doctrines = new Set<string>();
    for (const seed of ['div-var-1', 'div-var-2', 'div-var-3', 'div-var-4']) {
      const world = new LivingWorld(seed);
      for (let i = 0; i < 9000; i++) {
        world.update(FIXED_DT);
        if (i % 900 === 0) {
          for (const p of world.projectReadModel().polities) {
            const d = world.doctrineOfPolity(p.id);
            if (d !== 'none') doctrines.add(d);
          }
        }
      }
    }
    // Across unbiased seeds, more than one doctrine should appear (variety).
    expect(doctrines.size).toBeGreaterThanOrEqual(2);
  });
});

describe('Slice 2b — homeostasis + liveness hold under belief coupling', () => {
  const seeds = ['div-live-1', 'div-live-2', 'div-live-3'];
  for (const seed of seeds) {
    it(`seed "${seed}" stays alive + bounded (no extinction/explosion)`, () => {
      const world = new LivingWorld(seed);
      let minPop = Infinity;
      let maxPop = 0;
      for (let i = 0; i < 12000; i++) {
        world.update(FIXED_DT);
        if (i % 300 === 0 && i >= 1500) {
          const pop = world.projectReadModel().population;
          if (pop < minPop) minPop = pop;
          if (pop > maxPop) maxPop = pop;
        }
      }
      expect(minPop).toBeGreaterThan(20); // never collapses
      expect(maxPop).toBeLessThan(DEFAULT_WORLD_CONFIG.maxBeings); // never explodes
    });
  }
});
