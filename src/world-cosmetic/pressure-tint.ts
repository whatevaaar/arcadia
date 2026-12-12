// Arcadia — cosmetic Director-pressure terrain tint (drought/abundance) (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PURELY COSMETIC (ADR-0016). The sim already injects seeded drought/abundance as
// a hashed mechanic (ADR-0014); this module ONLY changes how the world LOOKS: the
// terrain BROWNS during a drought and GREENS during an abundance, read from the
// projection-only `pressure` field on the read-model. It never feeds back into
// the sim and is not hashed.
//
// Lives in src/world-cosmetic/** (outside the sim/determinism path). It is a pure
// color transform (unit-tested, tests/pressure-tint.test.ts). The *target*
// intensity is a pure function of the pressure key; the renderer eases toward it
// with its own real clock (allowed in render/cosmetic), so the shift is gradual.

/** The active pressure, as projected on the read-model. */
export type PressureKey = 'none' | 'drought' | 'abundance';

/**
 * A terrain tint: a hue rotation + saturation/lightness scale the renderer applies
 * over the whole biome map. `amount` in [0,1] lets the renderer ease the effect
 * in/out with its own clock without this module needing any state.
 */
export interface TerrainTint {
  /** An overlay RGBA the renderer composites over the terrain (0 alpha = off). */
  readonly overlay: { r: number; g: number; b: number; a: number };
  /** A saturation multiplier hint in ~[0.6,1.4] (desaturate in drought). */
  readonly saturation: number;
}

/** The fully-applied tint target for each pressure key (amount = 1). */
const DROUGHT_OVERLAY = { r: 150, g: 95, b: 40 }; // warm brown wash
const ABUNDANCE_OVERLAY = { r: 70, g: 165, b: 70 }; // lush green wash

/** The peak overlay alpha a pressure tint reaches at full intensity. */
export const MAX_TINT_ALPHA = 0.32;

/**
 * Compute the cosmetic terrain tint for a pressure key at a given `amount` in
 * [0,1] (the renderer's eased intensity). `none` returns a transparent overlay
 * (no tint). Pure; deterministic.
 */
export function pressureTint(pressure: PressureKey, amount = 1): TerrainTint {
  const a = amount < 0 ? 0 : amount > 1 ? 1 : amount;
  if (pressure === 'drought') {
    return {
      overlay: { ...DROUGHT_OVERLAY, a: MAX_TINT_ALPHA * a },
      saturation: 1 - 0.35 * a,
    };
  }
  if (pressure === 'abundance') {
    return {
      overlay: { ...ABUNDANCE_OVERLAY, a: MAX_TINT_ALPHA * 0.85 * a },
      saturation: 1 + 0.25 * a,
    };
  }
  return { overlay: { r: 0, g: 0, b: 0, a: 0 }, saturation: 1 };
}

/** The target amount [0,1] a pressure should ease toward (1 when active, else 0). */
export function targetTintAmount(pressure: PressureKey): number {
  return pressure === 'none' ? 0 : 1;
}

/** Format a tint overlay as a CSS rgba() string the renderer can fillStyle. */
export function tintToCss(tint: TerrainTint): string {
  const { r, g, b, a } = tint.overlay;
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a.toFixed(3)})`;
}
