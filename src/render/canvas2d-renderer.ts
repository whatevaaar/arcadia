// Arcadia — the Canvas 2D rendering backend (v1).
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// ADR-0004: implements the Renderer interface over a <canvas>. It reads the
// WorldReadModel projection and interpolates entity positions between the prev
// and current snapshots. It never mutates sim state. The real clock is NOT used
// here for state — only `alpha` (passed in) drives interpolation.

import type {
  Camera,
  ColorMode,
  PickResult,
  Renderer,
  RenderOverlay,
  Viewport,
} from './renderer.js';
import type { RenderEntity, WorldReadModel } from './read-model.js';
import { DrawKind } from './read-model.js';
import { lodBandForZoom, LodBand, computeViewBounds, isVisible } from './lod.js';
import { drawRelationLines } from './relation-draw.js';
import { pressureTint, tintToCss } from '../world-cosmetic/pressure-tint.js';
import type { PressureKey } from '../world-cosmetic/pressure-tint.js';
import { dramaReaction } from '../world-cosmetic/drama-reaction.js';

const BACKGROUND = '#0a0e14'; // "scientific terrarium": dark background.
const GRID_COLOR = 'rgba(255, 255, 255, 0.04)';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Find an entity by id in a snapshot, or undefined. */
function findEntity(model: WorldReadModel, id: number): RenderEntity | undefined {
  for (const e of model.entities) {
    if (e.id === id) return e;
  }
  return undefined;
}

export class Canvas2DRenderer implements Renderer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private viewport: Viewport = { width: 0, height: 0, dpr: 1 };
  /** How beings are tinted (Phase 3 toggle; default clan hue + ideology ring). */
  private colorMode: ColorMode = 'clan';

  setColorMode(mode: ColorMode): void {
    this.colorMode = mode;
  }

  init(container: HTMLElement, viewport: Viewport): void {
    const canvas = document.createElement('canvas');
    canvas.className = 'arcadia-canvas';
    container.appendChild(canvas);
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.resize(viewport);
  }

  resize(viewport: Viewport): void {
    this.viewport = viewport;
    const canvas = this.canvas;
    if (canvas === null) return;
    canvas.width = Math.max(1, Math.floor(viewport.width * viewport.dpr));
    canvas.height = Math.max(1, Math.floor(viewport.height * viewport.dpr));
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
  }

  drawWorld(
    prev: WorldReadModel,
    current: WorldReadModel,
    camera: Camera,
    alpha: number,
    overlay?: RenderOverlay,
  ): void {
    const ctx = this.ctx;
    if (ctx === null) return;
    const { width, height, dpr } = this.viewport;

    // Reset transform and clear in device pixels.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, width, height);

    // Camera transform: world -> screen. Translate so the camera center maps to
    // the viewport center, then scale by zoom.
    const originX = width / 2 - camera.centerX * camera.zoom;
    const originY = height / 2 - camera.centerY * camera.zoom;
    const band = lodBandForZoom(camera.zoom);
    const bounds = computeViewBounds(
      camera.centerX,
      camera.centerY,
      camera.zoom,
      width,
      height,
      40,
    );

    this.drawGrid(ctx, current, camera, originX, originY);

    // Director's seeded pressure: a cosmetic drought/abundance tint (Datos too).
    if (overlay !== undefined && overlay.pressure !== 'none' && overlay.pressureAmount > 0) {
      const tint = pressureTint(overlay.pressure as PressureKey, overlay.pressureAmount);
      if (tint.overlay.a > 0) {
        ctx.fillStyle = tintToCss(tint);
        ctx.fillRect(
          originX,
          originY,
          current.worldWidth * camera.zoom,
          current.worldHeight * camera.zoom,
        );
      }
    }

    // Pass 0a: polity borders + banners (Phase 4), drawn UNDER clan tints as bold
    // outlined realms so a nation reads distinctly from its member clans.
    this.drawRealms(ctx, current, camera, originX, originY);

    // Pass 0b: clan territories (Phase 2), subtle tinted blobs with a centroid
    // label, so clans read as places on the map (inside their realm's border).
    this.drawTerritories(ctx, current, camera, originX, originY);

    // Pass 0c: war indicators (Phase 4): contested lines between warring realms.
    this.drawWars(ctx, current, camera, originX, originY);

    // On-demand relationship lines (under resources/beings) when following a being.
    if (overlay !== undefined && overlay.relationLines.length > 0) {
      drawRelationLines(ctx, overlay.relationLines, camera, originX, originY);
    }

    // Pass 1: resource nodes (drawn under beings). Squares, size/brightness by
    // fill level, so a depleted node reads dim and a full node glows. Culled +
    // hidden at macro zoom.
    if (band !== LodBand.Macro) {
      for (const entity of current.entities) {
        if (entity.kind !== DrawKind.Resource) continue;
        if (!isVisible(entity.x, entity.y, entity.radius + 4, bounds)) continue;
        const screenX = originX + entity.x * camera.zoom;
        const screenY = originY + entity.y * camera.zoom;
        const fill = 0.25 + entity.vitality * 0.75;
        const size = Math.max(2, entity.radius * camera.zoom * (0.6 + entity.vitality * 0.8));
        const light = 24 + entity.vitality * 34;
        ctx.fillStyle = `hsl(${entity.hue.toFixed(1)}, 55%, ${light.toFixed(0)}%)`;
        ctx.globalAlpha = fill;
        ctx.fillRect(screenX - size / 2, screenY - size / 2, size, size);
      }
      ctx.globalAlpha = 1;
    }

    // Pass 2: beings. Circles, interpolated position, brightness by health, with
    // a subtle "breathing" scale so they feel alive, and a ring for the Director
    // highlight. The breathing is a phase of (tick + alpha) per entity id — no
    // wall clock, so it stays within the render seam. Offscreen beings are culled.
    for (const entity of current.entities) {
      if (entity.kind !== DrawKind.Being) continue;
      if (!isVisible(entity.x, entity.y, entity.radius + 4, bounds)) continue;
      const before = findEntity(prev, entity.id);
      const x = before === undefined ? entity.x : lerp(before.x, entity.x, alpha);
      const y = before === undefined ? entity.y : lerp(before.y, entity.y, alpha);
      const r = before === undefined ? entity.radius : lerp(before.radius, entity.radius, alpha);

      const screenX = originX + x * camera.zoom;
      const screenY = originY + y * camera.zoom;
      // Breathing: tiny sinusoidal scale keyed to a per-entity phase.
      const phase = (current.tick + alpha) * 0.12 + entity.id * 0.7;
      const breathe = 1 + 0.08 * Math.sin(phase);
      const screenR = Math.max(1.4, r * camera.zoom * breathe);

      const light = 38 + entity.vitality * 34; // dimmer when unhealthy
      // Fill hue: clan hue by default; ideology hue under "color by ideology"
      // (marca = ideología); realm banner hue under "color by nation". Unaffiliated
      // beings keep their base hue in any mode.
      let fillHue = entity.hue;
      if (this.colorMode === 'ideology' && entity.ideologyHue >= 0) fillHue = entity.ideologyHue;
      else if (this.colorMode === 'nation' && entity.polityHue >= 0) fillHue = entity.polityHue;
      ctx.beginPath();
      ctx.arc(screenX, screenY, screenR, 0, Math.PI * 2);
      ctx.fillStyle = `hsl(${fillHue.toFixed(1)}, 72%, ${light.toFixed(0)}%)`;
      ctx.fill();

      // Ideology MARK: in clan mode, a thin secondary ring in the faith hue marks
      // a being's ideology WITHOUT losing clan readability (the fill stays clan).
      if (this.colorMode === 'clan' && entity.ideologyHue >= 0) {
        ctx.beginPath();
        ctx.arc(screenX, screenY, screenR + 2.2, 0, Math.PI * 2);
        ctx.strokeStyle = `hsla(${entity.ideologyHue.toFixed(1)}, 85%, 66%, 0.85)`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      if (entity.highlighted) {
        ctx.beginPath();
        ctx.arc(screenX, screenY, screenR + 4.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(92, 200, 255, 0.9)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // Pass 3: settlement/city markers (Phase 4), drawn OVER beings so a city
    // reads as a landmark. Size + shape grow with tier; a sacked settlement burns.
    this.drawSettlements(ctx, current, camera, originX, originY);

    // Pass 4: ephemeral event/affect/clash glyphs OVER everything (hidden at macro).
    if (overlay !== undefined) {
      const nowMs = performance.now();
      overlay.glyphs.draw(ctx, camera, originX, originY, nowMs);
    }

    // Pass 5: drama-reactive edge-vignette (war red / warm glow). Projection-only,
    // eased by the app's dramaAmount; the analytical Datos view gets the same mood
    // cue through the shared seam (no shake here — Datos stays steady).
    if (overlay !== undefined && overlay.dramaAmount > 0.001) {
      this.drawDramaVignette(ctx, width, height, overlay);
    }
  }

  /** Composite a drama-reactive edge-vignette over the whole viewport (war/warm). */
  private drawDramaVignette(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    overlay: RenderOverlay,
  ): void {
    const react = dramaReaction(overlay.featuredArcKey);
    if (react.mood === 'none') return;
    const alpha = react.peakAlpha * overlay.dramaAmount * overlay.drama;
    if (alpha <= 0.002) return;
    const { r, g, b } = react.vignette;
    const cx = width / 2;
    const cy = height / 2;
    const inner = Math.min(width, height) * 0.32;
    const outer = Math.hypot(width, height) * 0.62;
    const grad = ctx.createRadialGradient(cx, cy, inner, cx, cy, outer);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  /** Draw polity borders + banner + capital marker (Phase 4). A realm is a bold
   * outlined region in its banner hue, with a small heraldic banner at the
   * centroid and a star at the capital. */
  private drawRealms(
    ctx: CanvasRenderingContext2D,
    model: WorldReadModel,
    camera: Camera,
    originX: number,
    originY: number,
  ): void {
    for (const p of model.polities) {
      if (p.radius <= 0) continue;
      const cx = originX + p.centroidX * camera.zoom;
      const cy = originY + p.centroidY * camera.zoom;
      const r = Math.max(14, p.radius * camera.zoom);
      // Border outline (dashed when at war for a contested look).
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = p.atWar
        ? `hsla(${p.hue.toFixed(0)}, 85%, 60%, 0.9)`
        : `hsla(${p.hue.toFixed(0)}, 70%, 58%, 0.6)`;
      ctx.lineWidth = p.atWar ? 3 : 2;
      ctx.setLineDash(p.atWar ? [8, 6] : []);
      ctx.stroke();
      ctx.setLineDash([]);
      // Banner (a small shield) at the centroid, above the clan label row.
      this.drawBanner(ctx, cx, cy - r + 2, p);
      // Capital marker: a star, if the realm has a capital.
      if (!Number.isNaN(p.capitalX) && !Number.isNaN(p.capitalY)) {
        const sx = originX + p.capitalX * camera.zoom;
        const sy = originY + p.capitalY * camera.zoom;
        this.drawStar(ctx, sx, sy, 6, `hsl(${p.hue.toFixed(0)}, 85%, 70%)`);
      }
    }
  }

  /** Draw a tiny heraldic banner (shield) for a realm at (x,y). */
  private drawBanner(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    p: WorldReadModel['polities'][number],
  ): void {
    const w = 16;
    const h = 20;
    const left = x - w / 2;
    const top = y - h;
    // Shield outline + field.
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(left + w, top);
    ctx.lineTo(left + w, top + h * 0.6);
    ctx.quadraticCurveTo(left + w, top + h, x, top + h);
    ctx.quadraticCurveTo(left, top + h, left, top + h * 0.6);
    ctx.closePath();
    ctx.fillStyle = `hsl(${p.hue.toFixed(0)}, 55%, 42%)`;
    ctx.fill();
    // Division: a band/pale in the accent hue, chosen by the division index.
    ctx.save();
    ctx.clip();
    ctx.fillStyle = `hsl(${p.accentHue.toFixed(0)}, 60%, 55%)`;
    if (p.division === 0)
      ctx.fillRect(left, top + h / 2, w, h); // per fess
    else if (p.division === 1)
      ctx.fillRect(x, top, w, h); // per pale
    else if (p.division === 2) {
      ctx.fillRect(left, top, w / 2, h / 2);
      ctx.fillRect(x, top + h / 2, w / 2, h / 2);
    } // quarterly
    ctx.restore();
    // Sigil charge: a small shape keyed to the sigil index.
    const chargeColor = `hsl(${p.accentHue.toFixed(0)}, 85%, 78%)`;
    this.drawSigil(ctx, x, top + h * 0.5, 4, p.sigil, chargeColor);
    // Shield border.
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  /** Draw a small sigil charge (a stable shape per index) at (x,y). */
  private drawSigil(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    sigil: number,
    color: string,
  ): void {
    ctx.fillStyle = color;
    ctx.beginPath();
    switch (sigil % 6) {
      case 0: // circle
        ctx.arc(x, y, r, 0, Math.PI * 2);
        break;
      case 1: // diamond
        ctx.moveTo(x, y - r);
        ctx.lineTo(x + r, y);
        ctx.lineTo(x, y + r);
        ctx.lineTo(x - r, y);
        ctx.closePath();
        break;
      case 2: // square
        ctx.rect(x - r, y - r, r * 2, r * 2);
        break;
      case 3: // triangle
        ctx.moveTo(x, y - r);
        ctx.lineTo(x + r, y + r);
        ctx.lineTo(x - r, y + r);
        ctx.closePath();
        break;
      case 4: // cross
        ctx.rect(x - r / 3, y - r, (r * 2) / 3, r * 2);
        ctx.rect(x - r, y - r / 3, r * 2, (r * 2) / 3);
        break;
      default: // star
        this.starPath(ctx, x, y, r, 5);
        break;
    }
    ctx.fill();
  }

  /** Draw a star marker (capital) at (x,y). */
  private drawStar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    color: string,
  ): void {
    ctx.beginPath();
    this.starPath(ctx, x, y, r, 5);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  /** Trace a star path (does not fill/stroke). */
  private starPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    points: number,
  ): void {
    const inner = r * 0.45;
    for (let i = 0; i < points * 2; i++) {
      const rad = i % 2 === 0 ? r : inner;
      const a = (Math.PI / points) * i - Math.PI / 2;
      const px = x + Math.cos(a) * rad;
      const py = y + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  /** Draw settlement/city markers (Phase 4): size + shape grow with tier. */
  private drawSettlements(
    ctx: CanvasRenderingContext2D,
    model: WorldReadModel,
    camera: Camera,
    originX: number,
    originY: number,
  ): void {
    for (const s of model.settlements) {
      const x = originX + s.x * camera.zoom;
      const y = originY + s.y * camera.zoom;
      const size = (4 + s.tier * 4) * Math.max(0.8, camera.zoom);
      // Camp = small dot; aldea = square; ciudad = star. Sacked = red tint.
      const color = s.sacked ? 'hsl(10, 85%, 55%)' : 'hsl(40, 30%, 82%)';
      ctx.fillStyle = color;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1;
      if (s.tier >= 2) {
        ctx.beginPath();
        this.starPath(ctx, x, y, size, 5);
        ctx.fill();
        ctx.stroke();
      } else if (s.tier === 1) {
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
        ctx.strokeRect(x - size / 2, y - size / 2, size, size);
      } else {
        ctx.beginPath();
        ctx.arc(x, y, size / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      // City/aldea name label.
      if (s.tier >= 1) {
        ctx.fillStyle = 'rgba(230, 226, 214, 0.85)';
        ctx.font = '500 10px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(s.name, x, y + size);
        ctx.textAlign = 'start';
        ctx.textBaseline = 'alphabetic';
      }
    }
  }

  /** Draw war indicators (Phase 4): a line between warring realms, hotter with
   * the war phase (border=faint, raid=amber dashes, war=red). */
  private drawWars(
    ctx: CanvasRenderingContext2D,
    model: WorldReadModel,
    camera: Camera,
    originX: number,
    originY: number,
  ): void {
    for (const w of model.wars) {
      const ax = originX + w.aX * camera.zoom;
      const ay = originY + w.aY * camera.zoom;
      const bx = originX + w.bX * camera.zoom;
      const by = originY + w.bY * camera.zoom;
      const color =
        w.phase >= 3
          ? 'rgba(235, 70, 60, 0.75)'
          : w.phase === 2
            ? 'rgba(235, 160, 60, 0.6)'
            : 'rgba(200, 200, 90, 0.35)';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.strokeStyle = color;
      ctx.lineWidth = w.phase >= 3 ? 3 : 2;
      ctx.setLineDash(w.phase >= 2 ? [6, 5] : [2, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      // A clash marker at the midpoint for an active war.
      if (w.phase >= 3) {
        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2;
        this.drawStar(ctx, mx, my, 5, 'rgba(255, 90, 70, 0.9)');
      }
    }
  }

  private drawGrid(
    ctx: CanvasRenderingContext2D,
    model: WorldReadModel,
    camera: Camera,
    originX: number,
    originY: number,
  ): void {
    ctx.strokeStyle = GRID_COLOR;
    ctx.lineWidth = 1;
    const step = 50; // world units per grid line.
    ctx.beginPath();
    for (let gx = 0; gx <= model.worldWidth; gx += step) {
      const sx = originX + gx * camera.zoom;
      ctx.moveTo(sx, originY);
      ctx.lineTo(sx, originY + model.worldHeight * camera.zoom);
    }
    for (let gy = 0; gy <= model.worldHeight; gy += step) {
      const sy = originY + gy * camera.zoom;
      ctx.moveTo(originX, sy);
      ctx.lineTo(originX + model.worldWidth * camera.zoom, sy);
    }
    ctx.stroke();
  }

  /** Draw clan territories as soft tinted blobs with a centroid label. */
  private drawTerritories(
    ctx: CanvasRenderingContext2D,
    model: WorldReadModel,
    camera: Camera,
    originX: number,
    originY: number,
  ): void {
    for (const clan of model.clans) {
      if (clan.radius <= 0) continue;
      const cx = originX + clan.centroidX * camera.zoom;
      const cy = originY + clan.centroidY * camera.zoom;
      const r = Math.max(8, clan.radius * camera.zoom);
      // Radial gradient: tinted at the centroid, fading to transparent at the rim.
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, `hsla(${clan.hue.toFixed(0)}, 60%, 55%, 0.16)`);
      grad.addColorStop(1, `hsla(${clan.hue.toFixed(0)}, 60%, 55%, 0)`);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      // A faint rim for legibility.
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${clan.hue.toFixed(0)}, 60%, 60%, 0.22)`;
      ctx.lineWidth = 1;
      ctx.stroke();
      // Centroid label (clan name).
      ctx.fillStyle = `hsla(${clan.hue.toFixed(0)}, 70%, 72%, 0.9)`;
      ctx.font = '600 12px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(clan.name, cx, cy);
    }
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
  }

  pick(
    screenX: number,
    screenY: number,
    current: WorldReadModel,
    camera: Camera,
  ): PickResult | null {
    const { width, height } = this.viewport;
    const originX = width / 2 - camera.centerX * camera.zoom;
    const originY = height / 2 - camera.centerY * camera.zoom;

    let best: { id: number; dist2: number } | null = null;
    for (const entity of current.entities) {
      if (entity.kind !== DrawKind.Being) continue; // only beings are inspectable
      const ex = originX + entity.x * camera.zoom;
      const ey = originY + entity.y * camera.zoom;
      const r = Math.max(6, entity.radius * camera.zoom);
      const dx = ex - screenX;
      const dy = ey - screenY;
      const dist2 = dx * dx + dy * dy;
      if (dist2 <= r * r && (best === null || dist2 < best.dist2)) {
        best = { id: entity.id, dist2 };
      }
    }
    return best === null ? null : { entityId: best.id };
  }

  dispose(): void {
    const canvas = this.canvas;
    if (canvas !== null && canvas.parentElement !== null) {
      canvas.parentElement.removeChild(canvas);
    }
    this.canvas = null;
    this.ctx = null;
  }
}
