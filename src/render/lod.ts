// Arcadia — semantic level-of-detail (LOD) thresholds + culling (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PURE, RENDER-TIME presentation logic (ADR-0016). The camera can zoom from a
// macro overview (realm borders + names, cities, beings as dots/aggregated) to a
// near view (full creature detail + glyphs). This module turns a zoom level into
// a discrete, SMOOTH-by-construction LOD band and supplies offscreen CULLING, so
// the renderers stay at 60fps across zoom levels at hundreds of beings.
//
// Lives in src/render/** (presentation only): no sim access, no mutation. The
// thresholds are a pure function of zoom and are unit-tested (tests/lod.test.ts).
// "Smooth, hysteresis-free" means a single monotonic mapping zoom→band with no
// per-frame state, so there is no flicker at the boundary (one zoom → one band).

/** Minimum and maximum camera zoom (pixels per world unit) the camera clamps to. */
export const MIN_ZOOM = 0.12;
export const MAX_ZOOM = 6;

/** The semantic detail band the renderer should draw at. */
export const enum LodBand {
  /** Far: macro map — realm borders + names, cities, beings as aggregated dots. */
  Macro = 0,
  /** Mid: beings as simple shapes, labels thinned, settlements as markers. */
  Mid = 1,
  /** Near: full creature detail, eyes, glyphs, faith emblems, crowns. */
  Detail = 2,
}

/** The zoom at/under which we are in Macro; at/over `midZoom` we are in Detail. */
export const MACRO_MAX_ZOOM = 0.42;
export const DETAIL_MIN_ZOOM = 0.95;

/**
 * Map a camera zoom to a semantic LOD band (pure, monotonic → no hysteresis).
 * A single zoom always yields the same band, so there is no oscillation at the
 * boundary: the mapping itself is the stable decision.
 */
export function lodBandForZoom(zoom: number): LodBand {
  if (zoom <= MACRO_MAX_ZOOM) return LodBand.Macro;
  if (zoom >= DETAIL_MIN_ZOOM) return LodBand.Detail;
  return LodBand.Mid;
}

/** Convenience predicates (readability at call sites). */
export function showsCreatureDetail(zoom: number): boolean {
  return lodBandForZoom(zoom) === LodBand.Detail;
}
export function showsBeingDots(zoom: number): boolean {
  return lodBandForZoom(zoom) === LodBand.Macro;
}
export function showsFloatingGlyphs(zoom: number): boolean {
  // Glyphs only read when beings are at least simple shapes; hide them at macro.
  return lodBandForZoom(zoom) !== LodBand.Macro;
}

/** A clamped zoom value within [MIN_ZOOM, MAX_ZOOM]. */
export function clampZoom(zoom: number): number {
  return zoom < MIN_ZOOM ? MIN_ZOOM : zoom > MAX_ZOOM ? MAX_ZOOM : zoom;
}

/** An axis-aligned view rectangle in WORLD coordinates (for culling). */
export interface ViewBounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/**
 * Compute the world-space rectangle currently visible for a camera + viewport.
 * `margin` (in world units) expands the rect so entities just offscreen are not
 * popped (e.g. their glyphs/labels). Pure.
 */
export function computeViewBounds(
  centerX: number,
  centerY: number,
  zoom: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = 0,
): ViewBounds {
  const halfW = viewportWidth / 2 / zoom;
  const halfH = viewportHeight / 2 / zoom;
  return {
    minX: centerX - halfW - margin,
    minY: centerY - halfH - margin,
    maxX: centerX + halfW + margin,
    maxY: centerY + halfH + margin,
  };
}

/** Whether a world-space point (with a small radius) is within the view bounds. */
export function isVisible(x: number, y: number, radius: number, b: ViewBounds): boolean {
  return (
    x + radius >= b.minX && x - radius <= b.maxX && y + radius >= b.minY && y - radius <= b.maxY
  );
}
