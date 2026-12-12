// Arcadia — cosmetic, deterministic terrain painter (ADR-0015).
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// This module lives OUTSIDE src/sim/** and src/engine/**: it is PURELY COSMETIC.
// It paints biomes (water / coast / meadow / forest / rock) so the Mundo view
// reads as a place, not a grid. It is a deterministic function of the world seed
// (via a forked PRNG) so the same seed always paints the same map — but it NEVER
// feeds back into the simulation or the hashed world state. Making terrain
// gameplay-meaningful (movement cost, resource placement) is deferred to v2.
//
// Because this is render-only, it may use ordinary Math.* (it is not under the
// determinism lint path). Even so, it is seeded and reproducible by construction.

import { Rng } from '../engine/prng.js';

/** The painted biome of a terrain cell. Order matters for layering (low→high). */
export const enum Biome {
  Water = 0,
  Coast = 1,
  Meadow = 2,
  Forest = 3,
  Rock = 4,
}

/** A small decorative prop scattered on land (trees, rocks, reeds). */
export interface TerrainProp {
  /** World-space position. */
  readonly x: number;
  readonly y: number;
  /** 0 = tree, 1 = rock, 2 = reed/grass tuft, 3 = flower. */
  readonly kind: number;
  /** A per-prop size jitter in ~[0.8,1.3], stable per seed. */
  readonly scale: number;
}

/**
 * A finished terrain map: a coarse biome grid plus scattered props. All fields
 * are plain data the renderer blits; the map is computed ONCE per world (seed)
 * and reused every frame.
 */
export interface TerrainMap {
  readonly seed: string;
  readonly worldWidth: number;
  readonly worldHeight: number;
  /** Cell size in world units. */
  readonly cell: number;
  readonly cols: number;
  readonly rows: number;
  /** Row-major biome grid of length cols*rows. */
  readonly biomes: Uint8Array;
  /** A continuous elevation field [0,1] per cell (for shading). */
  readonly elevation: Float32Array;
  /** Decorative props (trees/rocks/reeds), already in world space. */
  readonly props: readonly TerrainProp[];
}

/** Value-noise lattice: random values on an integer grid, bilinearly sampled. */
class ValueNoise {
  private readonly grid: Float64Array;
  private readonly w: number;
  private readonly h: number;

  constructor(rng: Rng, w: number, h: number) {
    this.w = w;
    this.h = h;
    this.grid = new Float64Array(w * h);
    for (let i = 0; i < this.grid.length; i++) this.grid[i] = rng.nextFloat();
  }

  /** Sample at lattice coordinates (fx, fy) with smooth (smoothstep) blending. */
  sample(fx: number, fy: number): number {
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = smooth(fx - x0);
    const ty = smooth(fy - y0);
    const v00 = this.at(x0, y0);
    const v10 = this.at(x0 + 1, y0);
    const v01 = this.at(x0, y0 + 1);
    const v11 = this.at(x0 + 1, y0 + 1);
    const a = v00 + (v10 - v00) * tx;
    const b = v01 + (v11 - v01) * tx;
    return a + (b - a) * ty;
  }

  private at(x: number, y: number): number {
    const cx = ((x % this.w) + this.w) % this.w;
    const cy = ((y % this.h) + this.h) % this.h;
    return this.grid[cy * this.w + cx] as number;
  }
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Fractal (fBm) sum of a few noise octaves, normalised to ~[0,1]. */
function fbm(noises: readonly ValueNoise[], fx: number, fy: number): number {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  for (const n of noises) {
    sum += n.sample(fx * freq, fy * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/**
 * Build the cosmetic terrain map for a world. Deterministic in `seed`: the same
 * seed always yields the same map. This is COSMETIC ONLY (ADR-0015) — the result
 * is never read by the sim and never enters the hashed state.
 */
export function buildTerrain(
  seed: string,
  worldWidth: number,
  worldHeight: number,
  cell = 40,
): TerrainMap {
  // A dedicated forked stream so terrain generation never perturbs any other
  // seeded stream, and is stable regardless of what else consumes randomness.
  const rng = Rng.fromSeed(seed).fork('terrain-cosmetic-v1');

  const cols = Math.max(1, Math.ceil(worldWidth / cell));
  const rows = Math.max(1, Math.ceil(worldHeight / cell));

  // Elevation = a couple of fBm fields; moisture a separate field. Lattice is
  // deliberately coarse so biomes form broad, legible regions, not static.
  const latW = 6;
  const latH = 5;
  const elevNoise = [
    new ValueNoise(rng, latW, latH),
    new ValueNoise(rng, latW * 2, latH * 2),
    new ValueNoise(rng, latW * 4, latH * 4),
  ];
  const moistNoise = [new ValueNoise(rng, latW, latH), new ValueNoise(rng, latW * 2, latH * 2)];

  const biomes = new Uint8Array(cols * rows);
  const elevation = new Float32Array(cols * rows);

  // A gentle radial falloff biases the map edges toward water, giving the world
  // a coastline / island feel rather than terrain bleeding off the canvas.
  const cx = cols / 2;
  const cy = rows / 2;
  const maxR = Math.hypot(cx, cy);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u = (c / cols) * latW;
      const v = (r / rows) * latH;
      let e = fbm(elevNoise, u, v);
      const m = fbm(moistNoise, u + 3.1, v + 1.7);
      // Island falloff: subtract a bit near the edges.
      const dr = Math.hypot(c - cx, r - cy) / maxR;
      e -= Math.max(0, dr - 0.62) * 0.9;
      elevation[r * cols + c] = Math.max(0, Math.min(1, e));
      biomes[r * cols + c] = classify(e, m);
    }
  }

  const props = scatterProps(rng, biomes, cols, rows, cell, worldWidth, worldHeight);

  return { seed, worldWidth, worldHeight, cell, cols, rows, biomes, elevation, props };
}

/** Map an (elevation, moisture) pair to a biome. Thresholds tuned for charm. */
function classify(e: number, m: number): Biome {
  if (e < 0.34) return Biome.Water;
  if (e < 0.4) return Biome.Coast;
  if (e > 0.78) return Biome.Rock;
  if (m > 0.56 && e > 0.46) return Biome.Forest;
  return Biome.Meadow;
}

/** Scatter decorative props by biome (trees in forest, rocks on rock, etc.). */
function scatterProps(
  rng: Rng,
  biomes: Uint8Array,
  cols: number,
  rows: number,
  cell: number,
  worldWidth: number,
  worldHeight: number,
): TerrainProp[] {
  const props: TerrainProp[] = [];
  // One candidate per cell, accepted probabilistically by biome; jittered within
  // the cell so props do not snap to a grid.
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const biome = biomes[r * cols + c] as Biome;
      let chance = 0;
      let kind = 0;
      if (biome === Biome.Forest) {
        chance = 0.62;
        kind = 0; // tree
      } else if (biome === Biome.Rock) {
        chance = 0.4;
        kind = 1; // rock
      } else if (biome === Biome.Coast) {
        chance = 0.22;
        kind = 2; // reed
      } else if (biome === Biome.Meadow) {
        chance = 0.14;
        kind = rng.nextFloat() < 0.5 ? 3 : 2; // flower / grass tuft
      }
      if (chance === 0 || rng.nextFloat() > chance) continue;
      const x = Math.min(worldWidth, (c + rng.nextFloat()) * cell);
      const y = Math.min(worldHeight, (r + rng.nextFloat()) * cell);
      const scale = 0.8 + rng.nextFloat() * 0.5;
      props.push({ x, y, kind, scale });
    }
  }
  return props;
}
