// Arcadia — the read-only projection of sim state that the renderer consumes.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// ADR-0004: the renderer never reaches into ECS component columns directly; it
// reads this projection. This keeps coupling one-directional (sim -> render)
// and the contract explicit, enabling a future Web Worker boundary.

/** What a drawable represents, so the renderer can style it. */
export const enum DrawKind {
  Being = 0,
  Resource = 1,
}

/**
 * Cosmetic resource varieties (ADR-0015). The sim has a single food-node
 * mechanic; the renderer reads a PROJECTED, deterministic variety so a node can
 * look like a berry bush, a grain patch, or a watering hole. This is a visual
 * tag only — it never feeds the sim or the hashed state.
 */
export const enum ResourceLook {
  Berries = 0,
  Grain = 1,
  Water = 2,
}

/** A single drawable entity, projected to just its visual fields. */
export interface RenderEntity {
  /** The stable entity slot index (used as the pick id). */
  readonly id: number;
  /** World-space position. */
  readonly x: number;
  readonly y: number;
  /** Visual radius in world units. */
  readonly radius: number;
  /** Hue in [0, 360) — clan hue when affiliated (Phase 2), else culture hue. */
  readonly hue: number;
  /** Being or resource node. */
  readonly kind: DrawKind;
  /** For beings: health in [0,1] drives brightness. For resources: fill level. */
  readonly vitality: number;
  /** Whether the Director is currently highlighting this entity. */
  readonly highlighted: boolean;
  /** Whether this being is the sticky PROTAGONIST — the one life the camera
   * follows across cadences (Wave 4 Tier 0). Drives a persistent ring + nameplate.
   * Presentation-only projection of UNHASHED director state (never sim state). */
  readonly isProtagonist: boolean;
  /** The being's clan id, or -1 if unaffiliated (Phase 2). */
  readonly clanId: number;
  /** The being's ideology id, or -1 if unaffiliated (Phase 3). */
  readonly ideologyId: number;
  /** The ideology mark hue in [0,360), or -1 if unaffiliated (Phase 3). */
  readonly ideologyHue: number;
  /** The being's polity/realm id, or -1 if unaffiliated (Phase 4). */
  readonly polityId: number;
  /** The realm banner hue in [0,360), or -1 (Phase 4, for the nation color mode). */
  readonly polityHue: number;
  // --- Cozy-pixel legibility fields (ADR-0015, projection-only) --------------
  /** Age as a fraction of lifespan in [0,1] — drives sprite size (size = age). */
  readonly ageFrac: number;
  /** True while the being is still a juvenile (smaller sprite). */
  readonly juvenile: boolean;
  /** True if this being rules its realm (crown) — presentation only (Phase 4). */
  readonly isRuler: boolean;
  /** True if this being is a prophet/founder of its faith (halo) — Phase 3. */
  readonly isProphet: boolean;
  /** Facing sign from velocity x: -1 faces left, +1 faces right (sprite flip). */
  readonly facing: number;
  /** For resources: the cosmetic variety look. Ignored for beings. */
  readonly resourceLook: ResourceLook;
  // --- Tanda 1 legibility fields (ADR-0016, projection-only) -----------------
  /** The being's current action id (utility-AI ACTIONS index) — drives AFFECT
   * micro-animation cues (tremble when fleeing, zzz when resting). -1 for a
   * resource. Render-time only; a read of existing sim state (not hashed). */
  readonly actionId: number;
  /** The being's derived personality archetype id (ARCHETYPE_KEYS index), or -1
   * for a resource — a subtle badge + the ficha. Projection-only. */
  readonly archetype: number;
  /** The being's aggression gene [0,1], for a red flash on conflict/aggression
   * affect cues. 0 for a resource. Projection-only (not hashed). */
  readonly aggression: number;
  /** The being's DOMINANT need index (argmax over the NEED_KEYS vector:
   * hunger/rest/safety/reproduction/belonging/status), or -1 for a resource or
   * when no need presses above a small floor. Drives the persistent need badge
   * in the cozy renderer. Projection-only read of existing need columns (never
   * hashed; ADR-0016). Deterministic lowest-index tie-break. */
  readonly dominantNeed: number;
}

/** A derived ideology's render projection: a legend entry + mark (Phase 3). */
export interface RenderIdeology {
  readonly id: number;
  /** Display name (culturegen), for the legend entry. */
  readonly name: string;
  /** Stable mark hue in [0,360). */
  readonly hue: number;
  /** Adherent count (legend sizing). */
  readonly size: number;
}

/** A derived polity's render projection: a border + banner + capital (Phase 4). */
export interface RenderPolity {
  readonly id: number;
  /** Display name (culturegen), for the territory label. */
  readonly name: string;
  /** Banner field hue in [0,360) (the border/banner color). */
  readonly hue: number;
  /** Banner accent hue in [0,360) (the sigil charge color). */
  readonly accentHue: number;
  /** Sigil shape index + division pattern (the renderer draws the emblem). */
  readonly sigil: number;
  readonly division: number;
  /** Territory centroid (world space). */
  readonly centroidX: number;
  readonly centroidY: number;
  /** Territory radius (world units). */
  readonly radius: number;
  /** Total population. */
  readonly population: number;
  /** Capital location (world units), or (NaN) if none; and its name. */
  readonly capitalX: number;
  readonly capitalY: number;
  /** Whether this realm is currently at war (any active raid/war). */
  readonly atWar: boolean;
  /** The realm's derived doctrine key ('expansionista'/'mercantil'/
   * 'aislacionista'/'zelote'/'none') — a badge the UI maps to Spanish (Slice 2b). */
  readonly doctrine: string;
}

/** A derived settlement's render projection: a tiered marker (Phase 4). */
export interface RenderSettlement {
  readonly id: number;
  readonly name: string;
  /** Tier 0=camp, 1=aldea, 2=ciudad (drives marker size/shape). */
  readonly tier: number;
  readonly x: number;
  readonly y: number;
  readonly population: number;
  /** Whether sacked recently (drives a war indicator). */
  readonly sacked: boolean;
}

/** A contested border / active war, for war indicators (Phase 4). */
export interface RenderWar {
  readonly aX: number;
  readonly aY: number;
  readonly bX: number;
  readonly bY: number;
  /** Phase 1=border 2=raid 3=war (drives indicator intensity). */
  readonly phase: number;
}

/** A derived clan's render projection: a territory blob + label (Phase 2). */
export interface RenderClan {
  readonly id: number;
  /** Display name (culturegen), for the centroid label. */
  readonly name: string;
  /** Stable hue in [0,360). */
  readonly hue: number;
  /** Territory centroid (world space). */
  readonly centroidX: number;
  readonly centroidY: number;
  /** Territory radius (world units). */
  readonly radius: number;
  /** Member count (label + sizing). */
  readonly size: number;
}

/**
 * A read-only snapshot of everything the renderer needs for one frame. The app
 * keeps the previous and current snapshots so the renderer can interpolate
 * between them with an alpha factor (ADR-0004/0005).
 */
export interface WorldReadModel {
  /** The sim tick this snapshot was taken at. */
  readonly tick: number;
  /** World bounds (top-down terrarium). */
  readonly worldWidth: number;
  readonly worldHeight: number;
  /** The world seed string — the cozy renderer derives COSMETIC, deterministic
   * terrain from it (ADR-0015). Metadata only; not part of the hashed state. */
  readonly terrainSeed: string;
  /** Drawable entities, in a stable order matching the previous snapshot. */
  readonly entities: readonly RenderEntity[];
  /** Derived clan territories/labels (Phase 2), ascending by id. */
  readonly clans: readonly RenderClan[];
  /** Derived ideologies/legend (Phase 3), ascending by id. */
  readonly ideologies: readonly RenderIdeology[];
  /** Derived polities/realms (Phase 4), ascending by id. */
  readonly polities: readonly RenderPolity[];
  /** Derived settlements/cities (Phase 4), ascending by id. */
  readonly settlements: readonly RenderSettlement[];
  /** Active wars / contested borders (Phase 4), for war indicators. */
  readonly wars: readonly RenderWar[];
  /** Live being population (for the top bar). */
  readonly population: number;
  /** Number of distinguishable clans (for the top bar, Phase 2). */
  readonly clanCount: number;
  /** Number of distinguishable ideologies (for the top bar, Phase 3). */
  readonly ideologyCount: number;
  /** Number of realms/polities (for the top bar, Phase 4). */
  readonly polityCount: number;
  /** The dominant ideology's name (for the top bar), or '' if none. */
  readonly dominantIdeologyName: string;
  /** The dominant ideology's hue, or -1. */
  readonly dominantIdeologyHue: number;
  /** The Director's drama score in [0,1] (debug readout, ADR-0006). */
  readonly drama: number;
  /** The slot the Director is highlighting, or -1. */
  readonly focusSlot: number;
  /** The sticky PROTAGONIST's slot (the one life the camera follows), or -1
   * (Wave 4 Tier 0). Presentation-only projection of UNHASHED director state. */
  readonly protagonistSlot: number;
  /** The tick the current protagonist was first locked (for "for N ticks"). */
  readonly protagonistSinceTick: number;
  /** The Director's featured-arc headline key (Phase 4, mapped to Spanish). */
  readonly featuredArcKey: string;
  /** The featured arc's primary name (person/realm/faith), or ''. */
  readonly featuredArcSubject: string;
  /** The featured arc's secondary name (rival realm), or ''. */
  readonly featuredArcOther: string;
  /** The featured arc's scale ('individual'/'clan'/'faith'/'nation'/'war') —
   * lets the default chronicle follow mode track the hottest storyline (ADR-0015). */
  readonly featuredArcScale: string;
  /** The featured arc's leading macro-structure id (realm/faith/clan), or -1. */
  readonly featuredArcSubjectId: number;
  /** The Director's pacing suggestion (ticks-per-frame hint, Phase 4). */
  readonly pacing: number;
  /** The active seeded environmental pressure key ('none'/'drought'/'abundance'). */
  readonly pressure: string;
}
