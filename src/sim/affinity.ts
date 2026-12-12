// Arcadia — the per-individual affinity graph: the social substrate (Phase 2).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The individual is the only agent (ADR-0007): clans are NOT stored here. This
// module stores, per being, a bounded set of its strongest pairwise TIES — an
// affinity weight in [0,1] toward specific other beings. Affinity accrues from
// proximity (co-location over time, discovered via the spatial hash — never a
// global O(n^2) scan), gene similarity, kinship (shared lineage), and shared
// memory (co-witnessed events). It decays each cadence so stale bonds fade.
//
// The graph is deterministic (ADR-0002): updates happen on a fixed sub-cadence
// (ADR-0005); every iteration is over ascending slot order; ties within a being
// are kept sorted by (weight desc, partner slot asc) so the top-K pruning and
// the downstream community detection are reproducible. The whole structure is
// folded into the world hash so regression hashing stays meaningful.

import type { Hasher } from '../engine/hash.js';

/** One directed tie: this being's affinity toward `other`. */
export interface Tie {
  /** The partner being's entity slot. */
  readonly other: number;
  /** Affinity weight in [0,1]; higher = stronger bond. */
  weight: number;
}

/**
 * The affinity store. Sparse and bounded: each being keeps at most `maxTies`
 * ties (its strongest bonds), so memory and the community-detection cost stay
 * O(n·K), not O(n^2). Ties are stored as small arrays kept sorted by descending
 * weight (ties broken by ascending partner slot) for determinism + cheap pruning.
 */
export class AffinityGraph {
  /** ties[slot] = this being's outgoing ties, or undefined for a non-being. */
  private readonly ties: (Tie[] | undefined)[] = [];
  private readonly maxTies: number;

  constructor(maxTies: number) {
    this.maxTies = maxTies;
  }

  /** Whether a slot currently has a tie record. */
  has(slot: number): boolean {
    return this.ties[slot] !== undefined;
  }

  /** Ensure a being has a (possibly empty) tie list; called at birth. */
  ensure(slot: number): void {
    if (this.ties[slot] === undefined) this.ties[slot] = [];
  }

  /** Drop a being's ties entirely (on death). Does not touch inbound ties; the
   * decay/prune pass removes references to the dead slot over the next cadences
   * (callers pass an `isAlive` predicate to pruneDead for prompt cleanup). */
  remove(slot: number): void {
    this.ties[slot] = undefined;
  }

  /** Read a being's current ties (sorted strongest-first), or an empty array. */
  tiesOf(slot: number): readonly Tie[] {
    return this.ties[slot] ?? EMPTY;
  }

  /** The affinity weight from `slot` toward `other`, or 0 if no tie. */
  weightBetween(slot: number, other: number): number {
    const list = this.ties[slot];
    if (list === undefined) return 0;
    for (const t of list) if (t.other === other) return t.weight;
    return 0;
  }

  /**
   * Reinforce the tie slot->other by `delta` (clamped into [0,1]). The tie is
   * created if absent. Ordering/pruning is deferred to {@link reorder} so a
   * batch of reinforcements this cadence costs one sort per being.
   */
  reinforce(slot: number, other: number, delta: number): void {
    let list = this.ties[slot];
    if (list === undefined) {
      list = [];
      this.ties[slot] = list;
    }
    for (const t of list) {
      if (t.other === other) {
        t.weight = clamp01(t.weight + delta);
        return;
      }
    }
    list.push({ other, weight: clamp01(delta) });
  }

  /**
   * Decay every tie's weight by multiplying by `retain` (in [0,1)); then re-sort
   * and prune each being to its top-K, dropping ties that fell below `floor` or
   * point at a now-dead slot. Deterministic: sort key is (weight desc, slot asc).
   */
  decayAndPrune(retain: number, floor: number, isAlive: (slot: number) => boolean): void {
    for (let slot = 0; slot < this.ties.length; slot++) {
      const list = this.ties[slot];
      if (list === undefined) continue;
      if (!isAlive(slot)) {
        this.ties[slot] = undefined;
        continue;
      }
      // Decay + filter dead/weak in one pass.
      let write = 0;
      for (let read = 0; read < list.length; read++) {
        const t = list[read] as Tie;
        const w = t.weight * retain;
        if (w < floor || !isAlive(t.other)) continue;
        t.weight = w;
        list[write++] = t;
      }
      list.length = write;
      this.sortAndCap(list);
    }
  }

  /** Re-sort + cap a specific being's ties (after a batch of reinforcements). */
  reorder(slot: number): void {
    const list = this.ties[slot];
    if (list === undefined) return;
    this.sortAndCap(list);
  }

  /** Re-sort + cap every being's ties. */
  reorderAll(): void {
    for (let slot = 0; slot < this.ties.length; slot++) {
      const list = this.ties[slot];
      if (list !== undefined) this.sortAndCap(list);
    }
  }

  private sortAndCap(list: Tie[]): void {
    list.sort(tieCompare);
    if (list.length > this.maxTies) list.length = this.maxTies;
  }

  /**
   * Build the symmetric, undirected edge list for community detection: an edge
   * {a,b} whose weight is the mean of the two directed affinities (a->b, b->a).
   * Only edges above `minEdge` are emitted, and only once (a < b), in ascending
   * (a, b) order, so the detector sees a deterministic, well-defined graph.
   */
  symmetricEdges(minEdge: number): SymmetricEdge[] {
    const edges: SymmetricEdge[] = [];
    for (let a = 0; a < this.ties.length; a++) {
      const list = this.ties[a];
      if (list === undefined) continue;
      // Pass 1: ties a->b with a < b. Weight = mean of both directions (the b->a
      // weight is 0 if b has no tie back), so a symmetric tie is counted once.
      for (const t of list) {
        const b = t.other;
        if (b <= a) continue;
        const w = 0.5 * (t.weight + this.weightBetween(b, a));
        if (w >= minEdge) edges.push({ a, b, weight: w });
      }
    }
    // Pass 2: one-directional ties a->b with a > b where b has NO tie back to a.
    // Pass 1 (keyed on the lower endpoint) only emits an undirected edge {b,a} if
    // b itself has a tie to a; a one-directional a->b with a>b is invisible there,
    // so recover it here. (If b DID have a tie back, pass 1 already emitted it.)
    for (let a = 0; a < this.ties.length; a++) {
      const list = this.ties[a];
      if (list === undefined) continue;
      for (const t of list) {
        const b = t.other;
        if (b >= a) continue;
        if (this.weightBetween(b, a) > 0) continue;
        const w = 0.5 * t.weight;
        if (w >= minEdge) edges.push({ a: b, b: a, weight: w });
      }
    }
    edges.sort(edgeCompare);
    return edges;
  }

  /** Fold the whole graph into a hasher (deterministic order) for world hashing. */
  hashInto(hasher: Hasher): void {
    for (let slot = 0; slot < this.ties.length; slot++) {
      const list = this.ties[slot];
      if (list === undefined) continue;
      hasher.writeUint32(slot >>> 0);
      hasher.writeUint32(list.length >>> 0);
      for (const t of list) {
        hasher.writeUint32(t.other >>> 0);
        // Quantise the weight so tiny float drift does not destabilise the hash
        // while still capturing meaningful change (3 decimal places).
        hasher.writeUint32(Math.round(t.weight * 1000) >>> 0);
      }
    }
  }

  /** Clear everything (on dispose / new world). */
  clear(): void {
    this.ties.length = 0;
  }
}

/** An undirected, weighted edge between two being slots (a < b). */
export interface SymmetricEdge {
  readonly a: number;
  readonly b: number;
  readonly weight: number;
}

const EMPTY: readonly Tie[] = [];

/** Deterministic tie order: strongest first, then ascending partner slot. */
function tieCompare(x: Tie, y: Tie): number {
  if (y.weight !== x.weight) return y.weight - x.weight;
  return x.other - y.other;
}

/** Deterministic edge order: ascending a, then ascending b. */
function edgeCompare(x: SymmetricEdge, y: SymmetricEdge): number {
  if (x.a !== y.a) return x.a - y.a;
  return x.b - y.b;
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/**
 * The pairwise affinity INCREMENT between two co-located beings this cadence,
 * from the legible social factors. Pure and deterministic (no RNG, no clock):
 *
 *   - proximity:   a flat base for being within perception this cadence (bonds
 *                  form by spending time near one another).
 *   - gene match:  closer gene vectors -> more affinity (birds of a feather).
 *   - kinship:     a bonus when they share lineage (parent/child/sibling names).
 *   - shared mem:  a bonus proportional to co-witnessed events (shared history).
 *
 * All weights are explicit so the demo is tunable. Returns a value in [0, ~).
 */
export function affinityIncrement(input: AffinityIncrementInput): number {
  const proximity = input.proximityBase;
  const geneMatch = (1 - input.geneDistance) * input.geneWeight;
  const kinship = input.kin ? input.kinWeight : 0;
  const shared = clamp01(input.sharedMemory / 4) * input.sharedMemoryWeight;
  return proximity + geneMatch + kinship + shared;
}

/** Inputs to {@link affinityIncrement}. */
export interface AffinityIncrementInput {
  /** Flat base for co-location this cadence. */
  readonly proximityBase: number;
  /** Normalised gene distance in [0,1] (0 = identical genes). */
  readonly geneDistance: number;
  readonly geneWeight: number;
  /** Whether the two beings share lineage. */
  readonly kin: boolean;
  readonly kinWeight: number;
  /** Count of co-witnessed events (shared history). */
  readonly sharedMemory: number;
  readonly sharedMemoryWeight: number;
}

/**
 * Normalised Euclidean gene distance in [0,1] between two gene vectors given as
 * aligned arrays. Deterministic; uses only +,-,*,/ and the sanctioned sqrt via
 * the caller (we return the squared/normalised sum so callers can sqrt with
 * simMath). Here we return the distance directly using a Newton sqrt-free form:
 * the mean absolute difference, which is already in [0,1] and cheaper/stable.
 */
export function geneDistanceL1(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 1;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.abs((a[i] as number) - (b[i] as number));
  return clamp01(sum / n);
}
