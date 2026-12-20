import type { Point } from '../sim/genesis/model.js';

interface MapActions {
  tap(event: PointerEvent): void;
  pan(dx: number, dy: number): void;
  zoom(scale: number, midpoint: Point): void;
}

const point = (event: PointerEvent): Point => ({ x: event.clientX, y: event.clientY });
const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** One pointer taps/drags, two pinch; no tap can escape a multi-pointer or cancelled gesture. */
export class MapGestures {
  private readonly pointers = new Map<number, Point>();
  private origin: Point | null = null;
  private moved = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly actions: MapActions,
  ) {
    canvas.addEventListener('pointerdown', (event) => this.down(event));
    canvas.addEventListener('pointermove', (event) => this.move(event));
    canvas.addEventListener('pointerup', (event) => this.end(event, false));
    canvas.addEventListener('pointercancel', (event) => this.end(event, true));
    canvas.addEventListener('lostpointercapture', (event) => this.end(event, true));
  }
  private down(event: PointerEvent): void {
    if (event.button !== 0) return;
    const pos = point(event);
    if (this.pointers.size === 0) {
      this.origin = pos;
      this.moved = false;
    } else this.moved = true;
    this.pointers.set(event.pointerId, pos);
    this.canvas.setPointerCapture(event.pointerId);
  }
  private move(event: PointerEvent): void {
    const previous = this.pointers.get(event.pointerId);
    if (!previous) return;
    const pos = point(event);
    const other = [...this.pointers].find(([id]) => id !== event.pointerId)?.[1];
    this.pointers.set(event.pointerId, pos);
    if (other) {
      this.pinch(previous, pos, other);
      return;
    }
    if (!this.moved && this.origin && distance(this.origin, pos) < 6) return;
    const start = this.moved ? previous : (this.origin ?? previous);
    this.moved = true;
    this.actions.pan(pos.x - start.x, pos.y - start.y);
  }
  private pinch(previous: Point, pos: Point, other: Point): void {
    const before = middle(previous, other),
      after = middle(pos, other);
    this.actions.pan(after.x - before.x, after.y - before.y);
    this.actions.zoom(distance(pos, other) / Math.max(1, distance(previous, other)), after);
  }
  private end(event: PointerEvent, cancelled: boolean): void {
    if (!this.pointers.delete(event.pointerId)) return;
    if (cancelled) this.moved = true;
    if (this.pointers.size === 0) {
      if (!this.moved) this.actions.tap(event);
      this.origin = null;
    }
  }
}
