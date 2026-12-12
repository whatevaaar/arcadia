// Arcadia — Phase-0 smoke-world component schemas (data-oriented, ADR-0003).
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// These are placeholder components just large enough to prove the loop + ECS +
// renderer + determinism pipeline end-to-end. Real "being" components arrive in
// Phase 1.

import type { ComponentSchema } from '../engine/ecs.js';

/** World-space position (hot numeric data -> Float64Array columns). */
export const POSITION: ComponentSchema = {
  name: 'position',
  fields: [
    { name: 'x', type: 'f64' },
    { name: 'y', type: 'f64' },
  ],
};

/** World-space velocity (world units per second). */
export const VELOCITY: ComponentSchema = {
  name: 'velocity',
  fields: [
    { name: 'vx', type: 'f64' },
    { name: 'vy', type: 'f64' },
  ],
};

/** Minimal visual attributes for the renderer projection. */
export const VISUAL: ComponentSchema = {
  name: 'visual',
  fields: [
    { name: 'radius', type: 'f64' },
    { name: 'hue', type: 'f64' },
  ],
};
