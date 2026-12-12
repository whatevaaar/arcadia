// Arcadia — relationship extraction + ranking (Tanda 1, ADR-0016).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Pure projection logic: from affinity ties + lineage events, type + rank a
// being's most important relationships. No rendering tested.

import { describe, it, expect } from 'vitest';
import { EventKind } from '../src/sim/events.js';
import type { SimEvent } from '../src/sim/events.js';
import { rankRelationships, resolveLineage, type TieInput } from '../src/sim/relationships.js';

let nextId = 0;
function repro(pa: number, pb: number, child: number, names: [string, string, string]): SimEvent {
  return {
    id: nextId++,
    kind: EventKind.Reproduction,
    tick: nextId,
    subjects: [pa, pb, child],
    payload: { name: names[0], otherName: names[1], childName: names[2] },
    clanIds: [],
    ideologyIds: [],
    polityIds: [],
    settlementIds: [],
  };
}

function tie(over: Partial<TieInput> & { slot: number; name: string }): TieInput {
  return {
    weight: 0.5,
    sameClan: false,
    isClanLeader: false,
    isRival: false,
    ...over,
  };
}

describe('resolveLineage', () => {
  it('finds parents, children and mates from reproduction events', () => {
    nextId = 0;
    // 1 + 2 -> 10 (so 1,2 are 10's parents); 10 + 3 -> 20 (10 is a parent, 3 a mate).
    const events = [repro(1, 2, 10, ['Ana', 'Bo', 'Cy']), repro(10, 3, 20, ['Cy', 'Di', 'El'])];
    const lin = resolveLineage(10, events);
    expect([...lin.parents.keys()].sort()).toEqual([1, 2]);
    expect([...lin.children.keys()]).toEqual([20]);
    expect([...lin.mates.keys()]).toEqual([3]);
    expect(lin.parents.get(1)).toBe('Ana');
  });
});

describe('rankRelationships', () => {
  it('types ties by the most specific relation and ranks mates/kin above friends', () => {
    nextId = 0;
    const events = [repro(1, 2, 10, ['Ana', 'Bo', 'Cy']), repro(10, 3, 20, ['Cy', 'Di', 'El'])];
    const ties: TieInput[] = [
      tie({ slot: 3, name: 'Di', weight: 0.4 }), // a mate (co-parent of 20)
      tie({ slot: 99, name: 'Zed', weight: 0.9, sameClan: false }), // a friend
      tie({ slot: 1, name: 'Ana', weight: 0.2, sameClan: true }), // a parent
    ];
    const rels = rankRelationships({ subject: 10, ties, events });
    const byName = new Map(rels.map((r) => [r.name, r.kind]));
    expect(byName.get('Di')).toBe('mate');
    expect(byName.get('Ana')).toBe('parent');
    expect(byName.get('Zed')).toBe('friend');
    expect(byName.get('El')).toBe('child'); // from lineage even without a tie
    // Mate (strength 0.9) + child (0.85) + parent (0.85) outrank the friend tie.
    expect(rels[0]?.kind).toBe('mate');
  });

  it('marks rivals and clan leaders from tie flags', () => {
    nextId = 0;
    const ties: TieInput[] = [
      tie({ slot: 5, name: 'Rex', isRival: true, weight: 0.6 }),
      tie({ slot: 6, name: 'Leo', isClanLeader: true, sameClan: true, weight: 0.5 }),
    ];
    const rels = rankRelationships({ subject: 1, ties, events: [] });
    const byName = new Map(rels.map((r) => [r.name, r.kind]));
    expect(byName.get('Rex')).toBe('rival');
    expect(byName.get('Leo')).toBe('clanLeader');
  });

  it('is deterministic and capped at the limit', () => {
    nextId = 0;
    const ties: TieInput[] = Array.from({ length: 10 }, (_, i) =>
      tie({ slot: i + 2, name: `B${i}`, weight: 1 - i * 0.05 }),
    );
    const a = rankRelationships({ subject: 1, ties, events: [] }, 4);
    const b = rankRelationships({ subject: 1, ties, events: [] }, 4);
    expect(a).toEqual(b);
    expect(a.length).toBe(4);
  });

  it('never includes the subject itself', () => {
    nextId = 0;
    const ties: TieInput[] = [tie({ slot: 1, name: 'Self', weight: 1 })];
    const rels = rankRelationships({ subject: 1, ties, events: [] });
    expect(rels.every((r) => r.slot !== 1)).toBe(true);
  });
});
