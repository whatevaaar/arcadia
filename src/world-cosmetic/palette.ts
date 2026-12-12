// Arcadia — the cozy-pixel palette (ADR-0015). Render-only cosmetic constants.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// A warm, legible "cozy terrarium" palette (the chosen art direction, proxied by
// docs/mockups/cozy-pixel.svg). These are presentation constants only; they are
// not referenced by the sim and do not affect determinism.

import { Biome } from './terrain.js';

/** Two-tone fills per biome: [base, highlight]. The renderer dithers between
 * them by elevation for a painted (not flat) look. */
export const BIOME_COLORS: Readonly<Record<Biome, readonly [string, string]>> = {
  [Biome.Water]: ['#4f9fd6', '#6fb6e6'],
  [Biome.Coast]: ['#e4cf8e', '#f0e0a8'],
  [Biome.Meadow]: ['#8fc866', '#a6d877'],
  [Biome.Forest]: ['#5aa65a', '#6fbf6a'],
  [Biome.Rock]: ['#9a9488', '#b4afa0'],
};

/** Shoreline ink color drawn where land meets water. */
export const SHORE_INK = '#3f86bd';

/** Prop colors by kind index (tree trunk/leaf, rock, reed, flower). */
export const PROP_COLORS = {
  treeTrunk: '#7a5230',
  treeLeafA: '#3f9a4e',
  treeLeafB: '#5bbd63',
  treeLeafHi: '#9be7a0',
  rockBase: '#8c867a',
  rockHi: '#a8a295',
  reed: '#4e9b54',
  flowerA: '#e8637f',
  flowerB: '#f0c860',
} as const;

/** Creature outline/shadow ink and eye colors (shared across sprites). */
export const CREATURE_INK = '#2b2a33';
export const CREATURE_EYE = '#ffffff';
export const CREATURE_PUPIL = '#2b2a33';

/** Settlement building palette (walls/roofs for the camp→aldea→ciudad cluster). */
export const BUILDING = {
  wall: '#efd8a6',
  wallShade: '#d8bf8a',
  roofA: '#c7584a',
  roofB: '#a8422f',
  door: '#7a5230',
  stone: '#cfc3b0',
} as const;

/** Banner/flag gold accent and pole. */
export const BANNER_GOLD = '#f4d35e';
export const BANNER_POLE = '#5a4326';
