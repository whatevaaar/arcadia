// Arcadia — the settlement page view model: a read-only projection of one
// settlement's life (Phase 4). Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later.
//
// The UI's settlement drawer (click a city/settlement marker) reads this
// structured projection; the narrative module renders its events to Spanish. A
// pure projection of derived settlement state — no DOM, no Spanish literals
// (ADR-0004/0006/0007). Settlements are derived views; this is a snapshot.

import type { SimEvent } from './events.js';
import type { SettlementTier } from './settlement.js';

/** A read-only snapshot of a single settlement for the settlement drawer. */
export interface SettlementPage {
  readonly id: number;
  readonly name: string;
  /** Current tier (camp/aldea/ciudad). */
  readonly tier: SettlementTier;
  /** Founding tick. */
  readonly foundedTick: number;
  /** Current population. */
  readonly population: number;
  /** Peak population ever reached. */
  readonly peakPopulation: number;
  /** Location (world units). */
  readonly x: number;
  readonly y: number;
  /** Whether the settlement is currently sacked (razed in war). */
  readonly sacked: boolean;
  /** The realm (polity) this settlement sits in, name + id, or ('' / -1). */
  readonly realmName: string;
  readonly realmId: number;
  /** Whether this settlement is its realm's capital. */
  readonly isCapital: boolean;
  /** Population over time (growth curve). */
  readonly populationHistory: readonly { readonly tick: number; readonly population: number }[];
  /** Key chronicle events touching this settlement, newest-first. */
  readonly events: readonly SimEvent[];
}
