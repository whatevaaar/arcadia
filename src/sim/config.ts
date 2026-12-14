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
  /** Wave 3: carrying-capacity reproduction throttle is
   * `successChance = clamp01(intercept − slope × load)` where `load = pop/cap`.
   * The intercept sets how freely an under-populated world breeds; the slope sets
   * how hard the brake bites as it fills. Tuned so population BREATHES (bigger but
   * bounded swings — faster rebound after a crisis, a touch more overshoot) while
   * the slope still slams success to ~0 before load runs away (no explosion). */
  readonly reproThrottleIntercept: number;
  readonly reproThrottleSlope: number;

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

  // --- Beliefs / ideologies (Phase 3, ADR-0010/0013) --------------------------
  /** Belief transmission (Deffuant–Weisbuch) cadence (ticks); between affinity
   * and clan cadences so beliefs spread smoothly but cheaply. */
  readonly beliefCadence: number;
  /** Ideology (belief-cluster) recompute cadence (ticks); coarser, like clans. */
  readonly ideologyCadence: number;
  /** Fraction in [0,1] of eligible belief pairs that interact each cadence
   * (deterministic subsample — cheaper, more organic than every pair). */
  readonly beliefInteractionRate: number;
  /** Deffuant confidence threshold: belief distance within which pairs converge. */
  readonly confidenceThreshold: number;
  /** Deffuant convergence factor µ in (0,0.5]: fraction of the gap closed/step. */
  readonly beliefMu: number;
  /** Distance beyond which strong-conviction clashes diverge (polarization). */
  readonly repulsionThreshold: number;
  /** Divergence factor past repulsionThreshold for high-conviction pairs. */
  readonly beliefRepulsion: number;
  /** Min mean conviction for a beyond-threshold clash to actually repel. */
  readonly repulsionMinConviction: number;
  /** Std-dev of per-axis belief drift inherited at birth (soft parental prior). */
  readonly beliefInheritSigma: number;
  /** Weight of piety in a being's conviction at birth. */
  readonly convictionPietyWeight: number;
  /** Weight of ambition in a being's conviction at birth. */
  readonly convictionAmbitionWeight: number;
  /** Belief distance within which a being joins a belief cluster (ideology). */
  readonly ideologyClusterRadius: number;
  /** Min adherents for a belief cluster to be promoted to a named ideology. */
  readonly ideologyMinSize: number;
  /** Jaccard overlap above which a new cluster inherits a prior ideology's id. */
  readonly ideologyContinuityJaccard: number;
  /** Internal belief variance above which a surviving ideology is said to schism. */
  readonly schismVariance: number;
  /** Adherent-share swing above which a spread/decline event narrates. */
  readonly ideologySpreadDelta: number;
  /** Max adherent-count samples retained per ideology (growth curve). */
  readonly ideologySizeHistoryCap: number;
  /** Martyr fervour retention per ideology cadence (decay). */
  readonly martyrFervourRetain: number;
  /** Fervour granted a faith when one of its notables is martyred. */
  readonly martyrFervourGain: number;
  /** Director salience above which a dying adherent counts as a martyr. */
  readonly martyrSalienceThreshold: number;

  // --- Belief → behavior coupling (Slice 2b, ADR-0018) ------------------------
  // The four axes + conviction MODULATE existing systems (no parallel system).
  /** How far militance (vs 0.5) swings aggression appetite, scaled by conviction. */
  readonly militanceAggressionSpread: number;
  /** Effective (conviction-scaled) militance below which a being refuses to
   * INITIATE violence (still defends). The pacifist-creed floor. */
  readonly pacifistInitiateFloor: number;
  /** How far communalism (vs 0.5) swings the share propensity, by conviction. */
  readonly communalismShareSpread: number;
  /** Fraction of its surplus a sharing being cedes to a needy clanmate per
   * crowding tick (communal generosity). */
  readonly shareTransferFraction: number;
  /** Hunger-need above which a being counts as "needy" (a share recipient). */
  readonly shareNeedThreshold: number;
  /** Hunger-need below which a being has "surplus" to give (a share donor). */
  readonly shareSurplusThreshold: number;
  /** How far tradition (vs 0.5) swings Deffuant openness, by conviction. */
  readonly traditionOpennessSpread: number;
  /** Base per-belief-cadence chance a maximally change-oriented being innovates. */
  readonly innovationBaseChance: number;
  /** Magnitude of the seeded belief drift an innovation injects (per axis). */
  readonly innovationDriftSigma: number;
  /** How far austerity (vs 0.5) swings consumption + reproduction, by conviction. */
  readonly austerityConsumeSpread: number;

  // --- Nation doctrine (derived, Slice 2b, ADR-0018) --------------------------
  /** Score margin a challenger doctrine must beat the incumbent by to SWITCH
   * (hysteresis → identity continuity, no flicker). */
  readonly doctrineSwitchMargin: number;
  /** Weight of the aggressor realm's aggregate militance in war-initiation gating. */
  readonly warMilitanceGateWeight: number;
  /** Floor of the militance/doctrine war-initiation gate in [0,1] (so even a
   * placid realm can be dragged to war by extreme pressure — but rarely). */
  readonly warInitiationGateFloor: number;
  /** Min initiation gate to cross into Raid, then open War (Slice 2b). Below the
   * raid gate a pair builds only (defensive) border tension — it won't raid. */
  readonly warInitiationGateRaid: number;
  readonly warInitiationGateWar: number;
  /** Fraction of the war tension gain that is OFFENSIVE (scaled by the gate); the
   * remaining fraction is defensive friction that accrues regardless. */
  readonly warGateTensionWeight: number;

  // --- Civilization: polities / nations (Phase 4, ADR-0014) -------------------
  /** Polity (federation) recompute cadence (ticks); coarser than clans. */
  readonly polityCadence: number;
  /** Faith proximity weight in the clan-clan alliance strength. */
  readonly allianceFaithWeight: number;
  /** Inter-clan affinity/kinship weight in the alliance strength. */
  readonly allianceAffinityWeight: number;
  /** Common-rival weight in the alliance strength (my enemy's enemy). */
  readonly allianceCommonRivalWeight: number;
  /** Territorial-proximity weight: only near clans can federate. */
  readonly allianceProximityWeight: number;
  /** Distance (world units) within which two clans are "neighbours" for alliance. */
  readonly clanNeighbourDistance: number;
  /** Alliance strength above which two clans are federated into one polity. */
  readonly polityAllianceThreshold: number;
  /** Minimum member clans for a federation to be a named polity (>=2). */
  readonly polityMinClans: number;
  /** Jaccard overlap (member clans) above which a polity keeps its identity. */
  readonly polityContinuityJaccard: number;
  /** Max population-history samples per polity (nation-page curve). */
  readonly polityHistoryCap: number;

  // --- Civilization: settlements / cities (Phase 4, ADR-0014) -----------------
  /** Settlement (density-blob) recompute cadence (ticks). */
  readonly settlementCadence: number;
  /** Grid cell size for density-blob detection (coarser than the sim grid). */
  readonly settlementCellSize: number;
  /** Min beings in a grid cell neighbourhood to seed a settlement blob. */
  readonly settlementMinDensity: number;
  /** Distance within which a new blob inherits a prior settlement's identity. */
  readonly settlementMatchRadius: number;
  /** Persistence (recomputes) + population to promote camp -> aldea. */
  readonly aldeaMinAge: number;
  readonly aldeaMinPopulation: number;
  /** Persistence (recomputes) + population to promote aldea -> ciudad. */
  readonly ciudadMinAge: number;
  readonly ciudadMinPopulation: number;
  /** Wave 3: max EXTRA recomputes of seeded, per-settlement jitter added to the
   * promotion-age floor, so cities rise at DIFFERENT, emergent moments across
   * seeds instead of all landing on the same deterministic tick. 0 = no jitter. */
  readonly settlementPromoteJitter: number;
  /** Max population-history samples per settlement. */
  readonly settlementHistoryCap: number;
  /** How long (ticks) a "sacked" mark lingers on a settlement. */
  readonly sackDurationTicks: number;

  // --- Conflict: war (Phase 4, ADR-0014) --------------------------------------
  /** War (conflict escalation) recompute cadence (ticks). */
  readonly warCadence: number;
  /** Trigger weights (owner-confirmed): scarcity + faith distance + feud. */
  readonly warScarcityWeight: number;
  readonly warIdeologyWeight: number;
  readonly warFeudWeight: number;
  /** Per-cadence tension gain scale. */
  readonly warTensionGain: number;
  /** Tension retention per cadence when a pair is calm (decay). */
  readonly warTensionRetain: number;
  /** Tension thresholds for border-tension / raid / war. */
  readonly borderTensionThreshold: number;
  readonly raidThreshold: number;
  readonly warThreshold: number;
  /** Min ticks in a phase before it can de-escalate. */
  readonly warMinPhaseTicks: number;
  /** War effort accrued per cadence while fighting (drives exhaustion). */
  readonly warEffortPerCadence: number;
  /** Total effort above which a war ends by exhaustion. */
  readonly warExhaustionEffort: number;
  /** Effort imbalance ratio above which the stronger side wins. */
  readonly warVictoryRatio: number;
  /** Tension below which an active war cools to peace. */
  readonly warPeaceThreshold: number;
  /** Distance within which two realms' territories are "neighbouring" (contest). */
  readonly polityNeighbourDistance: number;
  /** Per-cadence chance a being in a hot war acts hostilely (scaled by intensity
   * + aggression gene). Drives casualties — kept modest so war bleeds, not wipes. */
  readonly warCasualtyRate: number;
  /** Director salience above which a war casualty is narrated a hero/martyr. */
  readonly warHeroSalienceThreshold: number;
  /** Per-war-cadence chance an open war sacks a defender settlement (conquest). */
  readonly warSackChance: number;

  // --- Full Director: pacing + seeded environmental pressure (Phase 4) --------
  /** Trailing drama-window length (director cadences) for stagnation detection. */
  readonly dramaWindowSamples: number;
  /** Min ticks between seeded pressure injections. */
  readonly pressureMinGapTicks: number;
  /** Trailing drama average below which the world is deemed stagnant. */
  readonly pressureStagnationDrama: number;
  /** Probability of injecting pressure when stagnant + eligible (seeded). */
  readonly pressureInjectChance: number;
  /** How long (ticks) an injected drought/abundance lasts. */
  readonly pressureDurationTicks: number;
  /** Resource-regen multiplier during a drought (<1) / abundance (>1). */
  readonly droughtRegenFactor: number;
  readonly abundanceRegenFactor: number;

  // --- Geography & territory (Slice 2a, ADR-0017) -----------------------------
  /** Terrain grid cell size (world units). The sim reads land/water passability
   * from a seed-derived terrain map at this resolution; also the renderer's. */
  readonly terrainCellSize: number;
  /** Home leash: base pull strength toward a being's home anchor (blend weight
   * scale). Scaled per-being by temperament (belonging up, curiosity/ambition
   * down). A hogareño gets a tight leash; a wanderer roams far. */
  readonly homeLeashBase: number;
  /** Distance (world units) beyond home at which the leash begins to pull. Inside
   * this radius a being roams freely; past it the pull grows (clamped). */
  readonly homeLeashRadius: number;
  /** How much the belonging need strengthens the leash (hogareño term). */
  readonly homeLeashBelongingWeight: number;
  /** How much curiosity+ambition loosen the leash (wanderer term). */
  readonly homeLeashWanderWeight: number;
  /** Max neighbours (within the crowding radius) a local patch supports before
   * crowding stress kicks in — a soft local carrying capacity. */
  readonly crowdingComfort: number;
  /** Radius (world units) over which local being density is measured for crowding. */
  readonly crowdingRadius: number;
  /** Extra per-tick food depletion of nearby nodes per over-comfort neighbour
   * (crowds strain their surroundings → scarcity → migration pressure). */
  readonly crowdingDepletion: number;
  /** Max per-tick safety-need penalty from being over-packed (pushes migration). */
  readonly crowdingSafetyPenalty: number;
  /** Neighbour over-count above which a crowded being re-anchors its home outward
   * (migrates): it adopts a new home on reachable land away from the crush. */
  readonly crowdingMigrateThreshold: number;
  /** Safety-need penalty per tick while standing inside a RIVAL realm/clan's
   * territory (territorial avoidance) — beings shun enemy ground. */
  readonly territorialSafetyPenalty: number;
  /** Aggression+loyalty sum above which a being IGNORES territorial avoidance
   * (the bold/zealous cross borders); also always crossed during active war. */
  readonly territorialBraveThreshold: number;
  /** Blend weight of the water-avoidance steering added to a being's heading when
   * it is near a shoreline (routes it around water deterministically). */
  readonly waterAvoidStrength: number;

  // --- Bounded memory ----------------------------------------------------------
  /** Max notable events retained per being (ring buffer). */
  readonly memoryCapacity: number;

  // --- Test / scenario seeding (Slice 2b, ADR-0018) ---------------------------
  /** Optional per-axis bias added to a FOUNDER being's seeded belief (clamped),
   * so acceptance tests can construct a militant- vs pacifist-majority world and
   * MEASURE the divergence. Null (default) = unbiased random founders. Children
   * still inherit from their parents, so the bias propagates by lineage. Part of
   * hashed state only insofar as it changes founder beliefs (it is config data). */
  readonly founderBeliefBias: Readonly<Record<string, number>> | null;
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
  // Wave 3 (de-boring, CAUTIOUS): the old throttle `1.1 − load` pinned population
  // into a tight band (measured CV ~11–15%) so nothing felt at stake. We soften it
  // slightly: a higher intercept (1.1 → 1.25) lets an under-populated world rebound
  // faster after a crisis (war/drought), so the population BREATHES — it dips
  // harder in a crisis then climbs back, instead of sitting flat. The slope (1.1)
  // keeps the brake biting near capacity (success hits ~0 at load ≈ 1.14), so the
  // ceiling is unchanged — no explosion. Validated on the multi-seed liveness
  // sweep: wider swings, still bounded well inside the floor/ceiling.
  reproThrottleIntercept: 1.25,
  reproThrottleSlope: 1.1,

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

  // --- Beliefs / ideologies (Phase 3; tuned for a watchable demo, ADR-0013) ---
  // Belief space is 4-D in [0,1] (max distance 2.0). Transmission runs every 45
  // ticks (~1.5 s), ideologies recompute every 240 ticks (~8 s): coarse enough
  // to be cheap and stable, fine enough to respond within seconds. The thresholds
  // below were tuned (see tests/ideology-regression.test.ts) so beliefs form
  // SEVERAL ideologies that spread and occasionally schism — not instant
  // monoculture (threshold too high), not frozen noise (threshold too low).
  beliefCadence: 45,
  ideologyCadence: 240,
  // A low subsample so convergence is gradual — belief space must NOT homogenise
  // into one blob (monoculture); a slow trickle lets several attractors coexist.
  beliefInteractionRate: 0.22,
  // Confidence threshold well below half the max distance (2.0): only genuinely
  // like-minded neighbours converge, so belief space FRAGMENTS into several
  // basins (the number of stable opinion clusters grows as the threshold falls).
  confidenceThreshold: 0.34,
  beliefMu: 0.12,
  // Repulsion only for genuinely opposed, zealous pairs: polarization, not chaos.
  repulsionThreshold: 0.95,
  beliefRepulsion: 0.015,
  repulsionMinConviction: 0.62,
  // Children start near their parents' beliefs with modest drift (a soft prior).
  beliefInheritSigma: 0.14,
  convictionPietyWeight: 0.5,
  convictionAmbitionWeight: 0.3,
  // Cluster radius a touch below the confidence threshold so each converged
  // basin coalesces into ONE named ideology without swallowing its neighbours.
  ideologyClusterRadius: 0.33,
  ideologyMinSize: 7,
  ideologyContinuityJaccard: 0.28,
  // Variance (~mean sq distance from centroid) above which a faith is schisming.
  schismVariance: 0.1,
  ideologySpreadDelta: 0.1,
  ideologySizeHistoryCap: 64,
  martyrFervourRetain: 0.9,
  martyrFervourGain: 0.6,
  // Only genuinely prominent adherents become martyrs (salience peaks ~4-6); a
  // high bar keeps martyrdom a rare, meaningful event, not constant noise.
  martyrSalienceThreshold: 4.2,

  // --- Belief → behavior coupling (Slice 2b, ADR-0018) ------------------------
  // These spreads were tuned (see tests/belief-behavior.test.ts + divergence.test.ts)
  // so the four axes produce VISIBLY divergent civilizations WITHOUT breaking
  // homeostasis: a militant/militant-doctrine realm initiates war far more than a
  // pacifist one; communal beings shed surplus to needy clanmates while
  // individualists hoard; traditionalists convert far slower than change-oriented
  // beings (who also innovate); indulgent beings eat + breed a touch more.
  // 0.7 → a convicted militant's appetite ~1.7×, a convicted pacifist's ~0.3×.
  militanceAggressionSpread: 0.7,
  // A being whose effective militance is <=0.42 will not strike first (pacifist).
  pacifistInitiateFloor: 0.42,
  communalismShareSpread: 0.9,
  shareTransferFraction: 0.35,
  shareNeedThreshold: 0.6,
  shareSurplusThreshold: 0.4,
  // 0.85 → a zealous traditionalist's DW step ~0.15×, a change-zealot's ~1.85×.
  traditionOpennessSpread: 0.85,
  // Innovation is rare per cadence (so it reads as a notable event, not noise);
  // only strongly change-oriented, convicted beings reach the full base chance.
  innovationBaseChance: 0.02,
  innovationDriftSigma: 0.18,
  // 0.35 → indulgent (austerity→0) consume/breed ~1.2×, austere ~0.8×. Kept mild
  // so homeostasis (reproduction vs carrying capacity) is not destabilised.
  austerityConsumeSpread: 0.35,

  // --- Nation doctrine (derived, Slice 2b, ADR-0018) --------------------------
  // A realm keeps its doctrine unless a rival doctrine beats it by this margin
  // (hysteresis → the doctrine badge is stable, not flickering).
  doctrineSwitchMargin: 0.08,
  // War initiation is gated: pressure must clear a gate set by the aggressor
  // realm's aggregate militance × its doctrine's bias. 0.9 weight + a 0.18 floor
  // means a pacifist/aislacionista realm rarely crosses to raid/war (but can be
  // dragged in by extreme scarcity/feud); a militant/zelote realm escalates readily.
  warMilitanceGateWeight: 0.9,
  warInitiationGateFloor: 0.18,
  // A pair needs a moderate gate to raid, and a clearly bellicose one to declare
  // open war. Pacifist/aislacionista realms (gate ~0.1-0.3) stall at border
  // tension; militant/zelote realms (gate ~0.7-1.0) sail through to war.
  warInitiationGateRaid: 0.4,
  warInitiationGateWar: 0.55,
  // 0.7 of the tension gain is offensive (gate-scaled); 0.3 is defensive friction
  // that accrues even for a placid pair under pressure (so a border still bristles).
  warGateTensionWeight: 0.7,

  // --- Civilization: polities / nations (Phase 4; tuned for a watchable demo) --
  // Polities recompute every 450 ticks (~15 s): coarser than clans (150) so a
  // realm is a slow, legible structure. Clans federate when allied — a weighted
  // blend of shared faith, inter-clan affinity, and a common rival, GATED by
  // territorial proximity (only near clans can federate). The threshold + min
  // clans were tuned so 1-3 realms form within a couple of minutes, not instantly
  // and not never.
  polityCadence: 450,
  allianceFaithWeight: 0.5,
  allianceAffinityWeight: 0.35,
  allianceCommonRivalWeight: 0.3,
  allianceProximityWeight: 0.45,
  clanNeighbourDistance: 340,
  polityAllianceThreshold: 0.5,
  polityMinClans: 2,
  // A low continuity bar so a realm keeps its identity even as member clans shift
  // (realms are stickier than clans) — this lets a declared war run to resolution
  // instead of the realm re-forming under a new id mid-war.
  polityContinuityJaccard: 0.25,
  polityHistoryCap: 64,

  // --- Civilization: settlements / cities (Phase 4) ---------------------------
  // Settlements recompute every 200 ticks (~6.7 s). A density blob needs a cluster
  // of beings in a coarse cell neighbourhood; it promotes to an aldea then a
  // ciudad by persistence + population. Tuned so camps appear within a minute, a
  // few aldeas form, and at least one ciudad is reached within a multi-minute run.
  //
  // Wave 3 (de-boring): the old pairing (cadence 300 × ciudadMinAge 10) PINNED the
  // first ciudad to EXACTLY tick 3000 on every seed — a deterministic floor, not
  // an emergent moment. We lower the cadence (300 → 200) and the ciudad age floor
  // (10 → 6) so cities can crystallise earlier, and add a SEEDED per-settlement
  // promotion jitter (settlementPromoteJitter) so the FIRST city rises at a
  // different, emergent tick across seeds (city-timing variety is a "safe" drama
  // lever — it does not raise extinction risk). Earliest possible ciudad is now
  // age (aldeaMinAge 4 + ciudadMinAge 6) = 10 recomputes × 200 = ~2000 ticks, but
  // the jitter (0..4 per tier) spreads the real first-city tick well beyond that.
  settlementCadence: 200,
  settlementCellSize: 110,
  settlementMinDensity: 8,
  settlementMatchRadius: 150,
  aldeaMinAge: 4,
  aldeaMinPopulation: 13,
  ciudadMinAge: 6,
  ciudadMinPopulation: 20,
  settlementPromoteJitter: 4,
  settlementHistoryCap: 64,
  sackDurationTicks: 900,

  // --- Conflict: war (Phase 4; the three owner-confirmed triggers) ------------
  // Wars escalate every 150 ticks (~5 s). Tension is a weighted blend of resource
  // scarcity, ideological distance, and inherited clan feud — ALL THREE readable,
  // with tunable weights. Thresholds + effort were tuned so a war reliably erupts
  // AND resolves (victory/exhaustion/peace) within a multi-minute run across seeds.
  warCadence: 150,
  warScarcityWeight: 0.55,
  warIdeologyWeight: 0.7,
  warFeudWeight: 0.85,
  // A higher gain + lower thresholds so neighbouring realms with any of the three
  // pressures reliably climb to open war within a couple of minutes (then resolve).
  // Slice 2a (ADR-0017) nudged this 0.7 → 0.85: territorial avoidance keeps rival
  // beings apart, so border feud/scarcity accrues a touch slower; the extra tension
  // gain keeps wars escalating to open war across seeds (incl. civ-emerge) without
  // lowering the war threshold or destabilising homeostasis.
  warTensionGain: 0.85,
  // Wave 3 (de-boring): wars were quiet — tension lingered (retain 0.92) so a pair
  // drifted up and down without a crisp climax, and most declared wars fizzled by
  // EXHAUSTION rather than a decisive VICTORY/conquest. We make escalation crisper
  // and give wars a sharper arc: a lower tension retain (0.92 → 0.85) means tension
  // builds and releases faster (a war flares up, then cools decisively instead of
  // simmering); a lower victory ratio (1.7 → 1.5) lets a real effort imbalance
  // (driven by casualties below) resolve as a VICTORY — a winner, a loser, real
  // consequence — more often than a drawn-out mutual exhaustion. The exhaustion
  // ceiling is left at 16 so a stalemate still ends in a readable span.
  warTensionRetain: 0.85,
  borderTensionThreshold: 0.5,
  raidThreshold: 1.1,
  warThreshold: 1.8,
  warMinPhaseTicks: 300,
  warEffortPerCadence: 1,
  // Declared wars resolve (victory/exhaustion) within a readable span.
  // Wave 3: the victory effort-ratio is lowered (1.7 → 1.5) so a war with a clearly
  // stronger side tips into a decisive VICTORY rather than a drab stalemate. (The
  // war's TANGIBLE decisiveness in this sim — casualties and conquest/sacking — is
  // driven mainly by warCasualtyRate + warSackChance below, which the multi-seed
  // sweep showed scale war impact strongly; the effort ceiling is left at its tuned
  // 16 because a war's end is often triggered by realm-churn, making it near-neutral.)
  warExhaustionEffort: 16,
  warVictoryRatio: 1.5,
  warPeaceThreshold: 0.45,
  // Generous neighbour range so even a sparse world of 2-3 realms finds a war
  // (the realms contest across most of the map), reliably within a few minutes.
  polityNeighbourDistance: 680,
  // Wave 3: wars bled too little to matter (0.03). We raise the per-tick strike
  // chance so an open war actually thins the front ranks — a war now FEELS like a
  // climax, and the asymmetric casualties drive the effort imbalance that resolves
  // a war by VICTORY. Still modest + belief/aggression-gated (a pacifist realm
  // bleeds far less), and validated against the multi-seed liveness sweep to stay
  // well clear of the extinction floor (a war dents the population, never wipes it).
  warCasualtyRate: 0.055,
  warHeroSalienceThreshold: 3.4,
  // Wave 3: a decisive war should leave a mark on the map — more conquest/sacking
  // (0.35 → 0.5) so "a war erupts, a city falls, the realm recovers" reads clearly.
  warSackChance: 0.5,

  // --- Full Director: pacing + seeded environmental pressure ------------------
  // The Director watches a trailing window of ~8 director-cadence drama samples;
  // when the world flatlines (avg drama below the stagnation floor) and enough
  // time has passed, it may inject a seeded drought (crowded world → scarcity →
  // conflict) or abundance (sparse world → growth). Deterministic + hashed.
  dramaWindowSamples: 8,
  // Wave 2 — RE-ARM seeded pressure. With Wave-2's event-driven drama metric the
  // score sits low (~0.2–0.35) during calm stretches and spikes only on real
  // crises, so the old 0.26 stagnation floor + 2400-tick gap left the stall-
  // breaker effectively dead mid-game. We raise the floor toward ~0.4 (fires
  // during merely-FLAT, crisis-free stretches) and shorten the gap to 1500 so a
  // drought/abundance can actually break a stall. Pressure is seeded + hashed
  // (ADR-0002/0006). Validated against the liveness/homeostasis suite: the
  // 0.40/1500 pair perturbs population within the healthy band without extinction
  // or explosion (a more aggressive 0.45 stressed the lower seeds, so we held at
  // 0.40 — the bounds were NOT loosened).
  pressureMinGapTicks: 1500,
  pressureStagnationDrama: 0.4,
  pressureInjectChance: 0.6,
  pressureDurationTicks: 1500,
  droughtRegenFactor: 0.35,
  abundanceRegenFactor: 2.2,

  // --- Geography & territory (Slice 2a, ADR-0017) -----------------------------
  // Terrain is now a sim-read source of truth: a seed-derived land/water map at
  // this cell size. Beings never step into water (movement routes around it). A
  // home leash keeps hogareños near their birthplace while curious/ambitious
  // beings roam. Crowding strains local resources and pushes migration. Rival
  // territory penalises safety so borders become legible. These knobs were tuned
  // headless so the dynamics are visible WITHOUT collapsing homeostasis: water
  // occupancy stays 0, homebodies keep a tighter radius than wanderers, dense
  // cities shed migrants, and cross-territory presence stays rare.
  terrainCellSize: 40,
  // Leash: gentle by default (beings are free to forage/mate/socialize across the
  // land); it only bites past the leash radius and is strongly temperament-gated.
  homeLeashBase: 0.5,
  homeLeashRadius: 160,
  homeLeashBelongingWeight: 0.8,
  homeLeashWanderWeight: 0.9,
  // Crowding: comfort ~ a dozen neighbours within the radius; past that, nearby
  // food depletes faster and safety erodes, so a packed city strains its land and
  // sheds migrants. Kept mild so cities still form and persist (not self-erasing).
  crowdingComfort: 12,
  crowdingRadius: 60,
  crowdingDepletion: 0.06,
  crowdingSafetyPenalty: 0.01,
  crowdingMigrateThreshold: 10,
  // Territorial avoidance: standing in a rival's ground erodes safety, so beings
  // shun it — except the bold (aggression+loyalty high) or during active war.
  territorialSafetyPenalty: 0.02,
  territorialBraveThreshold: 1.25,
  waterAvoidStrength: 0.85,

  memoryCapacity: 8,

  // Default worlds have unbiased, random founder beliefs (the full belief range
  // emerges organically). Only scenario/acceptance tests set a founder bias.
  founderBeliefBias: null,
};
