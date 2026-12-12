// Arcadia — archetype/belief CLASH derivation (incompatibility) (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PURE, RENDER-TIME presentation logic (ADR-0016). When two beings interacting at
// close range have INCOMPATIBLE personalities/beliefs, the renderer floats a
// CLASH glyph between them (presentation only — this is NOT a new mechanic; the
// friction is derived from gene/belief distance already in the projections).
//
// Lives in src/render/** (presentation only): it reads projected gene/belief
// vectors and returns a scalar incompatibility; it never mutates sim state. Pure
// arithmetic; unit-tested (tests/clash.test.ts).

/** The distance above which two beings read as incompatible (a clash fires). */
export const CLASH_THRESHOLD = 0.55;

/**
 * Mean absolute distance between two aligned vectors in [0,1] (so the result is
 * also in [0,1]). Pure. Shared by gene- and belief-distance.
 */
export function meanAbsDistance(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const d = (a[i] as number) - (b[i] as number);
    sum += d < 0 ? -d : d;
  }
  return sum / n;
}

/** Inputs to {@link incompatibility}: two beings' gene + belief vectors. */
export interface ClashInput {
  readonly genesA: readonly number[];
  readonly genesB: readonly number[];
  readonly beliefsA: readonly number[];
  readonly beliefsB: readonly number[];
  /** Each being's aggression gene [0,1] (amplifies friction into open clash). */
  readonly aggressionA: number;
  readonly aggressionB: number;
}

/**
 * Compute a [0,1] incompatibility score from gene + belief distance, amplified by
 * the pair's aggression (a fierce pair clashes harder over the same gap). Pure +
 * deterministic — a presentation reading of existing projected distances, not a
 * new sim signal.
 */
export function incompatibility(input: ClashInput): number {
  const geneDist = meanAbsDistance(input.genesA, input.genesB);
  const beliefDist = meanAbsDistance(input.beliefsA, input.beliefsB);
  // Belief distance weighs a little more (ideological friction is the sharpest).
  const base = 0.45 * geneDist + 0.55 * beliefDist;
  const heat = 0.5 * (input.aggressionA + input.aggressionB); // [0,1]
  const amplified = base * (0.7 + 0.6 * heat);
  return amplified < 0 ? 0 : amplified > 1 ? 1 : amplified;
}

/** Whether two beings clash (their incompatibility crosses the threshold). */
export function doesClash(input: ClashInput): boolean {
  return incompatibility(input) >= CLASH_THRESHOLD;
}
