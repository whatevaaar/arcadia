// Arcadia — the ideology page view model: a read-only projection of one faith.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The UI's ideology drawer (click an ideology mark/label/legend entry) reads this
// structured projection; the narrative module renders its dogma + events to
// Spanish. Like the biography and clan-saga read-models, it is a pure projection
// of derived faith state — no DOM, no Spanish literals (ADR-0004/0006/0007).
// Ideologies are derived views (ADR-0007); this is a snapshot of that view.

import type { BeliefAxis } from './beliefs-axes.js';
import type { SimEvent } from './events.js';

/** A notable adherent of an ideology, for the page. */
export interface IdeologyNotable {
  readonly slot: number;
  readonly name: string;
  /** Director salience (narrative prominence). */
  readonly salience: number;
  /** Whether this adherent is the prophet/founder. */
  readonly isProphet: boolean;
}

/** A child sect born of this ideology (schism tree). */
export interface IdeologyChild {
  readonly id: number;
  readonly name: string;
}

/** A read-only snapshot of a single ideology for the ideology drawer. */
export interface IdeologyPage {
  readonly id: number;
  readonly name: string;
  readonly hue: number;
  /** Founding tick. */
  readonly foundedTick: number;
  /** Current adherent count. */
  readonly size: number;
  /** Mean belief vector (the dogma signature), aligned to BELIEF_AXES. */
  readonly meanBelief: Readonly<Record<BeliefAxis, number>>;
  /** Mean conviction (fervour) of adherents (0..1). */
  readonly meanConviction: number;
  /** Stable tenet keys (strongest-first) the narrative maps to Spanish creeds. */
  readonly tenetKeys: readonly string[];
  /** Adherent count over time (for the growth curve). */
  readonly sizeHistory: readonly { readonly tick: number; readonly size: number }[];
  /** The prophet/founder's name (kept even after death), or ''. */
  readonly prophetName: string;
  /** The prophet's slot (for focusing), or -1. */
  readonly prophetSlot: number;
  /** Parent ideology (if this is a sect born of a schism), or null. */
  readonly parent: { readonly id: number; readonly name: string } | null;
  /** Child sects that schismed from this faith (schism tree). */
  readonly children: readonly IdeologyChild[];
  /** The most salient adherents (newest Director pass), highest-first. */
  readonly notables: readonly IdeologyNotable[];
  /** Venerated martyr names (crystallised memory). */
  readonly martyrs: readonly string[];
  /** Realms (polities) whose dominant faith this is (Phase 4), by name. */
  readonly carriedByRealms: readonly { readonly id: number; readonly name: string }[];
  /** Key chronicle events touching this ideology, newest-first. */
  readonly events: readonly SimEvent[];
}
