// Arcadia — the interactive camera controller: zoom + pan + follow (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// RENDER/APP-LAYER state (ADR-0016): the camera is a presentation concern. It
// lives in src/app/** so it may use the real clock / DOM and smooth toward
// targets — the sim never sees it (ADR-0002/0004). It owns:
//   - scroll-wheel ZOOM toward the cursor, drag-to-PAN, trackpad PINCH, clamped
//     min/max zoom (src/render/lod.ts);
//   - integration with the FOLLOW-camera: following sets a zoom/frame TARGET
//     (individual = close, civilización = framed to territory); a manual scroll/
//     drag OVERRIDES follow and can be released ("soltar");
//   - a smooth exponential glide so the view glides rather than snapping.
//
// The pure world↔screen math is factored into small functions so the renderers,
// picking, minimap and tooltips all agree on one transform (and it is testable).

import type { Camera } from '../render/renderer.js';
import { clampZoom, MIN_ZOOM, MAX_ZOOM } from '../render/lod.js';

/** A world-space target the camera eases toward. */
export interface CameraTarget {
  readonly centerX: number;
  readonly centerY: number;
  readonly zoom: number;
}

/** Convert a world point to screen pixels under a camera + viewport. */
export function worldToScreen(
  wx: number,
  wy: number,
  cam: Camera,
  viewportWidth: number,
  viewportHeight: number,
): { x: number; y: number } {
  const originX = viewportWidth / 2 - cam.centerX * cam.zoom;
  const originY = viewportHeight / 2 - cam.centerY * cam.zoom;
  return { x: originX + wx * cam.zoom, y: originY + wy * cam.zoom };
}

/** Convert a screen pixel to a world point under a camera + viewport. */
export function screenToWorld(
  sx: number,
  sy: number,
  cam: Camera,
  viewportWidth: number,
  viewportHeight: number,
): { x: number; y: number } {
  const originX = viewportWidth / 2 - cam.centerX * cam.zoom;
  const originY = viewportHeight / 2 - cam.centerY * cam.zoom;
  return { x: (sx - originX) / cam.zoom, y: (sy - originY) / cam.zoom };
}

/**
 * Compute the new camera center so that, after changing zoom from `oldZoom` to
 * `newZoom`, the given SCREEN point stays over the SAME world point ("zoom toward
 * the cursor"). Pure. Returns the new center.
 */
export function zoomTowardPoint(
  cam: Camera,
  newZoom: number,
  screenX: number,
  screenY: number,
  viewportWidth: number,
  viewportHeight: number,
): CameraTarget {
  // The world point under the cursor before zooming.
  const world = screenToWorld(screenX, screenY, cam, viewportWidth, viewportHeight);
  // After zoom, solve for the center that keeps `world` under (screenX,screenY).
  // screenX = vpW/2 - centerX*z + world.x*z  ->  centerX = world.x - (screenX - vpW/2)/z
  const centerX = world.x - (screenX - viewportWidth / 2) / newZoom;
  const centerY = world.y - (screenY - viewportHeight / 2) / newZoom;
  return { centerX, centerY, zoom: newZoom };
}

/** The zoom that fits the whole world into the viewport (with a small margin). */
export function fitZoom(
  worldWidth: number,
  worldHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): number {
  const w = worldWidth || 1;
  const h = worldHeight || 1;
  return clampZoom(Math.min(viewportWidth / w, viewportHeight / h) * 0.92);
}

/**
 * The interactive camera controller. The app calls {@link setFollowTarget} each
 * frame with where the follow logic WANTS the camera; manual input overrides it
 * until {@link releaseManual}. {@link step} advances the glide and returns the
 * camera for this frame (cached so picking + rendering + minimap agree).
 */
export class CameraController {
  private centerX = 0;
  private centerY = 0;
  private zoom = 1;
  private initialized = false;

  /** The target the follow logic requests (used only when not overridden). */
  private followTarget: CameraTarget | null = null;
  /** True once the user manually zoomed/panned → follow is overridden. */
  private manualOverride = false;
  /** During a drag, manual input writes the target directly (snappy, no glide). */
  private dragging = false;

  /** Whether the user has taken manual control (overriding follow). */
  get isManual(): boolean {
    return this.manualOverride;
  }

  /** The current camera value (for callers between steps). */
  current(): Camera {
    return { centerX: this.centerX, centerY: this.centerY, zoom: this.zoom };
  }

  /** Set where the follow logic would like the camera (world center + zoom). */
  setFollowTarget(target: CameraTarget): void {
    this.followTarget = target;
  }

  /** Release manual control → the camera resumes following its target. */
  releaseManual(): void {
    this.manualOverride = false;
    this.dragging = false;
  }

  /** Reset for a new world: next step snaps to the follow target. */
  reset(): void {
    this.initialized = false;
    this.manualOverride = false;
    this.dragging = false;
    this.followTarget = null;
  }

  /** Jump directly to a target (used by search/jump-to), taking manual control. */
  jumpTo(target: CameraTarget): void {
    this.manualOverride = true;
    this.followTarget = target;
    // Keep the glide (do not snap) so jumps read as a smooth fly-to; but ensure
    // we have an initial value to glide FROM.
    if (!this.initialized) {
      this.centerX = target.centerX;
      this.centerY = target.centerY;
      this.zoom = clampZoom(target.zoom);
      this.initialized = true;
    }
  }

  /**
   * Apply a scroll-wheel zoom toward a screen point. `deltaY` is the wheel delta
   * (negative = zoom in). Takes manual control. The center is adjusted so the
   * cursor stays over the same world point.
   */
  applyWheelZoom(
    deltaY: number,
    screenX: number,
    screenY: number,
    viewportWidth: number,
    viewportHeight: number,
  ): void {
    this.manualOverride = true;
    const factor = Math.exp(-deltaY * 0.0014); // smooth multiplicative zoom
    const newZoom = clampZoom(this.zoom * factor);
    const t = zoomTowardPoint(
      this.current(),
      newZoom,
      screenX,
      screenY,
      viewportWidth,
      viewportHeight,
    );
    this.centerX = t.centerX;
    this.centerY = t.centerY;
    this.zoom = t.zoom;
    this.followTarget = { centerX: t.centerX, centerY: t.centerY, zoom: t.zoom };
  }

  /**
   * Apply a pinch (trackpad) zoom by a multiplicative `scale` around a screen
   * anchor. Takes manual control. Same cursor-anchored behavior as the wheel.
   */
  applyPinchZoom(
    scale: number,
    screenX: number,
    screenY: number,
    viewportWidth: number,
    viewportHeight: number,
  ): void {
    this.manualOverride = true;
    const newZoom = clampZoom(this.zoom * scale);
    const t = zoomTowardPoint(
      this.current(),
      newZoom,
      screenX,
      screenY,
      viewportWidth,
      viewportHeight,
    );
    this.centerX = t.centerX;
    this.centerY = t.centerY;
    this.zoom = t.zoom;
    this.followTarget = { centerX: t.centerX, centerY: t.centerY, zoom: t.zoom };
  }

  /** Begin a drag-pan (records that manual control is active). */
  beginPan(): void {
    this.manualOverride = true;
    this.dragging = true;
  }

  /** Pan by a SCREEN-space delta (pixels) during a drag. */
  applyPan(dxScreen: number, dyScreen: number): void {
    this.manualOverride = true;
    this.centerX -= dxScreen / this.zoom;
    this.centerY -= dyScreen / this.zoom;
    this.followTarget = { centerX: this.centerX, centerY: this.centerY, zoom: this.zoom };
  }

  /** End a drag-pan. */
  endPan(): void {
    this.dragging = false;
  }

  /**
   * Advance the camera one frame and return it. When manual, it either tracks the
   * drag directly (no glide) or eases toward the last manual target; otherwise it
   * eases toward the follow target. The first step snaps to the target.
   */
  step(): Camera {
    const target = this.followTarget;
    if (target === null) {
      return this.current();
    }
    const clampedZoom = clampZoom(target.zoom);
    if (!this.initialized) {
      this.centerX = target.centerX;
      this.centerY = target.centerY;
      this.zoom = clampedZoom;
      this.initialized = true;
    } else if (this.dragging) {
      // Drag writes the center directly for a 1:1 feel.
      this.centerX = target.centerX;
      this.centerY = target.centerY;
      this.zoom = clampedZoom;
    } else {
      const k = this.manualOverride ? 0.2 : 0.12;
      this.centerX += (target.centerX - this.centerX) * k;
      this.centerY += (target.centerY - this.centerY) * k;
      this.zoom += (clampedZoom - this.zoom) * k;
    }
    // Final safety clamp.
    if (this.zoom < MIN_ZOOM) this.zoom = MIN_ZOOM;
    if (this.zoom > MAX_ZOOM) this.zoom = MAX_ZOOM;
    return this.current();
  }
}
