// Arcadia — terrain re-export shim (ADR-0017).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Terrain is now MEANINGFUL and lives in the sim as the single source of truth
// (src/sim/terrain.ts, ADR-0017 — superseding ADR-0015's "terrain is cosmetic").
// This shim re-exports it so the renderer (which reads the SAME map the sim reads)
// and the cozy palette keep importing from `world-cosmetic/` unchanged. There is
// exactly one terrain generator; the renderer and the simulation never diverge.

export { Biome, buildTerrain, TerrainField } from '../sim/terrain.js';
export type { TerrainMap, TerrainProp } from '../sim/terrain.js';
