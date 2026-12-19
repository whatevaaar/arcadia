import { alive, distanceSquared } from '../sim/genesis/model.js';
import type { GenesisState, Point } from '../sim/genesis/model.js';
import type { Village } from '../sim/genesis/economy.js';
import { policyOf, recentVillageLosses, catastropheUnrecovered } from '../sim/genesis/society.js';
import { px } from './genesis-art.js';

const STYLES = {
  commons: { path: '#c8b18a', roof: '#8f7658', trim: '#e2c794', ground: '#a69b7155' },
  reserve: { path: '#bda77b', roof: '#735144', trim: '#e6c16d', ground: '#a48b6555' },
  'mutual-aid': { path: '#d4bd8c', roof: '#537f70', trim: '#a8d6a2', ground: '#a5c18b66' },
  memory: { path: '#b1a8ad', roof: '#625b83', trim: '#cfbddd', ground: '#9d91b35e' },
} as const;

export function settlementLook(s: GenesisState, v: Village) {
  const residents = s.beings.filter((b) => alive(b) && b.home === v.id);
  const dead = s.beings.filter((b) => !alive(b) && b.home === v.id).length;
  const completed = v.buildings.filter((b) => b.status === 'complete').length;
  const food = v.food + residents.reduce((sum, b) => sum + b.food, 0);
  const starving = residents.filter((b) => b.hunger >= 72).length;
  const crisis =
    residents.length > 0 && (food < residents.length || starving > residents.length / 3);
  const recovering = residents.length === 1 || catastropheUnrecovered(s, v, residents.length);
  return {
    ...STYLES[policyOf(v)],
    policy: policyOf(v),
    completed,
    dead,
    mourning: recentVillageLosses(s, v) > 0,
    crisis,
    recovering,
    abandoned: residents.length === 0 || v.abandoned !== null,
    population: residents.length,
    food,
    paved: completed >= 4,
  };
}

/** Visible civic space reflects completed works, current distress and actual charter. */
export function paintSettlementGround(
  c: CanvasRenderingContext2D,
  s: GenesisState,
  v: Village,
): void {
  const look = settlementLook(s, v);
  const p = (x: number, y: number, w: number, h: number, color: string) =>
    px(c, v.x + x, v.y + y, w, h, color);
  const extent = look.paved ? 111 : look.completed >= 2 ? 75 : 36;
  const ground =
    look.abandoned || look.recovering ? '#77726288' : look.crisis ? '#8c674b88' : look.ground;
  p(-extent, -extent * 0.66, extent * 2, extent * 1.45, ground);
  p(-extent - 7, -extent * 0.44, extent * 2 + 14, extent, ground);
  if (look.paved) {
    // Paved public square, visibly distinct from the founders' camp.
    p(-38, -22, 76, 44, look.crisis ? '#a49379' : look.path);
    for (let row = 0; row < 4; row++)
      for (let col = 0; col < 7; col++)
        p(
          -35 + col * 10 + (row % 2) * 3,
          -19 + row * 10,
          8,
          7,
          row % 2 === 0 ? '#d1c1a0' : '#b9ac92',
        );
    p(-40, -24, 80, 3, look.trim);
    p(-40, 23, 80, 3, look.trim);
  }
  for (const b of v.buildings) {
    if (b.status !== 'complete' || b.kind === 'hearth' || b.kind === 'farm') continue;
    px(c, b.x - 31, b.y + 18, 62, 7, look.crisis ? '#947b66' : look.path);
  }
  if (look.recovering && !look.abandoned) {
    // Neglected square: non-resource tufts, chipped paving and boarded spaces.
    for (let i = 0; i < 12; i++) {
      const x = -extent + 8 + ((i * 29 + v.id * 7) % Math.max(12, extent * 2 - 16));
      const y = 38 + (i % 4) * 8;
      p(x, y, 3, 9, '#657055');
      p(x - 3, y + 4, 8, 3, '#88906b');
    }
  }
  if (look.mourning && !look.abandoned) {
    // Low black pennants and memorial candles mark a lived loss, not generic poverty.
    for (const dx of [-48, 48]) {
      p(dx, -25, 3, 39, '#58504b');
      p(dx + 3, -10, 15, 10, '#5a5064');
      p(dx + 3, -10, 15, 2, '#b6a2b9');
    }
    for (let i = 0; i < Math.min(look.dead, 6); i++) {
      p(-25 + i * 9, 27, 5, 7, '#d4c2a0');
      p(-24 + i * 9, 24, 3, 3, '#f5c96c');
    }
  }
  if (look.crisis) {
    // Empty baskets / dry furrows are not extra resources: they signal depleted stores.
    for (let i = 0; i < 3; i++) {
      p(-41 + i * 10, 34, 7, 6, '#604c3d');
      p(-40 + i * 10, 35, 5, 3, '#aa9271');
    }
  }
}

/** Keep individual memorials legible without relocating the historical death event. */
export function graveLayout(s: GenesisState): Map<number, Point> {
  const points = new Map<number, Point>();
  for (const b of s.beings.filter((b) => !alive(b))) {
    let point = { x: b.x, y: b.y };
    for (let i = 0; i < 64; i++) {
      if ([...points.values()].every((other) => distanceSquared(other, point) >= 16 ** 2)) break;
      const a = (i * Math.PI) / 4,
        radius = 14 + Math.floor(i / 8) * 12;
      point = {
        x: Math.max(8, Math.min(952, b.x + Math.cos(a) * radius)),
        y: Math.max(8, Math.min(632, b.y + Math.sin(a) * radius)),
      };
    }
    points.set(b.id, point);
  }
  return points;
}
