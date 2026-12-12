// Arcadia — the common lifecycle contract shared by sim, renderer, UI, and app.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// ADR-0004: every major subsystem implements init/update/render/dispose as
// appropriate. "New world" tears down via dispose() and re-inits from a new
// seed. This file holds pure interface declarations only (no clock, no DOM).

/** A subsystem with an explicit teardown step. */
export interface Disposable {
  dispose(): void;
}

/**
 * The simulation lifecycle. `update` advances exactly one fixed tick and is the
 * only place sim state mutates (ADR-0005). It receives the fixed timestep `dt`.
 */
export interface SimLifecycle extends Disposable {
  /** Advance exactly one fixed tick. */
  update(dt: number): void;
}

/**
 * The render lifecycle. `render` is called once per animation frame with an
 * interpolation factor `alpha` in [0, 1] (ADR-0004/0005). Rendering never
 * mutates sim state.
 */
export interface RenderLifecycle extends Disposable {
  render(alpha: number): void;
}
