// Arcadia — the settlements layer: settlements/cities as DERIVED density blobs
// (Phase 4). Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (ADR-0008).
//
// Settlements are NEVER agents (ADR-0007). A settlement is a DERIVED view over a
// persistent population-density blob: where many beings cluster for long enough,
// a settlement crystallises. This module recomputes settlements each settlement
// cadence from fresh density clusters (built over the spatial hash by the living
// world), then:
//   - matches new clusters to the previous settlements by spatial proximity so a
//     settlement keeps a stable id/name/founding across recomputations (identity
//     continuity, ADR-0007);
//   - grows tiers by size + longevity: campamento -> aldea -> ciudad;
//   - emits chronicle events for founded / grew to aldea / grew to ciudad /
//     abandoned (density gone) / sacked (set by war).
//
// Everything here is a pure function of individual positions + the seeded RNG,
// run on a sub-cadence; the whole thing is folded into the world hash (ADR-0002).

import type { Hasher } from '../engine/hash.js';
import type { Rng } from '../engine/prng.js';

/** A settlement growth tier (names are Spanish in the UI/narrative layer). */
export enum SettlementTier {
  /** A transient camp: a density blob that has just appeared. */
  Camp = 0,
  /** A village (aldea): a blob that has persisted and grown. */
  Aldea = 1,
  /** A city (ciudad): a large, enduring blob — a capital candidate. */
  Ciudad = 2,
}

/** A derived settlement: an id + location + tier computed from a density blob. */
export interface Settlement {
  /** Stable settlement id (carried across recomputations by proximity matching). */
  readonly id: number;
  /** Display name (culturegen place name), stable with the id. */
  readonly name: string;
  /** Location (centroid of the density blob). */
  x: number;
  y: number;
  /** Current population (beings in the blob). */
  population: number;
  /** Current tier (camp/aldea/ciudad). */
  tier: SettlementTier;
  /** How many consecutive recomputations the blob has persisted (longevity). */
  age: number;
  /** Founding tick (when this identity first appeared). */
  readonly foundedTick: number;
  /** The culture id that seeded the name's sound. */
  readonly cultureId: number;
  /** Peak population ever reached (for the page). */
  peakPopulation: number;
  /** Whether the settlement has been sacked recently (set by war; decays). */
  sackedUntilTick: number;
  /** Wave 3: a stable, seeded per-settlement jitter (extra recomputes) added to
   * each promotion-age floor, so cities rise at emergent, seed-varied moments
   * instead of all on the same deterministic tick. Fixed at founding. */
  readonly promoteJitter: number;
  /** Population history samples (tick, population) for the settlement-page curve. */
  readonly populationHistory: { tick: number; population: number }[];
}

/** A settlement event the settlements layer produces for the chronicler. */
export interface SettlementEvent {
  readonly kind: SettlementEventKind;
  readonly settlementId: number;
  /** A representative being slot (an inhabitant), or -1. */
  readonly subjectSlot: number;
  readonly settlementName: string;
  readonly tier: SettlementTier;
  readonly population: number;
}

export type SettlementEventKind =
  | 'founded' // a camp appeared
  | 'grewAldea' // promoted camp -> aldea
  | 'grewCiudad' // promoted aldea -> ciudad
  | 'abandoned' // the density dispersed (settlement gone)
  | 'sacked'; // razed in war (set by the war layer, narrated here)

/** A raw density cluster the living world detects (over the spatial hash). */
export interface DensityCluster {
  /** Blob centroid. */
  readonly x: number;
  readonly y: number;
  /** Member being slots, ascending. */
  readonly members: readonly number[];
  /** The dominant culture id of the members (for a new settlement's name). */
  readonly cultureId: number;
  /** A representative inhabitant slot (for camera focus), or -1. */
  readonly representative: number;
}

/** Snapshot inputs the settlements layer reads per recomputation. */
export interface SettlementInputs {
  readonly clusters: readonly DensityCluster[];
  /** A fork of the master RNG for this recomputation. */
  readonly rng: Rng;
  /** Build a stable place name for a brand-new settlement id (culturegen). */
  readonly nameSettlement: (settlementId: number, cultureId: number) => string;
  readonly tick: number;
}

/** Tunables the settlements layer needs (subset of WorldConfig). */
export interface SettlementConfig {
  /** Distance within which a new cluster inherits a previous settlement's id. */
  readonly settlementMatchRadius: number;
  /** Min persistence (recomputes) + population to promote camp -> aldea. */
  readonly aldeaMinAge: number;
  readonly aldeaMinPopulation: number;
  /** Min persistence (recomputes) + population to promote aldea -> ciudad. */
  readonly ciudadMinAge: number;
  readonly ciudadMinPopulation: number;
  /** Wave 3: max extra recomputes of seeded, per-settlement jitter added to the
   * promotion-age floor (so first cities rise at varied, emergent moments). */
  readonly settlementPromoteJitter: number;
  /** Max population-history samples retained per settlement. */
  readonly settlementHistoryCap: number;
  /** How long (ticks) a "sacked" mark lingers after a sacking. */
  readonly sackDurationTicks: number;
}

/**
 * The settlement registry: owns the current settlements and the identity-
 * continuity + tiering logic. Recomputed on the settlement cadence; between
 * recomputations the current settlements are the cached derived view (ADR-0007).
 */
export class SettlementRegistry {
  private settlements: Settlement[] = [];
  private nextId = 0;
  private readonly config: SettlementConfig;

  constructor(config: SettlementConfig) {
    this.config = config;
  }

  /** The current settlements (derived view), ascending by id. */
  get all(): readonly Settlement[] {
    return this.settlements;
  }

  /** Look up a settlement by id, or undefined. */
  settlementById(id: number): Settlement | undefined {
    for (const s of this.settlements) if (s.id === id) return s;
    return undefined;
  }

  /**
   * Recompute settlements from fresh density clusters. Returns settlement events
   * (founded/grew/abandoned). Deterministic given (inputs).
   */
  recompute(inputs: SettlementInputs): SettlementEvent[] {
    const events: SettlementEvent[] = [];
    const clusters = inputs.clusters;

    // Match each cluster to the nearest previous settlement within the match
    // radius (greedy, ascending cluster order, each prev claimed once).
    const claimed = new Set<number>();
    const newSettlements: Settlement[] = [];
    const survivingIds = new Set<number>();

    for (const cluster of clusters) {
      let bestId = -1;
      let bestD2 = this.config.settlementMatchRadius * this.config.settlementMatchRadius;
      for (const prev of this.settlements) {
        if (claimed.has(prev.id)) continue;
        const dx = prev.x - cluster.x;
        const dy = prev.y - cluster.y;
        const d2 = dx * dx + dy * dy;
        if (d2 <= bestD2) {
          bestD2 = d2;
          bestId = prev.id;
        }
      }

      if (bestId >= 0) {
        // Inherit the previous settlement's identity; update + maybe promote.
        const prev = this.settlementById(bestId) as Settlement;
        claimed.add(bestId);
        survivingIds.add(bestId);
        const grown: Settlement = {
          id: prev.id,
          name: prev.name,
          x: cluster.x,
          y: cluster.y,
          population: cluster.members.length,
          tier: prev.tier,
          age: prev.age + 1,
          foundedTick: prev.foundedTick,
          cultureId: prev.cultureId,
          peakPopulation: Math.max(prev.peakPopulation, cluster.members.length),
          sackedUntilTick: prev.sackedUntilTick,
          promoteJitter: prev.promoteJitter,
          populationHistory: prev.populationHistory,
        };
        this.maybePromote(grown, cluster.representative, inputs.tick, events);
        this.recordHistory(grown, inputs.tick);
        newSettlements.push(grown);
      } else {
        // A brand-new camp.
        const id = this.nextId++;
        // Wave 3: a stable, seeded per-settlement promotion jitter so cities rise
        // at emergent, seed-varied moments. Forked by id so it is independent of
        // founding tick + call order (ADR-0002), and fixed for this identity's life.
        const jitter =
          this.config.settlementPromoteJitter > 0
            ? inputs.rng.fork(`promote:${id}`).nextInt(0, this.config.settlementPromoteJitter + 1)
            : 0;
        const settlement: Settlement = {
          id,
          name: inputs.nameSettlement(id, cluster.cultureId),
          x: cluster.x,
          y: cluster.y,
          population: cluster.members.length,
          tier: SettlementTier.Camp,
          age: 0,
          foundedTick: inputs.tick,
          cultureId: cluster.cultureId,
          peakPopulation: cluster.members.length,
          sackedUntilTick: 0,
          promoteJitter: jitter,
          populationHistory: [],
        };
        survivingIds.add(id);
        events.push({
          kind: 'founded',
          settlementId: id,
          subjectSlot: cluster.representative,
          settlementName: settlement.name,
          tier: settlement.tier,
          population: settlement.population,
        });
        this.recordHistory(settlement, inputs.tick);
        newSettlements.push(settlement);
      }
    }

    // Abandonment: prev settlements that no cluster claimed are gone.
    for (const prev of this.settlements) {
      if (survivingIds.has(prev.id)) continue;
      events.push({
        kind: 'abandoned',
        settlementId: prev.id,
        subjectSlot: -1,
        settlementName: prev.name,
        tier: prev.tier,
        population: 0,
      });
    }

    // Commit (ascending id).
    newSettlements.sort((a, b) => a.id - b.id);
    this.settlements = newSettlements;
    return events;
  }

  /**
   * Mark a settlement as sacked (razed in war). Returns the event to narrate, or
   * null if unknown. The population/tier are not forcibly reset — the next
   * recompute reflects the real density — but the sacked mark lingers for
   * narration + rendering. Edge-triggered by the war layer.
   */
  sack(settlementId: number, tick: number): SettlementEvent | null {
    const s = this.settlementById(settlementId);
    if (s === undefined) return null;
    s.sackedUntilTick = tick + this.config.sackDurationTicks;
    return {
      kind: 'sacked',
      settlementId: s.id,
      subjectSlot: -1,
      settlementName: s.name,
      tier: s.tier,
      population: s.population,
    };
  }

  /** The capital of a realm: the densest/most-enduring settlement near a point.
   * Returns the best settlement id + name, or {id:-1,name:''}. Ciudades beat
   * aldeas beat camps; ties by population then longevity then id. */
  capitalNear(centroidX: number, centroidY: number, radius: number): { id: number; name: string } {
    let best: Settlement | null = null;
    const r2 = radius * radius;
    for (const s of this.settlements) {
      const dx = s.x - centroidX;
      const dy = s.y - centroidY;
      if (dx * dx + dy * dy > r2) continue;
      if (best === null || this.outranks(s, best)) best = s;
    }
    return best === null ? { id: -1, name: '' } : { id: best.id, name: best.name };
  }

  /** The settlement whose footprint contains a world point, or -1 (for picking). */
  settlementAt(x: number, y: number): number {
    let best = -1;
    let bestD2 = Infinity;
    for (const s of this.settlements) {
      const r = this.footprintRadius(s);
      const dx = s.x - x;
      const dy = s.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= r * r && d2 < bestD2) {
        bestD2 = d2;
        best = s.id;
      }
    }
    return best;
  }

  /** The render/pick footprint radius for a settlement (grows with tier). */
  footprintRadius(s: Settlement): number {
    const base = 10 + s.tier * 10;
    return base + Math.min(24, s.population);
  }

  /** Fold the settlement state into a hasher (deterministic order). */
  hashInto(hasher: Hasher): void {
    hasher.writeUint32(this.settlements.length >>> 0);
    for (const s of this.settlements) {
      hasher.writeUint32(s.id >>> 0);
      hasher.writeUint32(Math.round(s.x) >>> 0);
      hasher.writeUint32(Math.round(s.y) >>> 0);
      hasher.writeUint32(s.population >>> 0);
      hasher.writeUint32(s.tier >>> 0);
      hasher.writeUint32(s.age >>> 0);
    }
  }

  /** Clear everything (dispose / new world). */
  clear(): void {
    this.settlements = [];
    this.nextId = 0;
  }

  // --- Internals -------------------------------------------------------------

  /** Promote a settlement's tier if it meets the size + longevity thresholds.
   * Wave 3: each age floor is nudged by the settlement's seeded promoteJitter so
   * first cities crystallise at emergent, seed-varied moments (not a fixed tick). */
  private maybePromote(
    s: Settlement,
    representative: number,
    _tick: number,
    events: SettlementEvent[],
  ): void {
    if (
      s.tier === SettlementTier.Camp &&
      s.age >= this.config.aldeaMinAge + s.promoteJitter &&
      s.population >= this.config.aldeaMinPopulation
    ) {
      s.tier = SettlementTier.Aldea;
      events.push({
        kind: 'grewAldea',
        settlementId: s.id,
        subjectSlot: representative,
        settlementName: s.name,
        tier: s.tier,
        population: s.population,
      });
    }
    if (
      s.tier === SettlementTier.Aldea &&
      s.age >= this.config.ciudadMinAge + s.promoteJitter &&
      s.population >= this.config.ciudadMinPopulation
    ) {
      s.tier = SettlementTier.Ciudad;
      events.push({
        kind: 'grewCiudad',
        settlementId: s.id,
        subjectSlot: representative,
        settlementName: s.name,
        tier: s.tier,
        population: s.population,
      });
    }
  }

  private recordHistory(s: Settlement, tick: number): void {
    s.populationHistory.push({ tick, population: s.population });
    if (s.populationHistory.length > this.config.settlementHistoryCap) {
      s.populationHistory.shift();
    }
  }

  /** Whether settlement `a` outranks `b` as a capital candidate (deterministic). */
  private outranks(a: Settlement, b: Settlement): boolean {
    if (a.tier !== b.tier) return a.tier > b.tier;
    if (a.population !== b.population) return a.population > b.population;
    if (a.age !== b.age) return a.age > b.age;
    return a.id < b.id;
  }
}
