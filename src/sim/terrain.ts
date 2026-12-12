// Arcadia — meaningful, deterministic terrain: the single source of truth (ADR-0017).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Terrain is no longer cosmetic (it was in ADR-0015). It is now a PURE FUNCTION of
// the world seed that the SIMULATION reads: a coarse biome grid plus a derived
// PASSABILITY grid (land / water) and a reachability mask. Water is impassable —
// beings route around it (see living-world's movement + agency systems).
//
// This module lives under src/sim/** so it is covered by the ADR-0002 determinism
// lint: it uses only the injected seeded PRNG and the deterministic simMath
// helpers (no Math.random / Date.now / engine-variant transcendentals). Because
// the map is a pure function of the seed it need NOT be folded into the world hash
// (same seed → same map, by construction); but the behaviour that READS it does
// change hashed state, which is the expected Slice-2a baseline move.
//
// Reachability / liveness guarantee (ADR-0017): generation is constrained so the
// habitable land is one large connected component. We (1) cap the water fraction
// via a tuned sea level, (2) flood-fill the biggest land component, and (3) mark
// every cell NOT in that component as non-habitable (small ponds/islets are still
// drawn, but no being, resource, or settlement is ever placed there). Spawns and
// resources are therefore always on reachable land with reachable neighbours — no
// being is trapped by water with no route to food.
//
// The renderer reads THIS SAME terrain (src/world-cosmetic/terrain.ts now re-exports
// it) so the cozy map and the simulated map are one and the same (ADR-0017).

import { Rng } from '../engine/prng.js';
import { sqrt } from '../engine/sim-math.js';

/** The biome of a terrain cell. Order matters for layering (low→high). */
export const enum Biome {
  Water = 0,
  Coast = 1,
  Meadow = 2,
  Forest = 3,
  Rock = 4,
}

/** A small decorative prop scattered on land (trees, rocks, reeds). Cosmetic. */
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
 * A finished terrain map: a coarse biome grid, elevation, scattered props, and —
 * new in ADR-0017 — a PASSABILITY grid the sim reads. The map is computed ONCE
 * per world (seed) and reused: the renderer blits the biomes/props, the sim reads
 * `passable` / `habitable` to keep beings on reachable land.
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
  /** A continuous elevation field [0,1] per cell (for shading + depth). */
  readonly elevation: Float32Array;
  /** Decorative props (trees/rocks/reeds), already in world space. Cosmetic. */
  readonly props: readonly TerrainProp[];
  // --- Sim-readable fields (ADR-0017) ---------------------------------------
  /** Row-major passability: 1 = land (walkable), 0 = water (impassable). */
  readonly passable: Uint8Array;
  /** Row-major habitability: 1 if the cell is land AND part of the single large
   * connected landmass (reachable), 0 otherwise (water or an isolated islet).
   * Spawns / resources / settlements only ever use habitable cells. */
  readonly habitable: Uint8Array;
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

/** Sea level: elevation below this is water. Tuned so land dominates (~70-80%
 * of the island), guaranteeing a large connected landmass (ADR-0017 liveness). */
const SEA_LEVEL = 0.3;
/** Coast band just above sea level (beach). */
const COAST_LEVEL = 0.36;
/** Rock appears above this elevation (highlands). */
const ROCK_LEVEL = 0.8;
/** Edge falloff start (fraction of the max radius) — only the OUTER rim sinks,
 * so the island keeps a broad walkable interior rather than a thin atoll. */
const FALLOFF_START = 0.72;
/** Edge falloff strength (how hard the rim is pushed under water). */
const FALLOFF_STRENGTH = 0.8;

/**
 * Build the terrain map for a world. Deterministic in `seed`: the same seed always
 * yields the same map (biomes + passability + reachability). This is the SINGLE
 * SOURCE OF TRUTH both the sim and the renderer read (ADR-0017).
 */
export function buildTerrain(
  seed: string,
  worldWidth: number,
  worldHeight: number,
  cell = 40,
): TerrainMap {
  // A dedicated forked stream so terrain generation never perturbs any other
  // seeded stream, and is stable regardless of what else consumes randomness.
  const rng = Rng.fromSeed(seed).fork('terrain-v2');

  const cols = Math.max(1, Math.ceil(worldWidth / cell));
  const rows = Math.max(1, Math.ceil(worldHeight / cell));

  // Elevation = a few fBm octaves; moisture a separate field. The lattice is
  // deliberately coarse so biomes form broad, legible regions.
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
  const passable = new Uint8Array(cols * rows);

  // A radial falloff biases the OUTER RIM toward water, giving the world a
  // coastline / island feel while keeping a broad walkable interior.
  const cx = cols / 2;
  const cy = rows / 2;
  const maxR = sqrt(cx * cx + cy * cy);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u = (c / cols) * latW;
      const v = (r / rows) * latH;
      let e = fbm(elevNoise, u, v);
      const m = fbm(moistNoise, u + 3.1, v + 1.7);
      // Island falloff: only the outer rim (dr > FALLOFF_START) sinks.
      const ddx = c - cx;
      const ddy = r - cy;
      const dr = sqrt(ddx * ddx + ddy * ddy) / maxR;
      if (dr > FALLOFF_START) e -= (dr - FALLOFF_START) * FALLOFF_STRENGTH;
      const clamped = e < 0 ? 0 : e > 1 ? 1 : e;
      const idx = r * cols + c;
      elevation[idx] = clamped;
      const biome = classify(clamped, m);
      biomes[idx] = biome;
      passable[idx] = biome === Biome.Water ? 0 : 1;
    }
  }

  // Reachability (ADR-0017): find the single largest connected land component via
  // a deterministic flood fill, and mark only it habitable. Isolated islets stay
  // drawn but are never used for spawns/resources, so nobody is ever trapped.
  const habitable = largestLandComponent(passable, cols, rows);

  const props = scatterProps(rng, biomes, cols, rows, cell, worldWidth, worldHeight);

  return {
    seed,
    worldWidth,
    worldHeight,
    cell,
    cols,
    rows,
    biomes,
    elevation,
    props,
    passable,
    habitable,
  };
}

/** Map an (elevation, moisture) pair to a biome. Thresholds tuned for charm +
 * a land-dominant island (ADR-0017 liveness). */
function classify(e: number, m: number): Biome {
  if (e < SEA_LEVEL) return Biome.Water;
  if (e < COAST_LEVEL) return Biome.Coast;
  if (e > ROCK_LEVEL) return Biome.Rock;
  if (m > 0.56 && e > 0.44) return Biome.Forest;
  return Biome.Meadow;
}

/**
 * Deterministic 4-connected flood fill that returns a habitability mask: 1 for
 * every land cell in the SINGLE LARGEST connected land component, 0 elsewhere.
 * Uses an explicit stack + ascending scan so the labelling is reproducible.
 */
function largestLandComponent(passable: Uint8Array, cols: number, rows: number): Uint8Array {
  const n = cols * rows;
  const label = new Int32Array(n).fill(-1);
  let bestLabel = -1;
  let bestSize = 0;
  let nextLabel = 0;
  const stack: number[] = [];
  for (let start = 0; start < n; start++) {
    if (passable[start] === 0 || label[start] !== -1) continue;
    const myLabel = nextLabel++;
    let size = 0;
    stack.length = 0;
    stack.push(start);
    label[start] = myLabel;
    while (stack.length > 0) {
      const idx = stack.pop() as number;
      size++;
      const cc = idx % cols;
      const rr = (idx - cc) / cols;
      // 4-neighbours (ascending push order is irrelevant to the final mask).
      if (cc > 0) pushIf(idx - 1, myLabel, passable, label, stack);
      if (cc < cols - 1) pushIf(idx + 1, myLabel, passable, label, stack);
      if (rr > 0) pushIf(idx - cols, myLabel, passable, label, stack);
      if (rr < rows - 1) pushIf(idx + cols, myLabel, passable, label, stack);
    }
    if (size > bestSize) {
      bestSize = size;
      bestLabel = myLabel;
    }
  }
  const habitable = new Uint8Array(n);
  if (bestLabel >= 0) {
    for (let i = 0; i < n; i++) habitable[i] = label[i] === bestLabel ? 1 : 0;
  }
  return habitable;
}

function pushIf(
  idx: number,
  myLabel: number,
  passable: Uint8Array,
  label: Int32Array,
  stack: number[],
): void {
  if (passable[idx] === 1 && label[idx] === -1) {
    label[idx] = myLabel;
    stack.push(idx);
  }
}

/** Scatter decorative props by biome (trees in forest, rocks on rock, etc.).
 * Cosmetic only; props are never read by the sim. */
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

/**
 * A lightweight, allocation-free query helper over a built TerrainMap: land/water
 * tests in WORLD space, nearest-habitable-cell search, and a steering sample used
 * by the movement system to route beings around water. Pure reads of the map; no
 * RNG, no clock — safe to call from the sim hot path.
 */
export class TerrainField {
  readonly map: TerrainMap;
  private readonly invCell: number;

  constructor(map: TerrainMap) {
    this.map = map;
    this.invCell = 1 / map.cell;
  }

  /** The cell column for a world x (clamped to the grid). */
  private colOf(x: number): number {
    let c = Math.floor(x * this.invCell);
    if (c < 0) c = 0;
    else if (c >= this.map.cols) c = this.map.cols - 1;
    return c;
  }

  /** The cell row for a world y (clamped to the grid). */
  private rowOf(y: number): number {
    let r = Math.floor(y * this.invCell);
    if (r < 0) r = 0;
    else if (r >= this.map.rows) r = this.map.rows - 1;
    return r;
  }

  /** Whether a world-space point is water (impassable). Out-of-bounds = water. */
  isWater(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.map.worldWidth || y >= this.map.worldHeight) return true;
    const idx = this.rowOf(y) * this.map.cols + this.colOf(x);
    return this.map.passable[idx] === 0;
  }

  /** Whether a world-space point is walkable land. */
  isLand(x: number, y: number): boolean {
    return !this.isWater(x, y);
  }

  /** Whether a world-space point is on the reachable (habitable) landmass. */
  isHabitable(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.map.worldWidth || y >= this.map.worldHeight) return false;
    const idx = this.rowOf(y) * this.map.cols + this.colOf(x);
    return this.map.habitable[idx] === 1;
  }

  /**
   * A signed "water gradient" at a world point: a unit-ish vector pointing AWAY
   * from the nearest water, sampled over the 3x3 cell neighbourhood (land cells
   * push, water cells pull away). Zero vector when fully surrounded by land. Used
   * by the movement system for cheap, deterministic shoreline avoidance.
   */
  avoidanceVector(x: number, y: number, out: { ax: number; ay: number }): void {
    const col = this.colOf(x);
    const row = this.rowOf(y);
    let ax = 0;
    let ay = 0;
    const { cols, rows, passable } = this.map;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dc === 0 && dr === 0) continue;
        const nc = col + dc;
        const nr = row + dr;
        // Treat out-of-bounds as water too (steer inward from the map edge).
        const water =
          nc < 0 || nr < 0 || nc >= cols || nr >= rows || passable[nr * cols + nc] === 0;
        if (water) {
          // Push away from this water cell (i.e. in the -direction of the cell).
          ax -= dc;
          ay -= dr;
        }
      }
    }
    out.ax = ax;
    out.ay = ay;
  }

  /**
   * The world-space centre of the nearest HABITABLE cell to a point, searching an
   * expanding ring up to `maxRings` cells out. Returns the input point if it is
   * already habitable, or the nearest habitable centre found. Deterministic:
   * ascending ring then ascending cell, first hit wins. Falls back to the input.
   */
  nearestHabitable(x: number, y: number, maxRings = 40): { x: number; y: number } {
    if (this.isHabitable(x, y)) return { x, y };
    const col = this.colOf(x);
    const row = this.rowOf(y);
    const { cols, rows, habitable, cell } = this.map;
    for (let ring = 1; ring <= maxRings; ring++) {
      let best = -1;
      for (let dr = -ring; dr <= ring; dr++) {
        for (let dc = -ring; dc <= ring; dc++) {
          // Only the ring perimeter.
          if (dc > -ring && dc < ring && dr > -ring && dr < ring) continue;
          const nc = col + dc;
          const nr = row + dr;
          if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
          if (habitable[nr * cols + nc] === 1) {
            const candidate = nr * cols + nc;
            if (best < 0 || candidate < best) best = candidate;
          }
        }
      }
      if (best >= 0) {
        const bc = best % cols;
        const br = (best - bc) / cols;
        return { x: (bc + 0.5) * cell, y: (br + 0.5) * cell };
      }
    }
    return { x, y };
  }

  /** The fraction of grid cells that are water (diagnostic / tuning). */
  waterFraction(): number {
    let water = 0;
    const p = this.map.passable;
    for (let i = 0; i < p.length; i++) if (p[i] === 0) water++;
    return p.length > 0 ? water / p.length : 0;
  }

  /** The fraction of grid cells that are habitable land (diagnostic / tuning). */
  habitableFraction(): number {
    let h = 0;
    const m = this.map.habitable;
    for (let i = 0; i < m.length; i++) if (m[i] === 1) h++;
    return m.length > 0 ? h / m.length : 0;
  }
}
