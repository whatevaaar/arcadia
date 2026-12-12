// Arcadia — belief dynamics unit tests (Deffuant–Weisbuch + clustering, ADR-0010/0013).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PLAN.md §Phase 3 acceptance (opinion-dynamics unit tests):
//   - within-threshold pairs converge toward each other and stop within epsilon;
//   - beyond-threshold pairs do NOT converge;
//   - behaviour is conserved/as-modelled and fully deterministic.
// Plus the belief-space density clustering (ideology derivation, ADR-0013).

import { describe, it, expect } from 'vitest';
import {
  beliefDistance,
  deffuantInteract,
  clusterBeliefs,
  beliefVariance,
} from '../src/sim/beliefs.js';
import type { DeffuantParams, BeliefPoint } from '../src/sim/beliefs.js';

const PARAMS: DeffuantParams = {
  confidenceThreshold: 0.5,
  mu: 0.2,
  repulsionThreshold: 1.15,
  repulsion: 0.05,
  repulsionMinConviction: 0.6,
};

/** Apply one interaction to a copy of the two belief vectors (as the sim does). */
function step(
  a: readonly number[],
  b: readonly number[],
  wA: number,
  wB: number,
  params: DeffuantParams,
): { a: number[]; b: number[]; converged: boolean; diverged: boolean } {
  const upd = deffuantInteract(a, b, wA, wB, params);
  const na = a.map((v, i) => clamp01(v + (upd.deltaA[i] as number)));
  const nb = b.map((v, i) => clamp01(v + (upd.deltaB[i] as number)));
  return { a: na, b: nb, converged: upd.converged, diverged: upd.diverged };
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

describe('beliefDistance', () => {
  it('is zero for identical vectors and Euclidean otherwise', () => {
    expect(beliefDistance([0.5, 0.5], [0.5, 0.5])).toBe(0);
    expect(beliefDistance([0, 0], [0.3, 0.4])).toBeCloseTo(0.5, 6);
  });
});

describe('Deffuant–Weisbuch within confidence threshold', () => {
  it('two close beliefs converge toward each other', () => {
    const a0 = [0.4, 0.5, 0.5, 0.5];
    const b0 = [0.6, 0.5, 0.5, 0.5]; // distance 0.2 < threshold
    const r = step(a0, b0, 1, 1, PARAMS);
    expect(r.converged).toBe(true);
    // Each moved toward the other (A up on axis 0, B down on axis 0).
    expect(r.a[0] as number).toBeGreaterThan(a0[0] as number);
    expect(r.b[0] as number).toBeLessThan(b0[0] as number);
    // The gap shrank.
    expect(beliefDistance(r.a, r.b)).toBeLessThan(beliefDistance(a0, b0));
  });

  it('repeated interaction drives the pair together and STOPS within epsilon', () => {
    let a = [0.3, 0.3, 0.7, 0.4];
    let b = [0.55, 0.45, 0.5, 0.6]; // within threshold (distance ~0.37)
    expect(beliefDistance(a, b)).toBeLessThan(PARAMS.confidenceThreshold);
    for (let i = 0; i < 200; i++) {
      const r = step(a, b, 1, 1, PARAMS);
      a = r.a;
      b = r.b;
    }
    // They converge to (approximately) a shared belief: the gap collapses to ~0.
    expect(beliefDistance(a, b)).toBeLessThan(1e-3);
  });

  it('a low-conviction partner barely moves the other (asymmetric persuasion)', () => {
    const a0 = [0.4, 0.5, 0.5, 0.5];
    const b0 = [0.6, 0.5, 0.5, 0.5];
    // weightA (how much A is pulled toward B) is tiny => A barely moves.
    const r = step(a0, b0, 0.05, 1, PARAMS);
    const aMove = Math.abs((r.a[0] as number) - (a0[0] as number));
    const bMove = Math.abs((r.b[0] as number) - (b0[0] as number));
    expect(bMove).toBeGreaterThan(aMove);
  });
});

describe('Deffuant–Weisbuch beyond confidence threshold', () => {
  it('two distant beliefs do NOT converge (no change)', () => {
    const a0 = [0.1, 0.1, 0.9, 0.1];
    const b0 = [0.9, 0.9, 0.1, 0.9]; // distance 1.6 > threshold, < repulsion? no: > repulsion
    const dist = beliefDistance(a0, b0);
    expect(dist).toBeGreaterThan(PARAMS.confidenceThreshold);
    // Use LOW conviction so no repulsion fires: expect zero movement.
    const r = step(a0, b0, 0.1, 0.1, PARAMS);
    expect(r.converged).toBe(false);
    expect(r.diverged).toBe(false);
    expect(r.a).toEqual(a0);
    expect(r.b).toEqual(b0);
  });

  it('two zealots far apart DIVERGE (polarization) past the repulsion threshold', () => {
    const a0 = [0.15, 0.15, 0.85, 0.15];
    const b0 = [0.9, 0.9, 0.1, 0.9]; // distance > repulsionThreshold
    expect(beliefDistance(a0, b0)).toBeGreaterThan(PARAMS.repulsionThreshold);
    const r = step(a0, b0, 1, 1, PARAMS); // high conviction
    expect(r.diverged).toBe(true);
    // The gap grew (or stayed maxed if clamped) — never shrank.
    expect(beliefDistance(r.a, r.b)).toBeGreaterThanOrEqual(beliefDistance(a0, b0) - 1e-9);
  });

  it('a boundary pair just over the threshold stays put (no convergence)', () => {
    const a0 = [0.5, 0.5, 0.5, 0.5];
    const b0 = [0.5 + 0.51, 0.5, 0.5, 0.5]; // distance 0.51 > 0.5 threshold
    const r = step(a0, b0, 1, 1, PARAMS);
    expect(r.converged).toBe(false);
  });
});

describe('determinism', () => {
  it('the same inputs always produce the same update', () => {
    const a = [0.3, 0.4, 0.5, 0.6];
    const b = [0.5, 0.5, 0.5, 0.5];
    const r1 = deffuantInteract(a, b, 0.7, 0.3, PARAMS);
    const r2 = deffuantInteract(a, b, 0.7, 0.3, PARAMS);
    expect(r1).toEqual(r2);
  });
});

describe('belief-space density clustering (ideology derivation)', () => {
  const CLUSTER = { clusterRadius: 0.3, minSize: 3 };

  function pts(groups: { belief: number[]; conviction?: number }[][]): BeliefPoint[] {
    const out: BeliefPoint[] = [];
    let slot = 0;
    for (const group of groups) {
      for (const p of group) {
        out.push({ slot: slot++, belief: p.belief, conviction: p.conviction ?? 0.5 });
      }
    }
    return out;
  }

  it('separates two well-separated belief blobs into two clusters', () => {
    const points = pts([
      [
        { belief: [0.1, 0.1, 0.1, 0.1] },
        { belief: [0.12, 0.08, 0.1, 0.11] },
        { belief: [0.09, 0.11, 0.12, 0.1] },
      ],
      [
        { belief: [0.9, 0.9, 0.9, 0.9] },
        { belief: [0.88, 0.92, 0.9, 0.9] },
        { belief: [0.91, 0.89, 0.88, 0.9] },
      ],
    ]);
    const clusters = clusterBeliefs(points, CLUSTER);
    expect(clusters.length).toBe(2);
    for (const c of clusters) expect(c.members.length).toBe(3);
  });

  it('drops clusters below the minimum size', () => {
    const points = pts([
      [
        { belief: [0.1, 0.1, 0.1, 0.1] },
        { belief: [0.11, 0.1, 0.1, 0.1] },
        { belief: [0.1, 0.11, 0.1, 0.1] },
      ],
      // A lone outlier (size 1 < minSize 3): dropped.
      [{ belief: [0.95, 0.95, 0.95, 0.95] }],
    ]);
    const clusters = clusterBeliefs(points, CLUSTER);
    expect(clusters.length).toBe(1);
  });

  it('anchors a cluster at its highest-conviction member (the prophet)', () => {
    const points = pts([
      [
        { belief: [0.2, 0.2, 0.2, 0.2], conviction: 0.3 },
        { belief: [0.22, 0.2, 0.2, 0.2], conviction: 0.95 }, // the zealot
        { belief: [0.2, 0.22, 0.2, 0.2], conviction: 0.4 },
      ],
    ]);
    const clusters = clusterBeliefs(points, CLUSTER);
    expect(clusters.length).toBe(1);
    const anchor = clusters[0]?.anchorSlot;
    expect(anchor).toBe(1); // slot 1 had conviction 0.95
  });

  it('is deterministic (same points -> same clusters)', () => {
    const points = pts([
      [
        { belief: [0.3, 0.3, 0.3, 0.3] },
        { belief: [0.32, 0.3, 0.3, 0.3] },
        { belief: [0.3, 0.32, 0.3, 0.3] },
        { belief: [0.31, 0.31, 0.3, 0.3] },
      ],
    ]);
    const a = clusterBeliefs(points, CLUSTER);
    const b = clusterBeliefs(points, CLUSTER);
    expect(a).toEqual(b);
  });

  it('reports higher variance for a loose cluster than a tight one', () => {
    const tight = [
      [0.5, 0.5, 0.5, 0.5],
      [0.51, 0.5, 0.5, 0.5],
      [0.5, 0.51, 0.5, 0.5],
    ];
    const loose = [
      [0.3, 0.3, 0.3, 0.3],
      [0.7, 0.3, 0.5, 0.6],
      [0.5, 0.7, 0.3, 0.4],
    ];
    expect(beliefVariance(loose)).toBeGreaterThan(beliefVariance(tight));
  });
});
