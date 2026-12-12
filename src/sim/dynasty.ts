// Arcadia — compact dynasty (lineage) tree projection (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PURE, DETERMINISTIC projection logic (ADR-0016). From the legible Reproduction
// event window it builds a compact ancestor/descendant tree around a subject
// being for the "Linaje" tab of the live ficha. Read-only; never hashed.
//
// Pure arithmetic + map walks (no Math.random / Date.now); unit-tested in
// isolation (tests/dynasty.test.ts). Names are denormalised on the events.

import { EventKind } from './events.js';
import type { SimEvent } from './events.js';

/** One node in the compact dynasty tree. */
export interface DynastyNode {
  readonly slot: number;
  readonly name: string;
  /** Generation relative to the subject: negative = ancestor, 0 = self, +1 child… */
  readonly generation: number;
}

/** A compact dynasty tree: the subject, a few ancestors, and its descendants. */
export interface Dynasty {
  readonly subject: number;
  /** Ancestors, nearest-first (parents, then grandparents…). */
  readonly ancestors: readonly DynastyNode[];
  /** Descendants, nearest-first (children, then grandchildren…). */
  readonly descendants: readonly DynastyNode[];
}

/**
 * Build the compact dynasty around a subject from Reproduction events (subjects
 * `[parentA, parentB, child]`, names denormalised on the payload). Walks up to
 * `maxDepth` generations each way. Deterministic: BFS in event-insertion order,
 * ascending-slot within a generation. Bounded by the event ring (the legible
 * lineage), which is the correct scope for a live panel.
 */
export function buildDynasty(subject: number, events: readonly SimEvent[], maxDepth = 3): Dynasty {
  const parentsOf = new Map<number, { slot: number; name: string }[]>();
  const childrenOf = new Map<number, { slot: number; name: string }[]>();
  const nameOf = new Map<number, string>();

  for (const e of events) {
    if (e.kind !== EventKind.Reproduction) continue;
    const s = e.subjects;
    if (s.length < 3) continue;
    const pa = s[0] as number;
    const pb = s[1] as number;
    const child = s[2] as number;
    const nameA = e.payload.name ?? '';
    const nameB = e.payload.otherName ?? '';
    const childName = e.payload.childName ?? '';
    if (nameA !== '') nameOf.set(pa, nameA);
    if (nameB !== '') nameOf.set(pb, nameB);
    if (childName !== '') nameOf.set(child, childName);

    const parents = parentsOf.get(child) ?? [];
    for (const [p, n] of [
      [pa, nameA],
      [pb, nameB],
    ] as [number, string][]) {
      if (!parents.some((x) => x.slot === p)) parents.push({ slot: p, name: n });
      const kids = childrenOf.get(p) ?? [];
      if (!kids.some((x) => x.slot === child)) kids.push({ slot: child, name: childName });
      childrenOf.set(p, kids);
    }
    parentsOf.set(child, parents);
  }

  const ancestors: DynastyNode[] = [];
  const seenUp = new Set<number>([subject]);
  let frontierUp: number[] = [subject];
  for (let depth = 1; depth <= maxDepth; depth++) {
    const next: number[] = [];
    for (const node of frontierUp) {
      const ps = (parentsOf.get(node) ?? []).slice().sort((a, b) => a.slot - b.slot);
      for (const p of ps) {
        if (seenUp.has(p.slot)) continue;
        seenUp.add(p.slot);
        ancestors.push({
          slot: p.slot,
          name: p.name || nameOf.get(p.slot) || '',
          generation: -depth,
        });
        next.push(p.slot);
      }
    }
    frontierUp = next;
    if (next.length === 0) break;
  }

  const descendants: DynastyNode[] = [];
  const seenDown = new Set<number>([subject]);
  let frontierDown: number[] = [subject];
  for (let depth = 1; depth <= maxDepth; depth++) {
    const next: number[] = [];
    for (const node of frontierDown) {
      const cs = (childrenOf.get(node) ?? []).slice().sort((a, b) => a.slot - b.slot);
      for (const c of cs) {
        if (seenDown.has(c.slot)) continue;
        seenDown.add(c.slot);
        descendants.push({
          slot: c.slot,
          name: c.name || nameOf.get(c.slot) || '',
          generation: depth,
        });
        next.push(c.slot);
      }
    }
    frontierDown = next;
    if (next.length === 0) break;
  }

  return { subject, ancestors, descendants };
}
