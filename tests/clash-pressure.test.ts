// Arcadia — clash incompatibility + drought/abundance tint (Tanda 1, ADR-0016).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Pure presentation derivations: a [0,1] incompatibility from gene/belief
// distance (the clash glyph), and the cosmetic drought/abundance terrain tint.

import { describe, it, expect } from 'vitest';
import {
  incompatibility,
  doesClash,
  meanAbsDistance,
  CLASH_THRESHOLD,
} from '../src/render/clash.js';
import {
  pressureTint,
  targetTintAmount,
  tintToCss,
  MAX_TINT_ALPHA,
} from '../src/world-cosmetic/pressure-tint.js';

describe('meanAbsDistance', () => {
  it('is 0 for identical vectors and 1 for opposite ones', () => {
    expect(meanAbsDistance([0.2, 0.8], [0.2, 0.8])).toBe(0);
    expect(meanAbsDistance([0, 0, 0], [1, 1, 1])).toBe(1);
  });
});

describe('incompatibility + doesClash', () => {
  const same = {
    genesA: [0.5, 0.5],
    genesB: [0.5, 0.5],
    beliefsA: [0.5, 0.5],
    beliefsB: [0.5, 0.5],
    aggressionA: 0.5,
    aggressionB: 0.5,
  };
  it('identical beings do not clash', () => {
    expect(incompatibility(same)).toBe(0);
    expect(doesClash(same)).toBe(false);
  });

  it('opposite, aggressive beings clash', () => {
    const opp = {
      genesA: [0, 0, 0, 0],
      genesB: [1, 1, 1, 1],
      beliefsA: [0, 0, 0, 0],
      beliefsB: [1, 1, 1, 1],
      aggressionA: 1,
      aggressionB: 1,
    };
    expect(incompatibility(opp)).toBeGreaterThan(CLASH_THRESHOLD);
    expect(doesClash(opp)).toBe(true);
  });

  it('aggression amplifies the same distance', () => {
    const calm = {
      genesA: [0.2, 0.2],
      genesB: [0.8, 0.8],
      beliefsA: [0.3, 0.3],
      beliefsB: [0.7, 0.7],
      aggressionA: 0,
      aggressionB: 0,
    };
    const fierce = { ...calm, aggressionA: 1, aggressionB: 1 };
    expect(incompatibility(fierce)).toBeGreaterThan(incompatibility(calm));
  });

  it('stays within [0,1]', () => {
    const v = incompatibility({
      genesA: [0, 0],
      genesB: [1, 1],
      beliefsA: [0, 0],
      beliefsB: [1, 1],
      aggressionA: 1,
      aggressionB: 1,
    });
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(1);
  });
});

describe('pressureTint (drought browns / abundance greens)', () => {
  it('no pressure → a transparent overlay', () => {
    const t = pressureTint('none');
    expect(t.overlay.a).toBe(0);
    expect(t.saturation).toBe(1);
  });

  it('drought is a desaturating brown wash', () => {
    const t = pressureTint('drought');
    expect(t.overlay.r).toBeGreaterThan(t.overlay.b); // warm/brown
    expect(t.saturation).toBeLessThan(1); // desaturated
    expect(t.overlay.a).toBeCloseTo(MAX_TINT_ALPHA, 6);
  });

  it('abundance is a saturating green wash', () => {
    const t = pressureTint('abundance');
    expect(t.overlay.g).toBeGreaterThan(t.overlay.r); // green dominant
    expect(t.saturation).toBeGreaterThan(1); // more saturated
  });

  it('amount eases the overlay alpha linearly', () => {
    const half = pressureTint('drought', 0.5);
    const full = pressureTint('drought', 1);
    expect(half.overlay.a).toBeCloseTo(full.overlay.a * 0.5, 6);
  });

  it('targetTintAmount is 1 when active, 0 when none', () => {
    expect(targetTintAmount('drought')).toBe(1);
    expect(targetTintAmount('abundance')).toBe(1);
    expect(targetTintAmount('none')).toBe(0);
  });

  it('tintToCss produces a valid rgba string', () => {
    expect(tintToCss(pressureTint('drought'))).toMatch(/^rgba\(\d+, \d+, \d+, [\d.]+\)$/);
  });
});
