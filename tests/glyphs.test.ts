// Arcadia — event→glyph mapping + glyph pool (Tanda 1, ADR-0016).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Pure mapping of event kinds / actions to ephemeral glyph specs, + the pooled
// glyph layer's spawn/retire bookkeeping. No canvas output tested.

import { describe, it, expect } from 'vitest';
import { EventKind } from '../src/sim/events.js';
import {
  glyphForEvent,
  glyphForAction,
  archetypeIcon,
  needIcon,
  dominantNeedIndex,
  NEED_ICONS,
  CLASH_GLYPH,
} from '../src/render/glyphs.js';
import { GlyphLayer } from '../src/render/glyph-layer.js';
import { NEED_KEYS } from '../src/sim/genes.js';

describe('glyphForEvent', () => {
  it('maps the core life/faith/war beats to the right pictographs', () => {
    expect(glyphForEvent(EventKind.Reproduction)?.char).toBe('❤');
    expect(glyphForEvent(EventKind.DeathStarvation)?.char).toBe('☠');
    expect(glyphForEvent(EventKind.Schism)?.char).toBe('⚡');
    expect(glyphForEvent(EventKind.PolityCrowned)?.char).toBe('♔');
    expect(glyphForEvent(EventKind.WarDeclared)?.char).toBe('⚔');
    expect(glyphForEvent(EventKind.IdeologySpreads)?.char).toBe('🙏');
  });

  it('marks dramatic beats dramatic and quiet ones not', () => {
    expect(glyphForEvent(EventKind.WarDeclared)?.dramatic).toBe(true);
    expect(glyphForEvent(EventKind.Reproduction)?.dramatic).toBe(false);
  });

  it('returns null for structural events that should not float a glyph', () => {
    expect(glyphForEvent(EventKind.ClanJoined)).toBeNull();
    expect(glyphForEvent(EventKind.PolityClanLeft)).toBeNull();
  });

  it('is deterministic', () => {
    expect(glyphForEvent(EventKind.Birth)).toEqual(glyphForEvent(EventKind.Birth));
  });
});

describe('glyphForAction (affect cues)', () => {
  it('maps flee → ❗ and rest → 💤, else null for a non-affect action', () => {
    expect(glyphForAction('flee')?.char).toBe('❗');
    expect(glyphForAction('rest')?.char).toBe('💤');
    expect(glyphForAction('wander')).toBeNull();
  });

  it('maps the Wave 4 vocabulary (eat/forage/socialize/mate) to distinct glyphs', () => {
    expect(glyphForAction('eat')?.char).toBe('🍴');
    expect(glyphForAction('forage')?.char).toBe('🌿');
    expect(glyphForAction('socialize')?.char).toBe('💬');
    // Courting: both seekMate and reproduce surface the soft heart cue.
    expect(glyphForAction('seekMate')?.char).toBe('❦');
    expect(glyphForAction('reproduce')?.char).toBe('❦');
  });

  it('gives every affect action a non-empty char and a positive ttl', () => {
    for (const a of ['flee', 'rest', 'eat', 'forage', 'socialize', 'seekMate', 'reproduce']) {
      const spec = glyphForAction(a);
      expect(spec).not.toBeNull();
      expect(spec?.char.length ?? 0).toBeGreaterThan(0);
      expect(spec?.ttlMs ?? 0).toBeGreaterThan(0);
    }
  });

  it('is deterministic for the same action', () => {
    expect(glyphForAction('eat')).toEqual(glyphForAction('eat'));
  });
});

describe('dominantNeedIndex + needIcon', () => {
  it('has one icon per need, aligned to NEED_KEYS length', () => {
    expect(NEED_ICONS.length).toBe(NEED_KEYS.length);
  });

  it('returns the argmax index over the need vector above the floor', () => {
    // hunger(0) rest(1) safety(2) reproduction(3) belonging(4) status(5)
    expect(dominantNeedIndex([0.9, 0.1, 0.2, 0.0, 0.1, 0.0])).toBe(0);
    expect(dominantNeedIndex([0.1, 0.1, 0.1, 0.1, 0.1, 0.95])).toBe(5);
  });

  it('returns -1 when nothing presses above the floor (content being)', () => {
    expect(dominantNeedIndex([0.1, 0.2, 0.3, 0.4, 0.5, 0.4])).toBe(-1);
  });

  it('breaks ties toward the lowest need index (deterministic)', () => {
    // hunger and safety equally pressing → hunger (lower index) wins.
    expect(dominantNeedIndex([0.8, 0.0, 0.8, 0.0, 0.0, 0.0])).toBe(0);
  });

  it('maps an index to a non-empty icon, and out-of-range to empty', () => {
    expect(needIcon(0).length).toBeGreaterThan(0);
    expect(needIcon(-1)).toBe('');
    expect(needIcon(99)).toBe('');
  });

  it('is deterministic', () => {
    const v = [0.6, 0.7, 0.2, 0.1, 0.0, 0.0];
    expect(dominantNeedIndex(v)).toBe(dominantNeedIndex(v));
  });
});

describe('archetypeIcon', () => {
  it('returns an icon per key and a fallback for unknown', () => {
    expect(archetypeIcon('zealot')).toBe('☀');
    expect(archetypeIcon('warlord')).toBe('⚔');
  });
});

describe('GlyphLayer pool', () => {
  it('tracks active glyphs and retires them past their ttl', () => {
    const layer = new GlyphLayer();
    const spec = { char: '❤', hue: 340, ttlMs: 1000, dramatic: false };
    expect(layer.activeCount()).toBe(0);
    layer.spawn(spec, 10, 20, 0);
    expect(layer.activeCount()).toBe(1);
    // A no-op draw with a stub ctx to force retirement bookkeeping past ttl.
    const ctx = stubCtx();
    layer.draw(ctx, { centerX: 0, centerY: 0, zoom: 2 }, 0, 0, 2000);
    expect(layer.activeCount()).toBe(0);
  });

  it('clear() empties the pool', () => {
    const layer = new GlyphLayer();
    layer.spawn(CLASH_GLYPH, 0, 0, 0);
    layer.clear();
    expect(layer.activeCount()).toBe(0);
  });

  it('bounds the number of simultaneous glyphs to the pool size', () => {
    const layer = new GlyphLayer();
    const spec = { char: '★', hue: 48, ttlMs: 100000, dramatic: false };
    for (let i = 0; i < 1000; i++) layer.spawn(spec, i, i, 0);
    expect(layer.activeCount()).toBeLessThanOrEqual(256);
  });
});

/** A minimal CanvasRenderingContext2D stub that ignores all draw calls. */
function stubCtx(): CanvasRenderingContext2D {
  const noop = (): void => {};
  return {
    set globalAlpha(_v: number) {},
    get globalAlpha() {
      return 1;
    },
    set font(_v: string) {},
    get font() {
      return '';
    },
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
    set textAlign(_v: string) {},
    get textAlign() {
      return 'start';
    },
    set textBaseline(_v: string) {},
    get textBaseline() {
      return 'alphabetic';
    },
    fillText: noop,
    strokeText: noop,
  } as unknown as CanvasRenderingContext2D;
}
