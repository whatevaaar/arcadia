// Arcadia — the biography view model: a read-only projection of one being's life.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The UI's biography drawer (click-to-inspect) reads this structured projection;
// the narrative module renders it to Spanish. Like the render read-model, it is
// a pure projection of sim state — no DOM, no Spanish literals (ADR-0004/0006).

import type { GeneKey, NeedKey } from './genes.js';
import type { BeliefAxis } from './beliefs-axes.js';
import type { SimEvent } from './events.js';

/** A read-only snapshot of a single being for the biography drawer. */
export interface BeingBiography {
  readonly slot: number;
  readonly name: string;
  readonly cultureId: number;
  /** 0 = female, 1 = male (used only for Spanish agreement, not behaviour). */
  readonly sex: number;
  readonly age: number;
  readonly lifespan: number;
  readonly health: number;
  readonly mature: boolean;
  readonly alive: boolean;
  /** The current action kind name (English key; grammar maps to Spanish). */
  readonly action: string;
  readonly genes: Readonly<Record<GeneKey, number>>;
  readonly needs: Readonly<Record<NeedKey, number>>;
  /** Parent names, if known (for lineage). Empty when a founder. */
  readonly parentNames: readonly string[];
  /** Number of living children. */
  readonly offspringCount: number;
  /** The being's notable personal events, newest-first. */
  readonly deeds: readonly SimEvent[];
  /** The being's salience as scored by the Director this cadence. */
  readonly salience: number;
  // --- Phase 2: society -----------------------------------------------------
  /** The being's clan id, or -1 if unaffiliated. */
  readonly clanId: number;
  /** The being's clan name, or '' if unaffiliated. */
  readonly clanName: string;
  /** The being's strongest social ties (names + weights), strongest-first. */
  readonly ties: readonly BiographyTie[];
  // --- Phase 3: beliefs / faith ---------------------------------------------
  /** The being's belief vector (per axis, [0,1]). */
  readonly beliefs: Readonly<Record<BeliefAxis, number>>;
  /** The being's conviction/zeal, [0,1]. */
  readonly conviction: number;
  /** The being's ideology id, or -1 if unaffiliated. */
  readonly ideologyId: number;
  /** The being's ideology name, or '' if unaffiliated. */
  readonly ideologyName: string;
  /** Whether this being is the prophet/founder of its ideology. */
  readonly isProphet: boolean;
  // --- Phase 4: civilization ------------------------------------------------
  /** The realm (polity) the being belongs to via its clan, or -1. */
  readonly polityId: number;
  /** The realm's display name, or '' if unaffiliated. */
  readonly polityName: string;
  /** Whether this being is the ruler of its realm. */
  readonly isRuler: boolean;
}

/** One of a being's strongest affinity ties, for the biography. */
export interface BiographyTie {
  readonly name: string;
  /** Affinity weight in [0,1]. */
  readonly weight: number;
  /** Whether this tie is a clanmate. */
  readonly sameClan: boolean;
}
