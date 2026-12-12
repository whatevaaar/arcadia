// Arcadia — Phase 1 ("Vida") world configuration: the tunable knobs that shape a
// believable, self-sustaining living world. Data-driven (ADR-0003); every value
// here is part of the deterministic sim, so changing one changes world hashes.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Tuning goals (brief §"Tune for a good demo"): opening the dev build should show
// a non-trivial living world that survives minutes — population finds a
// homeostasis (neither extinction nor explosion) thanks to resource carrying
// capacity, metabolism, and gene-influenced lifespans. The comments on each knob
// explain the intent so later phases can retune empirically, not by vibes.

/** The sim runs at 30 Hz (ADR-0005), so one simulated "day" is a tunable number
 * of ticks. We treat ages/lifespans in ticks directly to stay integer-clean. */
export interface WorldConfig {
  // --- Space -------------------------------------------------------------------
  /** World width in world units (top-down terrarium). */
  readonly worldWidth: number;
  /** World height in world units. */
  readonly worldHeight: number;
  /** Spatial-hash cell size; ~ the perception radius so neighbor queries touch
   * a 3x3 block. Smaller = more cells but fewer candidates per query. */
  readonly cellSize: number;

  // --- Population --------------------------------------------------------------
  /** Hard ECS capacity (max simultaneously-live beings). The sim never exceeds
   * this; carrying capacity keeps the realised population well below it. */
  readonly maxBeings: number;
  /** Initial number of beings spawned at world birth. */
  readonly initialPopulation: number;
  /** Soft carrying capacity: reproduction success is throttled as the live
   * population approaches this, producing homeostasis rather than a boom/bust. */
  readonly carryingCapacity: number;

  // --- Resources ---------------------------------------------------------------
  /** Number of food resource nodes scattered across the world. */
  readonly resourceNodes: number;
  /** Maximum stored food per node (full node). */
  readonly resourceMax: number;
  /** Food regrown per node per tick (logistic toward resourceMax). */
  readonly resourceRegen: number;
  /** Food consumed per "eat" action tick when adjacent to a node. */
  readonly eatRate: number;
  /** Distance within which a being can eat from a node. */
  readonly eatRadius: number;

  // --- Metabolism & needs ------------------------------------------------------
  /** Hunger gained per tick from base metabolism (0..1 scale). */
  readonly hungerRate: number;
  /** Rest need (fatigue) gained per tick while active. */
  readonly restRate: number;
  /** Rest recovered per tick while resting. */
  readonly restRecovery: number;
  /** Reproduction drive gained per tick once mature. */
  readonly reproductionRate: number;
  /** Belonging need gained per tick when isolated (decays near others). */
  readonly belongingRate: number;
  /** Health lost per tick when hunger is maxed (starvation). */
  readonly starvationDamage: number;
  /** Health recovered per tick when well-fed and rested. */
  readonly healthRecovery: number;
  /** How much eating reduces hunger, per unit of food consumed. */
  readonly satietyPerFood: number;

  // --- Movement ----------------------------------------------------------------
  /** Base movement speed in world units per second. */
  readonly moveSpeed: number;
  /** Perception radius: how far a being senses resources and other beings. */
  readonly perceptionRadius: number;
  /** Wander turn magnitude (radians of heading jitter per wander tick). */
  readonly wanderJitter: number;

  // --- Life cycle --------------------------------------------------------------
  /** Age (ticks) at which a being becomes a mature adult (can reproduce). */
  readonly maturityAge: number;
  /** Base lifespan in ticks before gene modulation. */
  readonly baseLifespan: number;
  /** Fraction by which genes (ambition/loyalty) can shift lifespan, +/-. */
  readonly lifespanGeneSpread: number;
  /** Std-dev of per-gene Gaussian mutation at birth (0..1 gene scale). */
  readonly mutationSigma: number;
  /** Reproduction cost: reproduction drive reset + hunger spike on the parent. */
  readonly reproductionHungerCost: number;
  /** Cooldown (ticks) after reproducing before a being can reproduce again. */
  readonly reproductionCooldown: number;
  /** Minimum health required to attempt reproduction. */
  readonly reproductionMinHealth: number;

  // --- Scheduling (sub-cadences, ADR-0005) ------------------------------------
  /** The Director recomputes salience every this-many ticks (fixed phase 0). */
  readonly directorCadence: number;

  // --- Society / clans (Phase 2, ADR-0007/0009) -------------------------------
  /** Affinity graph update cadence (ticks); proximity/decay accrue here. */
  readonly affinityCadence: number;
  /** Clan (community-detection) recompute cadence (ticks); coarser than affinity. */
  readonly clanCadence: number;
  /** Max ties each being retains (sparse, bounded graph). */
  readonly maxTiesPerBeing: number;
  /** Flat affinity gained per cadence for being co-located within the social
   * radius (the base of bonding by spending time together). */
  readonly affinityProximityBase: number;
  /** Weight of gene similarity in the affinity increment. */
  readonly affinityGeneWeight: number;
  /** Bonus affinity when two beings share lineage (kinship). */
  readonly affinityKinWeight: number;
  /** Weight of shared (co-witnessed) memory in the affinity increment. */
  readonly affinitySharedMemoryWeight: number;
  /** Multiplicative affinity retention per cadence (decay = 1 - this). */
  readonly affinityRetain: number;
  /** Ties below this weight are pruned. */
  readonly affinityFloor: number;
  /** Radius within which co-location accrues affinity (social proximity). */
  readonly socialRadius: number;
  /** Min symmetric edge weight for an edge to enter community detection. */
  readonly clanEdgeMinWeight: number;
  /** Leiden resolution (>1 -> more, smaller clans). */
  readonly clanResolution: number;
  /** Min members for a community to be promoted to a named clan (smaller
   * clusters read as loose acquaintance, not a clan). */
  readonly clanMinSize: number;
  /** Jaccard overlap above which a new clan inherits a previous clan's identity
   * (id/name/color/founding) — the identity-continuity threshold (ADR-0007). */
  readonly clanContinuityJaccard: number;
  /** Centroid shift (world units) above which a clan migration event fires. */
  readonly clanMigrationDistance: number;
  /** Max size-history samples retained per clan (for the saga growth curve). */
  readonly clanSizeHistoryCap: number;

  // --- Clan-conditioned behavior (individuals read derived clan signals) ------
  /** Strength of spatial cohesion toward clanmates / territory (steering). */
  readonly clanCohesion: number;
  /** Extra tolerance: clanmates reduce perceived threat from each other. */
  readonly clanThreatReduction: number;
  /** Feud rivalry gained per cadence per cross-clan contact at borders. */
  readonly feudRivalryGain: number;
  /** Feud rivalry retention per cadence (decay). */
  readonly feudRivalryRetain: number;
  /** Rivalry above which a feud is "ignited" (narrated). */
  readonly feudIgniteThreshold: number;
  /** Rivalry below which an ignited feud "cools" (narrated). */
  readonly feudCoolThreshold: number;

  // --- Bounded memory ----------------------------------------------------------
  /** Max notable events retained per being (ring buffer). */
  readonly memoryCapacity: number;
}

/**
 * The default living-world configuration. These numbers were tuned by running
 * the headless homeostasis test across seeds (see tests/homeostasis.test.ts):
 * with ~140 starting beings, 46 resource nodes and the metabolism below, the
 * population settles into a sustained oscillation around the carrying capacity
 * over thousands of ticks, which is exactly the "alive but not exploding" demo
 * we want.
 */
export const DEFAULT_WORLD_CONFIG: WorldConfig = {
  worldWidth: 1200,
  worldHeight: 800,
  cellSize: 70,

  maxBeings: 1024,
  initialPopulation: 120,
  carryingCapacity: 320,

  // Food is abundant and regrows briskly: a believable terrarium should not be
  // a famine. Larger eat radius so beings feed without pixel-perfect pathing.
  resourceNodes: 70,
  resourceMax: 140,
  resourceRegen: 0.9,
  eatRate: 10,
  eatRadius: 26,

  // Gentle metabolism: hunger fills in ~1000 ticks (~33 s) so a being has ample
  // time to forage; starvation damage is mild so a bad stretch is survivable.
  hungerRate: 0.001,
  restRate: 0.0012,
  restRecovery: 0.02,
  reproductionRate: 0.004,
  belongingRate: 0.0009,
  starvationDamage: 0.006,
  healthRecovery: 0.006,
  satietyPerFood: 0.03,

  moveSpeed: 52,
  perceptionRadius: 70,
  wanderJitter: 0.5,

  // Beings mature quickly and live long, so generations overlap and the
  // population can rebound; mutation keeps lineages drifting.
  maturityAge: 450,
  baseLifespan: 9000,
  lifespanGeneSpread: 0.25,
  mutationSigma: 0.05,
  reproductionHungerCost: 0.2,
  reproductionCooldown: 700,
  reproductionMinHealth: 0.45,

  directorCadence: 15,

  // --- Society / clans (tuned for a legible demo; see society.ts notes) -------
  // Affinity accrues on a 30-tick (~1 s) cadence and clans recompute every 150
  // ticks (~5 s): coarse enough to be cheap and stable, fine enough that clans
  // respond within a few seconds of the social graph shifting.
  affinityCadence: 30,
  clanCadence: 150,
  maxTiesPerBeing: 10,
  // Proximity is the dominant driver (beings cluster by where they live), with
  // gene similarity and kinship pulling kin/like-minded beings together; shared
  // memory is a lighter seasoning.
  affinityProximityBase: 0.05,
  affinityGeneWeight: 0.05,
  affinityKinWeight: 0.08,
  affinitySharedMemoryWeight: 0.03,
  // Slow decay so bonds persist across many cadences -> clans are stable, not
  // churning every second.
  affinityRetain: 0.985,
  affinityFloor: 0.02,
  socialRadius: 90,
  clanEdgeMinWeight: 0.12,
  // Resolution >1 so the world fragments into several mid-size clans rather than
  // one giant blob (the demo wants 2-5 distinguishable clans).
  clanResolution: 1.25,
  clanMinSize: 5,
  clanContinuityJaccard: 0.3,
  clanMigrationDistance: 180,
  clanSizeHistoryCap: 64,

  clanCohesion: 7,
  clanThreatReduction: 0.6,
  feudRivalryGain: 0.08,
  feudRivalryRetain: 0.97,
  feudIgniteThreshold: 1,
  feudCoolThreshold: 0.4,

  memoryCapacity: 8,
};
