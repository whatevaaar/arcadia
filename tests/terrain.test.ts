// Arcadia — Slice 2a: terrain is a deterministic, sim-readable source of truth.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// ADR-0017: terrain is now a pure function of the seed producing biome +
// PASSABILITY (land/water) + a reachable-landmass mask. These unit tests pin the
// pure-generation guarantees the behaviour layer relies on:
//   - same seed → identical map; different seeds → different maps,
//   - land dominates (water is capped) so there is a broad walkable interior,
//   - the habitable mask is a SINGLE connected component (no being can be trapped),
//   - TerrainField queries agree with the grid (water/land/habitable, nearest).

import { describe, it, expect } from 'vitest';
import { buildTerrain, TerrainField, Biome } from '../src/sim/terrain.js';
import { DEFAULT_WORLD_CONFIG as C } from '../src/sim/config.js';

const W = C.worldWidth;
const H = C.worldHeight;
const CELL = C.terrainCellSize;

/** Count the cells in the habitable mask (should equal the largest land blob). */
function habitableCount(mask: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] === 1) n++;
  return n;
}

/** Independent 4-connected flood fill to verify the habitable mask is connected. */
function connectedComponentSize(mask: Uint8Array, cols: number, rows: number): number {
  const n = cols * rows;
  let start = -1;
  for (let i = 0; i < n; i++) {
    if (mask[i] === 1) {
      start = i;
      break;
    }
  }
  if (start < 0) return 0;
  const seen = new Uint8Array(n);
  const stack = [start];
  seen[start] = 1;
  let size = 0;
  while (stack.length > 0) {
    const idx = stack.pop() as number;
    size++;
    const c = idx % cols;
    const r = (idx - c) / cols;
    const push = (j: number): void => {
      if (mask[j] === 1 && seen[j] === 0) {
        seen[j] = 1;
        stack.push(j);
      }
    };
    if (c > 0) push(idx - 1);
    if (c < cols - 1) push(idx + 1);
    if (r > 0) push(idx - cols);
    if (r < rows - 1) push(idx + cols);
  }
  return size;
}

describe('terrain generation (ADR-0017): deterministic + reachable', () => {
  it('is a pure function of the seed (same seed → identical grids)', () => {
    const a = buildTerrain('terra-det', W, H, CELL);
    const b = buildTerrain('terra-det', W, H, CELL);
    expect(a.biomes).toEqual(b.biomes);
    expect(a.passable).toEqual(b.passable);
    expect(a.habitable).toEqual(b.habitable);
  });

  it('different seeds produce different maps', () => {
    const a = buildTerrain('terra-a', W, H, CELL);
    const b = buildTerrain('terra-b', W, H, CELL);
    // At least the passability grids should differ somewhere.
    let differs = false;
    for (let i = 0; i < a.passable.length; i++) {
      if (a.passable[i] !== b.passable[i]) {
        differs = true;
        break;
      }
    }
    expect(differs).toBe(true);
  });

  it('land dominates (water is capped) and a broad interior is walkable', () => {
    for (const seed of ['terra-1', 'terra-2', 'terra-3', 'terra-4', 'terra-5']) {
      const tf = new TerrainField(buildTerrain(seed, W, H, CELL));
      const water = tf.waterFraction();
      const habitable = tf.habitableFraction();
      // Water is a minority; the reachable landmass is the majority of the map.
      expect(water).toBeLessThan(0.45);
      expect(habitable).toBeGreaterThan(0.45);
    }
  });

  it('the habitable mask is a SINGLE connected component (no trapped land)', () => {
    for (const seed of ['terra-1', 'terra-2', 'terra-3', 'terra-4']) {
      const map = buildTerrain(seed, W, H, CELL);
      const total = habitableCount(map.habitable);
      const connected = connectedComponentSize(map.habitable, map.cols, map.rows);
      // Every habitable cell is reachable from any other (one landmass).
      expect(connected).toBe(total);
      expect(total).toBeGreaterThan(0);
    }
  });

  it('TerrainField water/land queries agree with the passability grid', () => {
    const map = buildTerrain('terra-field', W, H, CELL);
    const tf = new TerrainField(map);
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        const x = (c + 0.5) * CELL;
        const y = (r + 0.5) * CELL;
        if (x >= W || y >= H) continue;
        const isWater = map.passable[r * map.cols + c] === 0;
        expect(tf.isWater(x, y)).toBe(isWater);
        expect(tf.isLand(x, y)).toBe(!isWater);
      }
    }
  });

  it('nearestHabitable always returns a habitable point', () => {
    const tf = new TerrainField(buildTerrain('terra-near', W, H, CELL));
    // Sample a grid of query points; the snapped result must be habitable.
    for (let gx = 0; gx <= 10; gx++) {
      for (let gy = 0; gy <= 10; gy++) {
        const x = (gx / 10) * (W - 1);
        const y = (gy / 10) * (H - 1);
        const spot = tf.nearestHabitable(x, y);
        expect(tf.isHabitable(spot.x, spot.y)).toBe(true);
      }
    }
  });

  it('out-of-bounds points read as water (steer inward)', () => {
    const tf = new TerrainField(buildTerrain('terra-oob', W, H, CELL));
    expect(tf.isWater(-10, 10)).toBe(true);
    expect(tf.isWater(10, -10)).toBe(true);
    expect(tf.isWater(W + 10, 10)).toBe(true);
    expect(tf.isWater(10, H + 10)).toBe(true);
  });

  it('biomes include both water and land (a real coastline)', () => {
    const map = buildTerrain('terra-coast', W, H, CELL);
    let water = 0;
    let land = 0;
    for (let i = 0; i < map.biomes.length; i++) {
      if (map.biomes[i] === Biome.Water) water++;
      else land++;
    }
    expect(water).toBeGreaterThan(0);
    expect(land).toBeGreaterThan(0);
  });
});
