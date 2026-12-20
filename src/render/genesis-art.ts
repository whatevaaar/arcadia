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
export type BeingPose =
  | 'sleep'
  | 'grief'
  | 'hungry'
  | 'offer'
  | 'work'
  | 'play'
  | 'travel'
  | 'calm'
  | 'quiet'
  | 'warm'
  | 'craft'
  | 'comfort'
  | 'company'
  | 'argument'
  | 'guarded';
const ACTION_POSE: Partial<Record<NonNullable<SceneSubject['intention']>['kind'], BeingPose>> = {
  rest: 'sleep',
  share: 'offer',
  comfort: 'comfort',
  build: 'work',
  chop: 'work',
  forage: 'work',
  play: 'play',
  migrate: 'travel',
  trade: 'travel',
  argue: 'argument',
  refuse: 'guarded',
};
export function beingPose(b: SceneSubject): BeingPose {
  if (b.health < 45 || b.hunger >= 85) return 'hungry';
  if (b.person.grief.length || b.intention?.reason === 'memorial') return 'grief';
  if (b.intention?.reason === 'quiet-moment') return 'quiet';
  if (b.intention?.reason === 'hearth-moment') return 'warm';
  if (b.intention?.reason === 'craft-moment') return 'craft';
  if (b.intention?.reason === 'company-moment') return 'company';
  return ACTION_POSE[b.intention?.kind ?? 'wander'] ?? 'calm';
}
type SpritePixel = (x: number, y: number, w: number, h: number, color: string) => void;

function bodyProportions(morph: number) {
  const broad = morph === 3 || morph === 6;
  const skinny = morph === 2 || morph === 5;
  const left = broad ? 2 : skinny ? 7 : 5;
  const width = broad ? 20 : skinny ? 11 : 15;
  const coatLeft = broad ? 4 : skinny ? 9 : 6;
  const coatWidth = broad ? 16 : skinny ? 8 : 12;
  return { broad, skinny, left, width, coatLeft, coatWidth };
}

interface SpritePaint {
  p: SpritePixel;
  b: SceneSubject;
  pose: BeingPose;
  frame: number;
  morph: number;
  bob: number;
  crouch: number;
  palette: readonly [string, string, string, string];
  shape: ReturnType<typeof bodyProportions>;
}

function drawBody({
  p,
  b,
  pose,
  frame,
  crouch,
  palette: [, light, , cloth],
  shape: { coatLeft, coatWidth },
}: SpritePaint): void {
  p(2, 21, 20, 2, '#292b3150');
  p(coatLeft, 18, 4, pose === 'sleep' ? 2 : 4 - (frame % 2), INK);
  p(coatLeft + coatWidth - 4, 18 + (frame % 2), 4, pose === 'sleep' ? 2 : 4 - (frame % 2), INK);
  p(coatLeft, 12 + crouch, coatWidth, 8 - crouch, INK);
  p(
    coatLeft + 1,
    13 + crouch,
    coatWidth - 2,
    6 - crouch,
    b.age > 80 || pose === 'grief' ? '#75697a' : cloth,
  );
  p(coatLeft + 2, 14 + crouch, 3, 3, light);
}

function drawSilhouette({ p, morph, bob, palette: [base, light, shade] }: SpritePaint): void {
  // Inherited silhouettes: ear, crest and body proportions change the outline.
  if (morph === 0) {
    p(3, 1 + bob, 6, 8, INK);
    p(15, 1 + bob, 6, 8, INK);
    p(4, 2 + bob, 4, 5, light);
    p(16, 2 + bob, 4, 5, light);
  } else if (morph === 1) {
    p(11, -1 + bob, 4, 7, INK);
    p(12, 0 + bob, 2, 5, light);
    p(1, 6 + bob, 7, 4, shade);
    p(17, 6 + bob, 6, 4, shade);
  } else if (morph === 2) {
    p(8, -2 + bob, 3, 11, INK);
    p(15, -2 + bob, 3, 11, INK);
    p(9, -1 + bob, 1, 7, light);
    p(16, -1 + bob, 1, 7, light);
  } else if (morph === 4) {
    p(1, 0 + bob, 7, 7, INK);
    p(16, 0 + bob, 7, 7, INK);
    p(3, 1 + bob, 4, 5, light);
    p(17, 1 + bob, 4, 5, light);
  } else if (morph === 5) {
    p(3, 2 + bob, 5, 11, INK);
    p(16, 2 + bob, 5, 11, INK);
    p(4, 3 + bob, 3, 7, shade);
    p(17, 3 + bob, 3, 7, shade);
  } else if (morph === 6) {
    p(1, 3 + bob, 22, 5, INK);
    p(3, 1 + bob, 5, 5, base);
    p(16, 1 + bob, 5, 5, base);
  } else if (morph === 7) {
    p(3, 5 + bob, 5, 6, shade);
    p(17, 5 + bob, 5, 6, shade);
    p(8, -2 + bob, 8, 7, INK);
    p(10, -1 + bob, 4, 5, light);
  } else {
    p(0, 5 + bob, 5, 8, INK);
    p(19, 5 + bob, 5, 8, INK);
    p(1, 6 + bob, 3, 5, light);
    p(20, 6 + bob, 3, 5, light);
  }
}

function drawEyesAndHead({
  p,
  pose,
  frame,
  bob,
  palette: [base, light],
  shape: { skinny, broad, left, width },
}: SpritePaint): number {
  const top = skinny ? 2 : broad ? 6 : 4;
  p(left, top + bob, width, 13 - top + 4, INK);
  p(left + 1, top + 1 + bob, width - 2, 15 - top, base);
  p(left + 3, top + 1 + bob, width - 6, 2, light);
  p(left + 2, 11 + bob, width - 4, 3, light);
  const blink = pose === 'sleep' || pose === 'grief' || pose === 'quiet' || frame === 3;
  const eyeX = skinny ? 9 : broad ? 6 : 8;
  const eyeR = skinny ? 14 : broad ? 16 : 15;
  p(eyeX, 8 + bob, 2, blink ? 1 : 3, INK);
  p(eyeR, 8 + bob, 2, blink ? 1 : 3, INK);
  if (!blink && pose !== 'hungry') {
    p(eyeX, 8 + bob, 1, 1, '#fff8dd');
    p(eyeR, 8 + bob, 1, 1, '#fff8dd');
  }
  return eyeR;
}

function drawExpression(
  { p, b, pose, bob, palette: [, , shade] }: SpritePaint,
  eyeR: number,
): void {
  p(11, 11 + bob, 2, 1, shade);
  if (pose === 'grief' || pose === 'hungry' || b.mood < 35) {
    p(10, 14 + bob, 1, 1, INK);
    p(14, 14 + bob, 1, 1, INK);
    p(11, 13 + bob, 3, 1, INK);
    if (pose === 'grief') p(eyeR + 1, 10 + bob, 1, 3, '#9ac6d1');
  } else if (pose === 'play' || b.mood > 60) {
    p(10, 12 + bob, 1, 1, INK);
    p(11, 13 + bob, 3, 1, INK);
    p(14, 12 + bob, 1, 1, INK);
  } else p(11, 13 + bob, 3, 1, INK);
}

function drawKeepsake({ p, b, bob, crouch }: SpritePaint): void {
  // Personal keepsakes are large, stable silhouettes across childhood and adulthood.
  switch (b.person.keepsake % 8) {
    case 0:
      p(3, 4 + bob, 5, 3, '#c95a48');
      p(3, 7 + bob, 2, 5, '#c95a48');
      break;
    case 1:
      p(16, 3 + bob, 5, 5, '#dcb45f');
      p(17, 4 + bob, 2, 2, '#fff0b3');
      break;
    case 2:
      p(5, 15 + crouch, 14, 2, '#bf594d');
      p(15, 17 + crouch, 4, 4, '#bf594d');
      break;
    case 3:
      p(4, 5 + bob, 5, 2, '#f0cd80');
      p(5, 4 + bob, 2, 5, '#f0cd80');
      break;
    case 4:
      p(5, 1 + bob, 14, 4, '#526b83');
      p(3, 5 + bob, 18, 2, '#526b83');
      break;
    case 5:
      p(17, 9 + bob, 5, 5, '#e9a460');
      p(18, 10 + bob, 2, 2, '#7b5949');
      break;
    case 6:
      p(4, 14 + crouch, 5, 6, '#74543f');
      p(5, 15 + crouch, 3, 3, '#e3c383');
      break;
    case 7:
      p(10, 0 + bob, 4, 5, '#e9c579');
      p(13, 1 + bob, 3, 3, '#a86450');
      break;
  }
}

function drawArms({
  p,
  pose,
  frame,
  crouch,
  palette: [, , shade],
  shape: { coatLeft, coatWidth },
}: SpritePaint): void {
  const arm =
    pose === 'play'
      ? 10 - (frame % 2) * 3
      : pose === 'offer'
        ? 13
        : pose === 'work'
          ? 12 - (frame % 2) * 3
          : 14 + crouch;
  const gesture = socialGesture(pose, frame, arm);
  p(Math.max(0, coatLeft - 3), gesture[0], 4, 4, shade);
  p(Math.min(20, coatLeft + coatWidth - 1), gesture[1], 4, 4, shade);
}

function socialGesture(pose: BeingPose, frame: number, neutral: number): [number, number] {
  if (pose === 'comfort') return [14, 11];
  if (pose === 'company') return [14, 9 - (frame % 2)];
  if (pose === 'argument') return [9 + (frame % 2), 12];
  if (pose === 'guarded') return [12, 12];
  return [neutral, neutral];
}

function drawHeldItem({ p, b, pose, frame }: SpritePaint): void {
  if (pose === 'craft') {
    p(18, 14, 5, 5, '#a7774e');
    p(19, 15, 3, 2, '#f4d59b');
    p(22, 11, 1, 5, '#d6d2bf');
  } else if (pose === 'warm') {
    p(9, 17, 6, 2, '#ecae67');
    p(10, 16, 4, 1, '#f9d899');
  } else if (pose === 'offer' || b.intention?.kind === 'eat') {
    p(19, 12, 4, 4, '#8f533e');
    p(20, 12, 3, 3, '#edbd71');
    p(21, 10, 2, 2, '#77965f');
  } else if (pose === 'work' && b.intention?.kind !== 'forage') {
    p(21, 7 + (frame % 2) * 3, 2, 10, '#806046');
    p(18, 6 + (frame % 2) * 3, 6, 3, '#d3d2be');
  } else if (pose === 'travel' || b.wood > 0) {
    p(18, 12, 6, 8, '#79553f');
    p(19, 13, 4, 2, '#d6b17a');
  }
}

export function drawBeing(
  c: CanvasRenderingContext2D,
  b: SceneSubject,
  x: number,
  y: number,
  s: number,
  frame = 0,
  pose = beingPose(b),
): void {
  const size = b.age < 4 ? 0.57 : b.age < 12 ? 0.76 : b.age < 18 ? 0.9 : 1;
  x += 12 * s * (1 - size);
  y += 22 * s * (1 - size);
  s *= size;
  const palette = COLORS[b.hue % 8] ?? COLORS[0];
  const p = (a: number, z: number, w: number, h: number, t: string) =>
    px(c, x + a * s, y + z * s, w * s, h * s, t);
  const morph = b.appearance % 8;
  const crouch = pose === 'sleep' ? 4 : pose === 'grief' || pose === 'hungry' ? 2 : 0;
  // The same idle frame has a stable individual rhythm, even in the cast.
  const idleFrame = pose === 'calm' ? (frame + (b.id % 3)) % 4 : frame;
  const bob = crouch - (pose === 'play' ? frame % 3 : idleFrame % 2);
  const sprite = { p, b, pose, frame, morph, bob, crouch, palette, shape: bodyProportions(morph) };
  drawBody(sprite);
  drawSilhouette(sprite);
  const eyeR = drawEyesAndHead(sprite);
  drawExpression(sprite, eyeR);
  drawKeepsake(sprite);
  drawArms(sprite);
  drawHeldItem(sprite);
  if (pose === 'hungry') {
    p(7, 11 + bob, 2, 1, '#ad7371');
    p(16, 11 + bob, 2, 1, '#ad7371');
  }
}
export type Landscape = 'spring' | 'summer' | 'autumn' | 'winter' | 'dry' | 'frost';
export function landscape(s: GenesisState): Landscape {
  const current = season(s.tick);
  // A failed harvest does not turn winter into a second autumn.
  return frostActive(s)
    ? 'frost'
    : current === 'winter'
      ? 'winter'
      : drySeason(s)
        ? 'dry'
        : current;
}
const LAND: Record<Landscape, readonly string[]> = {
  spring: ['#73885c', '#7f9364', '#8b9c70', '#496a54', '#b5c48a', '#e6d5a1'],
  summer: ['#788b56', '#84965e', '#93a16a', '#4d7147', '#aab87c', '#eed39a'],
  autumn: ['#918055', '#a59160', '#beaa70', '#91623f', '#d1b97b', '#ebbd75'],
  winter: ['#b9c7ce', '#cbd7dc', '#e4ebea', '#425f65', '#f2f5ef', '#ffffff'],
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
  style?: { roof: string; trim: string; crisis: boolean; abandoned: boolean; recovering?: boolean },
): void {
  const x = b.x,
    y = b.y,
    p = (a: number, z: number, w: number, h: number, col: string) => px(c, x + a, y + z, w, h, col);
  const deserted = style?.abandoned ?? v.abandoned !== null,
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
  const roof = style?.recovering ? '#77776c' : style?.roof;
  const trim = style?.recovering ? '#a4a18d' : style?.trim;
  const windowColor = deserted || style?.crisis || style?.recovering ? '#6c6a62' : '#ebc77e';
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
    p(-26, -21, 52, 11, roof ?? '#794a3b');
    p(-19, -28, 38, 9, roof ?? '#a86b4d');
    p(-14, -30, 28, 4, winter ? '#e2e6d3' : (trim ?? '#d09b68'));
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
    p(-30, -15, 60, 9, roof ?? '#77674a');
    p(-23, -23, 46, 9, roof ?? '#a99a65');
    p(-13, -31, 26, 8, trim ?? '#c8b77e');
    p(-10, -32, 20, 4, winter ? '#f2f0d9' : '#d5c28a');
    p(-6, 2, 12, 16, '#564437');
    p(-19, 0, 8, 8, windowColor);
    if (style?.recovering) {
      p(-20, 2, 10, 2, '#a38b69');
      p(-20, 6, 10, 2, '#a38b69');
    }
    p(12, 0, 8, 8, deserted || style?.crisis ? '#6c6a62' : '#7b9a98');
    return;
  }
  if (b.kind === 'workshop') {
    p(-25, -12, 50, 32, '#5f5650');
    p(-22, -10, 44, 27, '#b69268');
    p(-28, -22, 56, 12, roof ?? '#73666b');
    p(-17, -31, 34, 10, trim ?? '#96918d');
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
  p(-32, -22, 64, 12, roof ?? '#4f596b');
  p(-24, -31, 48, 11, roof ?? '#6b7990');
  p(-12, -38, 24, 9, trim ?? '#8d9aab');
  p(-8, -39, 16, 5, winter ? '#ece9d4' : '#b7b6a0');
  p(-9, -1, 18, 20, '#584a3c');
  p(-21, -6, 10, 9, windowColor);
  p(11, -6, 10, 9, windowColor);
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
