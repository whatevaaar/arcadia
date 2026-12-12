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
   * [0, 1], under the given camera. Never mutates sim state.
   */
  drawWorld(prev: WorldReadModel, current: WorldReadModel, camera: Camera, alpha: number): void;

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
