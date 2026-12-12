// Arcadia — affinity-graph unit tests (Phase 2 substrate, ADR-0007).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The affinity graph is the per-individual social substrate. These tests pin its
// determinism: the increment is a pure function of its inputs; reinforcement,
// decay/prune and the symmetric-edge build are reproducible and bounded.

import { describe, it, expect } from 'vitest';
import { AffinityGraph, affinityIncrement, geneDistanceL1 } from '../src/sim/affinity.js';

const INC = {
  proximityBase: 0.05,
  geneWeight: 0.05,
  kin: false,
  kinWeight: 0.08,
  sharedMemory: 0,
  sharedMemoryWeight: 0.03,
};

describe('affinityIncrement', () => {
  it('is a deterministic, monotone function of its factors', () => {
    const base = affinityIncrement({ ...INC, geneDistance: 0.5 });
    expect(affinityIncrement({ ...INC, geneDistance: 0.5 })).toBe(base);
    // Closer genes (smaller distance) -> larger increment.
    const closer = affinityIncrement({ ...INC, geneDistance: 0.1 });
    expect(closer).toBeGreaterThan(base);
    // Kinship adds affinity.
    const kin = affinityIncrement({ ...INC, geneDistance: 0.5, kin: true });
    expect(kin).toBeGreaterThan(base);
    // Shared memory adds affinity.
    const mem = affinityIncrement({ ...INC, geneDistance: 0.5, sharedMemory: 3 });
    expect(mem).toBeGreaterThan(base);
  });
});

describe('geneDistanceL1', () => {
  it('is 0 for identical vectors and in [0,1]', () => {
    expect(geneDistanceL1([0.2, 0.4, 0.6], [0.2, 0.4, 0.6])).toBe(0);
    const d = geneDistanceL1([0, 0, 0], [1, 1, 1]);
    expect(d).toBeGreaterThan(0);
    expect(d).toBeLessThanOrEqual(1);
  });
});

describe('AffinityGraph', () => {
  it('reinforces, clamps to [0,1], and keeps ties strongest-first', () => {
    const g = new AffinityGraph(10);
    g.ensure(0);
    g.reinforce(0, 5, 0.3);
    g.reinforce(0, 7, 0.6);
    g.reinforce(0, 5, 0.5); // 0->5 now 0.8
    g.reorder(0);
    const ties = g.tiesOf(0);
    expect(ties[0]?.other).toBe(5); // 0.8 strongest
    expect(ties[0]?.weight).toBeCloseTo(0.8, 6);
    expect(ties[1]?.other).toBe(7);
    // Clamp.
    g.reinforce(0, 5, 5);
    expect(g.weightBetween(0, 5)).toBe(1);
  });

  it('caps each being to its top-K ties', () => {
    const g = new AffinityGraph(3);
    g.ensure(0);
    for (let other = 1; other <= 8; other++) g.reinforce(0, other, other * 0.1);
    g.reorder(0);
    expect(g.tiesOf(0).length).toBe(3);
    // The three strongest are others 8,7,6.
    expect(g.tiesOf(0).map((t) => t.other)).toEqual([8, 7, 6]);
  });

  it('decays and prunes dead/weak ties deterministically', () => {
    const g = new AffinityGraph(10);
    g.ensure(0);
    g.ensure(1);
    g.reinforce(0, 1, 0.5);
    g.reinforce(0, 2, 0.03); // weak; 2 is "dead" below
    g.reorder(0);
    // slot 2 is not alive; retain 0.5 -> 0.25 for the live tie, prune the dead one.
    g.decayAndPrune(0.5, 0.02, (slot) => slot === 0 || slot === 1);
    const ties = g.tiesOf(0);
    expect(ties.length).toBe(1);
    expect(ties[0]?.other).toBe(1);
    expect(ties[0]?.weight).toBeCloseTo(0.25, 6);
  });

  it('builds symmetric edges once per undirected pair, ascending', () => {
    const g = new AffinityGraph(10);
    g.ensure(0);
    g.ensure(1);
    g.ensure(2);
    g.reinforce(0, 1, 0.4);
    g.reinforce(1, 0, 0.6); // mean 0.5
    g.reinforce(1, 2, 0.3); // one-directional
    g.reorderAll();
    const edges = g.symmetricEdges(0.1);
    // Edge {0,1} with mean weight 0.5; edge {1,2} one-directional mean 0.15.
    const e01 = edges.find((e) => e.a === 0 && e.b === 1);
    expect(e01?.weight).toBeCloseTo(0.5, 6);
    const e12 = edges.find((e) => e.a === 1 && e.b === 2);
    expect(e12?.weight).toBeCloseTo(0.15, 6);
    // Ascending (a,b) order.
    for (let i = 1; i < edges.length; i++) {
      const prev = edges[i - 1];
      const cur = edges[i];
      if (prev === undefined || cur === undefined) continue;
      expect(prev.a < cur.a || (prev.a === cur.a && prev.b <= cur.b)).toBe(true);
    }
  });

  it('respects the minimum edge weight filter', () => {
    const g = new AffinityGraph(10);
    g.ensure(0);
    g.ensure(1);
    g.reinforce(0, 1, 0.05);
    g.reinforce(1, 0, 0.05);
    g.reorderAll();
    expect(g.symmetricEdges(0.12)).toHaveLength(0);
    expect(g.symmetricEdges(0.01)).toHaveLength(1);
  });
});
