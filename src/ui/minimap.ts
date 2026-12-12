// Arcadia — the minimap overview (canvas, ADR-0011/0016).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// A small overview map (bottom-right) that shows the whole world: realm blobs,
// settlements, a scatter of beings, and the current VIEW RECTANGLE. Clicking it
// jumps the camera to that world point. Presentation only: it reads the same
// WorldReadModel the renderers do and the current camera; it never touches sim
// state. Its own real clock is irrelevant (it draws from passed-in data).

import type { Disposable } from '../engine/lifecycle.js';
import type { WorldReadModel } from '../render/read-model.js';
import { DrawKind } from '../render/read-model.js';
import type { Camera } from '../render/renderer.js';
import { computeViewBounds } from '../render/lod.js';
import { UI_STRINGS } from './strings.js';

/** Callbacks the minimap invokes. */
export interface MinimapCallbacks {
  /** The user clicked a world point on the minimap → center the camera there. */
  onJumpWorld(worldX: number, worldY: number): void;
}

const MINIMAP_W = 180;
const MINIMAP_H = 120;

export class Minimap implements Disposable {
  private readonly root: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly callbacks: MinimapCallbacks;
  private model: WorldReadModel | null = null;

  constructor(container: HTMLElement, callbacks: MinimapCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'arcadia-minimap';

    const title = document.createElement('div');
    title.className = 'arcadia-minimap-title';
    title.textContent = UI_STRINGS.minimapTitle;
    this.root.appendChild(title);

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'arcadia-minimap-canvas';
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.floor(MINIMAP_W * dpr);
    this.canvas.height = Math.floor(MINIMAP_H * dpr);
    this.canvas.style.width = `${MINIMAP_W}px`;
    this.canvas.style.height = `${MINIMAP_H}px`;
    const ctx = this.canvas.getContext('2d');
    if (ctx === null) throw new Error('Minimap 2D context unavailable');
    this.ctx = ctx;
    this.ctx.scale(dpr, dpr);
    this.canvas.addEventListener('click', (ev) => this.handleClick(ev));
    this.root.appendChild(this.canvas);

    container.appendChild(this.root);
  }

  /** Draw the overview for the current model + camera + viewport (per frame). */
  update(
    model: WorldReadModel,
    camera: Camera,
    viewportWidth: number,
    viewportHeight: number,
  ): void {
    this.model = model;
    const ctx = this.ctx;
    const w = model.worldWidth || 1;
    const h = model.worldHeight || 1;
    const sx = MINIMAP_W / w;
    const sy = MINIMAP_H / h;

    ctx.clearRect(0, 0, MINIMAP_W, MINIMAP_H);
    ctx.fillStyle = '#0c1118';
    ctx.fillRect(0, 0, MINIMAP_W, MINIMAP_H);

    // Realm blobs (banner hue).
    for (const p of model.polities) {
      if (p.radius <= 0) continue;
      ctx.beginPath();
      ctx.arc(p.centroidX * sx, p.centroidY * sy, Math.max(2, p.radius * sx), 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${p.hue.toFixed(0)}, 55%, 52%, 0.35)`;
      ctx.fill();
    }

    // Beings as 1px dots (clan hue). Sampled if huge.
    const beings = model.entities;
    const stride = beings.length > 600 ? 2 : 1;
    for (let i = 0; i < beings.length; i += stride) {
      const e = beings[i];
      if (e === undefined || e.kind !== DrawKind.Being) continue;
      ctx.fillStyle = `hsl(${e.hue.toFixed(0)}, 60%, 60%)`;
      ctx.fillRect(e.x * sx, e.y * sy, 1.3, 1.3);
    }

    // Settlements as small squares.
    for (const s of model.settlements) {
      ctx.fillStyle = s.tier >= 2 ? '#f4d35e' : '#e6e2d6';
      const sz = s.tier >= 2 ? 3 : 2;
      ctx.fillRect(s.x * sx - sz / 2, s.y * sy - sz / 2, sz, sz);
    }

    // The current view rectangle.
    const b = computeViewBounds(
      camera.centerX,
      camera.centerY,
      camera.zoom,
      viewportWidth,
      viewportHeight,
    );
    ctx.strokeStyle = 'rgba(92, 200, 255, 0.9)';
    ctx.lineWidth = 1;
    ctx.strokeRect(b.minX * sx, b.minY * sy, (b.maxX - b.minX) * sx, (b.maxY - b.minY) * sy);
  }

  private handleClick(ev: MouseEvent): void {
    const model = this.model;
    if (model === null) return;
    const rect = this.canvas.getBoundingClientRect();
    const mx = ev.clientX - rect.left;
    const my = ev.clientY - rect.top;
    const worldX = (mx / MINIMAP_W) * (model.worldWidth || 1);
    const worldY = (my / MINIMAP_H) * (model.worldHeight || 1);
    this.callbacks.onJumpWorld(worldX, worldY);
  }

  dispose(): void {
    if (this.root.parentElement !== null) this.root.parentElement.removeChild(this.root);
  }
}
