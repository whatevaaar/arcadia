// Arcadia — uniform-grid spatial hash for neighbor and resource queries.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Perception must not be a naive O(n^2) scan (brief §performance budget). This
// uniform grid buckets entity slot indices by cell; a radius query visits only
// the 3x3 (or wider) block of cells around a point. Rebuilt each tick from the
// SoA position columns. Deterministic: cells and their contents are produced in
// ascending-slot insertion order, and callers iterate candidates in that order,
// so neighbor-dependent decisions stay reproducible (ADR-0002).

export class SpatialHash {
  private readonly cellSize: number;
  private readonly cols: number;
  private readonly rows: number;
  /** cells[cellIndex] = array of entity slot indices in that cell. */
  private readonly cells: number[][];

  constructor(width: number, height: number, cellSize: number) {
    this.cellSize = cellSize;
    this.cols = Math.max(1, Math.ceil(width / cellSize));
    this.rows = Math.max(1, Math.ceil(height / cellSize));
    this.cells = new Array(this.cols * this.rows);
    for (let i = 0; i < this.cells.length; i++) this.cells[i] = [];
  }

  /** Empty every cell (reused between ticks to avoid reallocation). */
  clear(): void {
    for (let i = 0; i < this.cells.length; i++) {
      (this.cells[i] as number[]).length = 0;
    }
  }

  private cellIndex(x: number, y: number): number {
    let cx = Math.floor(x / this.cellSize);
    let cy = Math.floor(y / this.cellSize);
    if (cx < 0) cx = 0;
    else if (cx >= this.cols) cx = this.cols - 1;
    if (cy < 0) cy = 0;
    else if (cy >= this.rows) cy = this.rows - 1;
    return cy * this.cols + cx;
  }

  /** Insert an entity slot at a world position. */
  insert(slot: number, x: number, y: number): void {
    (this.cells[this.cellIndex(x, y)] as number[]).push(slot);
  }

  /**
   * Call `fn(slot)` for every entity slot whose cell overlaps the query circle
   * (center x,y, radius r). This is a superset of the true neighbors within r
   * (it returns everything in the touched cells); callers refine by exact
   * distance. Iteration order is deterministic: ascending cell index, then
   * insertion order (which is ascending slot because inserts come from the
   * ascending-slot ECS scan).
   */
  queryCircle(x: number, y: number, r: number, fn: (slot: number) => void): void {
    const minCx = clampInt(Math.floor((x - r) / this.cellSize), 0, this.cols - 1);
    const maxCx = clampInt(Math.floor((x + r) / this.cellSize), 0, this.cols - 1);
    const minCy = clampInt(Math.floor((y - r) / this.cellSize), 0, this.rows - 1);
    const maxCy = clampInt(Math.floor((y + r) / this.cellSize), 0, this.rows - 1);
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.cells[cy * this.cols + cx] as number[];
        for (let i = 0; i < bucket.length; i++) {
          fn(bucket[i] as number);
        }
      }
    }
  }
}

function clampInt(v: number, lo: number, hi: number): number {
  if (hi < lo) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}
