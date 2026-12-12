// Arcadia — chronicle follow/filter projection logic (ADR-0015).
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// PURE UI/projection logic (no DOM, no sim). Given a list of structured events
// and a "followed subject", it decides which events the chronicle shows and
// which being the camera follows. It is unit-tested in isolation (tests/
// follow.test.ts) — a deliberate design so the narrative-focus feature (the
// owner's "follow modes") is verifiable without rendering.
//
// Determinism note: this reads the event log + derived structures and produces a
// view; it never mutates sim state. The sim is untouched.

import type { SimEvent } from '../sim/events.js';
import { EventKind } from '../sim/events.js';

/**
 * How the chronicle is focused:
 *   - 'all'          — the firehose (current behavior): every event.
 *   - 'civilization' — one polity: its clans, cities, wars, schisms.
 *   - 'bloodline'    — a being + its ancestors & descendants (lineage thread).
 *   - 'individual'   — one being's personal thread (events it is a subject of).
 */
export type FollowMode = 'all' | 'civilization' | 'bloodline' | 'individual';

/**
 * The currently followed subject. `id` is interpreted per mode:
 *   - 'individual'/'bloodline': a being slot id.
 *   - 'civilization': a polity id.
 *   - 'all': ignored.
 */
export interface FollowSubject {
  readonly mode: FollowMode;
  readonly id: number;
}

/** The default subject: the firehose. */
export const FOLLOW_ALL: FollowSubject = { mode: 'all', id: -1 };

/**
 * Resolve a being's bloodline (the being itself + all ancestors + all
 * descendants) from Reproduction events. A Reproduction event's subjects are
 * `[parentA, parentB, child]` (see living-world); we build a parent→child and
 * child→parents adjacency from the events we can see, then walk both directions
 * transitively. Returns the set of slot ids in the bloodline (including `root`).
 *
 * Because the event log is bounded (a ring buffer), this resolves the bloodline
 * that is *currently legible* — exactly what the chronicle can narrate. That is
 * the correct scope for a live follow view.
 */
export function resolveBloodline(events: readonly SimEvent[], root: number): Set<number> {
  // child -> [parents], parent -> [children]
  const parentsOf = new Map<number, number[]>();
  const childrenOf = new Map<number, number[]>();
  for (const e of events) {
    if (e.kind !== EventKind.Reproduction) continue;
    const s = e.subjects;
    if (s.length < 3) continue;
    const pa = s[0] as number;
    const pb = s[1] as number;
    const child = s[2] as number;
    const parents = parentsOf.get(child) ?? [];
    if (!parents.includes(pa)) parents.push(pa);
    if (!parents.includes(pb)) parents.push(pb);
    parentsOf.set(child, parents);
    for (const p of [pa, pb]) {
      const kids = childrenOf.get(p) ?? [];
      if (!kids.includes(child)) kids.push(child);
      childrenOf.set(p, kids);
    }
  }

  const blood = new Set<number>([root]);
  // Walk ancestors.
  const upStack = [root];
  while (upStack.length > 0) {
    const node = upStack.pop() as number;
    for (const p of parentsOf.get(node) ?? []) {
      if (!blood.has(p)) {
        blood.add(p);
        upStack.push(p);
      }
    }
  }
  // Walk descendants.
  const downStack = [root];
  while (downStack.length > 0) {
    const node = downStack.pop() as number;
    for (const ch of childrenOf.get(node) ?? []) {
      if (!blood.has(ch)) {
        blood.add(ch);
        downStack.push(ch);
      }
    }
  }
  return blood;
}

/**
 * Does an event touch any being in `slots`? (subject-level match.)
 */
function touchesAnyBeing(event: SimEvent, slots: ReadonlySet<number>): boolean {
  for (const s of event.subjects) {
    if (slots.has(s)) return true;
  }
  return false;
}

/**
 * Decide whether a single event is visible under a followed subject.
 *
 * - 'all': always visible.
 * - 'individual': the being is a subject of the event.
 * - 'bloodline': any bloodline member is a subject of the event (pass the
 *   precomputed bloodline set to avoid recomputing per event).
 * - 'civilization': the event concerns the polity directly (polityIds), OR it
 *   is a faith/clan event whose clan is a member of the realm (passed in
 *   `realmClanIds`), OR a settlement belonging to the realm (`realmSettlementIds`).
 */
export function isEventVisible(
  event: SimEvent,
  subject: FollowSubject,
  ctx: {
    readonly bloodline?: ReadonlySet<number>;
    readonly realmClanIds?: ReadonlySet<number>;
    readonly realmSettlementIds?: ReadonlySet<number>;
  } = {},
): boolean {
  switch (subject.mode) {
    case 'all':
      return true;
    case 'individual':
      return event.subjects.includes(subject.id);
    case 'bloodline':
      return ctx.bloodline !== undefined && touchesAnyBeing(event, ctx.bloodline);
    case 'civilization': {
      if (event.polityIds.includes(subject.id)) return true;
      if (ctx.realmClanIds !== undefined) {
        for (const c of event.clanIds) if (ctx.realmClanIds.has(c)) return true;
      }
      if (ctx.realmSettlementIds !== undefined) {
        for (const s of event.settlementIds) if (ctx.realmSettlementIds.has(s)) return true;
      }
      return false;
    }
    default:
      return false;
  }
}

/**
 * Filter an event list to those visible under the followed subject. Preserves
 * input order (the chronicle shows events oldest-first).
 */
export function filterEvents(
  events: readonly SimEvent[],
  subject: FollowSubject,
  ctx: {
    readonly bloodline?: ReadonlySet<number>;
    readonly realmClanIds?: ReadonlySet<number>;
    readonly realmSettlementIds?: ReadonlySet<number>;
  } = {},
): SimEvent[] {
  if (subject.mode === 'all') return events.slice();
  return events.filter((e) => isEventVisible(e, subject, ctx));
}

/**
 * Pick the being slot the camera should follow for the current subject, given a
 * fallback (e.g. the Director's focus slot). For 'individual'/'bloodline' this is
 * the subject being; for 'civilization'/'all' the camera stays on the fallback
 * (the realm centroid / Director focus are handled by the caller via the
 * read-model). Returns -1 when there is nothing specific to follow.
 */
export function cameraTargetSlot(subject: FollowSubject): number {
  if (subject.mode === 'individual' || subject.mode === 'bloodline') return subject.id;
  return -1;
}
