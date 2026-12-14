// Arcadia — cosmetic drama-reactive screen effects (vignette + shake) (Wave 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PURELY COSMETIC (ADR-0016). The Director already computes a `drama` score and a
// `featuredArcKey` (ADR-0006); this module ONLY turns them into how the frame
// FEELS: a red edge-vignette + a subtle screen-shake while a war rages, a warm
// golden glow for a coronation / a city rising. It reads projection-only fields on
// the read-model/overlay; it never feeds back into the sim and is not hashed.
//
// Lives in src/world-cosmetic/** (outside the sim/determinism path). It is a pure
// mapping (unit-tested, tests/drama-reaction.test.ts): the TARGET intensity +
// colour are a pure function of (featuredArcKey, drama); the renderer eases toward
// the target and derives the shake offset with its OWN real clock (allowed in
// render/cosmetic), so the sim stays deterministic.

/** The mood a featured arc projects onto the frame. */
export type DramaMood = 'none' | 'war' | 'warm';

/** A drama-reactive frame effect the renderer composites over everything. */
export interface DramaReaction {
  /** What kind of reaction this is (chooses vignette colour + whether to shake). */
  readonly mood: DramaMood;
  /** Edge-vignette RGB (the renderer fades alpha by `amount`). */
  readonly vignette: { r: number; g: number; b: number };
  /** Peak vignette alpha at full intensity (eased by `amount`). */
  readonly peakAlpha: number;
  /** Peak screen-shake amplitude in device-independent px (0 = no shake). */
  readonly shakeAmplitude: number;
}

/** The war reaction: an angry red edge-vignette that also shakes the frame. */
const WAR_VIGNETTE = { r: 150, g: 20, b: 20 };
/** The warm reaction (coronation / city rising): a golden glow, no shake. */
const WARM_VIGNETTE = { r: 230, g: 180, b: 70 };

/** The peak vignette alpha a war reaction reaches at full drama. */
export const WAR_PEAK_ALPHA = 0.42;
/** The peak vignette alpha a warm reaction reaches. */
export const WARM_PEAK_ALPHA = 0.26;
/** The peak screen-shake amplitude (px) a raging war reaches at full drama. */
export const WAR_SHAKE_PX = 3.2;

/** The featured-arc keys that read as a WAR reaction (red vignette + shake). */
const WAR_KEYS = new Set(['warRaging', 'warBrewing']);
/** The featured-arc keys that read as a WARM reaction (golden glow). */
const WARM_KEYS = new Set(['cityRising', 'realmRising']);

/**
 * Map a featured-arc key to the reaction MOOD. Wars read as the red reaction; a
 * city rising / a realm rising / (by convention) a coronation reads warm. Pure.
 */
export function dramaMoodFor(featuredArcKey: string): DramaMood {
  if (WAR_KEYS.has(featuredArcKey)) return 'war';
  if (WARM_KEYS.has(featuredArcKey)) return 'warm';
  return 'none';
}

/**
 * The drama reaction target for a featured-arc key (pure, deterministic). The
 * renderer eases its own `amount` toward 1 while the mood is active and scales the
 * returned alphas/amplitude by (amount × drama) with its own clock.
 */
export function dramaReaction(featuredArcKey: string): DramaReaction {
  const mood = dramaMoodFor(featuredArcKey);
  if (mood === 'war') {
    return {
      mood,
      vignette: WAR_VIGNETTE,
      peakAlpha: WAR_PEAK_ALPHA,
      shakeAmplitude: WAR_SHAKE_PX,
    };
  }
  if (mood === 'warm') {
    return {
      mood,
      vignette: WARM_VIGNETTE,
      peakAlpha: WARM_PEAK_ALPHA,
      shakeAmplitude: 0,
    };
  }
  return { mood, vignette: { r: 0, g: 0, b: 0 }, peakAlpha: 0, shakeAmplitude: 0 };
}

/** The target eased amount [0,1] a drama mood should ease toward (1 active, else 0). */
export function targetDramaAmount(featuredArcKey: string): number {
  return dramaMoodFor(featuredArcKey) === 'none' ? 0 : 1;
}
