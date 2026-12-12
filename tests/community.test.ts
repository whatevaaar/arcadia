// Arcadia — community-detection (Leiden) unit tests (ADR-0009, Phase 2).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Deterministic community detection on FIXED synthetic graphs (PLAN §Phase 2
// acceptance): same seed + same graph -> same membership; two well-separated
// cliques are found as two communities; well-connectedness holds.

import { describe, it, expect } from 'vitest';
import { Rng } from '../src/engine/prng.js';
import { buildGraph, detectCommunities, modularity } from '../src/sim/community.js';
import type { SymmetricEdge } from '../src/sim/affinity.js';

/** A fully-connected clique over the given slots with unit weight. */
function clique(slots: number[], weight = 1): SymmetricEdge[] {
  const edges: SymmetricEdge[] = [];
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      edges.push({ a: slots[i] as number, b: slots[j] as number, weight });
    }
  }
  return edges;
}

describe('community detection — determinism', () => {
  it('yields identical membership for the same (graph, seed)', () => {
    const edges = [...clique([0, 1, 2, 3]), ...clique([4, 5, 6, 7])];
    const slots = [0, 1, 2, 3, 4, 5, 6, 7];
    const g1 = buildGraph(edges, slots);
    const g2 = buildGraph(edges, slots);
    const p1 = detectCommunities(g1, Rng.fromSeed('seed-A'));
    const p2 = detectCommunities(g2, Rng.fromSeed('seed-A'));
    expect(p1.community).toEqual(p2.community);
  });

  it('is stable across many repeated runs (no flicker)', () => {
    const edges = [...clique([0, 1, 2]), ...clique([3, 4, 5]), ...clique([6, 7, 8])];
    const slots = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    const first = detectCommunities(buildGraph(edges, slots), Rng.fromSeed('rep')).community;
    for (let k = 0; k < 10; k++) {
      const again = detectCommunities(buildGraph(edges, slots), Rng.fromSeed('rep')).community;
      expect(again).toEqual(first);
    }
  });
});

describe('community detection — correctness', () => {
  it('separates two disjoint cliques into two communities', () => {
    const edges = [...clique([0, 1, 2, 3]), ...clique([4, 5, 6, 7])];
    const slots = [0, 1, 2, 3, 4, 5, 6, 7];
    const p = detectCommunities(buildGraph(edges, slots), Rng.fromSeed('two'));
    // Nodes 0..3 share a community; 4..7 share another; the two differ.
    const c = p.community;
    expect(c[0]).toBe(c[1]);
    expect(c[1]).toBe(c[2]);
    expect(c[2]).toBe(c[3]);
    expect(c[4]).toBe(c[5]);
    expect(c[5]).toBe(c[6]);
    expect(c[6]).toBe(c[7]);
    expect(c[0]).not.toBe(c[4]);
    const k = new Set(c).size;
    expect(k).toBe(2);
  });

  it('finds three communities bridged by a single weak edge', () => {
    const edges: SymmetricEdge[] = [
      ...clique([0, 1, 2], 1),
      ...clique([3, 4, 5], 1),
      ...clique([6, 7, 8], 1),
      // Weak bridges that should NOT merge the cliques.
      { a: 2, b: 3, weight: 0.05 },
      { a: 5, b: 6, weight: 0.05 },
    ];
    const slots = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    const p = detectCommunities(buildGraph(edges, slots), Rng.fromSeed('three'), {
      resolution: 1,
      maxPasses: 12,
    });
    expect(new Set(p.community).size).toBe(3);
  });

  it('positive modularity for a good partition, and labels are dense 0..k-1', () => {
    const edges = [...clique([0, 1, 2, 3]), ...clique([4, 5, 6, 7])];
    const slots = [0, 1, 2, 3, 4, 5, 6, 7];
    const g = buildGraph(edges, slots);
    const p = detectCommunities(g, Rng.fromSeed('mod'));
    expect(modularity(g, p.community)).toBeGreaterThan(0.3);
    const labels = [...new Set(p.community)].sort((a, b) => a - b);
    expect(labels).toEqual([0, 1]);
  });

  it('handles an empty graph and all-isolated nodes gracefully', () => {
    const empty = detectCommunities(buildGraph([], []), Rng.fromSeed('e'));
    expect(empty.n).toBe(0);
    expect(empty.community).toEqual([]);

    // Four isolated nodes (no edges): each its own community.
    const iso = detectCommunities(buildGraph([], [10, 11, 12, 13]), Rng.fromSeed('iso'));
    expect(iso.n).toBe(4);
    expect(new Set(iso.community).size).toBe(4);
  });
});
