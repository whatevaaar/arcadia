// Arcadia — belief dynamics: Deffuant–Weisbuch transmission + density clustering.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The opinion-dynamics core (ADR-0010/0013): beliefs are vectors over the fixed
// BELIEF_AXES; this module provides the pure, deterministic primitives for
//   (1) measuring belief distance,
//   (2) a single Deffuant–Weisbuch bounded-confidence pairwise update (converge
//       within a confidence threshold, do nothing beyond it, optionally diverge
//       well beyond it for strong-conviction clashes → polarization), and
//   (3) density/threshold clustering of beings in belief space into ideologies
//       (ADR-0013: NOT Leiden — Euclidean proximity in a low-dim continuous space
//       is the ideology signal; high-conviction beings anchor clusters).
//
// Everything here is a pure function of its inputs (no RNG, no clock): it uses
// only +,-,*,/ and the sanctioned simMath.sqrt, so it is bit-exact across engines
// (ADR-0002). The living world calls these on deterministic sub-cadences.

import { sqrt } from '../engine/sim-math.js';

/** Euclidean distance between two belief vectors (aligned arrays). */
export function beliefDistance(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const d = (a[i] as number) - (b[i] as number);
    sum += d * d;
  }
  return sqrt(sum);
}

/** Squared Euclidean belief distance (cheaper where a sqrt is not needed). */
export function beliefDistanceSq(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const d = (a[i] as number) - (b[i] as number);
    sum += d * d;
  }
  return sum;
}

/** The tunables for one Deffuant–Weisbuch interaction. */
export interface DeffuantParams {
  /** Belief distance within which two beings converge (bounded confidence). */
  readonly confidenceThreshold: number;
  /** Base convergence factor µ in (0,0.5]: fraction of the gap each step closes. */
  readonly mu: number;
  /** Distance BEYOND which strong-conviction clashes diverge (polarization). */
  readonly repulsionThreshold: number;
  /** Divergence factor applied past repulsionThreshold for high-conviction pairs. */
  readonly repulsion: number;
  /** Min mean conviction for a beyond-threshold clash to actually repel. */
  readonly repulsionMinConviction: number;
}

/** The outcome of one pairwise interaction (what to add to each belief vector). */
export interface DeffuantUpdate {
  /** Per-axis deltas to apply to A's belief vector. */
  readonly deltaA: number[];
  /** Per-axis deltas to apply to B's belief vector. */
  readonly deltaB: number[];
  /** Whether the pair converged (within threshold). */
  readonly converged: boolean;
  /** Whether the pair diverged (polarized). */
  readonly diverged: boolean;
}

/**
 * One Deffuant–Weisbuch bounded-confidence interaction between beings A and B
 * (ADR-0010). Returns the per-axis deltas to apply to each belief vector; the
 * caller applies and clamps them. Deterministic and pure.
 *
 * - Within `confidenceThreshold`: each moves TOWARD the other by µ scaled by the
 *   partner's persuasiveness (`weightA`/`weightB`, typically conviction·affinity).
 *   A persuasive partner pulls harder; a high-conviction self (encoded by the
 *   OTHER's weight being what moves *this* one) is implicit in the asymmetry.
 * - Beyond `confidenceThreshold` but within `repulsionThreshold`: nothing.
 * - Beyond `repulsionThreshold` with mean weight above `repulsionMinConviction`:
 *   a small symmetric DIVERGENCE (they entrench), the modelled polarization.
 *
 * `weightA` is how strongly A is pulled toward B (so it scales B's influence on
 * A — i.e. B's persuasiveness); `weightB` symmetrically for B.
 */
export function deffuantInteract(
  beliefA: readonly number[],
  beliefB: readonly number[],
  weightA: number,
  weightB: number,
  params: DeffuantParams,
): DeffuantUpdate {
  const n = Math.min(beliefA.length, beliefB.length);
  const dist = beliefDistance(beliefA, beliefB);
  const deltaA: number[] = new Array(n).fill(0) as number[];
  const deltaB: number[] = new Array(n).fill(0) as number[];

  if (dist <= params.confidenceThreshold) {
    // Converge: each closes a µ-weighted fraction of the gap toward the other.
    const stepA = params.mu * clamp01(weightA);
    const stepB = params.mu * clamp01(weightB);
    for (let i = 0; i < n; i++) {
      const gap = (beliefB[i] as number) - (beliefA[i] as number);
      deltaA[i] = stepA * gap;
      deltaB[i] = -stepB * gap;
    }
    return { deltaA, deltaB, converged: true, diverged: false };
  }

  if (dist >= params.repulsionThreshold) {
    const meanWeight = 0.5 * (clamp01(weightA) + clamp01(weightB));
    if (meanWeight >= params.repulsionMinConviction) {
      // Diverge: entrench away from each other (clamped per-axis by the caller).
      const stepA = params.repulsion * clamp01(weightA);
      const stepB = params.repulsion * clamp01(weightB);
      for (let i = 0; i < n; i++) {
        const gap = (beliefB[i] as number) - (beliefA[i] as number);
        deltaA[i] = -stepA * gap;
        deltaB[i] = stepB * gap;
      }
      return { deltaA, deltaB, converged: false, diverged: true };
    }
  }

  return { deltaA, deltaB, converged: false, diverged: false };
}

/** An input row for belief clustering: a being's slot, belief, and conviction. */
export interface BeliefPoint {
  readonly slot: number;
  readonly belief: readonly number[];
  readonly conviction: number;
}

/** One derived belief cluster (a candidate ideology, before naming/continuity). */
export interface BeliefCluster {
  /** Member slots, ascending. */
  readonly members: number[];
  /** Mean belief vector of the members. */
  readonly centroid: number[];
  /** Mean conviction of the members. */
  readonly meanConviction: number;
  /** The anchor (seed) slot: highest conviction, most extreme — the prophet. */
  readonly anchorSlot: number;
  /** Belief variance (mean squared distance of members from the centroid). */
  readonly variance: number;
}

/** Clustering tunables (ADR-0013). */
export interface ClusterParams {
  /** Belief distance within which a point joins an existing cluster (single-link). */
  readonly clusterRadius: number;
  /** Clusters with fewer than this many members are dropped (unaffiliated). */
  readonly minSize: number;
}

/**
 * Deterministic density/threshold clustering of beings in belief space into
 * candidate ideologies (ADR-0013). Single-link flood fill:
 *   - Seeds are processed in a fixed order (descending conviction, then ascending
 *     slot) so HIGH-CONVICTION beings anchor clusters — the natural prophets.
 *   - A point joins a cluster if it is within `clusterRadius` (belief distance)
 *     of ANY current member of that cluster (single-link agglomeration), tested
 *     against the already-assigned points.
 *   - Clusters below `minSize` are dropped; their members are unaffiliated.
 * Pure and deterministic: no RNG; iteration order is fully specified. Cost is
 * O(n·k) with k = cluster sizes; fine for hundreds of beings on a sub-cadence.
 */
export function clusterBeliefs(
  points: readonly BeliefPoint[],
  params: ClusterParams,
): BeliefCluster[] {
  const n = points.length;
  if (n === 0) return [];

  // Fixed seed order: descending conviction, then ascending slot (determinism).
  const order = points.map((_, i) => i);
  order.sort((p, q) => {
    const a = points[p] as BeliefPoint;
    const b = points[q] as BeliefPoint;
    if (b.conviction !== a.conviction) return b.conviction - a.conviction;
    return a.slot - b.slot;
  });

  const assignment: number[] = new Array(n).fill(-1) as number[];
  // Per-cluster member indices (into `points`), in assignment order.
  const clusterMembers: number[][] = [];
  const r2 = params.clusterRadius * params.clusterRadius;

  for (const idx of order) {
    if (assignment[idx] !== -1) continue;
    const pt = points[idx] as BeliefPoint;
    // Find the best existing cluster this point is within clusterRadius of (by
    // nearest member). Ascending cluster id tiebreak keeps it deterministic.
    let bestCluster = -1;
    let bestD2 = r2;
    for (let c = 0; c < clusterMembers.length; c++) {
      const members = clusterMembers[c] as number[];
      let near = Infinity;
      for (const m of members) {
        const d2 = beliefDistanceSq(pt.belief, (points[m] as BeliefPoint).belief);
        if (d2 < near) near = d2;
      }
      if (near <= bestD2) {
        // Strictly nearer wins; exact ties keep the lower cluster id (c ascends).
        if (near < bestD2 || bestCluster === -1) {
          bestD2 = near;
          bestCluster = c;
        }
      }
    }
    if (bestCluster === -1) {
      // Start a new cluster anchored at this (high-conviction) seed.
      bestCluster = clusterMembers.length;
      clusterMembers.push([]);
    }
    (clusterMembers[bestCluster] as number[]).push(idx);
    assignment[idx] = bestCluster;
  }

  // Build cluster summaries; drop below-min-size clusters.
  const dim = (points[0] as BeliefPoint).belief.length;
  const out: BeliefCluster[] = [];
  for (const members of clusterMembers) {
    if (members.length < params.minSize) continue;
    const centroid: number[] = new Array(dim).fill(0) as number[];
    let convSum = 0;
    let anchorSlot = -1;
    let anchorConv = -1;
    const memberSlots: number[] = [];
    for (const m of members) {
      const pt = points[m] as BeliefPoint;
      memberSlots.push(pt.slot);
      for (let i = 0; i < dim; i++)
        centroid[i] = (centroid[i] as number) + (pt.belief[i] as number);
      convSum += pt.conviction;
      // Anchor: highest conviction, ascending-slot tiebreak (the prophet).
      if (pt.conviction > anchorConv || (pt.conviction === anchorConv && pt.slot < anchorSlot)) {
        anchorConv = pt.conviction;
        anchorSlot = pt.slot;
      }
    }
    const count = members.length;
    for (let i = 0; i < dim; i++) centroid[i] = (centroid[i] as number) / count;
    // Variance: mean squared distance of members from the centroid.
    let varSum = 0;
    for (const m of members) {
      varSum += beliefDistanceSq((points[m] as BeliefPoint).belief, centroid);
    }
    memberSlots.sort((a, b) => a - b);
    out.push({
      members: memberSlots,
      centroid,
      meanConviction: convSum / count,
      anchorSlot,
      variance: varSum / count,
    });
  }
  // Order clusters by descending size then ascending anchor slot (deterministic,
  // stable input to the ideology registry's identity matching).
  out.sort((a, b) =>
    b.members.length !== a.members.length
      ? b.members.length - a.members.length
      : a.anchorSlot - b.anchorSlot,
  );
  return out;
}

/** Mean belief vector + variance of a set of belief arrays (for schism checks). */
export function beliefVariance(beliefs: readonly (readonly number[])[]): number {
  const n = beliefs.length;
  if (n === 0) return 0;
  const dim = (beliefs[0] as readonly number[]).length;
  const centroid: number[] = new Array(dim).fill(0) as number[];
  for (const b of beliefs)
    for (let i = 0; i < dim; i++) centroid[i] = (centroid[i] as number) + (b[i] as number);
  for (let i = 0; i < dim; i++) centroid[i] = (centroid[i] as number) / n;
  let varSum = 0;
  for (const b of beliefs) varSum += beliefDistanceSq(b, centroid);
  return varSum / n;
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
