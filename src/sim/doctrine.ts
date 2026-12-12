// Arcadia — nation DOCTRINES as DERIVED views over a realm's members (Slice 2b,
// ADR-0018). Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// A doctrine is NEVER an agent (ADR-0007). It is a DERIVED label per polity,
// recomputed on a sub-cadence from the AGGREGATE genes + beliefs of a realm's
// members, with IDENTITY CONTINUITY so it does not flicker tick-to-tick:
//
//   - expansionista — push settlements/territory out, higher land-war appetite
//     (ambition + indulgence + not-too-pacifist).
//   - mercantil — favor peace/cooperation/exchange: bias AWAY from war and TOWARD
//     sharing across friendly borders (communal + low aggression + change).
//   - aislacionista — defensive: avoid expansion + war, stay within borders
//     (low aggression + low ambition + traditional).
//   - zelote — crusade: convert + attack across ideological distance (militant +
//     pious/convicted + traditional/dogmatic).
//
// The doctrine conditions behavior via SIGNALS (ADR-0018): it biases war
// initiation, expansion/settlement pressure, and conversion drive — it never acts.
// The living world reads `doctrineOf(polityId)` and the per-doctrine `signal`.
//
// Everything is a pure function of aggregate realm state (no RNG for the choice,
// only hysteresis for continuity); the chosen doctrine id is folded into the
// world hash via the registry so Slice-2b state is captured (ADR-0002).

import type { Hasher } from '../engine/hash.js';

/** The four nation doctrines, in canonical (hash-stable) order. */
export const DOCTRINES = ['expansionista', 'mercantil', 'aislacionista', 'zelote'] as const;

export type Doctrine = (typeof DOCTRINES)[number];

/** The numeric id (column/hash) of a doctrine; -1 for "none/undeclared". */
export function doctrineId(d: Doctrine | 'none'): number {
  return d === 'none' ? -1 : DOCTRINES.indexOf(d);
}

/** The doctrine for a numeric id, or 'none' if out of range. */
export function doctrineOfId(id: number): Doctrine | 'none' {
  return (DOCTRINES[id] ?? 'none') as Doctrine | 'none';
}

/**
 * The per-realm AGGREGATE the doctrine derivation reads (a cheap projection the
 * living world fills once per cadence from the realm's members). All in [0,1]
 * means (genes) / belief-axis means, plus population + territory size signals.
 */
export interface RealmAggregate {
  readonly polityId: number;
  /** Mean aggression gene of members. */
  readonly meanAggression: number;
  /** Mean ambition gene of members. */
  readonly meanAmbition: number;
  /** Mean piety gene of members. */
  readonly meanPiety: number;
  /** Mean conviction/zeal of members. */
  readonly meanConviction: number;
  /** Mean of each belief axis across members (aligned to BELIEF_AXES). */
  readonly meanMilitance: number;
  readonly meanCommunalism: number;
  readonly meanTradition: number;
  readonly meanAusterity: number;
}

/** The behavior SIGNALS a doctrine emits (bias knobs read by the living world). */
export interface DoctrineSignal {
  /** War-initiation multiplier in ~[0.1, 1.8]: aislacionista/mercantil < 1,
   * expansionista/zelote > 1. Multiplies tension gain + escalation willingness. */
  readonly warInitiationBias: number;
  /** Expansion pressure in [0,1]: how much the realm pushes settlements/territory
   * outward (expansionista high). Scales a home-leash loosening for members. */
  readonly expansionBias: number;
  /** Conversion drive in [0,1]: how hard the realm proselytises across faith
   * distance (zelote high). Scales cross-realm belief-push by members. */
  readonly conversionBias: number;
  /** Which war trigger the doctrine escalates on: 'ideology' (zelote) or
   * 'territory' (expansionista) or '' (none). Presentation + weighting hint. */
  readonly escalateOn: 'ideology' | 'territory' | '';
}

/** The fixed signal table per doctrine (data over types, ADR-0003). */
export const DOCTRINE_SIGNALS: Readonly<Record<Doctrine, DoctrineSignal>> = {
  expansionista: {
    warInitiationBias: 1.5,
    expansionBias: 1,
    conversionBias: 0.3,
    escalateOn: 'territory',
  },
  mercantil: {
    warInitiationBias: 0.4,
    expansionBias: 0.4,
    conversionBias: 0.2,
    escalateOn: '',
  },
  aislacionista: {
    warInitiationBias: 0.2,
    expansionBias: 0.1,
    conversionBias: 0.1,
    escalateOn: '',
  },
  zelote: {
    warInitiationBias: 1.7,
    expansionBias: 0.5,
    conversionBias: 1,
    escalateOn: 'ideology',
  },
};

/** The neutral signal for a realm without a derived doctrine yet. */
export const NEUTRAL_SIGNAL: DoctrineSignal = {
  warInitiationBias: 1,
  expansionBias: 0.5,
  conversionBias: 0.4,
  escalateOn: '',
};

/** Tunables for the doctrine derivation (subset of WorldConfig). */
export interface DoctrineConfig {
  /** Score margin a challenger doctrine must beat the incumbent by to SWITCH
   * (hysteresis → identity continuity, no flicker). */
  readonly doctrineSwitchMargin: number;
}

/** A doctrine change the registry produces for the chronicle (adopt / shift). */
export interface DoctrineEvent {
  readonly kind: 'adopted' | 'shifted';
  readonly polityId: number;
  /** The new doctrine. */
  readonly doctrine: Doctrine;
  /** The previous doctrine ('none' for a first adoption). */
  readonly previous: Doctrine | 'none';
}

/**
 * Score each doctrine for a realm aggregate (pure). The scores are legible
 * weighted blends of the owner-confirmed signals; the highest score is the
 * realm's "natural" doctrine, subject to switch hysteresis in the registry.
 * Returns scores aligned to DOCTRINES order.
 */
export function scoreDoctrines(a: RealmAggregate): number[] {
  // Handy derived leanings in [0,1].
  const militant = a.meanMilitance; // high = militant
  const pacifist = 1 - a.meanMilitance;
  const communal = a.meanCommunalism;
  const traditional = a.meanTradition;
  const indulgent = 1 - a.meanAusterity;
  const zeal = a.meanConviction;

  // expansionista: ambition + indulgence + some militance, NOT pacifist.
  const expansionista =
    0.45 * a.meanAmbition + 0.3 * indulgent + 0.3 * militant + 0.15 * (1 - traditional);
  // mercantil: communal + peaceable + open (change) — cooperation over conquest.
  const mercantil =
    0.4 * communal + 0.4 * pacifist + 0.2 * (1 - traditional) + 0.15 * (1 - a.meanAggression);
  // aislacionista: peaceable + low ambition + traditional — insular + defensive.
  const aislacionista =
    0.4 * pacifist +
    0.35 * (1 - a.meanAmbition) +
    0.3 * traditional +
    0.15 * (1 - a.meanAggression);
  // zelote: militant + pious/convicted + traditional/dogmatic — the crusaders.
  const zelote =
    0.4 * militant + 0.3 * a.meanPiety + 0.25 * zeal + 0.2 * traditional + 0.15 * a.meanAggression;

  const out = new Array(DOCTRINES.length).fill(0) as number[];
  out[doctrineId('expansionista')] = expansionista;
  out[doctrineId('mercantil')] = mercantil;
  out[doctrineId('aislacionista')] = aislacionista;
  out[doctrineId('zelote')] = zelote;
  return out;
}

/**
 * The doctrine registry: owns each realm's current doctrine + the switch
 * hysteresis (identity continuity). Recomputed on the polity cadence from fresh
 * realm aggregates; between recomputations the current doctrine is the cached
 * derived view the living world reads (ADR-0007).
 */
export class DoctrineRegistry {
  /** polityId -> current doctrine. */
  private readonly current = new Map<number, Doctrine>();
  private readonly config: DoctrineConfig;

  constructor(config: DoctrineConfig) {
    this.config = config;
  }

  /** The current doctrine of a realm, or 'none' if undeclared. */
  doctrineOf(polityId: number): Doctrine | 'none' {
    return this.current.get(polityId) ?? 'none';
  }

  /** The behavior signal for a realm's current doctrine (neutral if none). */
  signalOf(polityId: number): DoctrineSignal {
    const d = this.current.get(polityId);
    return d === undefined ? NEUTRAL_SIGNAL : DOCTRINE_SIGNALS[d];
  }

  /**
   * Recompute doctrines from fresh realm aggregates (deterministic). A realm
   * adopts the highest-scoring doctrine, but only SWITCHES away from its current
   * one if the challenger beats it by `doctrineSwitchMargin` (hysteresis → no
   * flicker, identity continuity). Realms whose polity vanished are pruned.
   * Returns the adopt/shift events for the chronicle.
   */
  recompute(
    aggregates: readonly RealmAggregate[],
    livePolities: ReadonlySet<number>,
  ): DoctrineEvent[] {
    const events: DoctrineEvent[] = [];

    // Process realms in ascending id order (determinism).
    const sorted = aggregates.slice().sort((a, b) => a.polityId - b.polityId);
    for (const agg of sorted) {
      if (!livePolities.has(agg.polityId)) continue;
      const scores = scoreDoctrines(agg);
      // Best-scoring doctrine (ascending-id tiebreak for determinism).
      let bestId = 0;
      let bestScore = scores[0] as number;
      for (let i = 1; i < scores.length; i++) {
        const s = scores[i] as number;
        if (s > bestScore) {
          bestScore = s;
          bestId = i;
        }
      }
      const best = doctrineOfId(bestId) as Doctrine;
      const prev = this.current.get(agg.polityId);
      if (prev === undefined) {
        // First adoption.
        this.current.set(agg.polityId, best);
        events.push({ kind: 'adopted', polityId: agg.polityId, doctrine: best, previous: 'none' });
      } else if (prev !== best) {
        // Only switch if the challenger clearly beats the incumbent (hysteresis).
        const prevScore = scores[doctrineId(prev)] as number;
        if (bestScore - prevScore >= this.config.doctrineSwitchMargin) {
          this.current.set(agg.polityId, best);
          events.push({ kind: 'shifted', polityId: agg.polityId, doctrine: best, previous: prev });
        }
      }
    }

    // Prune vanished realms.
    for (const id of [...this.current.keys()]) {
      if (!livePolities.has(id)) this.current.delete(id);
    }

    return events;
  }

  /** Fold the doctrine state into a hasher (deterministic order) for world hash. */
  hashInto(hasher: Hasher): void {
    const ids = [...this.current.keys()].sort((a, b) => a - b);
    hasher.writeUint32(ids.length >>> 0);
    for (const id of ids) {
      hasher.writeUint32(id >>> 0);
      hasher.writeUint32((doctrineId(this.current.get(id) as Doctrine) + 1) >>> 0);
    }
  }

  /** Clear everything (dispose / new world). */
  clear(): void {
    this.current.clear();
  }
}
