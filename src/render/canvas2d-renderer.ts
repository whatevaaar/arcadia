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

import type { Camera, PickResult, Renderer, Viewport } from './renderer.js';
import type { RenderEntity, WorldReadModel } from './read-model.js';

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

    // Draw each current entity, interpolating from its previous position.
    for (const entity of current.entities) {
      const before = findEntity(prev, entity.id);
      const x = before === undefined ? entity.x : lerp(before.x, entity.x, alpha);
      const y = before === undefined ? entity.y : lerp(before.y, entity.y, alpha);
      const r = before === undefined ? entity.radius : lerp(before.radius, entity.radius, alpha);

      const screenX = originX + x * camera.zoom;
      const screenY = originY + y * camera.zoom;
      const screenR = Math.max(1, r * camera.zoom);

      ctx.beginPath();
      ctx.arc(screenX, screenY, screenR, 0, Math.PI * 2);
      ctx.fillStyle = `hsl(${entity.hue.toFixed(1)}, 70%, 60%)`;
      ctx.fill();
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
      const ex = originX + entity.x * camera.zoom;
      const ey = originY + entity.y * camera.zoom;
      const r = Math.max(4, entity.radius * camera.zoom);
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
