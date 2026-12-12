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
  /** The being's clan id, or -1 if unaffiliated (Phase 2). */
  readonly clanId: number;
  /** The being's ideology id, or -1 if unaffiliated (Phase 3). */
  readonly ideologyId: number;
  /** The ideology mark hue in [0,360), or -1 if unaffiliated (Phase 3). */
  readonly ideologyHue: number;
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
  /** Drawable entities, in a stable order matching the previous snapshot. */
  readonly entities: readonly RenderEntity[];
  /** Derived clan territories/labels (Phase 2), ascending by id. */
  readonly clans: readonly RenderClan[];
  /** Derived ideologies/legend (Phase 3), ascending by id. */
  readonly ideologies: readonly RenderIdeology[];
  /** Live being population (for the top bar). */
  readonly population: number;
  /** Number of distinguishable clans (for the top bar, Phase 2). */
  readonly clanCount: number;
  /** Number of distinguishable ideologies (for the top bar, Phase 3). */
  readonly ideologyCount: number;
  /** The dominant ideology's name (for the top bar), or '' if none. */
  readonly dominantIdeologyName: string;
  /** The dominant ideology's hue, or -1. */
  readonly dominantIdeologyHue: number;
  /** The Director's drama score in [0,1] (debug readout, ADR-0006). */
  readonly drama: number;
  /** The slot the Director is highlighting, or -1. */
  readonly focusSlot: number;
}
