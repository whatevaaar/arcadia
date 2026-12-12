// Arcadia — the nation page view model: a read-only projection of one polity's
// life (Phase 4). Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (ADR-0008).
//
// The UI's nation drawer (click a realm banner/territory, or a being's/clan's
// realm) reads this structured projection; the narrative module renders its
// events to Spanish. Like the clan saga and ideology page, it is a pure
// projection of derived polity state — no DOM, no Spanish literals (ADR-0004/
// 0006/0007). Polities are derived views; this is a snapshot of that view.

import type { SimEvent } from './events.js';
import type { Banner } from './polity.js';

/** A member clan of a realm, for the nation page. */
export interface NationClan {
  readonly id: number;
  readonly name: string;
  readonly hue: number;
  readonly size: number;
}

/** A notable figure of a realm, for the nation page. */
export interface NationNotable {
  readonly slot: number;
  readonly name: string;
  readonly salience: number;
  /** Whether this figure is the realm's ruler. */
  readonly isRuler: boolean;
}

/** A war the realm took part in, for the nation page. */
export interface NationWarEntry {
  readonly relationId: number;
  /** The rival realm's display name (may be '' if it has since vanished). */
  readonly rivalName: string;
  /** English phase/outcome key the UI maps to Spanish. */
  readonly stateKey: string;
  /** Casualties attributed to this war. */
  readonly casualties: number;
  /** Whether the war is still active. */
  readonly active: boolean;
}

/** A read-only snapshot of a single polity for the nation drawer. */
export interface NationPage {
  readonly id: number;
  readonly name: string;
  readonly banner: Banner;
  /** Founding tick. */
  readonly foundedTick: number;
  /** Current total population. */
  readonly population: number;
  /** Territory centroid + radius (world units). */
  readonly centroidX: number;
  readonly centroidY: number;
  readonly radius: number;
  /** The capital settlement's display name, or ''. */
  readonly capitalName: string;
  /** The dominant faith's name, or ''. */
  readonly dominantFaithName: string;
  /** The dominant faith's id, or -1 (so the page can link to the ideology). */
  readonly dominantFaithId: number;
  /** The realm's derived DOCTRINE key ('expansionista'/'mercantil'/
   * 'aislacionista'/'zelote'/'none') — the UI maps it to Spanish (Slice 2b). */
  readonly doctrine: string;
  /** The ruler's name + slot (for a biography link), or ('' / -1). */
  readonly rulerName: string;
  readonly rulerSlot: number;
  /** Member clans (links to clan sagas). */
  readonly memberClans: readonly NationClan[];
  /** Notable figures (highest Director salience). */
  readonly notables: readonly NationNotable[];
  /** Wars with outcomes. */
  readonly wars: readonly NationWarEntry[];
  /** Population over time (growth/decline curve). */
  readonly populationHistory: readonly { readonly tick: number; readonly population: number }[];
  /** Key chronicle events touching this realm, newest-first. */
  readonly events: readonly SimEvent[];
}
