// Arcadia — on-demand relationship LINES over the map (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PURE, DETERMINISTIC projection logic (ADR-0016). When a being is followed, the
// renderer can draw lines to its key relations (kin / mate / rivals), colored and
// sized by relationship type + strength. This module turns ranked relationships +
// current positions into drawable line segments (world space). Read-only; the
// renderer styles them. Pure; unit-tested (tests/relation-lines.test.ts).

import type { Relationship, RelationKind } from './relationships.js';

/** A drawable relationship line in WORLD coordinates. */
export interface RelationLine {
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  /** The other being's slot (for interaction). */
  readonly toSlot: number;
  readonly kind: RelationKind;
  /** Tie strength in [0,1] (line thickness/opacity). */
  readonly strength: number;
}

/** A position lookup for a being slot, or null if it is not alive/visible. */
export type PositionLookup = (slot: number) => { x: number; y: number } | null;

/**
 * Build the relationship lines for a subject at (sx, sy) given its ranked
 * relationships and a position lookup for the other beings. Relations whose other
 * being has no current position (dead/absent) are skipped. Pure + deterministic
 * (preserves the relationship ranking order).
 */
export function buildRelationLines(
  subject: number,
  sx: number,
  sy: number,
  relationships: readonly Relationship[],
  positionOf: PositionLookup,
): RelationLine[] {
  const lines: RelationLine[] = [];
  for (const rel of relationships) {
    if (rel.slot < 0 || rel.slot === subject) continue;
    const pos = positionOf(rel.slot);
    if (pos === null) continue;
    lines.push({
      fromX: sx,
      fromY: sy,
      toX: pos.x,
      toY: pos.y,
      toSlot: rel.slot,
      kind: rel.kind,
      strength: rel.strength,
    });
  }
  return lines;
}
