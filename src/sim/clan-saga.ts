// Arcadia — the clan saga view model: a read-only projection of one clan's life.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The UI's clan-saga drawer (click a clan label or a being's clan) reads this
// structured projection; the narrative module renders its events to Spanish.
// Like the biography and render read-models, it is a pure projection of derived
// clan state — no DOM, no Spanish literals (ADR-0004/0006/0007). Clans are
// derived views; this is a snapshot of that view, not an agent.

import type { GeneKey } from './genes.js';
import type { SimEvent } from './events.js';

/** A notable member of a clan, for the saga. */
export interface ClanNotable {
  readonly slot: number;
  readonly name: string;
  /** Director salience (narrative prominence). */
  readonly salience: number;
}

/** A rivalry entry for the saga. */
export interface ClanRivalry {
  readonly otherClanId: number;
  readonly otherClanName: string;
  readonly rivalry: number;
  readonly ignited: boolean;
}

/** A read-only snapshot of a single clan for the saga drawer. */
export interface ClanSaga {
  readonly id: number;
  readonly name: string;
  readonly hue: number;
  /** Founding tick. */
  readonly foundedTick: number;
  /** Current member count. */
  readonly size: number;
  /** Territory centroid + radius (world units). */
  readonly centroidX: number;
  readonly centroidY: number;
  readonly radius: number;
  /** Mean gene vector (nascent culture signature), aligned to GENE_KEYS. */
  readonly meanGenes: Readonly<Record<GeneKey, number>>;
  /** Size over time (for the growth curve). */
  readonly sizeHistory: readonly { readonly tick: number; readonly size: number }[];
  /** The most salient members (newest Director pass), highest-first. */
  readonly notables: readonly ClanNotable[];
  /** Active rivalries (feuds), strongest-first. */
  readonly rivalries: readonly ClanRivalry[];
  /** Key chronicle events touching this clan, newest-first. */
  readonly events: readonly SimEvent[];
  /** The dominant culture id among members. */
  readonly dominantCulture: number;
  // --- Phase 4: civilization ------------------------------------------------
  /** The realm (polity) this clan is federated into, or -1. */
  readonly polityId: number;
  /** The realm's display name, or '' if unaffiliated. */
  readonly polityName: string;
}
