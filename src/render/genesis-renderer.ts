// Original pixel-sprite and meadow renderer for Second Genesis. Reads state only.
import { Rng } from '../engine/prng.js';
import { alive, DAY_TICKS, distanceSquared } from '../sim/genesis/model.js';
import type { Being, BeingId, GenesisState, Point } from '../sim/genesis/model.js';
import { faith } from '../sim/genesis/culture.js';
import { season } from '../sim/genesis/economy.js';
import { WORLD_SIZE } from '../sim/genesis/world.js';

const PALETTES = [
  ['#dbab76', '#f8d8a4', '#9c674c'],
  ['#a9b8d0', '#dfe9e5', '#5c708c'],
  ['#b5bb71', '#e8df9e', '#727c4e'],
  ['#d59e93', '#ffe0cd', '#996267'],
  ['#a382b3', '#d9b9d5', '#675578'],
  ['#7ebbaa', '#c2e6bb', '#4d887c'],
  ['#ebc568', '#fff0b5', '#b38a45'],
  ['#cb916c', '#f4b899', '#8c5b4d'],
] as const;
const INK = '#304139';
const pix = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
};
export function palette(being: Being): string {
  return (PALETTES[being.hue % PALETTES.length] ?? PALETTES[0])[0];
}
export function drawPortrait(
  ctx: CanvasRenderingContext2D,
  b: Being,
  x: number,
  y: number,
  scale: number,
  step = 0,
): void {
  const colors = PALETTES[b.hue % PALETTES.length] ?? PALETTES[0];
  const [base, hi, shade] = colors;
  const p = (px: number, py: number, w: number, h: number, c: string) =>
    pix(ctx, x + px * scale, y + py * scale, w * scale, h * scale, c);
  const variant = b.appearance % 4;
  const bob = step % 2;
  p(2, 11, 12, 2, '#26362c40');
  // distinct ears, horns, crest and long ears share a coherent palette.
  if (variant === 0) {
    p(3, 1 + bob, 4, 5, INK);
    p(10, 1 + bob, 4, 5, INK);
    p(4, 2 + bob, 2, 3, hi);
    p(11, 2 + bob, 2, 3, hi);
  }
  if (variant === 1) {
    p(2, 3 + bob, 4, 3, shade);
    p(11, 3 + bob, 4, 3, shade);
    p(6, 0 + bob, 4, 4, INK);
    p(7, 0 + bob, 2, 3, hi);
  }
  if (variant === 2) {
    p(4, 0 + bob, 3, 5, INK);
    p(10, 0 + bob, 3, 5, INK);
    p(5, 1 + bob, 1, 3, hi);
    p(11, 1 + bob, 1, 3, hi);
  }
  if (variant === 3) {
    p(1, 4 + bob, 5, 3, INK);
    p(11, 4 + bob, 5, 3, INK);
    p(3, 4 + bob, 2, 2, hi);
    p(12, 4 + bob, 2, 2, hi);
  }
  p(3, 4 + bob, 11, 8, INK);
  p(2, 6 + bob, 13, 5, INK);
  p(4, 4 + bob, 9, 1, hi);
  p(3, 5 + bob, 11, 5, base);
  p(4, 9 + bob, 9, 2, shade);
  p(5, 8 + bob, 7, 3, hi);
  const sleep = b.intention?.kind === 'rest';
  p(5, 6 + bob, sleep ? 2 : 1, sleep ? 1 : 2, INK);
  p(10, 6 + bob, sleep ? 2 : 1, sleep ? 1 : 2, INK);
  p(8, 8 + bob, 1, 1, shade);
  if (b.mood > 65) {
    p(7, 9 + bob, 2, 1, INK);
  } else if (b.mood < 35) {
    p(7, 9 + bob, 1, 1, INK);
    p(9, 9 + bob, 1, 1, INK);
  }
  p(4, 12 - bob, 3, 2, shade);
  p(10, 11 + bob, 3, 2, shade);
  if (b.trait === 'steadfast') p(3, 10 + bob, 11, 1, '#a46d4d');
  if (b.trait === 'curious') p(13, 6 + bob, 2, 3, '#f5df9a');
  if (b.trait === 'kind') p(2, 9 + bob, 2, 2, '#f7b7a8');
  if (b.trait === 'bold') p(7, 4 + bob, 3, 1, '#995b43');
}

export class GenesisRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private terrain: HTMLCanvasElement | null = null;
  private seed = '';
  private zoom = 1;
  private center: Point = { x: WORLD_SIZE.x / 2, y: WORLD_SIZE.y / 2 };
  private transform = { scale: 1, x: 0, y: 0 };
  constructor(readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    this.ctx = ctx;
  }
  setZoom(value: number): void {
    this.zoom = Math.max(1, Math.min(2.8, value));
  }
  getZoom(): number {
    return this.zoom;
  }
  private ground(seed: string): HTMLCanvasElement {
    if (this.terrain && seed === this.seed) return this.terrain;
    const layer = document.createElement('canvas');
    layer.width = WORLD_SIZE.x;
    layer.height = WORLD_SIZE.y;
    const c = layer.getContext('2d') as CanvasRenderingContext2D;
    c.imageSmoothingEnabled = false;
    c.fillStyle = '#849b65';
    c.fillRect(0, 0, layer.width, layer.height);
    const rng = Rng.fromSeed(seed + '/meadow-art');
    for (let y = 0; y < layer.height; y += 12)
      for (let x = 0; x < layer.width; x += 12) {
        const edge = Math.min(x, y, layer.width - x, layer.height - y);
        const tone =
          edge < 72
            ? ['#687e50', '#728958', '#78905b']
            : ['#879e68', '#8da56b', '#859b63', '#91a66c'];
        pix(c, x, y, 12, 12, rng.pick(tone));
      }
    for (let i = 0; i < 950; i++) {
      const x = rng.nextInt(0, layer.width),
        y = rng.nextInt(0, layer.height);
      const color = rng.pick(['#667e50', '#adc07b', '#7c935b']);
      pix(c, x, y, 2, 5, color);
      pix(c, x + 2, y + 2, 2, 2, color);
      if (i % 9 === 0) {
        pix(c, x, y - 2, 3, 2, rng.pick(['#f3dca0', '#e2bdad', '#f0e9ba']));
      }
    }
    for (let i = 0; i < 38; i++) {
      const x = rng.nextInt(12, layer.width - 25),
        y = rng.nextInt(12, layer.height - 20);
      if (x > 170 && x < 790 && y > 100 && y < 540) continue;
      pix(c, x - 10, y + 11, 36, 12, '#47654355');
      pix(c, x + 4, y - 2, 8, 28, '#745c42');
      pix(c, x - 12, y - 25, 40, 31, '#4a6846');
      pix(c, x - 16, y - 17, 48, 16, '#5c7c4c');
      pix(c, x - 8, y - 30, 32, 31, '#6a8b50');
      pix(c, x - 3, y - 26, 25, 6, '#8ba365');
      pix(c, x - 12, y - 10, 30, 5, '#769352');
    }
    this.seed = seed;
    this.terrain = layer;
    return layer;
  }
  pointAt(event: MouseEvent): Point {
    const box = this.canvas.getBoundingClientRect();
    return {
      x: (event.clientX - box.left - this.transform.x) / this.transform.scale,
      y: (event.clientY - box.top - this.transform.y) / this.transform.scale,
    };
  }
  pick(event: MouseEvent, state: GenesisState): BeingId | null {
    const point = this.pointAt(event);
    return (
      [...state.beings]
        .filter(alive)
        .sort((a, b) => distanceSquared(a, point) - distanceSquared(b, point))
        .find((b) => distanceSquared(b, point) < 28 ** 2)?.id ?? null
    );
  }
  render(state: GenesisState, selected: BeingId | null, follow: boolean, place?: Point): void {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width)),
      height = Math.max(1, Math.round(rect.height));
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
    const fit = Math.min(width / WORLD_SIZE.x, height / WORLD_SIZE.y);
    const scale = fit * this.zoom;
    const target =
      follow && (subject || place)
        ? (subject ?? place!)
        : { x: WORLD_SIZE.x / 2, y: WORLD_SIZE.y / 2 };
    this.center.x += (target.x - this.center.x) * 0.12;
    this.center.y += (target.y - this.center.y) * 0.12;
    const tx = width / 2 - this.center.x * scale,
      ty = height / 2 - this.center.y * scale;
    this.transform = { scale, x: tx, y: ty };
    c.save();
    c.translate(tx, ty);
    c.scale(scale, scale);
    c.drawImage(this.ground(state.seed), 0, 0);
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
        pix(c, x, y, 17, 14, '#4f744a');
        pix(c, x + 2, y - 3, 13, 11, '#6f9858');
        if (p.amount > a * 10) {
          pix(c, x + 4, y, 3, 3, '#d87c67');
          pix(c, x + 10, y + 4, 3, 3, '#efac76');
        }
      }
    }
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
    for (const village of state.economy.villages) {
      for (const b of village.buildings) {
        const x = b.x,
          y = b.y;
        if (place && place.x === x && place.y === y) {
          c.strokeStyle = '#f3dda3';
          c.lineWidth = 2;
          c.strokeRect(x - 30, y - 33, 60, 57);
        }
        pix(c, x - 25, y + 9, 50, 13, '#485f4860');
        if (b.status === 'ruined') {
          pix(c, x - 17, y, 31, 8, '#625348');
          pix(c, x - 10, y - 7, 5, 17, '#816a52');
          continue;
        }
        if (b.status === 'planned') {
          pix(c, x - 20, y - 15, 40, 30, '#c8ae79');
          pix(c, x - 20, y - 15, 4, 30, '#735b40');
          pix(c, x + 16, y - 15, 4, 30, '#735b40');
          pix(c, x - 20, y + 16, (40 * b.labor) / b.required, 4, '#eee2a4');
          continue;
        }
        if (b.kind === 'hearth') {
          pix(c, x - 14, y - 8, 28, 17, '#a4a49a');
          pix(c, x - 7, y - 11, 14, 18, '#995336');
          pix(c, x - 4, y - 15, 8, 16, '#f5cd7b');
        } else if (b.kind === 'farm') {
          pix(c, x - 28, y - 20, 56, 40, '#806044');
          for (let i = 0; i < 5; i++) {
            pix(c, x - 22 + i * 10, y - 15, 5, 30, '#c29964');
            if (season(state.tick) !== 'winter') pix(c, x - 22 + i * 10, y - 13, 5, 22, '#a5b55e');
          }
        } else {
          pix(c, x - 22, y - 14, 44, 30, '#c0a276');
          pix(
            c,
            x - 25,
            y - 24,
            50,
            15,
            b.kind === 'granary' ? '#9b6248' : b.kind === 'hall' ? '#736d8a' : '#b6a16a',
          );
          pix(c, x - 20, y - 29, 40, 8, '#dfc89b');
          pix(c, x - 5, y + 1, 10, 15, '#614d3a');
          pix(c, x + 10, y - 6, 7, 7, '#e8ce87');
          if (b.kind === 'granary')
            for (let i = 0; i < Math.ceil(village.food / 17); i++)
              pix(c, x - 19 + i * 8, y + 7, 6, 7, '#e2c074');
        }
      }
      c.font = 'bold 13px system-ui';
      c.textAlign = 'center';
      c.fillStyle = '#263e2a';
      c.fillText(village.name, village.x, village.y - 38);
    }
    for (const i of state.culture.institutions) {
      const { x, y } = i.marker;
      pix(c, x - 8, y + 5, 16, 5, '#53594a');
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
    for (const b of [...state.beings].filter(alive).sort((a, b) => a.y - b.y)) {
      const selectedBeing = b.id === selected;
      if (selectedBeing) {
        c.strokeStyle = '#f9e5a8';
        c.lineWidth = 2;
        c.beginPath();
        c.ellipse(b.x, b.y + 11, 18, 10, 0, 0, Math.PI * 2);
        c.stroke();
      }
      const moving = b.intention && distanceSquared(b, b.intention.point) > 14 ** 2;
      const size = b.age < 12 ? 1.3 : 2;
      drawPortrait(
        c,
        b,
        b.x - 8 * size,
        b.y - 10 * size,
        size,
        moving ? Math.floor(state.tick / 7) % 2 : 0,
      );
      const creed = faith(state, b)?.creed;
      if (creed)
        pix(
          c,
          b.x + 10,
          b.y - 2,
          5,
          5,
          creed === 'open-hand' ? '#c67563' : creed === 'keepers' ? '#e5cc86' : '#a5a7d2',
        );
      if (b.intention && (!moving || selectedBeing)) {
        const symbol = {
          rest: 'z',
          forage: '•',
          share: '+',
          play: '♥',
          comfort: '♡',
          argue: '!',
          wander: '',
          eat: 'o',
          chop: '/',
          deposit: '▣',
          build: '‡',
          ritual: '✦',
          migrate: '→',
          trade: '⇄',
        }[b.intention.kind];
        if (symbol) {
          pix(c, b.x - 8, b.y - 31, 16, 12, '#f4e7cc');
          c.fillStyle = '#39483a';
          c.font = 'bold 11px monospace';
          c.textAlign = 'center';
          c.fillText(symbol, b.x, b.y - 21);
        }
      }
      c.textAlign = 'center';
      c.font = selectedBeing ? 'bold 12px system-ui' : '10px system-ui';
      c.fillStyle = '#293c2e';
      c.fillText(b.name, b.x, b.y + 19);
    }
    if (season(state.tick) === 'winter') {
      c.fillStyle = '#ccdbe550';
      c.fillRect(0, 0, WORLD_SIZE.x, WORLD_SIZE.y);
    }
    const cycle = (state.tick % DAY_TICKS) / DAY_TICKS;
    if (cycle > 0.76) {
      c.fillStyle = `rgba(43,54,83,${Math.min(0.24, (cycle - 0.76) * 1.1)})`;
      c.fillRect(0, 0, WORLD_SIZE.x, WORLD_SIZE.y);
    }
    c.restore();
  }
}
