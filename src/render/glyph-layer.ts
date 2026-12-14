// Arcadia — the ephemeral floating-glyph layer: pooled + animated (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// RENDER-TIME ONLY (ADR-0016). It owns a POOL of floating glyph instances spawned
// from the sim event stream (via glyphForEvent) and from affect cues (flee/rest,
// clashes). Each glyph floats up + fades over its ttl, driven by the renderer's
// OWN real clock (allowed in src/render/**, ADR-0002/0004) — never sim state. The
// pool bounds allocations so hundreds of glyphs stay at 60fps.
//
// The app pushes spawn requests (it knows which events are new + where their
// subjects are); the active renderer calls {@link GlyphLayer.draw} each frame with
// the camera. Glyphs anchor to a WORLD position so they track the camera.

import type { Camera } from './renderer.js';
import type { GlyphSpec } from './glyphs.js';
import { showsFloatingGlyphs } from './lod.js';

/** One live floating glyph instance (pooled). */
interface GlyphInstance {
  active: boolean;
  char: string;
  hue: number;
  worldX: number;
  worldY: number;
  /** Real-clock ms when it was spawned. */
  bornMs: number;
  ttlMs: number;
  dramatic: boolean;
  /** A small per-glyph horizontal drift so a burst does not stack. */
  driftX: number;
}

/** The maximum number of simultaneous glyphs (pool size). */
const POOL_SIZE = 256;

export class GlyphLayer {
  private readonly pool: GlyphInstance[] = [];
  private cursor = 0;

  constructor() {
    for (let i = 0; i < POOL_SIZE; i++) {
      this.pool.push({
        active: false,
        char: '',
        hue: -1,
        worldX: 0,
        worldY: 0,
        bornMs: 0,
        ttlMs: 0,
        dramatic: false,
        driftX: 0,
      });
    }
  }

  /**
   * Spawn a glyph at a world position (reusing the oldest pool slot if full). The
   * caller passes the current real-clock `nowMs` so the layer needs no clock of
   * its own and stays trivially testable.
   */
  spawn(spec: GlyphSpec, worldX: number, worldY: number, nowMs: number): void {
    const slot = this.pool[this.cursor] as GlyphInstance;
    this.cursor = (this.cursor + 1) % POOL_SIZE;
    slot.active = true;
    slot.char = spec.char;
    slot.hue = spec.hue;
    slot.worldX = worldX;
    slot.worldY = worldY;
    slot.bornMs = nowMs;
    slot.ttlMs = spec.ttlMs;
    slot.dramatic = spec.dramatic;
    // Deterministic-ish drift from the slot index so a burst fans out.
    slot.driftX = ((this.cursor % 7) - 3) * 2.2;
  }

  /** Number of currently-active glyphs (for tests / perf readouts). */
  activeCount(): number {
    let n = 0;
    for (const g of this.pool) if (g.active) n++;
    return n;
  }

  /** Clear all glyphs (on dispose / new world). */
  clear(): void {
    for (const g of this.pool) g.active = false;
    this.cursor = 0;
  }

  /**
   * Draw all active glyphs for the current frame. Expired glyphs are retired.
   * `originX/originY` map world→screen with the camera (same transform as the
   * renderers). Glyphs are hidden at macro zoom (they do not read as dots).
   */
  draw(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    originX: number,
    originY: number,
    nowMs: number,
  ): void {
    if (!showsFloatingGlyphs(camera.zoom)) {
      // Still retire expired glyphs so they do not pop back when zooming in.
      for (const g of this.pool) {
        if (g.active && nowMs - g.bornMs >= g.ttlMs) g.active = false;
      }
      return;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const g of this.pool) {
      if (!g.active) continue;
      const age = nowMs - g.bornMs;
      if (age >= g.ttlMs) {
        g.active = false;
        continue;
      }
      const t = age / g.ttlMs; // 0..1
      const rise = -22 * t; // float upward in screen px
      const alpha = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85; // ease in, fade out
      const sx = originX + g.worldX * camera.zoom + g.driftX;
      const sy = originY + g.worldY * camera.zoom + rise - 18;
      // Raised base floor (dramatic 26 / calm 19) so glyphs read without squinting,
      // with a MILD zoom scale (clamped) so they grow a little when zoomed in but
      // never balloon at macro, and a gentle breathe over the lifetime.
      const zoomScale = Math.max(0.9, Math.min(1.4, 0.8 + camera.zoom * 0.25));
      const base = g.dramatic ? 26 : 19;
      const size = base * (0.85 + 0.25 * (1 - t)) * zoomScale;
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.font = `${size.toFixed(0)}px 'Segoe UI Symbol', 'Segoe UI Emoji', system-ui, sans-serif`;
      // A soft dark halo/pill behind the glyph so it stays legible over any terrain,
      // plus a thicker dark stroke on the pictograph itself.
      const halo = size * 0.62;
      ctx.fillStyle = `rgba(14, 10, 18, ${(0.34 * ctx.globalAlpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, halo, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.strokeText(g.char, sx, sy);
      ctx.fillStyle = g.hue >= 0 ? `hsl(${g.hue.toFixed(0)}, 85%, 66%)` : '#ffffff';
      ctx.fillText(g.char, sx, sy);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
  }
}
