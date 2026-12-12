// Arcadia — chronicle follow-mode projection logic (ADR-0015).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Pure projection logic: given an event list + a followed subject, the correct
// subset shows, and bloodline resolves ancestors/descendants correctly. No sim
// state is touched; this is the testable core of the owner's "follow modes".

import { describe, it, expect } from 'vitest';
import { EventKind } from '../src/sim/events.js';
import type { SimEvent, EventPayload } from '../src/sim/events.js';
import {
  resolveBloodline,
  filterEvents,
  isEventVisible,
  cameraTargetSlot,
  FOLLOW_ALL,
} from '../src/ui/follow.js';

let nextId = 0;

/** Build a minimal SimEvent for tests. */
function ev(
  kind: EventKind,
  subjects: number[],
  extra: Partial<Pick<SimEvent, 'clanIds' | 'ideologyIds' | 'polityIds' | 'settlementIds'>> = {},
  payload: EventPayload = {},
): SimEvent {
  return {
    id: nextId++,
    kind,
    tick: nextId,
    subjects,
    payload,
    clanIds: extra.clanIds ?? [],
    ideologyIds: extra.ideologyIds ?? [],
    polityIds: extra.polityIds ?? [],
    settlementIds: extra.settlementIds ?? [],
  };
}

describe('resolveBloodline', () => {
  it('includes the being itself even with no lineage events', () => {
    const blood = resolveBloodline([], 7);
    expect([...blood]).toEqual([7]);
  });

  it('resolves ancestors and descendants transitively', () => {
    // Family tree:
    //   1 + 2 -> 3      (3's parents are 1,2)
    //   3 + 4 -> 5      (5's parents are 3,4)
    //   5 + 6 -> 7      (7's parents are 5,6)
    //   8 + 9 -> 10     (unrelated line)
    const events = [
      ev(EventKind.Reproduction, [1, 2, 3]),
      ev(EventKind.Reproduction, [3, 4, 5]),
      ev(EventKind.Reproduction, [5, 6, 7]),
      ev(EventKind.Reproduction, [8, 9, 10]),
    ];
    const blood = resolveBloodline(events, 5);
    // Ancestors of 5: both recorded parents (3 and co-parent 4), then 3's parents
    // (1, 2). Descendants of 5: its child 7. Co-parents of a DESCENDANT (6) are
    // in-laws, not blood — correctly excluded. So is the unrelated 8/9/10 line.
    expect(blood.has(5)).toBe(true);
    expect(blood.has(3)).toBe(true); // parent
    expect(blood.has(1)).toBe(true); // grandparent
    expect(blood.has(2)).toBe(true); // grandparent
    expect(blood.has(4)).toBe(true); // recorded co-parent of 5
    expect(blood.has(7)).toBe(true); // child
    // In-law (co-parent of the descendant 7) is NOT blood.
    expect(blood.has(6)).toBe(false);
    // The unrelated line is excluded.
    expect(blood.has(8)).toBe(false);
    expect(blood.has(10)).toBe(false);
  });

  it('does not loop forever on malformed cyclic data', () => {
    const events = [
      ev(EventKind.Reproduction, [1, 2, 3]),
      ev(EventKind.Reproduction, [3, 2, 1]), // pathological: 1 is now also 3's child
    ];
    const blood = resolveBloodline(events, 1);
    expect(blood.size).toBeGreaterThanOrEqual(3);
  });
});

describe('filterEvents — individual mode', () => {
  it('shows only events the being is a subject of', () => {
    nextId = 0;
    const events = [
      ev(EventKind.Birth, [10]),
      ev(EventKind.Pairing, [10, 11]),
      ev(EventKind.Birth, [12]),
      ev(EventKind.DeathAge, [11]),
    ];
    const shown = filterEvents(events, { mode: 'individual', id: 10 });
    expect(shown.map((e) => e.id)).toEqual([0, 1]);
  });
});

describe('filterEvents — bloodline mode', () => {
  it('shows events touching any bloodline member', () => {
    nextId = 0;
    const lineage = [ev(EventKind.Reproduction, [1, 2, 3]), ev(EventKind.Reproduction, [3, 4, 5])];
    const other = [
      ev(EventKind.Birth, [5]), // descendant
      ev(EventKind.DeathAge, [99]), // stranger
      ev(EventKind.ComingOfAge, [1]), // ancestor
    ];
    const all = [...lineage, ...other];
    const blood = resolveBloodline(all, 3);
    const shown = filterEvents(all, { mode: 'bloodline', id: 3 }, { bloodline: blood });
    // The two reproduction events (touch 3), the birth of 5, the coming-of-age of 1.
    expect(shown.some((e) => e.subjects.includes(99))).toBe(false);
    expect(shown.some((e) => e.subjects.includes(5))).toBe(true);
    expect(shown.some((e) => e.subjects.includes(1))).toBe(true);
  });
});

describe('filterEvents — civilization mode', () => {
  it('shows events about the realm, its member clans, and its settlements', () => {
    nextId = 0;
    const realmClanIds = new Set([20, 21]);
    const realmSettlementIds = new Set([30]);
    const events = [
      ev(EventKind.PolityFounded, [1], { polityIds: [5] }), // direct realm event
      ev(EventKind.ClanFounded, [2], { clanIds: [20] }), // member clan
      ev(EventKind.Schism, [3], { clanIds: [21], ideologyIds: [9] }), // member clan schism
      ev(EventKind.SettlementCiudad, [4], { settlementIds: [30] }), // realm city
      ev(EventKind.ClanFounded, [5], { clanIds: [99] }), // foreign clan
      ev(EventKind.Birth, [6]), // unrelated life event
    ];
    const shown = filterEvents(
      events,
      { mode: 'civilization', id: 5 },
      { realmClanIds, realmSettlementIds },
    );
    const ids = shown.map((e) => e.id);
    expect(ids).toEqual([0, 1, 2, 3]);
  });
});

describe('all mode + camera target', () => {
  it('all mode shows everything, preserving order', () => {
    nextId = 0;
    const events = [ev(EventKind.Birth, [1]), ev(EventKind.DeathAge, [2])];
    expect(filterEvents(events, FOLLOW_ALL).map((e) => e.id)).toEqual([0, 1]);
    expect(isEventVisible(events[0] as SimEvent, FOLLOW_ALL)).toBe(true);
  });

  it('camera follows the being in individual/bloodline, not in all/civilization', () => {
    expect(cameraTargetSlot({ mode: 'individual', id: 42 })).toBe(42);
    expect(cameraTargetSlot({ mode: 'bloodline', id: 42 })).toBe(42);
    expect(cameraTargetSlot({ mode: 'civilization', id: 7 })).toBe(-1);
    expect(cameraTargetSlot(FOLLOW_ALL)).toBe(-1);
  });
});
