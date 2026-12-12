// Arcadia — utility-AI action selection for beings (data-driven, ADR-0003/0007).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Each candidate action scores a utility in [0, +inf) from the being's needs,
// local perception, and genes. The being picks the highest-scoring action, with
// a DETERMINISTIC tie-break (seeded jitter + stable action index), so selection
// is reproducible per seed (ADR-0002). The individual is the only agent
// (ADR-0007): this function decides for ONE being; there is no group actor.
//
// The scoring is kept legible and data-driven: each Action is a registered entry
// with a pure `score(ctx)` function. Adding/retuning behaviours is editing this
// table, not branching logic scattered across systems.

import { clamp01, smoothstep } from '../engine/sim-math.js';
import type { GeneVector, NeedVector } from './genes.js';

/** The set of Phase-1 actions, in a stable order (index is the hash/tie id). */
export const ACTIONS = [
  'wander',
  'forage',
  'eat',
  'rest',
  'flee',
  'seekMate',
  'reproduce',
  'socialize',
] as const;

export type ActionKind = (typeof ACTIONS)[number];

/** The numeric id of an action (stable; stored in the LIFE.action column). */
export function actionId(kind: ActionKind): number {
  return ACTIONS.indexOf(kind);
}

/** The action kind for a numeric id, or 'wander' if out of range. */
export function actionOf(id: number): ActionKind {
  return (ACTIONS[id] ?? 'wander') as ActionKind;
}

/**
 * Everything an action needs to score itself: the being's own state plus a
 * summary of its local perception (nearest food, neighbors, threats). This is
 * computed once per being per decision by the agency system, from the spatial
 * hash, so scoring stays O(candidates) not O(n).
 */
export interface PerceptionContext {
  readonly needs: NeedVector;
  readonly genes: GeneVector;
  readonly health: number;
  readonly age: number;
  readonly mature: boolean;
  /** Distance to the nearest food node with food left (Infinity if none seen). */
  readonly nearestFoodDist: number;
  /** Whether food is within eating range right now. */
  readonly foodAdjacent: boolean;
  /** Number of other beings within perception radius. */
  readonly neighborCount: number;
  /** Distance to the nearest potential mate (mature, opposite-ish), or Infinity. */
  readonly nearestMateDist: number;
  /** Whether a viable mate is within reproduction range right now. */
  readonly mateAdjacent: boolean;
  /** Whether the being is on reproduction cooldown. */
  readonly onReproCooldown: boolean;
  /** Aggregate local threat signal in [0,1] (aggressive crowded neighbors). */
  readonly threat: number;
  /** The perception radius, to normalise distances. */
  readonly perceptionRadius: number;
}

/** A scored action: the kind and its utility. */
export interface ScoredAction {
  readonly kind: ActionKind;
  readonly score: number;
}

/** One registered action with a pure scoring function. */
interface ActionDef {
  readonly kind: ActionKind;
  score(ctx: PerceptionContext): number;
}

// The action table. Each score is a product/sum of legible need- and gene-driven
// factors. Weights were tuned so that a hungry being near food eats, a tired one
// rests, a threatened one flees, and a sated mature being with a nearby mate
// reproduces — while wander is a low floor so beings never freeze.
const ACTION_DEFS: readonly ActionDef[] = [
  {
    kind: 'wander',
    // A constant low floor, nudged up by curiosity so curious beings explore.
    score: (ctx) => 0.12 + 0.12 * ctx.genes.curiosity,
  },
  {
    kind: 'forage',
    // Want to move toward food when hungry and food is perceived but not yet
    // adjacent. Curiosity helps locate food; stronger as hunger rises.
    score: (ctx) => {
      if (ctx.foodAdjacent) return 0; // already there -> 'eat' handles it
      const hunger = ctx.needs.hunger;
      const perceived = isFinite(ctx.nearestFoodDist) ? 1 : 0.25;
      return hunger * (0.6 + 0.4 * ctx.genes.curiosity) * (0.4 + 0.6 * perceived) * 1.4;
    },
  },
  {
    kind: 'eat',
    // Strongly preferred when food is adjacent and the being is at all hungry.
    score: (ctx) => {
      if (!ctx.foodAdjacent) return 0;
      return (0.2 + ctx.needs.hunger) * 1.8;
    },
  },
  {
    kind: 'rest',
    // Driven by fatigue; suppressed when hungry or threatened (survival first).
    score: (ctx) => {
      const fatigue = ctx.needs.rest;
      const suppress = 1 - 0.7 * ctx.needs.hunger - 0.8 * ctx.threat;
      return clamp01(fatigue * 1.3) * clamp01(suppress);
    },
  },
  {
    kind: 'flee',
    // Threat-driven; braver (aggressive) beings flee less, fearful ones more.
    score: (ctx) => {
      const timidity = 1 - ctx.genes.aggression;
      return ctx.threat * (0.6 + 0.8 * timidity) * 2.0;
    },
  },
  {
    kind: 'seekMate',
    // Move toward a mate when the drive is high, mature, healthy, a mate is
    // perceived but not adjacent, and not on cooldown.
    score: (ctx) => {
      if (!ctx.mature || ctx.onReproCooldown) return 0;
      if (ctx.mateAdjacent) return 0; // adjacent -> 'reproduce' handles it
      const perceived = isFinite(ctx.nearestMateDist) ? 1 : 0.2;
      const readiness = ctx.needs.reproduction * clamp01(ctx.health);
      return readiness * (0.5 + 0.5 * ctx.genes.sociability) * perceived * 1.2;
    },
  },
  {
    kind: 'reproduce',
    // Only when mature, healthy, not hungry, mate adjacent, off cooldown. This
    // is the gate; the actual birth is applied by the life-cycle system.
    score: (ctx) => {
      if (!ctx.mature || ctx.onReproCooldown || !ctx.mateAdjacent) return 0;
      if (ctx.health < 0.5) return 0;
      const notHungry = 1 - ctx.needs.hunger;
      return ctx.needs.reproduction * clamp01(notHungry) * (0.6 + 0.6 * ctx.genes.ambition) * 2.2;
    },
  },
  {
    kind: 'socialize',
    // Satisfies belonging/status; stronger for sociable beings with neighbors.
    score: (ctx) => {
      if (ctx.neighborCount === 0) return 0;
      const crowd = smoothstep(0, 4, ctx.neighborCount);
      const want = 0.6 * ctx.needs.belonging + 0.4 * ctx.needs.status;
      return want * crowd * (0.4 + 0.8 * ctx.genes.sociability);
    },
  },
];

/**
 * Score every action and return the full list (stable order). Exposed for tests
 * and the biography/debug readouts.
 */
export function scoreActions(ctx: PerceptionContext): ScoredAction[] {
  return ACTION_DEFS.map((def) => ({ kind: def.kind, score: def.score(ctx) }));
}

/**
 * Select the highest-utility action. The tie-break is deterministic: a tiny
 * seeded jitter (passed in as a stable per-being value in [0,1)) breaks exact
 * ties, and if still tied the lower action index wins. This keeps selection
 * reproducible per seed (ADR-0002) while avoiding directional bias from always
 * picking index 0.
 */
export function selectAction(ctx: PerceptionContext, tieJitter: number): ScoredAction {
  const scored = scoreActions(ctx);
  let best = scored[0] as ScoredAction;
  let bestAdjusted = best.score + jitterFor(0, tieJitter);
  for (let i = 1; i < scored.length; i++) {
    const s = scored[i] as ScoredAction;
    const adjusted = s.score + jitterFor(i, tieJitter);
    if (adjusted > bestAdjusted) {
      best = s;
      bestAdjusted = adjusted;
    }
  }
  return best;
}

/**
 * A deterministic micro-jitter in [0, 1e-6) derived from the action index and a
 * per-being seed value. Large enough to break exact ties reproducibly, far too
 * small to reorder genuinely different scores.
 */
function jitterFor(index: number, tieJitter: number): number {
  // Mix the index into the jitter so different actions get different nudges.
  const mixed = (tieJitter + index * 0.6180339887498949) % 1;
  return mixed * 1e-6;
}
