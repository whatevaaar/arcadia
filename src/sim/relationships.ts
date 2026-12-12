// Arcadia — ranked, typed relationships derived from existing projections (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PURE, DETERMINISTIC projection logic (ADR-0016): given a subject being and the
// social substrate already computed by the sim (affinity ties, lineage from
// Reproduction events, clan membership, feud rivalry), it extracts the subject's
// most important ties, TYPES them (parent/child/mate/kin/rival/clan-leader/
// friend), scores their strength, and ranks them. The live "ficha viva" panel
// renders these as clickable jumps + a mini relationship graph.
//
// This never mutates sim state and is never hashed — it only READS derived
// structures. It uses only arithmetic + comparisons (no Math.random / Date.now),
// so it is safe under src/sim/** and unit-tested in isolation
// (tests/relationships.test.ts). English keys only (Spanish labels in strings).

import { EventKind } from './events.js';
import type { SimEvent } from './events.js';

/** The type of a relationship, strongest-narrative-first for tie-breaking. */
export type RelationKind = 'parent' | 'child' | 'mate' | 'kin' | 'clanLeader' | 'rival' | 'friend';

/** One ranked, typed relationship to another being. */
export interface Relationship {
  /** The other being's entity slot (for jump-to; -1 if only a name is known). */
  readonly slot: number;
  /** The other being's display name. */
  readonly name: string;
  /** The relationship type. */
  readonly kind: RelationKind;
  /** The tie strength in [0,1] (affinity for social, derived for kin/rival). */
  readonly strength: number;
}

/** A social tie (subject → other) as projected from the affinity graph. */
export interface TieInput {
  readonly slot: number;
  readonly name: string;
  readonly weight: number;
  /** Whether the other being is a clanmate of the subject. */
  readonly sameClan: boolean;
  /** Whether the other being currently leads the subject's clan. */
  readonly isClanLeader: boolean;
  /** Whether the other being is in a clan currently feuding with the subject's. */
  readonly isRival: boolean;
}

/** All inputs needed to rank a subject's relationships. */
export interface RelationshipInput {
  /** The subject being's slot. */
  readonly subject: number;
  /** The subject's strongest affinity ties (already strongest-first), named. */
  readonly ties: readonly TieInput[];
  /** The recent, legible event window (for lineage parent/child resolution). */
  readonly events: readonly SimEvent[];
}

/** How a relationship kind ranks when strengths tie (narrative priority). */
const KIND_RANK: Record<RelationKind, number> = {
  mate: 6,
  child: 5,
  parent: 4,
  clanLeader: 3,
  rival: 2,
  kin: 1,
  friend: 0,
};

/**
 * Resolve, from the legible Reproduction event window, the subject's direct
 * parents, children, and mates (co-parents). Reproduction subjects are
 * `[parentA, parentB, child]`. Returns slot→name maps (names denormalised on the
 * event payload). Pure; iterates events in order.
 */
export function resolveLineage(
  subject: number,
  events: readonly SimEvent[],
): {
  parents: Map<number, string>;
  children: Map<number, string>;
  mates: Map<number, string>;
} {
  const parents = new Map<number, string>();
  const children = new Map<number, string>();
  const mates = new Map<number, string>();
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
    if (child === subject) {
      // The subject is the child → pa, pb are its parents.
      if (pa >= 0) parents.set(pa, nameA);
      if (pb >= 0) parents.set(pb, nameB);
    }
    if (pa === subject || pb === subject) {
      // The subject is a parent → child is its offspring; the co-parent is a mate.
      if (child >= 0) children.set(child, childName);
      const other = pa === subject ? pb : pa;
      const otherName = pa === subject ? nameB : nameA;
      if (other >= 0) mates.set(other, otherName);
    }
  }
  return { parents, children, mates };
}

/**
 * Extract and rank the subject's most important relationships (pure,
 * deterministic). Lineage (parent/child/mate) is resolved from the event window;
 * social ties supply mates (reinforcing), clan leaders, rivals, kin, and friends.
 * Each tie is TYPED by the most specific applicable kind. Results are ranked by
 * (strength desc, kind priority desc, slot asc) and capped at `limit`.
 */
export function rankRelationships(input: RelationshipInput, limit = 6): Relationship[] {
  const { subject, ties, events } = input;
  const { parents, children, mates } = resolveLineage(subject, events);

  // Map every candidate other-slot to its best typed relationship.
  const bySlot = new Map<number, Relationship>();

  const consider = (rel: Relationship): void => {
    if (rel.slot === subject) return;
    const existing = bySlot.get(rel.slot);
    if (
      existing === undefined ||
      KIND_RANK[rel.kind] > KIND_RANK[existing.kind] ||
      (KIND_RANK[rel.kind] === KIND_RANK[existing.kind] && rel.strength > existing.strength)
    ) {
      bySlot.set(rel.slot, rel);
    }
  };

  // Lineage first (they carry the strongest narrative weight). Give kin a solid
  // baseline strength so blood ties surface even without a strong affinity edge.
  for (const [slot, name] of parents) consider({ slot, name, kind: 'parent', strength: 0.85 });
  for (const [slot, name] of children) consider({ slot, name, kind: 'child', strength: 0.85 });
  for (const [slot, name] of mates) consider({ slot, name, kind: 'mate', strength: 0.9 });

  // Social ties: type by the richest applicable signal, else friend/kin.
  for (const t of ties) {
    let kind: RelationKind;
    if (mates.has(t.slot)) kind = 'mate';
    else if (parents.has(t.slot)) kind = 'parent';
    else if (children.has(t.slot)) kind = 'child';
    else if (t.isRival) kind = 'rival';
    else if (t.isClanLeader) kind = 'clanLeader';
    else if (t.sameClan) kind = 'kin';
    else kind = 'friend';
    // A rival's "strength" is its antagonism; we surface the affinity magnitude
    // either way so the mini-graph can size the edge.
    consider({ slot: t.slot, name: t.name, kind, strength: clamp01(t.weight) });
  }

  const out = [...bySlot.values()];
  out.sort((a, b) => {
    if (b.strength !== a.strength) return b.strength - a.strength;
    if (KIND_RANK[b.kind] !== KIND_RANK[a.kind]) return KIND_RANK[b.kind] - KIND_RANK[a.kind];
    return a.slot - b.slot;
  });
  return out.slice(0, limit);
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
