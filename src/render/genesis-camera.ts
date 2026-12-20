import type { Point } from '../sim/genesis/model.js';
import { WORLD_SIZE } from '../sim/genesis/world.js';

const midpoint = { x: WORLD_SIZE.x / 2, y: WORLD_SIZE.y / 2 };
const limit = (value: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, value));

function centeredAxis(value: number, span: number, world: number, scale: number): number {
  const half = span / (2 * scale);
  return half >= world / 2 ? world / 2 : limit(value, half, world - half);
}

/** CSS-pixel camera; owns no simulation data. All transforms derive from the same frame. */
export class GenesisCamera {
  private viewport = { x: WORLD_SIZE.x, y: WORLD_SIZE.y };
  private center = { ...midpoint };
  private factor: number | null = null;

  private get fit(): number {
    return Math.min(this.viewport.x / WORLD_SIZE.x, this.viewport.y / WORLD_SIZE.y);
  }
  get zoom(): number {
    const cover = Math.max(this.viewport.x / WORLD_SIZE.x, this.viewport.y / WORLD_SIZE.y);
    return this.factor ?? limit(cover / this.fit, 1.3, 2.8);
  }
  get transform(): { scale: number; x: number; y: number } {
    const scale = this.fit * this.zoom;
    return {
      scale,
      x: this.viewport.x / 2 - this.center.x * scale,
      y: this.viewport.y / 2 - this.center.y * scale,
    };
  }
  reset(value?: number): void {
    this.factor = value === undefined ? null : limit(value, 1, 2.8);
    this.center = { ...midpoint };
  }
  setZoom(value: number): void {
    this.factor = limit(value, 1, 2.8);
    this.clampCenter();
  }
  frame(width: number, height: number, target?: Point): void {
    this.viewport = { x: width, y: height };
    if (target) {
      this.center.x += (target.x - this.center.x) * 0.12;
      this.center.y += (target.y - this.center.y) * 0.12;
    }
    this.clampCenter();
  }
  private clampCenter(): void {
    const scale = this.fit * this.zoom;
    this.center.x = centeredAxis(this.center.x, this.viewport.x, WORLD_SIZE.x, scale);
    this.center.y = centeredAxis(this.center.y, this.viewport.y, WORLD_SIZE.y, scale);
  }
  worldAt(point: Point): Point {
    const { x, y, scale } = this.transform;
    return { x: (point.x - x) / scale, y: (point.y - y) / scale };
  }
  pan(dx: number, dy: number): void {
    this.center.x -= dx / this.transform.scale;
    this.center.y -= dy / this.transform.scale;
    this.clampCenter();
  }
  zoomAt(value: number, anchor: Point): void {
    const world = this.worldAt(anchor);
    this.setZoom(value);
    const next = this.worldAt(anchor);
    this.center.x += world.x - next.x;
    this.center.y += world.y - next.y;
    this.clampCenter();
  }
}
