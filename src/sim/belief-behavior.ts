// Arcadia — belief → behavior coupling (Slice 2b, ADR-0018). Phase "Creencias con
// dientes". Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The four belief axes (BELIEF_AXES) + the per-being conviction/zeal scalar must
// MODULATE EXISTING systems — never spawn a parallel one (ADR-0007: the individual
// is the only agent; this is just how its utility-AI / rates read its own beliefs).
// This module is the single, legible, PURE home of that coupling: it turns a
// being's belief vector + conviction into a small set of behavior modulators the
// living world folds into the systems it already runs:
//
//   - militance ↔ pacifism  → appetite for aggression/raiding + willingness to
//     fight; pacifists refuse to INITIATE violence (still defend), militants seek
//     it. Feeds the war/hostility + threat path.
//   - communalism ↔ individualism → sharing vs hoarding: communal beings cede
//     food/tolerance to needy clanmates; individualists hoard. Feeds crowding /
//     clan cohesion.
//   - tradition ↔ change → receptivity to belief change: traditionalists resist
//     conversion (lower effective Deffuant openness, cling to inherited faith);
//     change-oriented adopt readily and occasionally INNOVATE (seed new drift).
//   - austerity ↔ indulgence → resource consumption + reproduction propensity:
//     indulgent consume/reproduce more, austere less.
//
// CONVICTION scales how hard the dominant axis pushes: a zealot acts decisively on
// its strongest conviction; a doubter barely bends its conduct.
//
// Everything here is a pure function of (belief, conviction, config): only +,-,*,/
// and clamps, no RNG, no clock — so it is bit-exact across engines (ADR-0002). The
// axis values are read by index via BELIEF_INDEX to stay aligned with the ECS
// column layout (BELIEF_AXES order) without string lookups in the hot path.

import { BELIEF_AXES } from './beliefs-axes.js';

/** The fixed column index of each named axis (hash-stable, matches BELIEF_AXES). */
export const BELIEF_INDEX = {
  communalism: BELIEF_AXES.indexOf('communalism'),
  tradition: BELIEF_AXES.indexOf('tradition'),
  austerity: BELIEF_AXES.indexOf('austerity'),
  militance: BELIEF_AXES.indexOf('militance'),
} as const;

/** The subset of WorldConfig this coupling reads (all tunable data, ADR-0003). */
export interface BeliefBehaviorConfig {
  /** How far militance (vs 0.5) swings aggression appetite, scaled by conviction. */
  readonly militanceAggressionSpread: number;
  /** Militance (effective, conviction-scaled) BELOW which a being refuses to
   * INITIATE violence (a pacifist still defends). In [0,1]. */
  readonly pacifistInitiateFloor: number;
  /** How far communalism (vs 0.5) swings the share propensity, by conviction. */
  readonly communalismShareSpread: number;
  /** How far tradition (vs 0.5) swings Deffuant openness, by conviction. A high
   * value makes a zealous traditionalist nearly unconvertible. */
  readonly traditionOpennessSpread: number;
  /** Base per-belief-cadence chance a strongly change-oriented being innovates. */
  readonly innovationBaseChance: number;
  /** How far austerity (vs 0.5) swings consumption + reproduction, by conviction. */
  readonly austerityConsumeSpread: number;
}

/**
 * A being's derived behavior modulators — the coupling output. Each is a bounded
 * multiplier/propensity the living world applies to an EXISTING rate or score.
 */
export interface BehaviorProfile {
  /** Aggression-appetite multiplier in ~[0.2, 1.8]: militants > 1, pacifists < 1.
   * Scales strike chance + how threatening a being finds (and is found by) others. */
  readonly aggressionAppetite: number;
  /** Willingness to INITIATE violence in [0,1]: a pacifist's is ~0 (it only
   * defends); a militant's is ~1. Gates offensive strikes, not defensive ones. */
  readonly initiateWillingness: number;
  /** Share propensity in [0,1]: a communal being sheds surplus food to needy
   * clanmates (>0.5); an individualist hoards (~0). */
  readonly sharePropensity: number;
  /** Deffuant openness multiplier in ~[0.15, 1.85]: traditionalists < 1 (resist
   * conversion), change-oriented > 1 (adopt readily). Scales the DW step. */
  readonly openness: number;
  /** Innovation drive in [0,1]: a strongly change-oriented, convicted being
   * occasionally seeds NEW belief drift (an innovation event). */
  readonly innovationDrive: number;
  /** Consumption + reproduction multiplier in ~[0.6, 1.4]: indulgent > 1 (eat +
   * breed more), austere < 1. Scales metabolism/satiety + reproduction success. */
  readonly consumption: number;
}

/** Clamp to [0,1]. */
function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/**
 * Derive a being's behavior profile from its belief vector + conviction (pure).
 * The pattern per axis is identical and legible: take the axis's deviation from
 * the neutral 0.5, scale it by `(0.4 + 0.6·conviction)` so zealots act decisively
 * and doubters barely bend, then map it to a bounded modulator. `belief` is the
 * raw ECS belief array (aligned to BELIEF_AXES); `conviction` is the zeal scalar.
 */
export function deriveBehavior(
  belief: readonly number[],
  conviction: number,
  cfg: BeliefBehaviorConfig,
): BehaviorProfile {
  const conv = clamp01(conviction);
  // Conviction gain: a zealot (conv→1) pushes its dominant axis hard; a doubter
  // (conv→0) still leans, but weakly. Kept >0 so belief always has *some* teeth.
  const zeal = 0.4 + 0.6 * conv;

  const militance = belief[BELIEF_INDEX.militance] ?? 0.5;
  const communalism = belief[BELIEF_INDEX.communalism] ?? 0.5;
  const tradition = belief[BELIEF_INDEX.tradition] ?? 0.5;
  const austerity = belief[BELIEF_INDEX.austerity] ?? 0.5;

  // --- militance ↔ pacifism ---------------------------------------------------
  // Appetite swings around 1 by the conviction-scaled deviation. A convicted
  // militant seeks conflict (>1); a convicted pacifist shrinks from it (<1).
  const mDev = (militance - 0.5) * 2 * zeal; // ~[-1,1]
  const aggressionAppetite = clamp(1 + mDev * cfg.militanceAggressionSpread, 0.2, 1.8);
  // Willingness to INITIATE: an effective militance (conviction-weighted toward
  // its pole) below the floor means "I will not strike first" (pacifist creed).
  const effectiveMilitance = clamp01(0.5 + (militance - 0.5) * zeal);
  const initiateWillingness =
    effectiveMilitance <= cfg.pacifistInitiateFloor
      ? clamp01(effectiveMilitance / Math.max(1e-6, cfg.pacifistInitiateFloor)) * 0.25
      : clamp01((effectiveMilitance - cfg.pacifistInitiateFloor) / (1 - cfg.pacifistInitiateFloor));

  // --- communalism ↔ individualism -------------------------------------------
  // Share propensity rises with communalism (scaled by conviction); an
  // individualist hoards (→0). Only the high (communal) pole shares.
  const cDev = (communalism - 0.5) * 2 * zeal; // ~[-1,1]
  const sharePropensity =
    clamp01(0.5 + cDev * cfg.communalismShareSpread) * (communalism >= 0.5 ? 1 : 0.4);

  // --- tradition ↔ change -----------------------------------------------------
  // Openness multiplies the Deffuant step: a traditionalist (>0.5) resists
  // conversion (<1); a change-oriented being (<0.5 tradition) adopts readily (>1).
  const tDev = (0.5 - tradition) * 2 * zeal; // change-positive: ~[-1,1]
  const openness = clamp(1 + tDev * cfg.traditionOpennessSpread, 0.15, 1.85);
  // Innovation: only a genuinely change-oriented, convicted being innovates.
  const changeStrength = clamp01((0.5 - tradition) * 2) * conv; // [0,1]
  const innovationDrive = changeStrength;

  // --- austerity ↔ indulgence -------------------------------------------------
  // Consumption/reproduction: indulgent (<0.5 austerity) consume + breed more
  // (>1); austere (>0.5) less (<1).
  const aDev = (0.5 - austerity) * 2 * zeal; // indulgence-positive: ~[-1,1]
  const consumption = clamp(1 + aDev * cfg.austerityConsumeSpread, 0.6, 1.4);

  return {
    aggressionAppetite,
    initiateWillingness,
    sharePropensity,
    openness,
    innovationDrive,
    consumption,
  };
}

/** Clamp a value to [lo,hi]. */
function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** The base innovation chance scaled by a being's innovation drive (pure). */
export function innovationChance(drive: number, baseChance: number): number {
  return clamp01(drive) * baseChance;
}
