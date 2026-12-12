// Arcadia — the belief-axis vocabulary (data over types, ADR-0003/0013). Phase 3.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// A being's belief is a vector over a small, FIXED set of named value axes, each
// in [0,1] where the NAMED pole is high (1) and its opposite pole is low (0).
// The axes are an ordered tuple so the ECS belief column and the world hash keep
// a fixed, deterministic layout (like GENE_KEYS / NEED_KEYS). These are English
// identifiers only; the Spanish pole labels + dogma phrasing live in the strings
// / narrative modules (the i18n boundary, ADR-0001/0006).

/** The four belief axes, in canonical (hash-stable) order (ADR-0013). */
export const BELIEF_AXES = ['communalism', 'tradition', 'austerity', 'militance'] as const;

export type BeliefAxis = (typeof BELIEF_AXES)[number];

/** A fixed-length belief vector (one value per BELIEF_AXES entry, [0,1]). */
export type BeliefVector = Readonly<Record<BeliefAxis, number>>;

/**
 * Each axis is a spectrum between two named poles. The HIGH pole corresponds to
 * value 1 (and matches the axis name); the LOW pole corresponds to value 0. The
 * tenet keys are stable English keys the strings/narrative modules map to Spanish
 * dogma lines (ADR-0006), so the sim never holds Spanish literals.
 */
export interface AxisPoles {
  readonly axis: BeliefAxis;
  /** Tenet key for the value-near-1 (high) pole. */
  readonly highTenetKey: string;
  /** Tenet key for the value-near-0 (low) pole. */
  readonly lowTenetKey: string;
}

/** The pole/tenet metadata per axis, aligned to BELIEF_AXES order. */
export const AXIS_POLES: readonly AxisPoles[] = [
  { axis: 'communalism', highTenetKey: 'communalism_high', lowTenetKey: 'communalism_low' },
  { axis: 'tradition', highTenetKey: 'tradition_high', lowTenetKey: 'tradition_low' },
  { axis: 'austerity', highTenetKey: 'austerity_high', lowTenetKey: 'austerity_low' },
  { axis: 'militance', highTenetKey: 'militance_high', lowTenetKey: 'militance_low' },
];
