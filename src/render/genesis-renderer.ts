import type { Village } from '../sim/genesis/economy.js';
import { policyOf } from '../sim/genesis/society.js';
import { settlementLook, paintSettlementGround, graveLayout } from './genesis-settlement-art.js';
// Original pixel-sprite and meadow renderer for Second Genesis. Reads state only.
import { alive, DAY_TICKS, distanceSquared } from '../sim/genesis/model.js';
import type { BeingId, GenesisState, Point } from '../sim/genesis/model.js';
import { faith } from '../sim/genesis/culture.js';
import { WORLD_SIZE } from '../sim/genesis/world.js';
import { GenesisCamera } from './genesis-camera.js';

import {
  px as pix,
  beingColor as palette,
  drawBeing as drawPortrait,
  landscape,
  paintLandscape,
  paintBuilding,
  layoutBeings,
} from './genesis-art.js';
export { palette, drawPortrait };

export interface MapLabel {
  x: number;
  y: number;
  w: number;
  h: number;
}
export function placeMapLabel(
  pos: Point,
  w: number,
  occupied: readonly MapLabel[],
): MapLabel | undefined {
  for (const [dx, dy] of [
    [0, 18],
    [0, 34],
    [-w / 2 - 12, 12],
    [w / 2 + 12, 12],
    [0, -41],
    [-w - 16, 18],
    [w + 16, 18],
  ] as const) {
    const label = { x: pos.x - w / 2 + dx, y: pos.y + dy, w, h: 13 };
    if (
      label.x < 0 ||
      label.y < 0 ||
      label.x + w > WORLD_SIZE.x ||
      label.y + label.h > WORLD_SIZE.y
    )
      continue;
    if (
      occupied.every(
        (o) =>
          label.x + w + 2 <= o.x ||
          o.x + o.w + 2 <= label.x ||
          label.y + label.h + 2 <= o.y ||
          o.y + o.h + 2 <= label.y,
      )
    )
      return label;
  }
  return undefined;
}
/** Keep village lettering out of the actual resident silhouettes as well as other labels. */
export function placeVillageLabel(
  pos: Point,
  w: number,
  occupied: readonly MapLabel[],
): MapLabel | undefined {
  for (const [dx, dy] of [
    [0, -52],
    [0, -76],
    [-w / 2 - 24, -52],
    [w / 2 + 24, -52],
    [0, -100],
    [0, 45],
  ] as const) {
    const label = { x: pos.x - w / 2 + dx, y: pos.y + dy, w, h: 18 };
    if (label.x < 0 || label.y < 0 || label.x + w > WORLD_SIZE.x || label.y + 18 > WORLD_SIZE.y)
      continue;
    if (
      occupied.every(
        (o) =>
          label.x + w + 2 <= o.x ||
          o.x + o.w + 2 <= label.x ||
          label.y + 18 + 2 <= o.y ||
          o.y + o.h + 2 <= label.y,
      )
    )
      return label;
  }
  return undefined;
}

export class GenesisRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private terrain: HTMLCanvasElement | null = null;
  private seed = '';
  private positions = new Map<number, Point>();
  private readonly camera = new GenesisCamera();
  constructor(readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    this.ctx = ctx;
  }
  setZoom(value: number): void {
    this.camera.setZoom(value);
  }
  getZoom(): number {
    return this.camera.zoom;
  }
  resetView(value?: number): void {
    this.camera.reset(value);
  }
  pan(dx: number, dy: number): void {
    this.camera.pan(dx, dy);
  }
  zoomAt(value: number, anchor: Point): void {
    const rect = this.canvas.getBoundingClientRect();
    this.camera.zoomAt(value, { x: anchor.x - rect.left, y: anchor.y - rect.top });
  }
  private ground(state: GenesisState): HTMLCanvasElement {
    const weather = landscape(state);
    const key = state.seed + weather;
    if (this.terrain && key === this.seed) return this.terrain;
    const layer = document.createElement('canvas');
    layer.width = WORLD_SIZE.x;
    layer.height = WORLD_SIZE.y;
    const c = layer.getContext('2d')!;
    paintLandscape(c, state.seed, weather, layer.width, layer.height);
    this.terrain = layer;
    this.seed = key;
    return layer;
  }
  pointAt(event: MouseEvent): Point {
    const box = this.canvas.getBoundingClientRect();
    return this.camera.worldAt({ x: event.clientX - box.left, y: event.clientY - box.top });
  }
  pick(event: MouseEvent, state: GenesisState): BeingId | null {
    const point = this.pointAt(event);
    return (
      [...state.beings]
        .filter(alive)
        .sort(
          (a, b) =>
            distanceSquared(this.positions.get(a.id) ?? a, point) -
            distanceSquared(this.positions.get(b.id) ?? b, point),
        )
        .find((b) => distanceSquared(this.positions.get(b.id) ?? b, point) < 22 ** 2)?.id ?? null
    );
  }
  render(state: GenesisState, selected: BeingId | null, follow: boolean, place?: Point): void {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.round(rect.width),
      height = Math.round(rect.height);
    if (width < 1 || height < 1) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (
      this.canvas.width !== Math.round(width * dpr) ||
      this.canvas.height !== Math.round(height * dpr)
    ) {
      this.canvas.width = Math.round(width * dpr);
      this.canvas.height = Math.round(height * dpr);
    }
    const c = this.ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.imageSmoothingEnabled = false;
    c.fillStyle = '#1d3025';
    c.fillRect(0, 0, width, height);
    const subject = state.beings.find((b) => b.id === selected && alive(b));
    this.camera.frame(width, height, follow ? (place ?? subject) : undefined);
    const { x: tx, y: ty, scale } = this.camera.transform;
    c.save();
    c.translate(tx, ty);
    c.scale(scale, scale);
    c.drawImage(this.ground(state), 0, 0);
    this.positions = layoutBeings(state.beings, selected);
    this.drawResources(state);
    this.drawRoutes(state);
    const labels = this.drawVillages(state, place);
    this.drawMemorials(state, selected);
    this.drawBeings(state, selected);
    this.drawLabels(state, selected, labels);
    if (place) {
      c.strokeStyle = '#fff1bd';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(place.x, place.y, 15, 0, Math.PI * 2);
      c.stroke();
      pix(c, place.x - 3, place.y - 3, 6, 6, '#f3d99a');
    }
    const cycle = (state.tick % DAY_TICKS) / DAY_TICKS;
    if (cycle > 0.76) {
      c.fillStyle = `rgba(43,54,83,${Math.min(0.24, (cycle - 0.76) * 1.1)})`;
      c.fillRect(0, 0, WORLD_SIZE.x, WORLD_SIZE.y);
    }
    c.restore();
  }
  private drawResources(state: GenesisState): void {
    const c = this.ctx;
    for (const p of state.economy.sites) {
      if (p.building) continue;
      if (p.kind === 'wood') {
        for (let i = 0; i < Math.ceil(p.amount / 12); i++) {
          pix(c, p.x + i * 12 - 18, p.y - 8, 14, 12, '#78563c');
          pix(c, p.x + i * 12 - 15, p.y - 6, 6, 7, '#c0a177');
        }
        continue;
      }
      pix(c, p.x - 22, p.y - 5, 44, 18, '#546e4b66');
      for (let a = 0; a < 3; a++) {
        const x = p.x - 19 + a * 14,
          y = p.y - 8 + (a % 2) * 4;
        pix(c, x, y, 17, 14, p.amount === 0 ? '#967b51' : '#41674c');
        pix(c, x + 2, y - 3, 13, 11, p.amount === 0 ? '#a58a60' : '#739d60');
        if (p.amount > a * 10) {
          pix(c, x + 4, y, 3, 3, '#d87c67');
          pix(c, x + 10, y + 4, 3, 3, '#efac76');
        }
      }
    }
  }
  private drawRoutes(state: GenesisState): void {
    const c = this.ctx;
    for (const route of [
      ...state.civilization.expeditions.filter((x) => x.founded),
      ...state.civilization.agreements.filter((a) => a.status === 'fulfilled'),
    ]) {
      const from = state.economy.villages.find((v) => v.id === route.from),
        to = state.economy.villages.find((v) => v.id === route.to);
      if (!from || !to) continue;
      c.strokeStyle = '#a59a71';
      c.lineWidth = 5;
      c.setLineDash([9, 5]);
      c.beginPath();
      c.moveTo(from.x, from.y);
      c.lineTo(to.x, to.y);
      c.stroke();
      c.setLineDash([]);
    }
  }
  private drawVillages(state: GenesisState, place: Point | undefined): MapLabel[] {
    const c = this.ctx;
    const labels: MapLabel[] = [];
    for (const village of state.economy.villages) {
      const look = settlementLook(state, village);
      paintSettlementGround(c, state, village);
      c.strokeStyle = look.abandoned ? '#9d8f70' : look.crisis ? '#9e8063' : look.path;
      c.lineWidth = look.paved ? 15 : 7;
      c.lineCap = 'round';
      for (const b of village.buildings) {
        c.beginPath();
        c.moveTo(village.x, village.y);
        c.lineTo(b.x, b.y);
        c.stroke();
      }
      for (const b of village.buildings) {
        if (place && place.x === b.x && place.y === b.y) {
          c.strokeStyle = '#fff0bd';
          c.lineWidth = 2;
          c.strokeRect(b.x - 35, b.y - 42, 70, 66);
        }
        paintBuilding(c, state, village, b, look);
      }
      this.drawVillageLabel(village, look, labels);
    }
    return labels;
  }
  private drawVillageLabel(
    village: Village,
    look: ReturnType<typeof settlementLook>,
    labels: MapLabel[],
  ): void {
    const c = this.ctx;
    c.font = 'bold 13px system-ui';
    c.textAlign = 'center';
    const text =
      village.name +
      (look.abandoned
        ? ' · deshabitada'
        : look.mourning
          ? ' · duelo'
          : look.recovering
            ? ' · en reconstrucción'
            : look.crisis
              ? ' · escasez'
              : '');
    const w = c.measureText(text).width + 12;
    const bodies = [...this.positions.values()].map((p) => ({
      x: p.x - 20,
      y: p.y - 28,
      w: 40,
      h: 45,
    }));
    const label = placeVillageLabel(village, w, [...labels, ...bodies]);
    if (!label) return;
    labels.push(label);
    pix(c, label.x, label.y, w, 18, look.crisis ? '#e9b395' : '#f4e4be');
    const charter = policyOf(village);
    if (charter !== 'commons')
      pix(
        c,
        label.x,
        label.y,
        4,
        18,
        charter === 'reserve' ? '#a88743' : charter === 'memory' ? '#8472a2' : '#537f63',
      );
    c.fillStyle = '#252c2a';
    c.fillText(text, label.x + w / 2, label.y + 13);
  }

  private drawMemorials(state: GenesisState, selected: BeingId | null): void {
    const c = this.ctx;
    for (const i of state.culture.institutions) {
      const { x, y } = i.marker;
      pix(c, x - 13, y + 5, 26, 6, '#53594a');
      pix(c, x - 10, y + 1, 20, 5, '#b9ad8b');
      pix(c, x - 11, y - 17, 3, 19, '#756851');
      pix(c, x + 8, y - 17, 3, 19, '#756851');
      if (i.creed === 'open-hand') {
        pix(c, x - 5, y - 14, 3, 21, '#846445');
        pix(c, x - 2, y - 14, 13, 10, '#c67563');
        pix(c, x + 2, y - 11, 6, 3, '#f7dbac');
      } else if (i.creed === 'keepers') {
        pix(c, x - 7, y - 7, 14, 14, '#aa9563');
        pix(c, x - 3, y - 14, 7, 15, '#dbc987');
        pix(c, x - 1, y - 10, 3, 6, '#6d6145');
      } else {
        pix(c, x - 5, y - 13, 10, 21, '#8a8f8c');
        pix(c, x - 3, y - 11, 6, 13, '#bdc2bb');
        pix(c, x - 1, y - 3, 2, 3, '#655c75');
      }
    }
    // A ruin and a memorial are distinct from a living settlement.
    for (const [id, point] of graveLayout(state)) {
      const b = state.beings.find((b) => b.id === id)!;
      pix(c, point.x - 8, point.y + 4, 16, 6, '#544f4666');
      pix(c, point.x - 5, point.y - 9, 10, 13, '#d2c5a5');
      pix(c, point.x - 3, point.y - 12, 6, 3, '#e8dfc9');
      pix(c, point.x - 2, point.y - 6, 4, 3, palette(b));
      if (selected === id) {
        c.strokeStyle = '#fff0bd';
        c.strokeRect(point.x - 9, point.y - 15, 18, 27);
      }
    }
  }
  private drawBeings(state: GenesisState, selected: BeingId | null): void {
    const c = this.ctx;
    for (const b of [...state.beings]
      .filter(alive)
      .sort(
        (a, b) =>
          Number(a.id === selected) - Number(b.id === selected) ||
          (this.positions.get(a.id)?.y ?? a.y) - (this.positions.get(b.id)?.y ?? b.y),
      )) {
      const pos = this.positions.get(b.id) ?? b;
      const selectedBeing = b.id === selected;
      if (selectedBeing) {
        c.strokeStyle = '#fff0b8';
        c.lineWidth = 2;
        c.beginPath();
        c.ellipse(pos.x, pos.y + 12, 19, 9, 0, 0, Math.PI * 2);
        c.stroke();
      }
      const moving = b.intention && distanceSquared(b, b.intention.point) > 14 ** 2;
      const size = b.age < 12 ? 1.15 : 1.55;
      drawPortrait(
        c,
        b,
        pos.x - 12 * size,
        pos.y - 15 * size,
        size,
        moving || ['play', 'build', 'chop', 'share', 'forage'].includes(b.intention?.kind ?? '')
          ? Math.floor(state.tick / 6 + b.id) % 3
          : Math.floor(state.tick / 30 + b.id) % 12 === 0
            ? 3
            : 0,
      );
      const creed = faith(state, b)?.creed;
      if (creed)
        pix(
          c,
          pos.x + 12,
          pos.y + 1,
          4,
          4,
          creed === 'open-hand' ? '#a9443f' : creed === 'keepers' ? '#f1cb72' : '#b5a8cf',
        );
      if (b.health < 50 || b.hunger > 88) {
        pix(c, pos.x - 11, pos.y + 13, 22, 3, '#5c3d36');
        pix(c, pos.x - 11, pos.y + 13, (22 * b.health) / 100, 3, '#e68261');
      }
    }
  }
  private drawLabels(state: GenesisState, selected: BeingId | null, labels: MapLabel[]): void {
    const c = this.ctx;
    const byPriority = state.beings
      .filter(alive)
      .sort(
        (a, b) =>
          Number(b.id === selected) - Number(a.id === selected) ||
          Number(b.health < 45) - Number(a.health < 45) ||
          a.id - b.id,
      );
    // Label candidates must avoid other faces, not merely other labels.
    const bodies = byPriority.map((b) => {
      const pos = this.positions.get(b.id) ?? b;
      return { id: b.id, x: pos.x - 17, y: pos.y - 26, w: 34, h: 40 };
    });
    for (const b of byPriority) {
      const pos = this.positions.get(b.id) ?? b;
      const selectedBeing = b.id === selected;
      const important = selectedBeing || b.health < 45;
      if (!important && this.camera.zoom < 1.55) continue;
      c.font = selectedBeing ? 'bold 12px system-ui' : '10px system-ui';
      const w = c.measureText(b.name).width + 8;
      const label = placeMapLabel(pos, w, [
        ...labels,
        ...bodies.filter((body) => body.id !== b.id),
      ]);
      if (!label) continue;
      labels.push(label);
      if (label.y !== pos.y + 18 || label.x !== pos.x - w / 2) {
        c.strokeStyle = '#ead8a5';
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(pos.x, pos.y + 15);
        c.lineTo(label.x + label.w / 2, label.y + 6);
        c.stroke();
      }
      pix(c, label.x, label.y, w, label.h, selectedBeing ? '#f7e3ae' : '#f1e6d2');
      c.fillStyle = '#2f3130';
      c.textAlign = 'center';
      c.fillText(b.name, label.x + w / 2, label.y + 10);
      if (important && b.intention) {
        const glyph =
          b.health < 45
            ? '!'
            : (
                {
                  rest: 'z',
                  share: '+',
                  play: '♥',
                  comfort: '♡',
                  argue: '!',
                  build: '‡',
                  trade: '⇄',
                  ritual: '✦',
                } as Record<string, string>
              )[b.intention.kind];
        if (glyph) {
          pix(c, pos.x - 7, pos.y - 32, 14, 12, '#f4e6cd');
          c.fillStyle = '#663d36';
          c.fillText(glyph, pos.x, pos.y - 22);
        }
      }
    }
  }
}
