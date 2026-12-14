// Arcadia — pure heraldry helpers (Wave 4 Tier 0, ADR-0004/0016).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The shared shield/sigil catalogue + the deterministic clan crest. These are PURE
// (no RNG / no clock): same id → same params, and the drawing helpers are total
// over any sigil/division index (taken mod the catalogue). No canvas output asserted
// (that is a presentation concern) — we exercise the paths over a counting stub.

import { describe, it, expect } from 'vitest';
import {
  crestForClan,
  drawShield,
  drawSigil,
  starPath,
  SIGIL_SHAPE_COUNT,
  DIVISION_PATTERN_COUNT,
} from '../src/render/heraldry.js';
import { bannerForPolity } from '../src/sim/polity.js';

describe('crestForClan (pure, deterministic)', () => {
  it('returns the same emblem params for the same id', () => {
    expect(crestForClan(7)).toEqual(crestForClan(7));
    expect(crestForClan(0)).toEqual(crestForClan(0));
  });

  it('keeps sigil/division within the catalogue ranges for many ids', () => {
    for (let id = 0; id < 200; id++) {
      const c = crestForClan(id);
      expect(c.hue).toBeGreaterThanOrEqual(0);
      expect(c.hue).toBeLessThan(360);
      expect(c.accentHue).toBeGreaterThanOrEqual(0);
      expect(c.accentHue).toBeLessThan(360);
      expect(c.sigil).toBeGreaterThanOrEqual(0);
      expect(c.sigil).toBeLessThan(SIGIL_SHAPE_COUNT);
      expect(c.division).toBeGreaterThanOrEqual(0);
      expect(c.division).toBeLessThan(DIVISION_PATTERN_COUNT);
    }
  });

  it('distinguishes a clan crest hue from its same-id polity banner (distinct offset)', () => {
    // The offsets differ (polity 97, crest 211), so same id → different field hue.
    expect(crestForClan(3).hue).not.toBeCloseTo(bannerForPolity(3).hue, 5);
  });

  it('spreads hues across ids (not all clustered)', () => {
    const hues = [0, 1, 2, 3, 4].map((id) => crestForClan(id).hue);
    const unique = new Set(hues.map((h) => Math.round(h)));
    expect(unique.size).toBe(hues.length);
  });
});

describe('drawShield / drawSigil (total over the catalogue, no throw)', () => {
  it('draws every sigil shape and every division without throwing', () => {
    const ctx = countingCtx();
    for (let sigil = 0; sigil < SIGIL_SHAPE_COUNT + 2; sigil++) {
      for (let division = 0; division < DIVISION_PATTERN_COUNT + 2; division++) {
        drawShield(ctx.ctx, 10, 10, 16, 20, { hue: 120, accentHue: 300, sigil, division });
      }
    }
    expect(ctx.calls.fill).toBeGreaterThan(0);
    expect(ctx.calls.stroke).toBeGreaterThan(0);
  });

  it('drawSigil tolerates negative / out-of-range indices (modular)', () => {
    const ctx = countingCtx();
    expect(() => drawSigil(ctx.ctx, 0, 0, 4, -1, '#fff')).not.toThrow();
    expect(() => drawSigil(ctx.ctx, 0, 0, 4, 999, '#fff')).not.toThrow();
  });

  it('starPath traces a closed path (moveTo once, lineTo the rest)', () => {
    const ctx = countingCtx();
    starPath(ctx.ctx, 0, 0, 5, 5);
    expect(ctx.calls.moveTo).toBe(1);
    expect(ctx.calls.lineTo).toBe(9); // 2*points - 1
    expect(ctx.calls.closePath).toBe(1);
  });
});

/** A CanvasRenderingContext2D stub that counts the draw calls we care about. */
function countingCtx(): {
  ctx: CanvasRenderingContext2D;
  calls: Record<string, number>;
} {
  const calls: Record<string, number> = {
    fill: 0,
    stroke: 0,
    moveTo: 0,
    lineTo: 0,
    closePath: 0,
  };
  const bump = (k: string) => (): void => {
    calls[k] = (calls[k] ?? 0) + 1;
  };
  const noop = (): void => {};
  const ctx = {
    set fillStyle(_v: string) {},
    get fillStyle() {
      return '';
    },
    set strokeStyle(_v: string) {},
    get strokeStyle() {
      return '';
    },
    set lineWidth(_v: number) {},
    get lineWidth() {
      return 1;
    },
    beginPath: noop,
    closePath: bump('closePath'),
    moveTo: bump('moveTo'),
    lineTo: bump('lineTo'),
    arc: noop,
    rect: noop,
    quadraticCurveTo: noop,
    fillRect: noop,
    fill: bump('fill'),
    stroke: bump('stroke'),
    save: noop,
    restore: noop,
    clip: noop,
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}
