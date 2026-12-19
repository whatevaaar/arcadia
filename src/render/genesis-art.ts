import { policyOf } from '../sim/genesis/society.js';
// Original illustrated miniature artwork. No external assets or simulation mutations.
import { Rng } from '../engine/prng.js';
import { alive, distanceSquared } from '../sim/genesis/model.js';
import type { Being, GenesisState, Point, SceneSubject } from '../sim/genesis/model.js';
import { season } from '../sim/genesis/economy.js';
import type { Building, Village } from '../sim/genesis/economy.js';
import { drySeason, frostActive } from '../sim/genesis/stories.js';

export const px = (
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void => {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};
const INK = '#302c32';
const COLORS = [
  ['#c48752', '#f4d59b', '#88543f', '#49676a'],
  ['#99b6ca', '#eef2d3', '#526a86', '#b45a4f'],
  ['#9ba25e', '#e4dca0', '#5c6941', '#b35e50'],
  ['#c98279', '#f6c8a1', '#865052', '#527a7b'],
  ['#9b7da9', '#e4bee0', '#665374', '#dab36a'],
  ['#6cac9a', '#bbe5c4', '#3c706e', '#c78757'],
  ['#dba94d', '#ffe2a0', '#8a6434', '#657d7c'],
  ['#b67861', '#f2bf9a', '#774637', '#81965c'],
] as const;
export function beingColor(b: Being): string {
  return (COLORS[b.hue % 8] ?? COLORS[0])[0];
}
export function drawBeing(
  c: CanvasRenderingContext2D,
  b: SceneSubject,
  x: number,
  y: number,
  s: number,
  frame = 0,
): void {
  const size = b.age < 4 ? 0.54 : b.age < 12 ? 0.72 : b.age < 18 ? 0.88 : 1;
  x += 12 * s * (1 - size);
  y += 22 * s * (1 - size);
  s *= size;
  const [base, light, shade, cloth] = COLORS[b.hue % 8] ?? COLORS[0];
  const p = (a: number, z: number, w: number, h: number, t: string) =>
    px(c, x + a * s, y + z * s, w * s, h * s, t);
  const young = b.age < 12,
    old = b.age > 80,
    sick = b.health < 45 || b.hunger > 88,
    rest = b.intention?.kind === 'rest';
  const bob = rest ? 1 : frame % 2,
    head = young ? 0 : -1,
    wide = b.appearance % 4 === 3;
  p(3, 21, 18, 2, '#292b3150');
  // Legs, coat, scarf, hands. Children have a rounder profile; elders a silver shawl.
  p(7, 19 - bob, 4, 3, INK);
  p(14, 18 + bob, 4, 3, INK);
  p(6, 13, 13, 7, INK);
  p(7, 13, 11, 6, old ? '#a5aaa6' : cloth);
  p(8, 14, 4, 4, light);
  p(3, 13 + bob, 4, 4, shade);
  p(18, 13 - bob, 4, 4, shade);
  if (b.appearance % 4 === 0) {
    p(4, 1 + bob, 5, 7, INK);
    p(15, 1 + bob, 5, 7, INK);
    p(5, 2 + bob, 3, 4, light);
    p(16, 2 + bob, 3, 4, light);
  }
  if (b.appearance % 4 === 1) {
    p(2, 5 + bob, 5, 5, shade);
    p(18, 5 + bob, 5, 5, shade);
    p(10, 0 + bob, 5, 5, INK);
    p(11, 1 + bob, 3, 4, light);
  }
  if (b.appearance % 4 === 2) {
    p(6, 0 + bob, 4, 7, INK);
    p(14, 0 + bob, 4, 7, INK);
    p(7, 1 + bob, 2, 4, light);
    p(15, 1 + bob, 2, 4, light);
  }
  if (wide) {
    p(1, 5 + bob, 6, 5, INK);
    p(18, 5 + bob, 6, 5, INK);
    p(2, 6 + bob, 4, 3, light);
    p(19, 6 + bob, 4, 3, light);
  }
  p(5 + head, 4 + bob, 15 - head * 2, 11, INK);
  p(6 + head, 5 + bob, 13 - head * 2, 9, base);
  p(8, 5 + bob, 8, 2, light);
  p(7, 11 + bob, 11, 3, light);
  const eyes = rest || sick ? 1 : young ? 3 : 2;
  p(8, 8 + bob, 2, eyes, INK);
  p(15, 8 + bob, 2, eyes, INK);
  if (young && !sick && !rest) {
    p(8, 8 + bob, 1, 1, '#fff8dd');
    p(15, 8 + bob, 1, 1, '#fff8dd');
  }
  p(11, 11 + bob, 2, 1, shade);
  if (sick || b.mood < 35) {
    p(10, 13 + bob, 1, 1, INK);
    p(14, 13 + bob, 1, 1, INK);
    p(11, 12 + bob, 3, 1, INK);
  } else if (b.mood > 60) {
    p(10, 12 + bob, 1, 1, INK);
    p(11, 13 + bob, 3, 1, INK);
    p(14, 12 + bob, 1, 1, INK);
  } else p(11, 13 + bob, 3, 1, INK);
  // Keepsakes are personal silhouettes, retained throughout life.
  switch (b.person.keepsake % 8) {
    case 0:
      p(4, 4 + bob, 6, 2, '#b95642');
      p(4, 6 + bob, 3, 5, '#b95642');
      break;
    case 1:
      p(16, 4 + bob, 4, 4, '#dcb45f');
      p(17, 5 + bob, 2, 2, '#fff0b3');
      break;
    case 2:
      p(8, 14, 10, 2, '#b95d50');
      p(15, 16, 3, 5, '#b95d50');
      break;
    case 3:
      p(4, 6 + bob, 4, 2, '#e6cd85');
      p(5, 5 + bob, 2, 4, '#e6cd85');
      break;
    case 4:
      p(10, 2 + bob, 8, 3, '#556c82');
      p(8, 5 + bob, 12, 2, '#556c82');
      break;
    case 5:
      p(17, 10 + bob, 4, 4, '#f0b16a');
      p(18, 11 + bob, 2, 2, '#7b5949');
      break;
    case 6:
      p(6, 15, 4, 5, '#74543f');
      p(7, 16, 2, 2, '#e3c383');
      break;
    case 7:
      p(10, 2 + bob, 3, 4, '#e9c579');
      p(12, 1 + bob, 3, 3, '#a86450');
      break;
  }
  if (b.person.grief.length) p(6, 15, 12, 2, '#4f4658');
  if (b.age > 80) {
    p(8, 7 + bob, 2, 1, '#e6e0d0');
    p(15, 7 + bob, 2, 1, '#e6e0d0');
  }
  if (
    b.intention?.kind === 'share' ||
    b.intention?.kind === 'eat' ||
    (b.food > 0 && b.intention?.kind === 'forage')
  ) {
    p(18, 14, 5, 4, '#8f533e');
    p(19, 14, 3, 3, '#d89d52');
    p(20, 12, 2, 2, '#77965f');
  } else if (b.intention?.kind === 'build' || b.intention?.kind === 'chop') {
    p(20, 8 - bob, 2, 10, '#806046');
    p(18, 7 - bob, 6, 3, '#b8b7a2');
  } else if (b.intention?.kind === 'trade' || b.wood > 0) {
    p(17, 13, 6, 7, '#79553f');
    p(18, 14, 4, 2, '#d6b17a');
  }
  if (sick) {
    p(7, 10 + bob, 2, 1, '#a56b6b');
    p(16, 10 + bob, 2, 1, '#a56b6b');
  }
}
export type Landscape = 'spring' | 'summer' | 'autumn' | 'winter' | 'dry' | 'frost';
export function landscape(s: GenesisState): Landscape {
  return frostActive(s) ? 'frost' : drySeason(s) ? 'dry' : season(s.tick);
}
const LAND: Record<Landscape, readonly string[]> = {
  spring: ['#73885c', '#7f9364', '#8b9c70', '#496a54', '#b5c48a', '#e6d5a1'],
  summer: ['#788b56', '#84965e', '#93a16a', '#4d7147', '#aab87c', '#eed39a'],
  autumn: ['#918055', '#a59160', '#beaa70', '#91623f', '#d1b97b', '#ebbd75'],
  winter: ['#a3b5ad', '#bdc8ba', '#d7dfce', '#516d68', '#e9ead9', '#ffffff'],
  dry: ['#a5855d', '#ba9968', '#c8ae7e', '#795d40', '#d2b887', '#6a6647'],
  frost: ['#899e8e', '#9eada0', '#bbbfae', '#5a7364', '#d0d4c3', '#e4e5cf'],
};
export function paintLandscape(
  c: CanvasRenderingContext2D,
  seed: string,
  weather: Landscape,
  width: number,
  height: number,
): void {
  const [base, mid, highlight, wood, grass, flowers] = LAND[weather]!;
  const rng = Rng.fromSeed(seed + '/diorama');
  px(c, 0, 0, width, height, base!);
  // Irregular overlapping patches, not tile-by-tile white noise.
  for (let i = 0; i < 170; i++) {
    const x = rng.nextInt(0, width),
      y = rng.nextInt(0, height),
      w = rng.nextInt(30, 110),
      h = rng.nextInt(15, 53);
    const tone = i % 3 === 0 ? highlight! : mid!;
    px(c, x + 8, y, w - 16, h, tone);
    px(c, x, y + 5, w, h - 10, tone);
    px(c, x + 15, y - 4, w - 30, 4, tone);
  }
  for (let i = 0; i < 480; i++) {
    const x = rng.nextInt(6, width - 6),
      y = rng.nextInt(6, height - 6);
    px(c, x, y, 2, 4, grass!);
    px(c, x - 3, y + 2, 2, 2, grass!);
    if (i % 14 === 0) px(c, x + 2, y - 1, 3, 3, flowers!);
  }
  // Windbreaks and a stream at the edge, away from the actual settlement locations.
  for (let i = 0; i < 13; i++) {
    const y = i * 52;
    px(c, 0, y, 14 + (i % 3) * 8, 57, '#4a777b');
    px(c, 4, y + 11, 7, 2, '#c5d8cc');
  }
  for (let i = 0; i < 57; i++) {
    const x = rng.nextInt(35, width - 30),
      y = rng.nextInt(20, height - 20);
    if (x > 120 && x < 840 && y > 110 && y < 560) continue;
    const h = rng.nextInt(22, 46),
      w = rng.nextInt(27, 47);
    // Asymmetric clusters give the grove a leafy silhouette and visible trunk.
    px(c, x - w / 2, y + 8, w + 8, 10, '#333b3150');
    px(c, x - 4, y - 4, 8, 18, '#6d513b');
    px(c, x - 2, y + 1, 3, 12, '#9f7751');
    px(c, x - w / 2 + 4, y - h + 8, w - 8, h - 2, wood!);
    px(c, x - w / 2, y - h + 14, w, h - 15, wood!);
    px(c, x - w / 2 + 8, y - h + 3, w - 16, 12, wood!);
    px(c, x - w / 2 + 5, y - h + 8, w - 12, h / 2, mid!);
    px(c, x - w / 2 + 9, y - h + 4, w - 21, 9, grass!);
    px(c, x - w / 2 + 2, y - h + 17, w / 2, 9, mid!);
    px(c, x + 4, y - h + 15, w / 2 - 7, 12, mid!);
    px(c, x - w / 2 + 7, y - h + 11, 8, 3, highlight!);
    px(c, x + 1, y - h + 14, 8, 3, highlight!);
    if (weather === 'winter' || weather === 'frost')
      px(c, x - w / 2 + 5, y - h, w - 10, 5, '#eef0df');
  }
  for (let i = 0; i < 23; i++) {
    const x = rng.nextInt(50, width - 30),
      y = rng.nextInt(30, height - 30);
    px(c, x, y, 11, 5, '#666b61');
    px(c, x + 1, y - 3, 8, 4, '#b3b5a2');
  }
}
export function paintBuilding(
  c: CanvasRenderingContext2D,
  s: GenesisState,
  v: Village,
  b: Building,
): void {
  const x = b.x,
    y = b.y,
    p = (a: number, z: number, w: number, h: number, col: string) => px(c, x + a, y + z, w, h, col);
  const deserted = v.abandoned !== null,
    winter = landscape(s) === 'winter' || landscape(s) === 'frost';
  p(-29, 13, 58, 10, '#34372e55');
  if (b.status === 'ruined') {
    p(-20, 2, 42, 11, '#756d5d');
    p(-17, -13, 6, 24, '#8c7d64');
    p(12, -7, 9, 19, '#9c8c72');
    p(-3, 4, 11, 5, '#c6b79b');
    return;
  }
  if (b.status === 'planned') {
    const n = b.labor / b.required;
    p(-24, -17, 48, 34, '#a78961');
    p(-23, -15, 4, 31, '#5c4838');
    p(19, -15, 4, 31, '#5c4838');
    for (let i = 0; i < Math.ceil(n * 5); i++) p(-18 + i * 8, -15, 4, 29, '#c8b28c');
    p(-21, 19, 42, 4, '#604c39');
    p(-21, 19, 42 * n, 4, '#e9c97d');
    return;
  }
  if (deserted) p(-30, 19, 60, 3, '#746d61');
  if (b.kind === 'hearth') {
    p(-17, -5, 34, 16, '#6d6557');
    p(-13, -9, 26, 20, '#b4a68b');
    p(-9, -5, 18, 12, '#584639');
    p(-6, -13, 13, 18, deserted ? '#726452' : '#c67842');
    if (!deserted) p(-3, -17 + (Math.floor(s.tick / 8) % 3), 6, 16, '#f5d881');
    p(-14, 11, 9, 5, '#926946');
    return;
  }
  if (b.kind === 'farm') {
    p(-32, -23, 64, 45, '#5e4a38');
    p(-30, -21, 60, 41, '#99744e');
    const site = s.economy.sites.find((p) => p.building === b.id);
    const abundance = (site?.amount ?? 0) / (site?.capacity ?? 1);
    const irrigation = s.civilization.knowledge.some((k) => k.village === v.id);
    for (let i = 0; i < 6; i++) {
      p(-25 + i * 9, -18, 4, 35, '#664c36');
      for (let j = 0; j < Math.ceil(abundance * 6); j++)
        p(-27 + i * 9, -16 + j * 5, 7, 4, winter ? '#b5ba9a' : '#779c5f');
    }
    if (irrigation) {
      p(-31, 19, 61, 3, '#75a9a2');
      p(-31, -20, 3, 40, '#75a9a2');
    }
    p(-36, -25, 4, 49, '#b6a17d');
    p(32, -25, 4, 49, '#b6a17d');
    return;
  }
  if (b.kind === 'granary') {
    p(-22, -14, 44, 30, '#7e593d');
    p(-20, -12, 40, 26, '#c7a475');
    p(-20, -12, 4, 26, '#6a4a34');
    p(16, -12, 4, 26, '#6a4a34');
    p(-2, -12, 4, 26, '#6a4a34');
    p(-26, -21, 52, 11, '#794a3b');
    p(-19, -28, 38, 9, '#a86b4d');
    p(-14, -30, 28, 4, winter ? '#e2e6d3' : '#d09b68');
    p(-10, 2, 20, 14, '#4b3e32');
    for (let i = 0; i < Math.ceil(v.food / 14); i++) {
      p(-23 + i * 9, 12, 8, 8, '#9c744b');
      p(-22 + i * 9, 11, 6, 5, '#e5c68a');
    }
    return;
  }
  if (b.kind === 'shelter') {
    p(-25, -5, 50, 25, '#8f644f');
    p(-21, -10, 42, 28, '#d1ac78');
    p(-30, -15, 60, 9, '#77674a');
    p(-23, -23, 46, 9, '#a99a65');
    p(-13, -31, 26, 8, '#c8b77e');
    p(-10, -32, 20, 4, winter ? '#f2f0d9' : '#d5c28a');
    p(-6, 2, 12, 16, '#564437');
    p(-19, 0, 8, 8, '#f2d491');
    p(12, 0, 8, 8, '#7b9a98');
    return;
  }
  if (b.kind === 'workshop') {
    p(-25, -12, 50, 32, '#5f5650');
    p(-22, -10, 44, 27, '#b69268');
    p(-28, -22, 56, 12, '#73666b');
    p(-17, -31, 34, 10, '#96918d');
    p(13, -36, 10, 15, '#575251');
    p(-16, 2, 28, 15, '#49433e');
    p(-12, 6, 19, 6, '#c48e52');
    p(0, 2, 5, 10, '#d8ccab');
    p(17, 11, 9, 6, '#6d5946');
    return;
  }
  // Communal hall: tall gable, two warm windows, banner and steps.
  p(-28, -15, 56, 34, '#79573e');
  p(-25, -13, 50, 31, '#cbaa81');
  p(-32, -22, 64, 12, '#4f596b');
  p(-24, -31, 48, 11, '#6b7990');
  p(-12, -38, 24, 9, '#8d9aab');
  p(-8, -39, 16, 5, winter ? '#ece9d4' : '#b7b6a0');
  p(-9, -1, 18, 20, '#584a3c');
  p(-21, -6, 10, 9, '#ebc77e');
  p(11, -6, 10, 9, '#ebc77e');
  p(
    -4,
    -18,
    8,
    12,
    policyOf(v) === 'memory' ? '#b398cf' : policyOf(v) === 'reserve' ? '#d5b55b' : '#c16d50',
  );
  p(-15, 19, 30, 4, '#9e8a70');
}

/** Screen-space decluttering: live subjects get a small deterministic offset,
 * without altering their authoritative world coordinates. */
export function layoutBeings(
  beings: readonly Being[],
  selected: number | null,
): Map<number, Point> {
  const out = new Map<number, Point>();
  const ordered = beings
    .filter(alive)
    .sort((a, b) => Number(b.id === selected) - Number(a.id === selected) || a.id - b.id);
  for (const b of ordered) {
    let point: Point = { x: b.x, y: b.y };
    for (let attempt = 0; attempt < 36; attempt++) {
      if ([...out.values()].every((p) => distanceSquared(p, point) >= 27 ** 2)) break;
      const radius = 16 + Math.floor(attempt / 8) * 13;
      const angle = ((attempt % 8) * Math.PI) / 4;
      point = {
        x: Math.max(12, Math.min(948, b.x + Math.cos(angle) * radius)),
        y: Math.max(12, Math.min(628, b.y + Math.sin(angle) * radius)),
      };
    }
    out.set(b.id, point);
  }
  return out;
}
