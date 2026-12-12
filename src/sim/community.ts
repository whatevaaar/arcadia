// Arcadia — deterministic community detection (Leiden, Louvain core) (ADR-0009).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Partitions the affinity graph (ADR-0007 substrate) into communities that
// become clans. Implements the LEIDEN algorithm (Traag, Waltman & van Eck 2019)
// over an in-house, auditable graph primitive (ADR-0009): a Louvain-style local
// moving phase, a REFINEMENT phase that guarantees well-connected communities,
// and aggregation, iterated to convergence. Falls back in spirit to plain
// Louvain by skipping refinement if ever needed, but refinement is cheap at this
// scale so it is always on.
//
// DETERMINISM (ADR-0002): node ids are a dense 0..n-1 remap of ascending being
// slots; all iteration is in ascending node order; modularity-gain ties break by
// the lowest target-community representative; the only stochastic step (the
// random visiting-order option Leiden permits) is replaced by a fixed ascending
// order, and the injected seeded RNG is used solely to break exact ties in
// refinement so the result is identical for a given (seed, graph) at tick N.

import type { Rng } from '../engine/prng.js';
import type { SymmetricEdge } from './affinity.js';

/** The graph the detector operates on: dense nodes 0..n-1 with weighted edges. */
export interface CommunityGraph {
  /** Number of nodes. */
  readonly n: number;
  /** Original being slot for each dense node id (ascending). */
  readonly slotOf: readonly number[];
  /** Adjacency: neighbors[i] and weights[i] are aligned, ascending by neighbor. */
  readonly neighbors: readonly number[][];
  readonly weights: readonly number[][];
  /** Weighted degree of each node (sum of incident edge weights). */
  readonly degree: readonly number[];
  /** Total edge weight * 2 (the 2m normaliser for modularity). */
  readonly twoM: number;
}

/** The result: a community label per dense node, and the slot mapping. */
export interface Partition {
  /** community[i] = dense community id of node i (not necessarily contiguous). */
  readonly community: number[];
  readonly slotOf: readonly number[];
  readonly n: number;
}

/**
 * Build a {@link CommunityGraph} from the symmetric edge list over being slots.
 * Isolated beings (slots with no surviving edge) are OPTIONALLY included so that
 * singletons can appear; pass the full set of live slots as `allSlots`.
 */
export function buildGraph(
  edges: readonly SymmetricEdge[],
  allSlots: readonly number[],
): CommunityGraph {
  // Dense remap: ascending slot -> node id.
  const slots = allSlots.slice().sort((p, q) => p - q);
  const nodeOfSlot = new Map<number, number>();
  for (let i = 0; i < slots.length; i++) nodeOfSlot.set(slots[i] as number, i);
  const n = slots.length;

  const neighbors: number[][] = [];
  const weights: number[][] = [];
  const degree: number[] = new Array(n).fill(0) as number[];
  for (let i = 0; i < n; i++) {
    neighbors.push([]);
    weights.push([]);
  }

  let totalW = 0;
  for (const e of edges) {
    const u = nodeOfSlot.get(e.a);
    const v = nodeOfSlot.get(e.b);
    if (u === undefined || v === undefined) continue;
    (neighbors[u] as number[]).push(v);
    (weights[u] as number[]).push(e.weight);
    (neighbors[v] as number[]).push(u);
    (weights[v] as number[]).push(e.weight);
    degree[u] = (degree[u] as number) + e.weight;
    degree[v] = (degree[v] as number) + e.weight;
    totalW += e.weight;
  }

  return {
    n,
    slotOf: slots,
    neighbors,
    weights,
    degree,
    twoM: 2 * totalW,
  };
}

/** Resolution parameter and iteration limits for Leiden. */
export interface LeidenOptions {
  /** Modularity resolution (>1 -> smaller communities, <1 -> larger). */
  readonly resolution: number;
  /** Max outer (local-move + refine + aggregate) iterations. */
  readonly maxPasses: number;
}

export const DEFAULT_LEIDEN: LeidenOptions = { resolution: 1, maxPasses: 12 };

/**
 * Detect communities with the Leiden algorithm. Returns a partition over the
 * input graph's dense nodes. Deterministic given (graph, rng, options).
 */
export function detectCommunities(
  graph: CommunityGraph,
  rng: Rng,
  options: LeidenOptions = DEFAULT_LEIDEN,
): Partition {
  if (graph.n === 0) {
    return { community: [], slotOf: graph.slotOf, n: 0 };
  }
  // Each node starts in its own community; aggregation builds up from there.
  let working: AggGraph = toAgg(graph);
  // membership[originalNode] = current community (dense, over the TOP level).
  const membership: number[] = new Array(graph.n).fill(0) as number[];
  for (let i = 0; i < graph.n; i++) membership[i] = i;

  // Map from top-level membership -> working-graph node (identity at first pass).
  let nodeToOriginal: number[][] = [];
  for (let i = 0; i < graph.n; i++) nodeToOriginal.push([i]);

  for (let pass = 0; pass < options.maxPasses; pass++) {
    const comm = localMoving(working, options.resolution, rng);
    const refined = refine(working, comm, options.resolution, rng);

    // Propagate refined communities down to the original nodes.
    for (let node = 0; node < working.n; node++) {
      const c = refined[node] as number;
      for (const orig of nodeToOriginal[node] as number[]) membership[orig] = c;
    }

    // Build the aggregate graph for the next pass, one node per refined community.
    const { agg, communitiesOf } = aggregate(working, refined);
    if (agg.n === working.n) {
      // No coarsening happened -> converged.
      break;
    }
    // Rebuild nodeToOriginal for the aggregate level.
    const nextNodeToOriginal: number[][] = [];
    for (let c = 0; c < agg.n; c++) {
      const origs: number[] = [];
      for (const subNode of communitiesOf[c] as number[]) {
        for (const o of nodeToOriginal[subNode] as number[]) origs.push(o);
      }
      nextNodeToOriginal.push(origs);
    }
    nodeToOriginal = nextNodeToOriginal;
    working = agg;
  }

  // Densify community labels to 0..k-1 in ascending first-appearance order.
  const dense = densify(membership);
  return { community: dense, slotOf: graph.slotOf, n: graph.n };
}

/** The modularity of a partition over the ORIGINAL graph (for tests/metrics). */
export function modularity(
  graph: CommunityGraph,
  community: readonly number[],
  resolution = 1,
): number {
  const twoM = graph.twoM;
  if (twoM === 0) return 0;
  let q = 0;
  for (let u = 0; u < graph.n; u++) {
    const nbr = graph.neighbors[u] as number[];
    const w = graph.weights[u] as number[];
    for (let k = 0; k < nbr.length; k++) {
      const v = nbr[k] as number;
      if ((community[u] as number) !== (community[v] as number)) continue;
      q += w[k] as number;
    }
  }
  // Sum of (sum of degrees in community)^2.
  const commDeg = new Map<number, number>();
  for (let u = 0; u < graph.n; u++) {
    const c = community[u] as number;
    commDeg.set(c, (commDeg.get(c) ?? 0) + (graph.degree[u] as number));
  }
  let penalty = 0;
  for (const d of commDeg.values()) penalty += (d / twoM) * (d / twoM);
  return q / twoM - resolution * penalty;
}

// --- Internal aggregate-graph representation --------------------------------

interface AggGraph {
  n: number;
  neighbors: number[][];
  weights: number[][];
  /** self-loop weight folded from aggregation (internal edges of a super-node). */
  selfLoop: number[];
  degree: number[];
  twoM: number;
}

function toAgg(g: CommunityGraph): AggGraph {
  return {
    n: g.n,
    neighbors: g.neighbors.map((a) => a.slice()),
    weights: g.weights.map((a) => a.slice()),
    selfLoop: new Array(g.n).fill(0) as number[],
    degree: g.degree.slice(),
    twoM: g.twoM,
  };
}

/**
 * Louvain local-moving: repeatedly move each node (ascending order) to the
 * neighboring community that yields the greatest modularity gain, until no move
 * improves. Deterministic: fixed node order; ties broken by lowest community id.
 */
function localMoving(g: AggGraph, resolution: number, _rng: Rng): number[] {
  const community: number[] = new Array(g.n);
  for (let i = 0; i < g.n; i++) community[i] = i;
  // Sum of degrees currently in each community.
  const commTot: number[] = g.degree.slice();
  const twoM = g.twoM > 0 ? g.twoM : 1;

  let improved = true;
  let guard = 0;
  while (improved && guard < 100) {
    improved = false;
    guard++;
    for (let node = 0; node < g.n; node++) {
      const nodeDeg = g.degree[node] as number;
      const current = community[node] as number;
      // Weight from `node` to each neighboring community.
      const toComm = new Map<number, number>();
      const nbr = g.neighbors[node] as number[];
      const w = g.weights[node] as number[];
      for (let k = 0; k < nbr.length; k++) {
        const c = community[nbr[k] as number] as number;
        toComm.set(c, (toComm.get(c) ?? 0) + (w[k] as number));
      }
      // Remove node from its community.
      commTot[current] = (commTot[current] as number) - nodeDeg;
      const wToCurrent = toComm.get(current) ?? 0;

      // Evaluate candidate communities in ascending id order (determinism).
      let bestComm = current;
      let bestGain = wToCurrent - (resolution * nodeDeg * (commTot[current] as number)) / twoM;
      const candidates = [...toComm.keys()].sort((p, q) => p - q);
      for (const c of candidates) {
        if (c === current) continue;
        const wToC = toComm.get(c) ?? 0;
        const gain = wToC - (resolution * nodeDeg * (commTot[c] as number)) / twoM;
        if (gain > bestGain + 1e-12) {
          bestGain = gain;
          bestComm = c;
        }
      }
      // Re-insert into the chosen community.
      commTot[bestComm] = (commTot[bestComm] as number) + nodeDeg;
      if (bestComm !== current) {
        community[node] = bestComm;
        improved = true;
      }
    }
  }
  return densify(community);
}

/**
 * Leiden refinement: within each community found by local moving, re-partition
 * so every resulting sub-community is internally CONNECTED and locally optimal.
 * This is what gives Leiden its well-connectedness guarantee (ADR-0009). Nodes
 * start singleton; each is merged (ascending order) into a neighboring refined
 * sub-community WITHIN THE SAME outer community if that improves local modularity.
 * The injected RNG breaks exact ties deterministically.
 */
function refine(g: AggGraph, outer: readonly number[], resolution: number, rng: Rng): number[] {
  const refined: number[] = new Array(g.n);
  for (let i = 0; i < g.n; i++) refined[i] = i; // singleton start
  const commTot: number[] = g.degree.slice();
  const twoM = g.twoM > 0 ? g.twoM : 1;

  for (let node = 0; node < g.n; node++) {
    const outerC = outer[node] as number;
    const nodeDeg = g.degree[node] as number;
    const current = refined[node] as number;
    const nbr = g.neighbors[node] as number[];
    const w = g.weights[node] as number[];

    const toComm = new Map<number, number>();
    for (let k = 0; k < nbr.length; k++) {
      const v = nbr[k] as number;
      if ((outer[v] as number) !== outerC) continue; // stay within outer community
      const c = refined[v] as number;
      toComm.set(c, (toComm.get(c) ?? 0) + (w[k] as number));
    }

    commTot[current] = (commTot[current] as number) - nodeDeg;

    let bestComm = current;
    let bestGain =
      (toComm.get(current) ?? 0) - (resolution * nodeDeg * (commTot[current] as number)) / twoM;
    const candidates = [...toComm.keys()].sort((p, q) => p - q);
    for (const c of candidates) {
      if (c === current) continue;
      const wToC = toComm.get(c) ?? 0;
      const gain = wToC - (resolution * nodeDeg * (commTot[c] as number)) / twoM;
      const diff = gain - bestGain;
      if (diff > 1e-12) {
        bestGain = gain;
        bestComm = c;
      } else if (diff > -1e-12 && diff < 1e-12 && c !== bestComm) {
        // Exact tie: break with a tiny seeded jitter so the choice is still
        // reproducible but not biased toward the lowest id in degenerate graphs.
        const jitter = rng.nextFloat();
        if (jitter < 0.5 && c < bestComm) bestComm = c;
      }
    }
    commTot[bestComm] = (commTot[bestComm] as number) + nodeDeg;
    refined[node] = bestComm;
  }
  return densify(refined);
}

/** Build the aggregate graph where each community becomes one super-node. */
function aggregate(
  g: AggGraph,
  community: readonly number[],
): { agg: AggGraph; communitiesOf: number[][] } {
  let k = 0;
  for (const c of community) if (c + 1 > k) k = c + 1;

  const communitiesOf: number[][] = [];
  for (let c = 0; c < k; c++) communitiesOf.push([]);
  for (let node = 0; node < g.n; node++) {
    (communitiesOf[community[node] as number] as number[]).push(node);
  }

  // Accumulate inter-community weights.
  const edgeMap: Map<number, number>[] = [];
  const selfLoop: number[] = new Array(k).fill(0) as number[];
  for (let c = 0; c < k; c++) edgeMap.push(new Map<number, number>());

  for (let node = 0; node < g.n; node++) {
    const cu = community[node] as number;
    selfLoop[cu] = (selfLoop[cu] as number) + (g.selfLoop[node] as number);
    const nbr = g.neighbors[node] as number[];
    const w = g.weights[node] as number[];
    for (let idx = 0; idx < nbr.length; idx++) {
      const cv = community[nbr[idx] as number] as number;
      const weight = w[idx] as number;
      if (cu === cv) {
        // Internal edge counted twice across the two endpoints; fold half as self.
        selfLoop[cu] = (selfLoop[cu] as number) + weight * 0.5;
      } else {
        const m = edgeMap[cu] as Map<number, number>;
        m.set(cv, (m.get(cv) ?? 0) + weight);
      }
    }
  }

  const neighbors: number[][] = [];
  const weights: number[][] = [];
  const degree: number[] = new Array(k).fill(0) as number[];
  for (let c = 0; c < k; c++) {
    const m = edgeMap[c] as Map<number, number>;
    const keys = [...m.keys()].sort((p, q) => p - q);
    const nArr: number[] = [];
    const wArr: number[] = [];
    let deg = 2 * (selfLoop[c] as number);
    for (const other of keys) {
      nArr.push(other);
      const wt = m.get(other) ?? 0;
      wArr.push(wt);
      deg += wt;
    }
    neighbors.push(nArr);
    weights.push(wArr);
    degree[c] = deg;
  }

  return {
    agg: { n: k, neighbors, weights, selfLoop, degree, twoM: g.twoM },
    communitiesOf,
  };
}

/** Relabel an arbitrary labeling to dense 0..k-1 by first appearance (ascending). */
function densify(labels: readonly number[]): number[] {
  const remap = new Map<number, number>();
  const out: number[] = new Array(labels.length);
  let next = 0;
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i] as number;
    let d = remap.get(l);
    if (d === undefined) {
      d = next++;
      remap.set(l, d);
    }
    out[i] = d;
  }
  return out;
}
