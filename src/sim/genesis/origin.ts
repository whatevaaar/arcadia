import { Rng } from '../../engine/prng.js';
import type { Economy } from './economy.js';
import type { Point } from './model.js';

export const ORIGIN_PREFIX = 'g2-';
interface Origin {
  name: string;
  village: string;
  food: number;
  wood: number;
  foodSites: readonly Point[];
  woodSites: readonly Point[];
  premise: string;
}

const ORIGINS: readonly Origin[] = [
  {
    name: 'La despensa distante',
    village: 'La Hondonada',
    food: 28,
    wood: 3,
    foodSites: [
      { x: 220, y: 165 },
      { x: 720, y: 175 },
      { x: 735, y: 490 },
      { x: 220, y: 490 },
    ],
    woodSites: [
      { x: 175, y: 175 },
      { x: 780, y: 435 },
      { x: 725, y: 120 },
    ],
    premise: 'Las reservas dan un respiro, pero la comida silvestre queda lejos del fogón.',
  },
  {
    name: 'La arboleda',
    village: 'El Robledal',
    food: 12,
    wood: 11,
    foodSites: [
      { x: 275, y: 240 },
      { x: 645, y: 180 },
      { x: 600, y: 420 },
      { x: 300, y: 440 },
    ],
    woodSites: [
      { x: 390, y: 190 },
      { x: 610, y: 390 },
      { x: 620, y: 180 },
    ],
    premise: 'Hay madera para empezar a construir, pero deberán cuidar las reservas de comida.',
  },
  {
    name: 'Los frutos del claro',
    village: 'La Linde',
    food: 13,
    wood: 0,
    foodSites: [
      { x: 375, y: 245 },
      { x: 590, y: 230 },
      { x: 590, y: 405 },
      { x: 380, y: 410 },
    ],
    woodSites: [
      { x: 165, y: 125 },
      { x: 815, y: 520 },
      { x: 790, y: 110 },
    ],
    premise: 'Los frutos crecen cerca del fogón; conseguir madera exige alejarse del hogar.',
  },
];

/** Legacy links keep their exact old economy; new versioned seeds opt into the new origins. */
export function originForSeed(seed: string): Origin | undefined {
  if (!seed.startsWith(ORIGIN_PREFIX)) return undefined;
  return Rng.fromSeed(seed + '/origin').pick(ORIGINS);
}

export function applyOrigin(economy: Economy, seed: string): Economy {
  const origin = originForSeed(seed);
  if (!origin) return economy;
  const village = economy.villages[0]!;
  village.name = origin.village;
  village.food = Math.min(20, Math.ceil(origin.food * (economy.harvestScale ?? 1)));
  village.wood = origin.wood;
  for (const site of economy.sites) {
    const point =
      site.kind === 'food' ? origin.foodSites[site.id - 1] : origin.woodSites[site.id - 5];
    if (point) Object.assign(site, point);
  }
  return economy;
}
