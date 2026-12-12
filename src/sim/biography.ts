// Arcadia — the biography view model: a read-only projection of one being's life.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The UI's biography drawer (click-to-inspect) reads this structured projection;
// the narrative module renders it to Spanish. Like the render read-model, it is
// a pure projection of sim state — no DOM, no Spanish literals (ADR-0004/0006).

import type { GeneKey, NeedKey } from './genes.js';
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
}
