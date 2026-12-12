// Arcadia — search/jump-to + dynasty tree + relation lines (Tanda 1, ADR-0016).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Pure projection logic for the search box, the compact lineage tree, and the
// on-demand relationship-line geometry. No rendering tested.

import { describe, it, expect } from 'vitest';
import { searchEntities, matchScore, normalize } from '../src/sim/search.js';
import type { SearchEntity } from '../src/sim/search.js';
import { buildDynasty } from '../src/sim/dynasty.js';
import { buildRelationLines } from '../src/sim/relation-lines.js';
import type { Relationship } from '../src/sim/relationships.js';
import { EventKind } from '../src/sim/events.js';
import type { SimEvent } from '../src/sim/events.js';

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

describe('search normalize + matchScore', () => {
  it('normalizes case + diacritics', () => {
    expect(normalize('Hásáéháérn')).toBe('hasaehaern');
  });
  it('scores exact > prefix > substring > none', () => {
    expect(matchScore('Vael', 'vael')).toBe(1);
    expect(matchScore('Vaelorn', 'vael')).toBeGreaterThan(matchScore('Xvael', 'vael'));
    expect(matchScore('Xvael', 'vael')).toBeGreaterThan(0);
    expect(matchScore('Orin', 'zzz')).toBe(0);
  });
});

describe('searchEntities', () => {
  const entities: SearchEntity[] = [
    { kind: 'being', id: 1, name: 'Vael', x: 0, y: 0, weight: 1 },
    { kind: 'clan', id: 2, name: 'Vaelorn', x: 0, y: 0, weight: 10 },
    { kind: 'realm', id: 3, name: 'Vaelheim', x: 0, y: 0, weight: 100 },
    { kind: 'being', id: 4, name: 'Orin', x: 0, y: 0, weight: 1 },
  ];
  it('ranks matches best-first, exact over prefix', () => {
    const hits = searchEntities(entities, 'vael');
    expect(hits[0]?.name).toBe('Vael'); // exact match wins
    expect(hits.map((h) => h.name)).not.toContain('Orin');
  });
  it('breaks ties toward bigger kinds (realm > clan > being)', () => {
    const hits = searchEntities(entities, 'vaelh');
    expect(hits[0]?.kind).toBe('realm');
  });
  it('returns [] for no match', () => {
    expect(searchEntities(entities, 'zzz')).toEqual([]);
  });
  it('is deterministic', () => {
    expect(searchEntities(entities, 'va')).toEqual(searchEntities(entities, 'va'));
  });
});

describe('buildDynasty', () => {
  it('collects ancestors and descendants with generations', () => {
    nextId = 0;
    // 1 + 2 -> 10 ; 10 + 3 -> 20 ; 20 + 4 -> 30
    const events = [
      repro(1, 2, 10, ['A', 'B', 'C']),
      repro(10, 3, 20, ['C', 'D', 'E']),
      repro(20, 4, 30, ['E', 'F', 'G']),
    ];
    const d = buildDynasty(10, events);
    const ancSlots = d.ancestors.map((a) => a.slot).sort((x, y) => x - y);
    expect(ancSlots).toContain(1);
    expect(ancSlots).toContain(2);
    const descSlots = d.descendants.map((x) => x.slot).sort((x, y) => x - y);
    expect(descSlots).toContain(20);
    expect(descSlots).toContain(30); // grandchild
    expect(d.ancestors[0]?.generation).toBe(-1);
  });

  it('a founder with no lineage has empty branches', () => {
    const d = buildDynasty(99, []);
    expect(d.ancestors).toEqual([]);
    expect(d.descendants).toEqual([]);
  });
});

describe('buildRelationLines', () => {
  const rels: Relationship[] = [
    { slot: 2, name: 'Mate', kind: 'mate', strength: 0.9 },
    { slot: 3, name: 'Gone', kind: 'child', strength: 0.8 },
    { slot: 4, name: 'Rival', kind: 'rival', strength: 0.5 },
  ];
  it('builds a line per relation that has a position, skipping the absent', () => {
    const pos = (slot: number): { x: number; y: number } | null =>
      slot === 3 ? null : { x: slot * 10, y: slot * 5 };
    const lines = buildRelationLines(1, 0, 0, rels, pos);
    expect(lines.map((l) => l.toSlot)).toEqual([2, 4]); // 3 skipped (no position)
    expect(lines[0]).toMatchObject({ kind: 'mate', toX: 20, toY: 10, strength: 0.9 });
  });

  it('never draws a line to the subject itself', () => {
    const selfRel: Relationship[] = [{ slot: 1, name: 'Self', kind: 'friend', strength: 1 }];
    const lines = buildRelationLines(1, 0, 0, selfRel, () => ({ x: 5, y: 5 }));
    expect(lines).toEqual([]);
  });
});
