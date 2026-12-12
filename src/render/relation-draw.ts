// Arcadia — shared relationship-line drawing (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// RENDER-TIME ONLY (ADR-0016). A small helper both renderers share to draw the
// on-demand relationship lines over the map, colored + sized by relationship type
// and strength. It reads world-space RelationLine segments (projection-only) and
// the camera transform; it never touches sim state.

import type { Camera } from './renderer.js';
import type { RelationLine } from '../sim/relation-lines.js';
import type { RelationKind } from '../sim/relationships.js';

/** The hue + base style per relationship kind (presentation only). */
const KIND_STYLE: Record<RelationKind, { hue: number; sat: number; light: number }> = {
  mate: { hue: 335, sat: 80, light: 64 }, // rose
  child: { hue: 150, sat: 70, light: 60 }, // green
  parent: { hue: 190, sat: 70, light: 62 }, // teal
  kin: { hue: 48, sat: 70, light: 62 }, // gold
  clanLeader: { hue: 275, sat: 70, light: 66 }, // violet
  rival: { hue: 5, sat: 85, light: 58 }, // red
  friend: { hue: 210, sat: 55, light: 66 }, // blue-grey
};

/**
 * Draw a set of relationship lines from the followed being to its relations.
 * Thickness + opacity scale with tie strength; rivals are dashed + red. The
 * `originX/originY` map world→screen with the camera.
 */
export function drawRelationLines(
  ctx: CanvasRenderingContext2D,
  lines: readonly RelationLine[],
  camera: Camera,
  originX: number,
  originY: number,
): void {
  for (const line of lines) {
    const style = KIND_STYLE[line.kind];
    const ax = originX + line.fromX * camera.zoom;
    const ay = originY + line.fromY * camera.zoom;
    const bx = originX + line.toX * camera.zoom;
    const by = originY + line.toY * camera.zoom;
    const strength = line.strength < 0 ? 0 : line.strength > 1 ? 1 : line.strength;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    // A gentle quadratic bow so overlapping lines separate.
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2 - 12 - strength * 10;
    ctx.quadraticCurveTo(mx, my, bx, by);
    ctx.strokeStyle = `hsla(${style.hue}, ${style.sat}%, ${style.light}%, ${(0.35 + 0.5 * strength).toFixed(2)})`;
    ctx.lineWidth = 1 + strength * 3;
    ctx.setLineDash(line.kind === 'rival' ? [6, 4] : []);
    ctx.stroke();
    ctx.setLineDash([]);
    // A small node at the other end so the target reads.
    ctx.beginPath();
    ctx.arc(bx, by, 2 + strength * 2, 0, Math.PI * 2);
    ctx.fillStyle = `hsl(${style.hue}, ${style.sat}%, ${style.light}%)`;
    ctx.fill();
  }
}
