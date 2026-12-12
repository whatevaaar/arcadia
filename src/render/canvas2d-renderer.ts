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

import type { Camera, ColorMode, PickResult, Renderer, Viewport } from './renderer.js';
import type { RenderEntity, WorldReadModel } from './read-model.js';
import { DrawKind } from './read-model.js';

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

  drawWorld(prev: WorldReadModel, current: WorldReadModel, camera: Camera, alpha: number): void {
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

    this.drawGrid(ctx, current, camera, originX, originY);

    // Pass 0: clan territories (Phase 2), drawn under everything as subtle tinted
    // blobs with a label at the centroid, so clans read as places on the map.
    this.drawTerritories(ctx, current, camera, originX, originY);

    // Pass 1: resource nodes (drawn under beings). Squares, size/brightness by
    // fill level, so a depleted node reads dim and a full node glows.
    for (const entity of current.entities) {
      if (entity.kind !== DrawKind.Resource) continue;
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

    // Pass 2: beings. Circles, interpolated position, brightness by health, with
    // a subtle "breathing" scale so they feel alive, and a ring for the Director
    // highlight. The breathing is a phase of (tick + alpha) per entity id — no
    // wall clock, so it stays within the render seam.
    for (const entity of current.entities) {
      if (entity.kind !== DrawKind.Being) continue;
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
      // Fill hue: clan hue by default; ideology hue when the observer toggles to
      // "color by ideology" (marca = ideología, brief §UI). Unaffiliated beings
      // keep their base hue in either mode.
      const fillHue =
        this.colorMode === 'ideology' && entity.ideologyHue >= 0 ? entity.ideologyHue : entity.hue;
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
