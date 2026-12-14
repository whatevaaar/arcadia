// Arcadia — the backend-agnostic Renderer interface (seam over Canvas 2D / WebGL).
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// ADR-0004: the app depends on this narrow interface, not on a concrete backend.
// v1 ships a Canvas2DRenderer; a future WebGL/PixiJS backend is a drop-in.

import type { Disposable } from '../engine/lifecycle.js';
import type { WorldReadModel } from './read-model.js';
import type { GlyphLayer } from './glyph-layer.js';
import type { RelationLine } from '../sim/relation-lines.js';

/**
 * Per-frame presentation overlays the app feeds the active renderer (Tanda 1).
 * All are RENDER-TIME ONLY (ADR-0016): the app assembles them from projections +
 * the real clock; the renderer draws them. None affect sim state or the hash.
 */
export interface RenderOverlay {
  /** The pooled, animated event/affect/clash glyphs (drawn over beings). */
  readonly glyphs: GlyphLayer;
  /** Relationship lines to draw over the map (empty when not following a being). */
  readonly relationLines: readonly RelationLine[];
  /** The active seeded environmental pressure ('none'/'drought'/'abundance'). */
  readonly pressure: string;
  /** The eased pressure-tint amount in [0,1] (render clock), for a gradual shift. */
  readonly pressureAmount: number;
  // --- Wave 1: drama-reactive render (ADR-0016, projection-only) -------------
  /** The Director's drama score in [0,1]: scales the edge-vignette intensity. */
  readonly drama: number;
  /** The Director's featured-arc key (e.g. 'warRaging', 'cityRising'): chooses the
   * reaction mood — a red war vignette + shake vs a warm coronation/city glow. */
  readonly featuredArcKey: string;
  /** The eased drama-reaction amount in [0,1] (render clock), for a gradual shift.
   * Like pressureAmount, the renderer eases toward this on its own clock. */
  readonly dramaAmount: number;
}

/** The pixel size of the drawing surface. */
export interface Viewport {
  readonly width: number;
  readonly height: number;
  /** Device pixel ratio, for crisp rendering on HiDPI displays. */
  readonly dpr: number;
}

/** A simple top-down camera: world-space center + zoom (pixels per world unit). */
export interface Camera {
  readonly centerX: number;
  readonly centerY: number;
  readonly zoom: number;
}

/** The result of a pick (hit-test): which entity is under the cursor. */
export interface PickResult {
  readonly entityId: number;
}

/**
 * How beings are tinted (observer toggle; cycles clan → ideology → nation):
 *   - 'clan': fill = clan hue, a secondary ring marks ideology (default).
 *   - 'ideology': fill = ideology hue (faith made the primary reading).
 *   - 'nation': fill = realm banner hue (allegiance made the primary reading).
 */
export type ColorMode = 'clan' | 'ideology' | 'nation';

/**
 * A rendering backend. The sim state is pure data; the renderer only reads the
 * projected {@link WorldReadModel} and interpolates between the previous and
 * current snapshots using `alpha` (ADR-0004/0005).
 */
export interface Renderer extends Disposable {
  /** Attach to a container and size the surface. */
  init(container: HTMLElement, viewport: Viewport): void;

  /**
   * Draw one frame: interpolate between `prev` and `current` by `alpha` in
   * [0, 1], under the given camera. The optional `overlay` carries render-time
   * presentation extras (glyphs, relationship lines, pressure tint) — all
   * projection/clock-derived, never sim state. Never mutates sim state.
   */
  drawWorld(
    prev: WorldReadModel,
    current: WorldReadModel,
    camera: Camera,
    alpha: number,
    overlay?: RenderOverlay,
  ): void;

  /** Handle a resize of the drawing surface. */
  resize(viewport: Viewport): void;

  /** Switch how beings are tinted (clan hue vs ideology hue), Phase 3. */
  setColorMode(mode: ColorMode): void;

  /** Map screen coordinates to an entity id, for click-to-inspect. */
  pick(
    screenX: number,
    screenY: number,
    current: WorldReadModel,
    camera: Camera,
  ): PickResult | null;
}
