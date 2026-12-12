// Arcadia — semantic LOD thresholds + culling + camera transform (Tanda 1, ADR-0016).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Pure, hysteresis-free zoom→band mapping + view-bounds culling, and the pure
// world↔screen / zoom-toward-cursor math the camera controller uses. No canvas.

import { describe, it, expect } from 'vitest';
import {
  lodBandForZoom,
  LodBand,
  showsCreatureDetail,
  showsBeingDots,
  showsFloatingGlyphs,
  clampZoom,
  computeViewBounds,
  isVisible,
  MIN_ZOOM,
  MAX_ZOOM,
  MACRO_MAX_ZOOM,
  DETAIL_MIN_ZOOM,
} from '../src/render/lod.js';
import {
  worldToScreen,
  screenToWorld,
  zoomTowardPoint,
  fitZoom,
} from '../src/app/camera-controller.js';

describe('lodBandForZoom (monotonic, hysteresis-free)', () => {
  it('maps far zoom to Macro, near zoom to Detail, between to Mid', () => {
    expect(lodBandForZoom(MACRO_MAX_ZOOM)).toBe(LodBand.Macro);
    expect(lodBandForZoom(MACRO_MAX_ZOOM - 0.1)).toBe(LodBand.Macro);
    expect(lodBandForZoom(DETAIL_MIN_ZOOM)).toBe(LodBand.Detail);
    expect(lodBandForZoom(DETAIL_MIN_ZOOM + 1)).toBe(LodBand.Detail);
    expect(lodBandForZoom((MACRO_MAX_ZOOM + DETAIL_MIN_ZOOM) / 2)).toBe(LodBand.Mid);
  });

  it('is a pure function of zoom (same zoom → same band, no state)', () => {
    for (const z of [0.1, 0.42, 0.5, 0.95, 2, 6]) {
      expect(lodBandForZoom(z)).toBe(lodBandForZoom(z));
    }
  });

  it('predicates agree with the band', () => {
    expect(showsBeingDots(0.2)).toBe(true);
    expect(showsCreatureDetail(2)).toBe(true);
    expect(showsFloatingGlyphs(0.2)).toBe(false);
    expect(showsFloatingGlyphs(2)).toBe(true);
  });
});

describe('clampZoom', () => {
  it('clamps to [MIN_ZOOM, MAX_ZOOM]', () => {
    expect(clampZoom(0)).toBe(MIN_ZOOM);
    expect(clampZoom(1000)).toBe(MAX_ZOOM);
    expect(clampZoom(1)).toBe(1);
  });
});

describe('culling (computeViewBounds + isVisible)', () => {
  it('a centered point is visible; a far point is culled', () => {
    const b = computeViewBounds(500, 500, 1, 800, 600);
    expect(isVisible(500, 500, 2, b)).toBe(true);
    expect(isVisible(5000, 5000, 2, b)).toBe(false);
  });

  it('the margin keeps just-offscreen entities visible', () => {
    const b = computeViewBounds(0, 0, 1, 100, 100, 30);
    // 60 is 10px beyond the half-width of 50, but within the 30px margin.
    expect(isVisible(60, 0, 1, b)).toBe(true);
  });
});

describe('camera transform (world↔screen)', () => {
  const cam = { centerX: 400, centerY: 300, zoom: 2 };
  it('world→screen→world round-trips', () => {
    const screen = worldToScreen(450, 320, cam, 800, 600);
    const world = screenToWorld(screen.x, screen.y, cam, 800, 600);
    expect(world.x).toBeCloseTo(450, 6);
    expect(world.y).toBeCloseTo(320, 6);
  });

  it('the camera center maps to the viewport center', () => {
    const s = worldToScreen(400, 300, cam, 800, 600);
    expect(s.x).toBeCloseTo(400, 6);
    expect(s.y).toBeCloseTo(300, 6);
  });
});

describe('zoomTowardPoint', () => {
  it('keeps the cursor over the same world point after zooming', () => {
    const cam = { centerX: 400, centerY: 300, zoom: 1 };
    const sx = 600;
    const sy = 200;
    const worldBefore = screenToWorld(sx, sy, cam, 800, 600);
    const next = zoomTowardPoint(cam, 2.5, sx, sy, 800, 600);
    const worldAfter = screenToWorld(sx, sy, next, 800, 600);
    expect(worldAfter.x).toBeCloseTo(worldBefore.x, 6);
    expect(worldAfter.y).toBeCloseTo(worldBefore.y, 6);
  });
});

describe('fitZoom', () => {
  it('fits the world into the viewport within zoom clamps', () => {
    const z = fitZoom(1200, 800, 800, 600);
    expect(z).toBeGreaterThanOrEqual(MIN_ZOOM);
    expect(z).toBeLessThanOrEqual(MAX_ZOOM);
    // Fitting a 1200-wide world into 800px should be < 1 px/unit.
    expect(z).toBeLessThan(1);
  });
});
