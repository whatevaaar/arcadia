// Arcadia — the Phase 1 ("Vida") living world: the default scene.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Beings are born, forage, eat, rest, flee, seek mates, reproduce (with
// inheritance + seeded mutation), age, and die — all deterministic from the seed
// (ADR-0002). The individual is the only agent (ADR-0007). Heavy perception is
// bounded by a spatial hash (ADR-0003 performance budget), and the Director runs
// on a sub-cadence (ADR-0005). This module is pure data + deterministic systems:
// no DOM, no wall clock. It owns an ECS World, the master RNG, the event log,
// side tables for variable-length per-being data (name/lineage/memory), and
// projects both the render read-model and per-being biographies.

import { World } from '../engine/ecs.js';
import type { Entity } from '../engine/ecs.js';
import { Rng } from '../engine/prng.js';
import { Hasher } from '../engine/hash.js';
import { clamp, clamp01, cos, sin, sqrt, TWO_PI } from '../engine/sim-math.js';
import type { SimLifecycle } from '../engine/lifecycle.js';
import type { WorldReadModel, RenderEntity, RenderWar } from '../render/read-model.js';
import { DrawKind } from '../render/read-model.js';
import { DEFAULT_WORLD_CONFIG } from './config.js';
import type { WorldConfig } from './config.js';
import { GENE_KEYS, NEED_KEYS } from './genes.js';
import type { GeneKey, GeneVector, NeedKey, NeedVector } from './genes.js';
import { BELIEF_AXES } from './beliefs-axes.js';
import type { BeliefAxis } from './beliefs-axes.js';
import { POSITION, VELOCITY, GENES, NEEDS, LIFE, BELIEF, RESOURCE, VISUAL } from './components.js';
import { SpatialHash } from './spatial-hash.js';
import { buildTerrain, TerrainField } from './terrain.js';
import { EventLog, EventKind } from './events.js';
import type { EventPayload } from './events.js';
import {
  makePhonology,
  generateName,
  generateClanName,
  generateIdeologyName,
  generatePolityName,
  generateSettlementName,
} from './culturegen.js';
import type { Phonology } from './culturegen.js';
import { selectAction, actionId, actionOf } from './utility-ai.js';
import type { PerceptionContext } from './utility-ai.js';
import {
  directorStep,
  salienceOf,
  pickIdeologicalThread,
  selectFeaturedArc,
  pacingSuggestion,
  decidePressure,
} from './director.js';
import type {
  BeingSalienceInput,
  DirectorState,
  WorldDramaInput,
  FeaturedArc,
  FeaturedArcInput,
  EnvironmentalPressure,
} from './director.js';
import type { BeingBiography } from './biography.js';
import { assembleSubjectPanel } from './subject-panel.js';
import type { SubjectPanel } from './subject-panel.js';
import { classifyArchetype, archetypeId } from './archetype.js';
import { buildDynasty } from './dynasty.js';
import type { Dynasty } from './dynasty.js';
import type { SearchEntity } from './search.js';
import type { RelationLine } from './relation-lines.js';
import { buildRelationLines } from './relation-lines.js';
import { AffinityGraph, affinityIncrement, geneDistanceL1 } from './affinity.js';
import { buildGraph, detectCommunities } from './community.js';
import { ClanRegistry } from './society.js';
import type { Clan, ClanEvent, SocietyInputs } from './society.js';
import type { ClanSaga, ClanNotable, ClanRivalry } from './clan-saga.js';
import { deffuantInteract, clusterBeliefs, beliefDistance } from './beliefs.js';
import type { BeliefPoint } from './beliefs.js';
import { IdeologyRegistry, dogmaTenetKeys } from './ideology.js';
import type { Ideology, IdeologyEvent, IdeologyInputs } from './ideology.js';
import type { IdeologyPage, IdeologyNotable, IdeologyChild } from './ideology-page.js';
import { PolityRegistry } from './polity.js';
import type { Polity, PolityEvent, PolityInputs, ClanAlliance } from './polity.js';
import { SettlementRegistry, SettlementTier } from './settlement.js';
import type {
  Settlement,
  SettlementEvent,
  SettlementInputs,
  DensityCluster,
} from './settlement.js';
import { WarRegistry, WarPhase, WarOutcome, outcomeKey } from './war.js';
import type { WarEvent, WarInputs, PairPressure, HotWar } from './war.js';
import { deriveBehavior, innovationChance, BELIEF_INDEX } from './belief-behavior.js';
import type { BehaviorProfile, BeliefBehaviorConfig } from './belief-behavior.js';
import { DoctrineRegistry, DOCTRINE_SIGNALS, NEUTRAL_SIGNAL } from './doctrine.js';
import type { RealmAggregate, DoctrineEvent, DoctrineSignal } from './doctrine.js';
import type { NationPage, NationWarEntry, NationClan, NationNotable } from './nation-page.js';
import type { SettlementPage } from './settlement-page.js';

const BEING_COMPONENTS = ['position', 'velocity', 'genes', 'needs', 'life', 'belief', 'visual'];

/** Per-being side data that is not a numeric ECS column (kept per slot). */
interface BeingRecord {
  name: string;
  /** Parent slots at birth (may be dead later; names captured for lineage). */
  parentNames: string[];
  /** Living children count (maintained on birth/death). */
  offspring: number;
  /** The being's culture phonology (shared by reference per culture). */
  cultureId: number;
  /** Director salience from the last cadence (for biography + render). */
  salience: number;
  /** The sim tick this being was born (Wave 2: chronicle continuity callbacks). */
  bornTick: number;
}

/** The number of distinct cultures seeded into a world. */
const CULTURE_COUNT = 3;

/** Map society-layer clan-event kinds to the chronicle EventKind taxonomy. */
const CLAN_EVENT_KINDS: Record<ClanEvent['kind'], EventKind> = {
  founded: EventKind.ClanFounded,
  merged: EventKind.ClanMerged,
  split: EventKind.ClanSplit,
  dissolved: EventKind.ClanDissolved,
  migration: EventKind.ClanMigration,
  feudIgnited: EventKind.FeudIgnited,
  feudCooled: EventKind.FeudCooled,
};

/** Map faith-layer ideology-event kinds to the chronicle EventKind taxonomy. */
const IDEOLOGY_EVENT_KINDS: Record<IdeologyEvent['kind'], EventKind> = {
  founded: EventKind.FaithFounded,
  prophet: EventKind.ProphetRises,
  converted: EventKind.IdeologySpreads,
  schism: EventKind.Schism,
  extinct: EventKind.IdeologyExtinct,
  martyr: EventKind.Martyrdom,
  spreads: EventKind.IdeologySpreads,
  declines: EventKind.IdeologyDeclines,
};

/** Map civilization-layer polity-event kinds to the chronicle EventKind taxonomy. */
const POLITY_EVENT_KINDS: Record<PolityEvent['kind'], EventKind> = {
  founded: EventKind.PolityFounded,
  clanJoined: EventKind.PolityClanJoined,
  clanLeft: EventKind.PolityClanLeft,
  union: EventKind.PolityUnion,
  fractured: EventKind.PolityFractured,
  collapsed: EventKind.PolityCollapsed,
  crowned: EventKind.PolityCrowned,
};

/** Map settlement-layer event kinds to the chronicle EventKind taxonomy. */
const SETTLEMENT_EVENT_KINDS: Record<SettlementEvent['kind'], EventKind> = {
  founded: EventKind.SettlementFounded,
  grewAldea: EventKind.SettlementAldea,
  grewCiudad: EventKind.SettlementCiudad,
  abandoned: EventKind.SettlementAbandoned,
  sacked: EventKind.SettlementSacked,
};

/** Map war-layer event kinds to the chronicle EventKind taxonomy. */
const WAR_EVENT_KINDS: Record<WarEvent['kind'], EventKind> = {
  borderTension: EventKind.BorderTension,
  raid: EventKind.Raid,
  warDeclared: EventKind.WarDeclared,
  hero: EventKind.WarHero,
  conquest: EventKind.Conquest,
  warEnded: EventKind.WarEnded,
};

/** Spanish-neutral tier keys the chronicle grammar maps to Spanish tier words. */
const TIER_KEYS: Record<SettlementTier, string> = {
  [SettlementTier.Camp]: 'camp',
  [SettlementTier.Aldea]: 'aldea',
  [SettlementTier.Ciudad]: 'ciudad',
};

/** Shared empty macro-id array (avoids per-event allocation). */
const EMPTY_IDS: readonly number[] = [];

export class LivingWorld implements SimLifecycle {
  private readonly world: World;
  private readonly masterRng: Rng;
  private readonly config: WorldConfig;
  /** The world seed string. Projected to the read-model so the renderer can
   * derive COSMETIC terrain deterministically (ADR-0015). Plain metadata — it
   * is NOT folded into the world hash and never read by any sim system. */
  private readonly seed: string;
  private readonly grid: SpatialHash;
  /** The deterministic, seed-derived terrain the SIM reads (Slice 2a, ADR-0017):
   * land/water passability + reachable-landmass habitability. Water is impassable;
   * beings route around it. The renderer reads the same terrain (one source of
   * truth). It is a pure function of the seed, so it need not be hashed — but the
   * behaviour that reads it changes hashed state (the expected baseline move). */
  private readonly terrain: TerrainField;
  /** Scratch for the per-being water-avoidance steering sample (no per-call alloc). */
  private readonly avoidScratch = { ax: 0, ay: 0 };
  private readonly events: EventLog;
  private readonly phonologies: Phonology[] = [];

  /** Side table keyed by entity slot; undefined for non-being slots. */
  private readonly records: (BeingRecord | undefined)[] = [];

  /** Phase 2 society substrate: per-individual affinity graph + derived clans. */
  private readonly affinity: AffinityGraph;
  private readonly clans: ClanRegistry;

  /** Phase 3 faith substrate: derived ideologies over per-individual beliefs. */
  private readonly ideologies: IdeologyRegistry;

  /** Phase 4 civilization substrate: polities (nations), settlements, wars. */
  private readonly polities: PolityRegistry;
  private readonly settlements: SettlementRegistry;
  private readonly wars: WarRegistry;

  /** Slice 2b (ADR-0018): derived per-polity DOCTRINE (belief→conduct keystone). */
  private readonly doctrines: DoctrineRegistry;
  /** The belief→behavior coupling config (hoisted once; read in hot systems). */
  private readonly beliefBehaviorCfg: BeliefBehaviorConfig;
  /** Scratch belief array reused in hot per-being behavior derivations. */
  private readonly behaviorBeliefScratch: number[] = new Array(BELIEF_AXES.length).fill(0);

  /** The Director's featured arc (the leading storyline), presentation only. */
  private featuredArc: FeaturedArc = {
    scale: 'individual',
    key: 'calm',
    score: 0,
    focusSlot: -1,
    subjectId: -1,
    otherId: -1,
    subjectName: '',
    otherName: '',
  };
  /** The Director's current pacing suggestion (ticks-per-frame hint, ADR-0005). */
  private pacing = 1;
  /** Trailing drama samples for stagnation detection (seeded pressure). */
  private readonly dramaWindow: number[] = [];
  /** The active seeded environmental pressure + when it ends. */
  private pressure: EnvironmentalPressure = 'none';
  private pressureUntilTick = 0;
  private lastPressureTick = -1_000_000;
  /** Rolling windows for war-scale drama (recent war declarations/sacks). */
  private recentWarDeclarations = 0;
  private recentCities = 0;
  private recentRealmFalls = 0;
  /** The settlement that most recently reached ciudad (for the featured arc). */
  private lastNewCityId = -1;
  private lastNewCityName = '';
  /** The last fallen realm name (for the featured arc). */
  private lastFallenRealmName = '';

  private director: DirectorState = {
    focusSlot: -1,
    focusSalience: 0,
    drama: 0,
    topClanId: -1,
    topClanShare: 0,
    hottestFeudRivalry: 0,
    topIdeologyId: -1,
    topIdeologyShare: 0,
    hottestFervour: 0,
    ideologicalThread: 'none',
  };

  /** Rolling windows for the drama metric (births/deaths in recent ticks). */
  private recentBirths = 0;
  private recentDeaths = 0;
  /** Rolling windows for faith-scale drama (schisms/prophets in recent ticks). */
  private recentSchisms = 0;
  private recentProphets = 0;

  /** Slice 2b telemetry (presentation/tests only; NOT hashed): cumulative counts
   * of belief-driven acts, so acceptance tests can measure world divergence. */
  private totalShareTransfers = 0;
  private totalInnovations = 0;

  constructor(seed: string, config: WorldConfig = DEFAULT_WORLD_CONFIG) {
    this.config = config;
    this.seed = seed;
    this.masterRng = Rng.fromSeed(seed);
    this.world = new World(config.maxBeings + config.resourceNodes + 8);
    this.grid = new SpatialHash(config.worldWidth, config.worldHeight, config.cellSize);
    // Terrain (Slice 2a, ADR-0017): built once from the seed; the sim reads it for
    // passability/habitability. Same seed → same map (not hashed by construction).
    this.terrain = new TerrainField(
      buildTerrain(seed, config.worldWidth, config.worldHeight, config.terrainCellSize),
    );
    this.events = new EventLog(300);
    this.affinity = new AffinityGraph(config.maxTiesPerBeing);
    this.clans = new ClanRegistry(
      {
        clanMinSize: config.clanMinSize,
        clanContinuityJaccard: config.clanContinuityJaccard,
        clanMigrationDistance: config.clanMigrationDistance,
        feudIgniteThreshold: config.feudIgniteThreshold,
        feudCoolThreshold: config.feudCoolThreshold,
        clanSizeHistoryCap: config.clanSizeHistoryCap,
      },
      config.maxBeings + config.resourceNodes + 8,
    );
    this.ideologies = new IdeologyRegistry(
      {
        ideologyMinSize: config.ideologyMinSize,
        ideologyContinuityJaccard: config.ideologyContinuityJaccard,
        schismVariance: config.schismVariance,
        ideologySpreadDelta: config.ideologySpreadDelta,
        ideologySizeHistoryCap: config.ideologySizeHistoryCap,
        martyrFervourRetain: config.martyrFervourRetain,
        martyrFervourGain: config.martyrFervourGain,
      },
      config.maxBeings + config.resourceNodes + 8,
    );
    this.polities = new PolityRegistry({
      polityAllianceThreshold: config.polityAllianceThreshold,
      polityMinClans: config.polityMinClans,
      polityContinuityJaccard: config.polityContinuityJaccard,
      polityHistoryCap: config.polityHistoryCap,
    });
    this.settlements = new SettlementRegistry({
      settlementMatchRadius: config.settlementMatchRadius,
      aldeaMinAge: config.aldeaMinAge,
      aldeaMinPopulation: config.aldeaMinPopulation,
      ciudadMinAge: config.ciudadMinAge,
      ciudadMinPopulation: config.ciudadMinPopulation,
      settlementPromoteJitter: config.settlementPromoteJitter,
      settlementHistoryCap: config.settlementHistoryCap,
      sackDurationTicks: config.sackDurationTicks,
    });
    this.wars = new WarRegistry({
      warScarcityWeight: config.warScarcityWeight,
      warIdeologyWeight: config.warIdeologyWeight,
      warFeudWeight: config.warFeudWeight,
      warTensionGain: config.warTensionGain,
      warTensionRetain: config.warTensionRetain,
      borderTensionThreshold: config.borderTensionThreshold,
      raidThreshold: config.raidThreshold,
      warThreshold: config.warThreshold,
      warMinPhaseTicks: config.warMinPhaseTicks,
      warEffortPerCadence: config.warEffortPerCadence,
      warExhaustionEffort: config.warExhaustionEffort,
      warVictoryRatio: config.warVictoryRatio,
      warPeaceThreshold: config.warPeaceThreshold,
      warInitiationGateRaid: config.warInitiationGateRaid,
      warInitiationGateWar: config.warInitiationGateWar,
      warGateTensionWeight: config.warGateTensionWeight,
    });
    // Slice 2b (ADR-0018): doctrine registry + the hoisted belief→behavior config.
    this.doctrines = new DoctrineRegistry({ doctrineSwitchMargin: config.doctrineSwitchMargin });
    this.beliefBehaviorCfg = {
      militanceAggressionSpread: config.militanceAggressionSpread,
      pacifistInitiateFloor: config.pacifistInitiateFloor,
      communalismShareSpread: config.communalismShareSpread,
      traditionOpennessSpread: config.traditionOpennessSpread,
      innovationBaseChance: config.innovationBaseChance,
      austerityConsumeSpread: config.austerityConsumeSpread,
    };

    this.world.registerComponent(POSITION);
    this.world.registerComponent(VELOCITY);
    this.world.registerComponent(GENES);
    this.world.registerComponent(NEEDS);
    this.world.registerComponent(LIFE);
    this.world.registerComponent(BELIEF);
    this.world.registerComponent(RESOURCE);
    this.world.registerComponent(VISUAL);

    for (let c = 0; c < CULTURE_COUNT; c++) {
      this.phonologies.push(makePhonology(this.masterRng, c));
    }

    this.spawnResources();
    this.spawnInitialPopulation();
  }

  // --- Spawning --------------------------------------------------------------

  private spawnResources(): void {
    const rng = this.masterRng.fork('resources:spawn');
    for (let n = 0; n < this.config.resourceNodes; n++) {
      const e = this.world.createEntity();
      this.world.addComponent(e, 'position');
      this.world.addComponent(e, 'resource');
      this.world.addComponent(e, 'visual');
      // Place food on reachable land (ADR-0017 liveness): a node in water (or on an
      // isolated islet) would be unreachable, risking starvation by geometry.
      const spot = this.landSpot(rng);
      this.world.set(e, 'position', 'x', spot.x);
      this.world.set(e, 'position', 'y', spot.y);
      const max = this.config.resourceMax * rng.nextRange(0.7, 1);
      this.world.set(e, 'resource', 'max', max);
      this.world.set(e, 'resource', 'food', max * rng.nextRange(0.4, 1));
      this.world.set(e, 'visual', 'radius', 6);
      this.world.set(e, 'visual', 'hue', 130); // green-ish for food
      this.world.set(e, 'visual', 'kind', DrawKind.Resource);
    }
  }

  private spawnInitialPopulation(): void {
    const rng = this.masterRng.fork('beings:spawn');
    for (let n = 0; n < this.config.initialPopulation; n++) {
      const genes: Record<GeneKey, number> = {} as Record<GeneKey, number>;
      for (const g of GENE_KEYS) genes[g] = rng.nextFloat();
      const cultureId = rng.nextInt(0, CULTURE_COUNT);
      // Found beings on reachable land (ADR-0017): nobody starts stranded in water.
      const spot = this.landSpot(rng);
      this.spawnBeing(
        spot.x,
        spot.y,
        genes,
        cultureId,
        [],
        rng,
        // Founders start partway through life so the first generation is mixed.
        rng.nextRange(0, this.config.maturityAge * 1.5),
      );
    }
  }

  /** A uniformly-sampled world point snapped to the nearest reachable (habitable)
   * land cell. Deterministic (uses the passed seeded RNG). Guarantees spawns +
   * resources sit on the single connected landmass, never in water (ADR-0017). */
  private landSpot(rng: Rng): { x: number; y: number } {
    const x = rng.nextRange(0, this.config.worldWidth);
    const y = rng.nextRange(0, this.config.worldHeight);
    return this.terrain.nearestHabitable(x, y);
  }

  /** Create one being with the given genes/lineage. Returns its entity.
   * `parentBeliefs` is a soft starting belief prior (mean of parents' vectors);
   * if null, the being gets a fresh seeded belief (a founder). Conviction is
   * always derived from the being's own genes (piety/ambition). */
  private spawnBeing(
    x: number,
    y: number,
    genes: Record<GeneKey, number>,
    cultureId: number,
    parentNames: string[],
    rng: Rng,
    initialAge: number,
    parentBeliefs: number[] | null = null,
  ): Entity | null {
    if (this.countBeings() >= this.config.maxBeings) return null;
    let e: Entity;
    try {
      e = this.world.createEntity();
    } catch {
      return null; // world full; skip birth
    }
    for (const c of BEING_COMPONENTS) this.world.addComponent(e, c);

    this.world.set(e, 'position', 'x', x);
    this.world.set(e, 'position', 'y', y);
    this.world.set(e, 'velocity', 'vx', 0);
    this.world.set(e, 'velocity', 'vy', 0);
    for (const g of GENE_KEYS) this.world.set(e, 'genes', g, clamp01(genes[g]));
    // Needs start low-to-moderate.
    for (const nd of NEED_KEYS) this.world.set(e, 'needs', nd, rng.nextRange(0.05, 0.3));

    // Lifespan is gene-influenced: loyalty/piety lengthen, aggression shortens.
    const geneShift =
      (genes.loyalty + genes.piety - genes.aggression) * this.config.lifespanGeneSpread;
    const lifespan = this.config.baseLifespan * (1 + geneShift) * rng.nextRange(0.85, 1.15);
    this.world.set(e, 'life', 'age', initialAge);
    this.world.set(e, 'life', 'lifespan', Math.max(this.config.maturityAge * 2, lifespan));
    this.world.set(e, 'life', 'health', 1);
    this.world.set(e, 'life', 'action', actionId('wander'));
    this.world.set(e, 'life', 'heading', rng.nextRange(0, TWO_PI));
    this.world.set(e, 'life', 'reproCooldown', 0);
    this.world.set(e, 'life', 'culture', cultureId);
    this.world.set(e, 'life', 'sex', rng.nextInt(0, 2));
    // Home anchor (Slice 2a, ADR-0017): a being's birthplace is its leash point.
    // A homebody (high belonging + low curiosity) stays near it; a curious/
    // ambitious being roams far. May later re-anchor if it migrates from a crush.
    this.world.set(e, 'life', 'homeX', x);
    this.world.set(e, 'life', 'homeY', y);

    // Belief (Phase 3, ADR-0013): a child starts near the mean of its parents'
    // beliefs with modest seeded drift (a soft learned prior, not a gene); a
    // founder gets a fresh seeded belief. Conviction (zeal) is gene-influenced.
    for (let i = 0; i < BELIEF_AXES.length; i++) {
      const axis = BELIEF_AXES[i] as BeliefAxis;
      let value: number;
      if (parentBeliefs !== null) {
        value = (parentBeliefs[i] as number) + rng.nextGaussian() * this.config.beliefInheritSigma;
      } else {
        value = rng.nextFloat();
        // Scenario seeding (Slice 2b): a founder-belief bias lets acceptance tests
        // construct a militant- vs pacifist-majority world to MEASURE divergence.
        const bias = this.config.founderBeliefBias;
        if (bias !== null) {
          const b = bias[axis];
          if (b !== undefined) value = clamp01(0.5 + b) + (value - 0.5) * 0.3;
        }
      }
      this.world.set(e, 'belief', axis, clamp01(value));
    }
    const conviction = clamp01(
      this.config.convictionPietyWeight * genes.piety +
        this.config.convictionAmbitionWeight * genes.ambition +
        rng.nextRange(0, 0.2),
    );
    this.world.set(e, 'belief', 'conviction', conviction);

    // Size scales with age/status; hue encodes culture.
    this.world.set(e, 'visual', 'radius', 3);
    this.world.set(e, 'visual', 'hue', this.cultureHue(cultureId));
    this.world.set(e, 'visual', 'kind', DrawKind.Being);

    const name = generateName(
      this.phonologies[cultureId] as Phonology,
      this.masterRng.fork(`name:${e.index}@${this.world.tick}:${rng.nextUint32()}`),
    );
    this.records[e.index] = {
      name,
      parentNames,
      offspring: 0,
      cultureId,
      salience: 0,
      bornTick: this.world.tick,
    };
    this.affinity.ensure(e.index);
    return e;
  }

  private cultureHue(cultureId: number): number {
    // Three distinguishable terrarium hues: teal, amber, violet.
    const hues = [190, 40, 280];
    return hues[cultureId % hues.length] as number;
  }

  // --- The tick: ordered deterministic systems (ADR-0003/0005) ---------------

  update(dt: number): void {
    const tick = this.world.tick;
    // Decay the recent-window counters slowly so the drama metric reflects a
    // trailing window rather than a single tick.
    if (tick % 30 === 0) {
      this.recentBirths = Math.max(0, this.recentBirths - 1);
      this.recentDeaths = Math.max(0, this.recentDeaths - 1);
    }
    // Faith events are rarer / coarser; decay their windows more slowly so a
    // schism or prophet stays "hot" for the Director for a readable span.
    if (tick % 120 === 0) {
      this.recentSchisms = Math.max(0, this.recentSchisms - 1);
      this.recentProphets = Math.max(0, this.recentProphets - 1);
    }

    this.rebuildGrid();

    // Each system forks its own RNG stream from the master by (name, tick) so
    // adding/reordering systems does not perturb unrelated streams (ADR-0002).
    this.systemResources(dt);
    this.systemAgency(this.masterRng.fork(`agency@${tick}`), dt);
    this.systemMovement(dt);
    this.systemNeeds(dt);
    // Crowding stress + territorial safety penalty + migration (Slice 2a). Local
    // density strains nearby food and erodes safety; a being in a persistent crush
    // re-anchors its home outward (it migrates). Runs after needs/movement so it
    // reads settled positions, before eat so the depletion bites this tick.
    this.systemCrowdingAndTerritory(this.masterRng.fork(`crowding@${tick}`));
    this.systemEat(dt);
    this.systemReproduce(this.masterRng.fork(`reproduce@${tick}`), dt);
    this.systemAgingAndDeath(dt);

    // --- Phase 2: society (heavy, on sub-cadences, ADR-0005) -----------------
    // Affinity accrues from co-location + similarity + kinship + shared memory,
    // and feud rivalry accrues at territorial borders. Then decay + prune.
    if (tick % this.config.affinityCadence === 0) {
      this.systemAffinity();
    }
    // Clans recompute from the affinity graph (community detection) on a coarser
    // cadence; feuds always decay on the affinity cadence for a smooth curve.
    if (tick % this.config.clanCadence === 0) {
      this.runClans();
    }
    if (tick % this.config.affinityCadence === 0) {
      const feudEvents = this.clans.decayFeuds(this.config.feudRivalryRetain);
      this.emitClanEvents(feudEvents);
    }
    // Slice 2b (ADR-0018): sharing vs hoarding — communal beings cede surplus to
    // needy clanmates. On the affinity sub-cadence (a social act, not every tick).
    if (tick % this.config.affinityCadence === 0) {
      this.totalShareTransfers += this.systemSharing();
    }

    // --- Phase 3: beliefs (Deffuant–Weisbuch transmission, ADR-0010) ---------
    // Beliefs spread pairwise along affinity/proximity ties on the belief cadence;
    // ideologies (belief-space density clusters, ADR-0013) recompute on a coarser
    // cadence. Both run AFTER clans so transmission reads current clan signals and
    // ideologies can cross-cut the freshly-computed clans.
    if (tick % this.config.beliefCadence === 0) {
      this.systemBeliefs(this.masterRng.fork(`beliefs@${tick}`));
    }
    if (tick % this.config.ideologyCadence === 0) {
      this.runIdeologies();
    }

    // --- Phase 4: civilization + conflict (heavy, on sub-cadences, ADR-0005) --
    // Settlements crystallise from density blobs; clans federate into polities;
    // neighbouring polities build tension toward raids/war. Ordered so polities
    // read fresh clans/settlements, and wars read fresh polities.
    if (tick % this.config.settlementCadence === 0) {
      this.runSettlements();
    }
    if (tick % this.config.polityCadence === 0) {
      this.runPolities();
      // Slice 2b (ADR-0018): derive each realm's DOCTRINE from its members'
      // aggregate genes+beliefs (with continuity), right after polities recompute.
      this.runDoctrines();
    }
    if (tick % this.config.warCadence === 0) {
      this.runWars();
    }
    // War hostilities are individual actions under allegiance + aggression genes
    // (ADR-0007): they run EVERY tick so a hot war steadily bleeds, not in bursts.
    this.systemWarHostilities(this.masterRng.fork(`war@${tick}`));

    // Decay the war-scale drama windows slowly (coarse, like faith).
    if (tick % 120 === 0) {
      this.recentWarDeclarations = Math.max(0, this.recentWarDeclarations - 1);
      this.recentCities = Math.max(0, this.recentCities - 1);
      this.recentRealmFalls = Math.max(0, this.recentRealmFalls - 1);
    }

    // Director on a sub-cadence (fixed phase 0): salience + drama + featured arc
    // + pacing + the seeded environmental-pressure decision.
    if (tick % this.config.directorCadence === 0) {
      this.runDirector();
    }
    // An active drought/abundance expires on schedule (part of hashed state).
    if (this.pressure !== 'none' && tick >= this.pressureUntilTick) {
      this.pressure = 'none';
    }

    this.world.bumpTick();
  }

  /** Rebuild the spatial hash from current being + resource positions. */
  private rebuildGrid(): void {
    this.grid.clear();
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    this.world.query(['position', 'visual'], (e) => {
      this.grid.insert(e.index, px[e.index] as number, py[e.index] as number);
    });
  }

  // --- Systems ---------------------------------------------------------------

  /** Resource regrowth: logistic toward each node's max (per-tick rates). The
   * Director's SEEDED environmental pressure scales regen: a drought starves the
   * world (regen down), an abundance floods it (regen up). Deterministic + in-sim
   * (part of the hash), so reproducible per seed (ADR-0006). */
  private systemResources(_dt: number): void {
    const food = this.world.column('resource', 'food') as Float64Array;
    const max = this.world.column('resource', 'max') as Float64Array;
    const pressureFactor =
      this.pressure === 'drought'
        ? this.config.droughtRegenFactor
        : this.pressure === 'abundance'
          ? this.config.abundanceRegenFactor
          : 1;
    const regen = this.config.resourceRegen * pressureFactor;
    this.world.query(['resource'], (e) => {
      const i = e.index;
      const f = food[i] as number;
      const m = max[i] as number;
      if (f < m) {
        // Logistic-ish: faster when partly full, eases near the cap.
        const grow = regen * (0.3 + (f / m) * (1 - f / m) * 4);
        food[i] = clamp(f + grow, 0, m);
      }
    });
  }

  /** Perception + utility-AI: choose an action and set a movement intent. */
  private systemAgency(rng: Rng, _dt: number): void {
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const action = this.world.column('life', 'action') as Uint32Array;
    const heading = this.world.column('life', 'heading') as Float64Array;
    const health = this.world.column('life', 'health') as Float64Array;
    const age = this.world.column('life', 'age') as Float64Array;
    const cooldown = this.world.column('life', 'reproCooldown') as Float64Array;
    const sex = this.world.column('life', 'sex') as Uint32Array;
    const homeX = this.world.column('life', 'homeX') as Float64Array;
    const homeY = this.world.column('life', 'homeY') as Float64Array;
    const resFood = this.world.column('resource', 'food') as Float64Array;

    const R = this.config.perceptionRadius;

    this.world.query(BEING_COMPONENTS, (e) => {
      const i = e.index;
      const x = px[i] as number;
      const y = py[i] as number;

      // --- Perceive local surroundings via the spatial hash (bounded). ---
      let nearestFoodDist = Infinity;
      let nearestFoodX = 0;
      let nearestFoodY = 0;
      let nearestMateDist = Infinity;
      let nearestMateX = 0;
      let nearestMateY = 0;
      let neighborCount = 0;
      let threatAccum = 0;
      const mySex = sex[i] as number;
      const mature = (age[i] as number) >= this.config.maturityAge;
      // Clan signals (Phase 2): the being reads its DERIVED clan membership and
      // conditions its behavior on it (ADR-0007). The clan is never an actor.
      const myClan = this.clans.clanIdOf(i);

      this.grid.queryCircle(x, y, R, (slot) => {
        if (slot === i) return;
        const dx = (px[slot] as number) - x;
        const dy = (py[slot] as number) - y;
        const d2 = dx * dx + dy * dy;
        if (d2 > R * R) return;
        const d = sqrt(d2);
        const rec = this.records[slot];
        if (rec !== undefined) {
          // It's a being.
          neighborCount++;
          // Threat: only markedly aggressive neighbors that are CLOSE contribute,
          // and only their aggression above a baseline. This keeps a crowded but
          // peaceful pradera from reading as a constant panic (flee is for real
          // danger, not mere proximity).
          const aggr = this.world.getFast('genes', 'aggression', slot);
          // Slice 2b (ADR-0018): a neighbour's MILITANCE belief amplifies (or a
          // pacifist's dampens) how threatening its aggression reads — a militant
          // zealot is menacing; a convicted pacifist is not, even if gene-aggressive.
          const otherBehavior = this.behaviorOf(slot);
          const effectiveAggr = clamp01((aggr - 0.5) * otherBehavior.aggressionAppetite + 0.5);
          if (effectiveAggr > 0.7 && d < R * 0.4) {
            let contribution = (effectiveAggr - 0.7) * (1 - d / (R * 0.4));
            // Clan tolerance: a clanmate's aggression is far less threatening
            // (in-group cooperation). A rival-clan member's is MORE so (feud
            // tension at borders), scaled by the live rivalry score.
            const otherClan = this.clans.clanIdOf(slot);
            if (myClan >= 0 && otherClan === myClan) {
              contribution *= 1 - this.config.clanThreatReduction;
            } else if (myClan >= 0 && otherClan >= 0 && otherClan !== myClan) {
              const rivalry = this.clans.rivalryBetween(myClan, otherClan);
              contribution *= 1 + clamp01(rivalry) * 0.8;
            }
            threatAccum += contribution;
          }
          // Mate candidacy: mature, opposite sex, within range.
          const otherMature = (age[slot] as number) >= this.config.maturityAge;
          const otherSex = sex[slot] as number;
          if (otherMature && otherSex !== mySex && d < nearestMateDist) {
            nearestMateDist = d;
            nearestMateX = px[slot] as number;
            nearestMateY = py[slot] as number;
          }
        } else {
          // It's a resource node (if it has food).
          if ((resFood[slot] as number) > 1 && d < nearestFoodDist) {
            nearestFoodDist = d;
            nearestFoodX = px[slot] as number;
            nearestFoodY = py[slot] as number;
          }
        }
      });

      const threat = clamp01(threatAccum);
      const foodAdjacent = nearestFoodDist <= this.config.eatRadius;
      const mateAdjacent = nearestMateDist <= this.config.eatRadius * 1.5;
      const onCooldown = (cooldown[i] as number) > 0;

      const needs = this.readNeeds(i);
      const genes = this.readGenes(i);

      const ctx: PerceptionContext = {
        needs,
        genes,
        health: health[i] as number,
        age: age[i] as number,
        mature,
        nearestFoodDist,
        foodAdjacent,
        neighborCount,
        nearestMateDist,
        mateAdjacent,
        onReproCooldown: onCooldown,
        threat,
        perceptionRadius: R,
      };

      // Deterministic per-being tie jitter from a stable per-slot value.
      const tieJitter = ((i * 2654435761) >>> 0) / 4294967296;
      const chosen = selectAction(ctx, tieJitter);
      action[i] = actionId(chosen.kind);

      // Translate the action into a heading intent (movement system integrates).
      let targetHeading = heading[i] as number;
      switch (chosen.kind) {
        case 'forage':
          if (isFinite(nearestFoodDist)) {
            targetHeading = angleTo(x, y, nearestFoodX, nearestFoodY);
          } else {
            targetHeading = this.wanderHeading(heading[i] as number, rng);
          }
          break;
        case 'seekMate':
          if (isFinite(nearestMateDist)) {
            targetHeading = angleTo(x, y, nearestMateX, nearestMateY);
          }
          break;
        case 'flee':
          // Flee away from the aggregate threat (approximate: away from nearest
          // mate-or-neighbor direction is noisy, so just reverse + jitter).
          targetHeading = (heading[i] as number) + Math.PI + rng.nextRange(-0.5, 0.5);
          break;
        case 'wander':
        case 'socialize':
          // Clan cohesion (Phase 2): a clan member who has strayed beyond its
          // clan's territory is pulled back toward the centroid, so clans stay
          // spatially legible. Still an INDIVIDUAL reading a derived signal
          // (ADR-0007), blended with random wander for organic motion.
          targetHeading = this.wanderHeading(heading[i] as number, rng);
          if (myClan >= 0) {
            const clan = this.clans.clanById(myClan);
            if (clan !== undefined) {
              const cdx = clan.centroidX - x;
              const cdy = clan.centroidY - y;
              const distToHome = sqrt(cdx * cdx + cdy * cdy);
              // Only pull when outside ~the territory radius; strength grows with
              // how far out they are (clamped), tuned by clanCohesion.
              const beyond = distToHome - clan.radius;
              if (beyond > 0) {
                // clanCohesion (0..~10) scales how strongly straying members are
                // drawn home; normalise it to a [0,1] blend weight.
                const strength = this.config.clanCohesion / 20;
                const pull = clamp01((beyond / (this.config.socialRadius * 2)) * strength);
                const homeHeading = angleTo(x, y, clan.centroidX, clan.centroidY);
                targetHeading = blendAngle(targetHeading, homeHeading, pull);
              }
            }
          }
          // Home leash (Slice 2a, ADR-0017): pull the being toward its BIRTHPLACE
          // anchor when it has strayed past its (temperament-scaled) leash radius.
          // A hogareño (high belonging + low curiosity/ambition) is held tight; a
          // curious/ambitious wanderer barely feels it and roams far. Individual
          // reads its own genes/needs (ADR-0007) — no parallel system.
          targetHeading = this.applyHomeLeash(
            i,
            x,
            y,
            targetHeading,
            homeX[i] as number,
            homeY[i] as number,
            genes,
            needs,
          );
          break;
        case 'eat':
        case 'rest':
        case 'reproduce':
          // Stationary actions: keep heading, movement system will slow them.
          break;
      }
      // Territorial avoidance (Slice 2a, ADR-0017): a being standing in a RIVAL
      // clan's territory is steered OUT — directly away from the nearest rival
      // centroid (and toward its own home) — UNLESS it is bold (aggression +
      // loyalty high) or its realm is at war (those cross borders for raids).
      // Applies to moving actions only (not eat/rest/reproduce).
      if (chosen.kind !== 'eat' && chosen.kind !== 'rest' && chosen.kind !== 'reproduce') {
        const rivalCentroid = this.nearestRivalCentroid(i, x, y, myClan, genes);
        if (rivalCentroid !== null) {
          // Steer away from the rival's heart, then bias toward home — a strong,
          // legible push off enemy ground.
          const awayFromRival = angleTo(rivalCentroid.x, rivalCentroid.y, x, y);
          const towardHome = angleTo(x, y, homeX[i] as number, homeY[i] as number);
          targetHeading = blendAngle(targetHeading, awayFromRival, 0.7);
          targetHeading = blendAngle(targetHeading, towardHome, 0.3);
        }
      }
      heading[i] = normalizeAngle(targetHeading);
    });
  }

  /**
   * Blend a pull toward the home anchor into a wander heading, scaled by the
   * being's temperament (Slice 2a, ADR-0017). The leash only engages past a
   * temperament-widened radius; its strength rises with how far the being has
   * strayed (clamped). Returns the (possibly) adjusted heading. Deterministic.
   */
  private applyHomeLeash(
    _slot: number,
    x: number,
    y: number,
    heading: number,
    hx: number,
    hy: number,
    genes: GeneVector,
    needs: NeedVector,
  ): number {
    const c = this.config;
    // Temperament factor in [0,2]: GENES set the baseline (a homebody has low
    // curiosity+ambition → high temperament → tight leash; a wanderer has high
    // curiosity+ambition → low temperament → roams), and the belonging NEED
    // modulates it (feeling unanchored tightens the leash a little). The genetic
    // term dominates so the homebody/wanderer split is stable, not transient.
    const wanderGene = clamp01((genes.curiosity + genes.ambition) * 0.5); // [0,1]
    const geneTemperament = (1 - wanderGene) * 2; // homebody→2, wanderer→0
    const temperament = clamp(
      geneTemperament * (0.6 + 0.4 * c.homeLeashWanderWeight) +
        needs.belonging * c.homeLeashBelongingWeight,
      0,
      2,
    );
    if (temperament <= 0.05) return heading;
    const dx = hx - x;
    const dy = hy - y;
    const dist = sqrt(dx * dx + dy * dy);
    // A homebody's effective leash radius shrinks toward ~half; a wanderer's
    // widens toward ~double, so their realised roaming radii separate clearly.
    const radius = c.homeLeashRadius * (1.75 - 0.75 * temperament);
    const beyond = dist - radius;
    if (beyond <= 0) return heading;
    const strength = c.homeLeashBase * temperament;
    const pull = clamp01((beyond / (c.homeLeashRadius * 1.2)) * strength);
    const homeHeading = angleTo(x, y, hx, hy);
    return blendAngle(heading, homeHeading, pull);
  }

  /**
   * Whether a being stands inside a RIVAL clan's territory (Slice 2a, ADR-0017):
   * a clan ≠ its own, within whose radius the being sits, with live rivalry to
   * the being's clan. Bold beings (aggression+loyalty above the brave threshold)
   * and beings whose realm is at active war IGNORE the border (they may cross for
   * raids). Pure read of derived clan/war state (ADR-0007).
   */
  private inRivalTerritory(
    slot: number,
    x: number,
    y: number,
    myClan: number,
    genes: GeneVector,
  ): boolean {
    return this.nearestRivalCentroid(slot, x, y, myClan, genes) !== null;
  }

  /**
   * The centroid of the nearest RIVAL clan whose territory the point is DEEP in
   * (Slice 2a, ADR-0017), or null if the being is on neutral/friendly ground or
   * is exempt (bold or at war). To keep borders legible despite overlapping
   * territory blobs, "deep in rival ground" is a Voronoi-style test: the rival's
   * centroid must be within the rival's radius AND meaningfully CLOSER than the
   * being's own clan centroid (it has crossed past the border toward the enemy
   * heart). "Rival" = a clan ≠ its own with live rivalry; an unaffiliated being
   * treats any clan heartland as foreign. Nearest by distance. Pure read (ADR-0007).
   */
  private nearestRivalCentroid(
    slot: number,
    x: number,
    y: number,
    myClan: number,
    genes: GeneVector,
  ): { x: number; y: number } | null {
    // The bold cross borders; so does anyone in an active war.
    if (genes.aggression + genes.loyalty >= this.config.territorialBraveThreshold) return null;
    if (this.warTouchingBeing(slot) >= 0) return null;
    // Distance to the being's own clan heartland (Infinity if unaffiliated → any
    // rival heartland counts as foreign ground).
    let ownD2 = Infinity;
    if (myClan >= 0) {
      const own = this.clans.clanById(myClan);
      if (own !== undefined) {
        const ox = own.centroidX - x;
        const oy = own.centroidY - y;
        ownD2 = ox * ox + oy * oy;
      }
    }
    let best: { x: number; y: number } | null = null;
    let bestD2 = Infinity;
    for (const clan of this.clans.all) {
      if (clan.id === myClan) continue;
      const dx = clan.centroidX - x;
      const dy = clan.centroidY - y;
      const d2 = dx * dx + dy * dy;
      if (d2 > clan.radius * clan.radius) continue;
      // Must be CLOSER to this rival's heart than to my own (past the border).
      if (d2 >= ownD2) continue;
      const foreign = myClan < 0 || this.clans.rivalryBetween(myClan, clan.id) > 0;
      if (foreign && d2 < bestD2) {
        bestD2 = d2;
        best = { x: clan.centroidX, y: clan.centroidY };
      }
    }
    return best;
  }

  private wanderHeading(current: number, rng: Rng): number {
    return current + rng.nextRange(-this.config.wanderJitter, this.config.wanderJitter);
  }

  /**
   * Integrate movement from heading/action, reflect off world bounds, and ROUTE
   * AROUND WATER (Slice 2a, ADR-0017). Water is impassable: a being never ends a
   * tick on a water cell. The routing is a cheap, deterministic, bounded local
   * steering — no per-being A* — that holds hundreds of beings at 60fps:
   *   1. If the straight step lands on land, take it.
   *   2. Otherwise fold in the terrain AVOIDANCE VECTOR (points away from nearby
   *      water, toward open land) and retry the step along the blended heading.
   *   3. If that is still water, try sliding along each axis (wall-slide). If even
   *      that fails, stay put and snap the heading to the avoidance direction so
   *      next tick the being walks AWAY from the shore — a deterministic anti-stuck
   *      / anti-oscillation guard (it never jitters back into the water).
   */
  private systemMovement(dt: number): void {
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const vx = this.world.column('velocity', 'vx') as Float64Array;
    const vy = this.world.column('velocity', 'vy') as Float64Array;
    const heading = this.world.column('life', 'heading') as Float64Array;
    const action = this.world.column('life', 'action') as Uint32Array;
    const W = this.config.worldWidth;
    const H = this.config.worldHeight;
    const speed = this.config.moveSpeed;
    const terrain = this.terrain;
    const avoid = this.avoidScratch;

    this.world.query(BEING_COMPONENTS, (e) => {
      const i = e.index;
      const kind = actionOf(action[i] as number);
      // Stationary actions move little; active ones move at full speed.
      const sp =
        kind === 'eat' || kind === 'rest' || kind === 'reproduce' || kind === 'socialize'
          ? speed * 0.1
          : speed;
      const ox = px[i] as number;
      const oy = py[i] as number;
      let h = heading[i] as number;

      // Shoreline steering: if there is water in the being's cell neighbourhood,
      // bend the heading toward open land BEFORE stepping, so it hugs the coast
      // rather than marching into the sea (deterministic terrain-gradient blend).
      terrain.avoidanceVector(ox, oy, avoid);
      if (avoid.ax !== 0 || avoid.ay !== 0) {
        const avoidHeading = atan2Approx(avoid.ay, avoid.ax);
        h = blendAngle(h, avoidHeading, this.config.waterAvoidStrength);
      }

      vx[i] = cos(h) * sp;
      vy[i] = sin(h) * sp;

      let x = ox + (vx[i] as number) * dt;
      let y = oy + (vy[i] as number) * dt;

      // Reflect off world bounds first (mirrors the previous behaviour).
      if (x < 0) {
        x = -x;
        h = normalizeAngle(Math.PI - h);
      } else if (x > W) {
        x = 2 * W - x;
        h = normalizeAngle(Math.PI - h);
      }
      if (y < 0) {
        y = -y;
        h = normalizeAngle(-h);
      } else if (y > H) {
        y = 2 * H - y;
        h = normalizeAngle(-h);
      }
      x = clamp(x, 0, W);
      y = clamp(y, 0, H);

      // Passability: never end on water. Try the blended step, then wall-slides,
      // then stay put and steer toward land (anti-stuck).
      if (terrain.isLand(x, y)) {
        px[i] = x;
        py[i] = y;
        heading[i] = normalizeAngle(h);
        return;
      }
      // Try sliding along X only, then Y only (follow the shoreline).
      const slideX = clamp(ox + (vx[i] as number) * dt, 0, W);
      const slideY = clamp(oy + (vy[i] as number) * dt, 0, H);
      if (terrain.isLand(slideX, oy)) {
        px[i] = slideX;
        py[i] = oy;
        heading[i] = normalizeAngle(h);
        return;
      }
      if (terrain.isLand(ox, slideY)) {
        px[i] = ox;
        py[i] = slideY;
        heading[i] = normalizeAngle(h);
        return;
      }
      // Blocked: stay on land and point away from the water for next tick. If the
      // avoidance vector is zero (shouldn't happen on a shore) just reverse.
      terrain.avoidanceVector(ox, oy, avoid);
      if (avoid.ax !== 0 || avoid.ay !== 0) {
        heading[i] = atan2Approx(avoid.ay, avoid.ax);
      } else {
        heading[i] = normalizeAngle(h + Math.PI);
      }
      // Position unchanged (ox,oy is land by invariant: beings only ever stand on
      // land, so staying put is always safe).
    });
  }

  /** Need dynamics over time + the coming-of-age milestone (per-tick rates). */
  private systemNeeds(_dt: number): void {
    const needsCols = this.needColumns();
    const action = this.world.column('life', 'action') as Uint32Array;
    const health = this.world.column('life', 'health') as Float64Array;
    const age = this.world.column('life', 'age') as Float64Array;
    const cooldown = this.world.column('life', 'reproCooldown') as Float64Array;
    const radius = this.world.column('visual', 'radius') as Float64Array;
    const c = this.config;

    this.world.query(BEING_COMPONENTS, (e) => {
      const i = e.index;
      const kind = actionOf(action[i] as number);

      // Hunger always rises; rest rises unless resting; reproduction rises when
      // mature; belonging rises when isolated. Slice 2b (ADR-0018): AUSTERITY ↔
      // INDULGENCE scales consumption — an indulgent being burns through food
      // faster (hunger climbs quicker), an austere one is frugal. Mild, so
      // homeostasis holds.
      const consumption = this.behaviorOf(i).consumption;
      needsCols.hunger[i] = clamp01((needsCols.hunger[i] as number) + c.hungerRate * consumption);

      if (kind === 'rest') {
        needsCols.rest[i] = clamp01((needsCols.rest[i] as number) - c.restRecovery);
      } else {
        needsCols.rest[i] = clamp01((needsCols.rest[i] as number) + c.restRate);
      }

      const mature = (age[i] as number) >= c.maturityAge;
      if (mature) {
        needsCols.reproduction[i] = clamp01(
          (needsCols.reproduction[i] as number) + c.reproductionRate,
        );
      }

      // Belonging / status drift based on socializing.
      if (kind === 'socialize') {
        needsCols.belonging[i] = clamp01((needsCols.belonging[i] as number) - 0.01);
        needsCols.status[i] = clamp01((needsCols.status[i] as number) + 0.004);
      } else {
        needsCols.belonging[i] = clamp01((needsCols.belonging[i] as number) + c.belongingRate);
        needsCols.status[i] = clamp01((needsCols.status[i] as number) - 0.0005);
      }

      // Safety recovers slowly when not fleeing.
      if (kind === 'flee') {
        needsCols.safety[i] = clamp01((needsCols.safety[i] as number) + 0.02);
      } else {
        needsCols.safety[i] = clamp01((needsCols.safety[i] as number) - 0.004);
      }

      // Health: starvation damage at max hunger; recovery when fed and rested.
      const hunger = needsCols.hunger[i] as number;
      if (hunger >= 0.98) {
        health[i] = clamp01((health[i] as number) - c.starvationDamage);
      } else if (hunger < 0.5 && (needsCols.rest[i] as number) < 0.6) {
        health[i] = clamp01((health[i] as number) + c.healthRecovery);
      }

      // Reproduction cooldown ticks down.
      if ((cooldown[i] as number) > 0) cooldown[i] = (cooldown[i] as number) - 1;

      // Age advances; coming-of-age event fires exactly once at maturity.
      const before = age[i] as number;
      const now = before + 1;
      age[i] = now;
      if (before < c.maturityAge && now >= c.maturityAge) {
        const rec = this.records[i];
        // Wave 2: thread sex for gender agreement, and set bornTick as a
        // continuity callback ("que viste nacer") ONLY when the being's Birth is
        // still retained in the live event window — i.e. the observer could still
        // scroll to it. Deterministic: a ring scan over the event log, no RNG.
        const birthStillShown = this.events.hasRecentBirth(i);
        this.events.emit(EventKind.ComingOfAge, this.world.tick, [i], {
          name: rec?.name ?? '',
          age: now,
          sex: this.world.getFast('life', 'sex', i),
          salience: rec?.salience ?? 0,
          ...(birthStillShown && rec !== undefined ? { bornTick: rec.bornTick } : {}),
        });
      }

      // Visual radius scales gently with age/status (size = age/status).
      const lifeFrac = clamp01(now / c.baseLifespan);
      radius[i] = 2.4 + lifeFrac * 2.2 + (needsCols.status[i] as number) * 1.6;
    });
  }

  /**
   * Crowding stress + territorial safety penalty + migration (Slice 2a, ADR-0017).
   * A local carrying-capacity effect: where beings pile up (dense cities), the
   * crowd strains its surroundings and erodes personal safety, which pushes some
   * beings to migrate outward — cities get a COST, not only benefits.
   *   - Local density (over the crowding radius, via the spatial hash, bounded) is
   *     compared to a comfort cap. Over-comfort beings:
   *       * deplete nearby food nodes EXTRA (the crowd eats the land faster), and
   *       * take a safety-need penalty (overpacked ground feels unsafe).
   *   - A being over the migrate threshold RE-ANCHORS its home to a less crowded
   *     spot on reachable land (deterministic: it steps its home away from the
   *     local centroid of the crush), so the home leash then draws it out — a
   *     legible outward migration from a strained city.
   * Also folds in the TERRITORIAL safety penalty for beings in rival ground.
   * Deterministic: ascending-slot iteration + a seeded per-being migrate roll.
   */
  private systemCrowdingAndTerritory(rng: Rng): void {
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const homeX = this.world.column('life', 'homeX') as Float64Array;
    const homeY = this.world.column('life', 'homeY') as Float64Array;
    const safety = this.world.column('needs', 'safety') as Float64Array;
    const resFood = this.world.column('resource', 'food') as Float64Array;
    const c = this.config;
    const CR = c.crowdingRadius;

    this.world.query(BEING_COMPONENTS, (e) => {
      const i = e.index;
      const x = px[i] as number;
      const y = py[i] as number;

      // Local being density + local crowd centroid (for the migration direction).
      let neighbours = 0;
      let sumX = 0;
      let sumY = 0;
      this.grid.queryCircle(x, y, CR, (slot) => {
        if (slot === i || this.records[slot] === undefined) return;
        const dx = (px[slot] as number) - x;
        const dy = (py[slot] as number) - y;
        if (dx * dx + dy * dy > CR * CR) return;
        neighbours++;
        sumX += px[slot] as number;
        sumY += py[slot] as number;
      });

      const over = neighbours - c.crowdingComfort;
      if (over > 0) {
        // 1. Strain nearby food: extra depletion scales with the overcrowding.
        const extra = c.crowdingDepletion * over;
        this.grid.queryCircle(x, y, CR, (slot) => {
          if (this.records[slot] !== undefined) return; // beings skipped
          const f = resFood[slot] as number;
          if (f <= 0) return;
          const dx = (px[slot] as number) - x;
          const dy = (py[slot] as number) - y;
          if (dx * dx + dy * dy > CR * CR) return;
          resFood[slot] = clamp(f - extra, 0, f);
        });
        // 2. Overpacked ground feels unsafe (safety need rises = less safe).
        const penalty = clamp(c.crowdingSafetyPenalty * over, 0, c.crowdingSafetyPenalty * 6);
        safety[i] = clamp01((safety[i] as number) + penalty);
        // 3. Migration: a being past the threshold re-anchors its home AWAY from
        // the local crush (toward open, reachable land), then the home leash draws
        // it out over the following ticks. A seeded roll makes it a trickle, not a
        // stampede (determinism preserved).
        if (over >= c.crowdingMigrateThreshold && neighbours > 0 && rng.nextFloat() < 0.05) {
          const cxLocal = sumX / neighbours;
          const cyLocal = sumY / neighbours;
          // Direction away from the crowd centroid (fall back to current home dir).
          let awayX = x - cxLocal;
          let awayY = y - cyLocal;
          const mag = sqrt(awayX * awayX + awayY * awayY);
          if (mag < 1e-3) {
            awayX = (homeX[i] as number) - x;
            awayY = (homeY[i] as number) - y;
          }
          const m2 = sqrt(awayX * awayX + awayY * awayY);
          const step = c.homeLeashRadius * 1.5;
          const nx = m2 > 1e-3 ? x + (awayX / m2) * step : x;
          const ny = m2 > 1e-3 ? y + (awayY / m2) * step : y;
          const spot = this.terrain.nearestHabitable(
            clamp(nx, 0, c.worldWidth),
            clamp(ny, 0, c.worldHeight),
          );
          homeX[i] = spot.x;
          homeY[i] = spot.y;
          // No per-being event is emitted here: the outward drift shifts clan
          // centroids, which organically fires the existing clan-scoped
          // ClanMigration event (society.ts) — the correct narrative grain.
        }
      }

      // Territorial safety penalty (Slice 2a): standing in rival ground erodes
      // safety too, so the border reads as unwelcoming even before a fight.
      const myClan = this.clans.clanIdOf(i);
      const genes = this.readGenes(i);
      if (this.inRivalTerritory(i, x, y, myClan, genes)) {
        safety[i] = clamp01((safety[i] as number) + c.territorialSafetyPenalty);
      }
    });
  }

  /**
   * Sharing vs hoarding (Slice 2b, ADR-0018): COMMUNALISM ↔ INDIVIDUALISM made
   * conduct. A communal being with FOOD SURPLUS (low hunger) cedes some of its
   * relief to a NEEDY nearby CLANMATE (high hunger), reducing its own comfort to
   * help — individualists hoard and give nothing. This is an INDIVIDUAL act
   * reading a derived clan signal (ADR-0007), not a clan actor. It runs on the
   * affinity sub-cadence (ADR-0005) — sharing is a social act, cheaper + more
   * organic than every tick. Returns the number of share transfers (a measurable
   * divergence signal for the acceptance tests). Deterministic: ascending-slot
   * donors, nearest needy clanmate, no RNG.
   */
  private systemSharing(): number {
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const hunger = this.world.column('needs', 'hunger') as Float64Array;
    const c = this.config;
    const R = c.socialRadius;
    let transfers = 0;

    this.world.query(BEING_COMPONENTS, (e) => {
      const donor = e.index;
      if (this.records[donor] === undefined) return;
      // Only a being with SURPLUS (well-fed) can give.
      if ((hunger[donor] as number) > c.shareSurplusThreshold) return;
      const behavior = this.behaviorOf(donor);
      // A hoarder (individualist) shares nothing; a communal being shares readily.
      if (behavior.sharePropensity < 0.5) return;
      const donorClan = this.clans.clanIdOf(donor);
      if (donorClan < 0) return; // sharing is within the clan/needy kin
      const dx0 = px[donor] as number;
      const dy0 = py[donor] as number;

      // Find the nearest NEEDY clanmate within the social radius (deterministic).
      let bestSlot = -1;
      let bestD2 = R * R;
      this.grid.queryCircle(dx0, dy0, R, (slot) => {
        if (slot === donor || this.records[slot] === undefined) return;
        if ((hunger[slot] as number) < c.shareNeedThreshold) return; // not needy
        if (this.clans.clanIdOf(slot) !== donorClan) return; // clanmates only
        const ddx = (px[slot] as number) - dx0;
        const ddy = (py[slot] as number) - dy0;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 <= bestD2) {
          bestD2 = d2;
          bestSlot = slot;
        }
      });
      if (bestSlot < 0) return;

      // Transfer: the donor gives up a fraction of its hunger headroom; the needy
      // recipient's hunger eases by the same amount (food moves between them). The
      // transfer is scaled by the donor's share propensity (a stronger communal
      // conviction gives more generously).
      const headroom = c.shareSurplusThreshold - (hunger[donor] as number);
      const amount = clamp(
        headroom * c.shareTransferFraction * behavior.sharePropensity,
        0,
        hunger[bestSlot] as number,
      );
      if (amount <= 0) return;
      hunger[donor] = clamp01((hunger[donor] as number) + amount);
      hunger[bestSlot] = clamp01((hunger[bestSlot] as number) - amount);
      transfers++;
    });
    return transfers;
  }

  /** Eating: beings performing 'eat' consume food from an adjacent node. */
  private systemEat(_dt: number): void {
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const action = this.world.column('life', 'action') as Uint32Array;
    const hunger = this.world.column('needs', 'hunger') as Float64Array;
    const resFood = this.world.column('resource', 'food') as Float64Array;
    const c = this.config;

    this.world.query(BEING_COMPONENTS, (e) => {
      const i = e.index;
      if (actionOf(action[i] as number) !== 'eat') return;
      const x = px[i] as number;
      const y = py[i] as number;
      // Find the nearest node with food within eat radius.
      let bestSlot = -1;
      let bestD2 = c.eatRadius * c.eatRadius;
      this.grid.queryCircle(x, y, c.eatRadius, (slot) => {
        if (this.records[slot] !== undefined) return; // skip beings
        if ((resFood[slot] as number) <= 0.5) return;
        const dx = (px[slot] as number) - x;
        const dy = (py[slot] as number) - y;
        const d2 = dx * dx + dy * dy;
        if (d2 <= bestD2) {
          bestD2 = d2;
          bestSlot = slot;
        }
      });
      if (bestSlot < 0) return;
      const available = resFood[bestSlot] as number;
      const eaten = Math.min(c.eatRate, available);
      resFood[bestSlot] = available - eaten;
      hunger[i] = clamp01((hunger[i] as number) - eaten * c.satietyPerFood);
    });
  }

  /** Reproduction: paired mature beings create a child with inherited genes. */
  private systemReproduce(rng: Rng, _dt: number): void {
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const action = this.world.column('life', 'action') as Uint32Array;
    const age = this.world.column('life', 'age') as Float64Array;
    const health = this.world.column('life', 'health') as Float64Array;
    const cooldown = this.world.column('life', 'reproCooldown') as Float64Array;
    const sex = this.world.column('life', 'sex') as Uint32Array;
    const culture = this.world.column('life', 'culture') as Uint32Array;
    const hunger = this.world.column('needs', 'hunger') as Float64Array;
    const reproNeed = this.world.column('needs', 'reproduction') as Float64Array;
    const c = this.config;

    // Collect candidates first (deterministic ascending order) to pair stably.
    const candidates: number[] = [];
    this.world.query(BEING_COMPONENTS, (e) => {
      const i = e.index;
      if (actionOf(action[i] as number) !== 'reproduce') return;
      if ((cooldown[i] as number) > 0) return;
      if ((health[i] as number) < c.reproductionMinHealth) return;
      if ((age[i] as number) < c.maturityAge) return;
      candidates.push(i);
    });

    const paired = new Set<number>();
    const population = this.countBeings();
    // Carrying-capacity throttle: success probability falls as we approach it.
    const load = population / c.carryingCapacity;
    // Wave 3: parameterised throttle (config knobs). ~1 when under-populated, ~0
    // near/over capacity — a higher intercept lets a crashed world rebound faster
    // (population breathes) while the slope keeps the ceiling firm (no explosion).
    const successChance = clamp01(c.reproThrottleIntercept - c.reproThrottleSlope * load);

    for (const i of candidates) {
      if (paired.has(i)) continue;
      const x = px[i] as number;
      const y = py[i] as number;
      // Find a nearby available partner (opposite sex, also reproducing, off CD).
      let partner = -1;
      let bestD2 = c.eatRadius * 1.5 * (c.eatRadius * 1.5);
      this.grid.queryCircle(x, y, c.eatRadius * 1.5, (slot) => {
        if (slot === i || paired.has(slot)) return;
        if (this.records[slot] === undefined) return;
        if (actionOf(action[slot] as number) !== 'reproduce') return;
        if ((cooldown[slot] as number) > 0) return;
        if ((sex[slot] as number) === (sex[i] as number)) return;
        if ((age[slot] as number) < c.maturityAge) return;
        const dx = (px[slot] as number) - x;
        const dy = (py[slot] as number) - y;
        const d2 = dx * dx + dy * dy;
        if (d2 <= bestD2) {
          bestD2 = d2;
          partner = slot;
        }
      });
      if (partner < 0) continue;

      paired.add(i);
      paired.add(partner);

      // Emit a pairing event (the moment two beings pair up).
      const recA = this.records[i];
      const recB = this.records[partner];
      this.events.emit(EventKind.Pairing, this.world.tick, [i, partner], {
        name: recA?.name ?? '',
        otherName: recB?.name ?? '',
      });

      // Slice 2b (ADR-0018): AUSTERITY ↔ INDULGENCE also scales reproduction
      // propensity — an indulgent pair breeds more readily than an austere one.
      // The pair's mean consumption nudges the carrying-capacity-gated success
      // (clamped so it never overrides homeostasis, only tilts within it).
      const pairConsumption =
        0.5 * (this.behaviorOf(i).consumption + this.behaviorOf(partner).consumption);
      const pairSuccess = clamp01(successChance * pairConsumption);

      // Carrying-capacity gated success.
      if (rng.nextFloat() > pairSuccess) {
        // Pairing happened but no child this time; still costs the drive.
        reproNeed[i] = clamp01((reproNeed[i] as number) - 0.4);
        reproNeed[partner] = clamp01((reproNeed[partner] as number) - 0.4);
        cooldown[i] = c.reproductionCooldown * 0.5;
        cooldown[partner] = c.reproductionCooldown * 0.5;
        continue;
      }

      // Inherit genes: per-gene average of parents + seeded Gaussian mutation.
      const childGenes: Record<GeneKey, number> = {} as Record<GeneKey, number>;
      for (const g of GENE_KEYS) {
        const avg =
          0.5 * (this.world.getFast('genes', g, i) + this.world.getFast('genes', g, partner));
        const mutated = avg + rng.nextGaussian() * c.mutationSigma;
        childGenes[g] = clamp01(mutated);
      }
      // Child inherits a parent's culture (the first parent's).
      const childCulture = culture[i] as number;
      let childX = clamp((x + (px[partner] as number)) * 0.5, 0, c.worldWidth);
      let childY = clamp((y + (py[partner] as number)) * 0.5, 0, c.worldHeight);
      // Keep the newborn on reachable land (ADR-0017): the parents' midpoint could
      // fall across a thin channel; snap it to the nearest habitable cell.
      if (!this.terrain.isHabitable(childX, childY)) {
        const spot = this.terrain.nearestHabitable(childX, childY);
        childX = spot.x;
        childY = spot.y;
      }

      // Soft belief prior: the mean of the parents' belief vectors (beliefs are
      // learned/transmitted, not genes — this is only a starting point, ADR-0013).
      const parentBeliefs: number[] = new Array(BELIEF_AXES.length);
      for (let k = 0; k < BELIEF_AXES.length; k++) {
        const axis = BELIEF_AXES[k] as string;
        parentBeliefs[k] =
          0.5 *
          (this.world.getFast('belief', axis, i) + this.world.getFast('belief', axis, partner));
      }

      const child = this.spawnBeing(
        childX,
        childY,
        childGenes,
        childCulture,
        [recA?.name ?? '', recB?.name ?? ''],
        rng,
        0,
        parentBeliefs,
      );
      if (child === null) {
        // World/capacity full: pairing still consumed drive.
        reproNeed[i] = clamp01((reproNeed[i] as number) - 0.4);
        reproNeed[partner] = clamp01((reproNeed[partner] as number) - 0.4);
        continue;
      }

      if (recA !== undefined) recA.offspring++;
      if (recB !== undefined) recB.offspring++;

      // Costs: reset drive, hunger spike, cooldown.
      reproNeed[i] = 0;
      reproNeed[partner] = 0;
      hunger[i] = clamp01((hunger[i] as number) + c.reproductionHungerCost);
      hunger[partner] = clamp01((hunger[partner] as number) + c.reproductionHungerCost);
      cooldown[i] = c.reproductionCooldown;
      cooldown[partner] = c.reproductionCooldown;

      this.recentBirths++;
      const childRec = this.records[child.index];
      this.events.emit(EventKind.Reproduction, this.world.tick, [i, partner, child.index], {
        name: recA?.name ?? '',
        otherName: recB?.name ?? '',
        childName: childRec?.name ?? '',
      });
      this.events.emit(EventKind.Birth, this.world.tick, [child.index], {
        name: childRec?.name ?? '',
        // Wave 2: carry sex (gender agreement for future birth variants) + the
        // born tick (continuity ref), both from deterministic state (no RNG).
        sex: this.world.getFast('life', 'sex', child.index),
        bornTick: this.world.tick,
      });
    }
  }

  /** Aging + death from old age or starvation (health reaching zero). */
  private systemAgingAndDeath(_dt: number): void {
    const age = this.world.column('life', 'age') as Float64Array;
    const lifespan = this.world.column('life', 'lifespan') as Float64Array;
    const health = this.world.column('life', 'health') as Float64Array;

    const toKill: { slot: number; starved: boolean; age: number }[] = [];
    this.world.query(BEING_COMPONENTS, (e) => {
      const i = e.index;
      const starved = (health[i] as number) <= 0;
      const old = (age[i] as number) >= (lifespan[i] as number);
      if (starved || old) {
        toKill.push({ slot: i, starved, age: age[i] as number });
      }
    });

    for (const { slot, starved, age: deathAge } of toKill) {
      const rec = this.records[slot];
      // War attribution (Phase 4): if this being's realm is in a hot war and it
      // died with battle damage (health 0 but not of old age), credit the war —
      // a casualty, and if it was prominent, a HERO/champion (→ martyr loop).
      const warRel = this.warTouchingBeing(slot);
      if (warRel >= 0 && starved) {
        this.wars.recordCasualty(warRel, 1);
        if (rec !== undefined && rec.salience >= this.config.warHeroSalienceThreshold) {
          const heroEvent = this.wars.hero(warRel, slot, rec.name);
          if (heroEvent !== null) this.emitWarEvents([heroEvent]);
        }
      }
      this.events.emit(
        starved ? EventKind.DeathStarvation : EventKind.DeathAge,
        this.world.tick,
        [slot],
        {
          name: rec?.name ?? '',
          age: Math.floor(deathAge),
          // Wave 2: thread sex for gender agreement and populate salience so the
          // register escalation (Wave 1) is truly salience-driven, not proxy-only.
          sex: this.world.getFast('life', 'sex', slot),
          salience: rec?.salience ?? 0,
        },
      );
      this.recentDeaths++;

      // Martyr → religion (Phase 3, ADR-0013): a NOTABLE adherent (high Director
      // salience) or a prophet who dies crystallises their faith. The ideology
      // that remembers them gains fervour and venerates the name. This closes the
      // loop between Phase-1 death, Phase-2 feuds, and Phase-3 faith.
      const ideoId = this.ideologies.ideologyIdOf(slot);
      if (ideoId >= 0 && rec !== undefined) {
        const ideo = this.ideologies.ideologyById(ideoId);
        const isProphet = ideo !== undefined && ideo.prophetSlot === slot;
        if (isProphet || rec.salience >= this.config.martyrSalienceThreshold) {
          const martyrEvent = this.ideologies.martyr(ideoId, rec.name, slot);
          if (martyrEvent !== null) this.emitIdeologyEvents([martyrEvent]);
        }
      }

      // Decrementing parents' living-offspring counts is skipped: parent refs
      // are by name for lineage, and offspring count is a soft dynasty signal.
      this.records[slot] = undefined;
      this.affinity.remove(slot);
      this.world.destroySlot(slot);
    }
  }

  // --- Phase 2: society systems ----------------------------------------------

  /**
   * Build/reinforce the affinity graph from co-location (via the spatial hash,
   * never a global O(n^2) scan) plus gene similarity, kinship and shared memory;
   * accrue feud rivalry where members of different clans meet near territorial
   * borders; then decay + prune. Runs on the affinity cadence (ADR-0005). Pure
   * and deterministic: iteration is ascending-slot, no RNG, no clock.
   */
  private systemAffinity(): void {
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const c = this.config;
    const R = c.socialRadius;

    // Reinforce ties for every co-located pair once (a<b) to keep it symmetric.
    this.world.query(BEING_COMPONENTS, (e) => {
      const a = e.index;
      const ax = px[a] as number;
      const ay = py[a] as number;
      const recA = this.records[a];
      if (recA === undefined) return;
      const genesA = this.readGenesArray(a);
      const clanA = this.clans.clanIdOf(a);

      this.grid.queryCircle(ax, ay, R, (b) => {
        if (b <= a) return; // each undirected pair once, ascending
        const recB = this.records[b];
        if (recB === undefined) return; // skip resources
        const dx = (px[b] as number) - ax;
        const dy = (py[b] as number) - ay;
        const d2 = dx * dx + dy * dy;
        if (d2 > R * R) return;

        const genesB = this.readGenesArray(b);
        const geneDist = geneDistanceL1(genesA, genesB);
        const kin = this.areKin(recA, recB);
        const shared = this.sharedMemoryCount(a, b);
        const inc = affinityIncrement({
          proximityBase: c.affinityProximityBase,
          geneDistance: geneDist,
          geneWeight: c.affinityGeneWeight,
          kin,
          kinWeight: c.affinityKinWeight,
          sharedMemory: shared,
          sharedMemoryWeight: c.affinitySharedMemoryWeight,
        });
        // Symmetric reinforcement (both directions) keeps the undirected edge
        // well-defined for community detection.
        this.affinity.reinforce(a, b, inc);
        this.affinity.reinforce(b, a, inc);

        // Feud: different clans meeting is friction at a border. Closer contact
        // (deeper into the perception radius) stokes more rivalry.
        const clanB = this.clans.clanIdOf(b);
        if (clanA >= 0 && clanB >= 0 && clanA !== clanB) {
          const closeness = 1 - d2 / (R * R);
          this.clans.reinforceRivalry(clanA, clanB, c.feudRivalryGain * closeness);
        }
      });
    });

    this.affinity.decayAndPrune(
      c.affinityRetain,
      c.affinityFloor,
      (slot) => this.records[slot] !== undefined,
    );
  }

  /**
   * Recompute clans from the affinity graph: build the symmetric edge list,
   * run community detection (Leiden, ADR-0009), and let the clan registry match
   * the new communities to the previous clans for identity continuity and emit
   * formation/merge/split/dissolution/migration events (ADR-0007). Runs on the
   * clan cadence; deterministic (seeded tie-breaks + ascending iteration).
   */
  private runClans(): void {
    const tick = this.world.tick;
    const edges = this.affinity.symmetricEdges(this.config.clanEdgeMinWeight);
    const slots: number[] = [];
    this.world.query(BEING_COMPONENTS, (e) => {
      slots.push(e.index);
    });
    const graph = buildGraph(edges, slots);
    const partition = detectCommunities(graph, this.masterRng.fork(`leiden@${tick}`), {
      resolution: this.config.clanResolution,
      maxPasses: 12,
    });

    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const culture = this.world.column('life', 'culture') as Uint32Array;

    const inputs: SocietyInputs = {
      slots,
      posX: (slot) => px[slot] as number,
      posY: (slot) => py[slot] as number,
      genes: (slot) => this.readGenesArray(slot),
      culture: (slot) => culture[slot] as number,
      rng: this.masterRng.fork(`clans@${tick}`),
      nameClan: (clanId, cultureId) => this.clanName(clanId, cultureId),
      tick,
    };
    const clanEvents = this.clans.recompute(partition, inputs);
    this.emitClanEvents(clanEvents);
  }

  /** Translate society-layer clan events into chronicle events (Spanish later). */
  private emitClanEvents(clanEvents: readonly ClanEvent[]): void {
    for (const ev of clanEvents) {
      const kind = CLAN_EVENT_KINDS[ev.kind];
      const subjects = ev.subjectSlot >= 0 ? [ev.subjectSlot] : [];
      const clanIds = ev.otherClanId >= 0 ? [ev.clanId, ev.otherClanId] : [ev.clanId];
      this.events.emit(
        kind,
        this.world.tick,
        subjects,
        {
          clanName: ev.clanName,
          otherClanName: ev.otherClanName,
          size: ev.size,
        },
        clanIds,
      );
    }
  }

  /** A stable clan name: fork a stream by the clan id so the name never drifts. */
  private clanName(clanId: number, cultureId: number): string {
    const phon = this.phonologies[cultureId % this.phonologies.length] as Phonology;
    return generateClanName(phon, this.masterRng.fork(`clanname:${clanId}`));
  }

  // --- Phase 3: belief transmission + ideologies -----------------------------

  /**
   * Deffuant–Weisbuch belief transmission (ADR-0010/0013): for every co-located
   * pair within the social radius (discovered via the spatial hash — never a
   * global O(n^2) scan), run one bounded-confidence interaction. Within the
   * confidence threshold the two beliefs converge (weighted by the partner's
   * conviction and their affinity); beyond it nothing; well beyond it, two
   * zealots entrench (polarization). A deterministic per-pair subsample (the
   * forked RNG) means not every pair interacts every cadence — cheaper and more
   * organic. Transmission crosses clans (ideology != clan). Deterministic:
   * ascending-slot pairs, seeded subsample, +,-,*,/ + simMath only.
   */
  private systemBeliefs(rng: Rng): void {
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const c = this.config;
    const R = c.socialRadius;
    const params = {
      confidenceThreshold: c.confidenceThreshold,
      mu: c.beliefMu,
      repulsionThreshold: c.repulsionThreshold,
      repulsion: c.beliefRepulsion,
      repulsionMinConviction: c.repulsionMinConviction,
    };
    // Belief columns (hot path), one per axis + conviction.
    const axisCols: Float64Array[] = BELIEF_AXES.map(
      (a) => this.world.column('belief', a) as Float64Array,
    );
    const conv = this.world.column('belief', 'conviction') as Float64Array;
    const dim = BELIEF_AXES.length;
    const beliefA: number[] = new Array(dim);
    const beliefB: number[] = new Array(dim);

    this.world.query(BEING_COMPONENTS, (e) => {
      const a = e.index;
      const ax = px[a] as number;
      const ay = py[a] as number;
      if (this.records[a] === undefined) return;
      for (let k = 0; k < dim; k++) beliefA[k] = (axisCols[k] as Float64Array)[a] as number;
      const convA = conv[a] as number;

      this.grid.queryCircle(ax, ay, R, (b) => {
        if (b <= a) return; // each undirected pair once, ascending
        if (this.records[b] === undefined) return; // skip resources
        const dx = (px[b] as number) - ax;
        const dy = (py[b] as number) - ay;
        if (dx * dx + dy * dy > R * R) return;
        // Deterministic subsample: a stable per-pair draw gates interaction so the
        // belief landscape evolves gradually (tuned by beliefInteractionRate).
        if (rng.nextFloat() > c.beliefInteractionRate) return;

        for (let k = 0; k < dim; k++) beliefB[k] = (axisCols[k] as Float64Array)[b] as number;
        const convB = conv[b] as number;
        // Affinity amplifies persuasion: a trusted neighbour pulls harder. The
        // weight that moves A is driven by B's conviction and their mutual tie.
        const tie = this.affinity.weightBetween(a, b);
        const affFactor = 0.5 + 0.5 * tie; // in [0.5,1]
        // Slice 2b (ADR-0018): TRADITION ↔ CHANGE gates receptivity. Each being's
        // OPENNESS (traditionalists < 1, resist; change-oriented > 1, adopt
        // readily) scales how far IT is moved — so a traditionalist clings to its
        // inherited faith while a change-seeker converts fast. Plus the zelote
        // doctrine's conversion drive makes a realm's members proselytise harder.
        const opennessA = deriveBehavior(beliefA, convA, this.beliefBehaviorCfg).openness;
        const opennessB = deriveBehavior(beliefB, convB, this.beliefBehaviorCfg).openness;
        const pushA = this.doctrineSignalOfBeing(b).conversionBias; // B proselytises A
        const pushB = this.doctrineSignalOfBeing(a).conversionBias; // A proselytises B
        const weightA = convB * affFactor * opennessA * (0.7 + 0.6 * pushA);
        const weightB = convA * affFactor * opennessB * (0.7 + 0.6 * pushB);
        const upd = deffuantInteract(beliefA, beliefB, weightA, weightB, params);
        if (!upd.converged && !upd.diverged) return;
        for (let k = 0; k < dim; k++) {
          const col = axisCols[k] as Float64Array;
          beliefA[k] = clamp01((beliefA[k] as number) + (upd.deltaA[k] as number));
          col[a] = beliefA[k] as number;
          col[b] = clamp01((col[b] as number) + (upd.deltaB[k] as number));
        }
      });

      // Innovation (Slice 2b, ADR-0018): a strongly CHANGE-oriented, convicted
      // being occasionally invents — seeding fresh belief drift that can start a
      // new attractor (and, if it founds a cluster, a new faith). A seeded roll
      // keeps it rare and deterministic. The drifted being pulls its neighbourhood
      // via normal transmission next cadences (no parallel system).
      const behaviorA = deriveBehavior(beliefA, convA, this.beliefBehaviorCfg);
      const chance = innovationChance(behaviorA.innovationDrive, c.innovationBaseChance);
      if (chance > 0 && rng.nextFloat() < chance) {
        for (let k = 0; k < dim; k++) {
          const col = axisCols[k] as Float64Array;
          const drift = rng.nextGaussian() * c.innovationDriftSigma;
          const nv = clamp01((col[a] as number) + drift);
          col[a] = nv;
          beliefA[k] = nv;
        }
        this.totalInnovations++;
        const rec = this.records[a];
        this.events.emit(EventKind.Innovation, this.world.tick, [a], {
          name: rec?.name ?? '',
        });
      }
    });
  }

  /**
   * Recompute ideologies from current belief state: cluster beings in belief
   * space (density clustering, ADR-0013), then let the ideology registry match
   * the new clusters to the previous ideologies for identity continuity and emit
   * founding/prophet/conversion/schism/extinction events (ADR-0007). Runs on the
   * ideology cadence; deterministic (fixed seed order in clustering, ascending
   * iteration).
   */
  private runIdeologies(): void {
    const tick = this.world.tick;
    const axisCols: Float64Array[] = BELIEF_AXES.map(
      (a) => this.world.column('belief', a) as Float64Array,
    );
    const conv = this.world.column('belief', 'conviction') as Float64Array;
    const dim = BELIEF_AXES.length;

    const points: BeliefPoint[] = [];
    this.world.query(BEING_COMPONENTS, (e) => {
      const i = e.index;
      const belief: number[] = new Array(dim);
      for (let k = 0; k < dim; k++) belief[k] = (axisCols[k] as Float64Array)[i] as number;
      points.push({ slot: i, belief, conviction: conv[i] as number });
    });

    const clusters = clusterBeliefs(points, {
      clusterRadius: this.config.ideologyClusterRadius,
      minSize: this.config.ideologyMinSize,
    });

    const culture = this.world.column('life', 'culture') as Uint32Array;
    const inputs: IdeologyInputs = {
      rng: this.masterRng.fork(`ideologies@${tick}`),
      nameIdeology: (id, cultureId) => this.ideologyName(id, cultureId),
      culture: (slot) => culture[slot] as number,
      nameOf: (slot) => this.records[slot]?.name ?? '',
      tick,
    };
    const ideologyEvents = this.ideologies.recompute(clusters, inputs);
    this.emitIdeologyEvents(ideologyEvents);
  }

  /** Translate faith-layer ideology events into chronicle events (Spanish later). */
  private emitIdeologyEvents(ideologyEvents: readonly IdeologyEvent[]): void {
    for (const ev of ideologyEvents) {
      if (ev.kind === 'schism') this.recentSchisms++;
      if (ev.kind === 'prophet') this.recentProphets++;
      const kind = IDEOLOGY_EVENT_KINDS[ev.kind];
      const subjects = ev.subjectSlot >= 0 ? [ev.subjectSlot] : [];
      const ideologyIds =
        ev.otherIdeologyId >= 0 ? [ev.ideologyId, ev.otherIdeologyId] : [ev.ideologyId];
      this.events.emit(
        kind,
        this.world.tick,
        subjects,
        {
          ideologyName: ev.ideologyName,
          otherIdeologyName: ev.otherIdeologyName,
          name: ev.subjectName,
          size: ev.size,
        },
        [],
        ideologyIds,
      );
    }
  }

  /** A stable ideology name: fork a stream by id so the name never drifts. */
  private ideologyName(ideologyId: number, cultureId: number): string {
    const phon = this.phonologies[cultureId % this.phonologies.length] as Phonology;
    return generateIdeologyName(phon, this.masterRng.fork(`ideologyname:${ideologyId}`));
  }

  // --- Phase 4: settlements, polities, wars ----------------------------------

  /**
   * Detect persistent population-density blobs over a coarse grid (reusing the
   * being positions, not a global O(n^2) scan) and recompute settlements. Each
   * occupied coarse cell with >= settlementMinDensity beings (counting a small
   * neighbourhood) seeds a blob; blobs are matched to prior settlements by
   * proximity for identity continuity and promoted camp->aldea->ciudad by
   * persistence + size (ADR-0007). Deterministic: ascending cell + slot order.
   */
  private runSettlements(): void {
    const tick = this.world.tick;
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const culture = this.world.column('life', 'culture') as Uint32Array;
    const cell = this.config.settlementCellSize;
    const cols = Math.max(1, Math.ceil(this.config.worldWidth / cell));

    // Bucket beings into coarse cells (ascending slot within each cell).
    const cells = new Map<number, number[]>();
    this.world.query(BEING_COMPONENTS, (e) => {
      const i = e.index;
      const cx = Math.min(cols - 1, Math.floor((px[i] as number) / cell));
      const cy = Math.floor((py[i] as number) / cell);
      const key = cy * cols + cx;
      let arr = cells.get(key);
      if (arr === undefined) {
        arr = [];
        cells.set(key, arr);
      }
      arr.push(i);
    });

    // A cell is a settlement core if it is the densest in its 3x3 neighbourhood
    // and meets the density floor (a simple deterministic local-maximum rule, so
    // adjacent cells do not each spawn a settlement).
    const clusters: DensityCluster[] = [];
    const sortedKeys = [...cells.keys()].sort((a, b) => a - b);
    // Pass 1: find the CORE cells (3x3 local maxima of cell density). A core is a
    // cell at least as dense as every neighbour, ties broken by lower key.
    const cores: number[] = [];
    for (const key of sortedKeys) {
      const members = cells.get(key) as number[];
      const cx = key % cols;
      const cy = Math.floor(key / cols);
      let isLocalMax = true;
      for (let dy = -1; dy <= 1 && isLocalMax; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= cols || ny < 0) continue;
          const nmembers = cells.get(ny * cols + nx);
          if (nmembers === undefined) continue;
          if (
            nmembers.length > members.length ||
            (nmembers.length === members.length && ny * cols + nx < key)
          ) {
            isLocalMax = false;
            break;
          }
        }
      }
      if (isLocalMax) cores.push(key);
    }

    // Pass 2: assign each occupied cell to EXACTLY ONE core (the nearest core in
    // cell space, ties by lower core key) if within one cell of it, so no being
    // is double-counted across adjacent blobs. Cells with no core within range
    // stay unaffiliated. Deterministic: ascending cell + core order.
    const blobMembers = new Map<number, number[]>(); // coreKey -> member slots
    for (const key of sortedKeys) {
      const cx = key % cols;
      const cy = Math.floor(key / cols);
      let bestCore = -1;
      let bestD2 = Infinity;
      for (const coreKey of cores) {
        const kx = coreKey % cols;
        const ky = Math.floor(coreKey / cols);
        const dx = kx - cx;
        const dy = ky - cy;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) continue; // within the 3x3 ring
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2 || (d2 === bestD2 && coreKey < bestCore)) {
          bestD2 = d2;
          bestCore = coreKey;
        }
      }
      if (bestCore < 0) continue;
      let arr = blobMembers.get(bestCore);
      if (arr === undefined) {
        arr = [];
        blobMembers.set(bestCore, arr);
      }
      arr.push(...(cells.get(key) as number[]));
    }

    // Pass 3: materialise clusters from the blobs that meet the density floor.
    for (const coreKey of cores) {
      const neighbourhood = blobMembers.get(coreKey);
      if (neighbourhood === undefined) continue;
      if (neighbourhood.length < this.config.settlementMinDensity) continue;
      neighbourhood.sort((a, b) => a - b);

      // Centroid + dominant culture of the blob.
      let sx = 0;
      let sy = 0;
      const cultureCounts = new Map<number, number>();
      for (const slot of neighbourhood) {
        sx += px[slot] as number;
        sy += py[slot] as number;
        const c = culture[slot] as number;
        cultureCounts.set(c, (cultureCounts.get(c) ?? 0) + 1);
      }
      const n = neighbourhood.length;
      let domCulture = 0;
      let bestCount = -1;
      for (const c of [...cultureCounts.keys()].sort((a, b) => a - b)) {
        const cnt = cultureCounts.get(c) ?? 0;
        if (cnt > bestCount) {
          bestCount = cnt;
          domCulture = c;
        }
      }
      clusters.push({
        x: sx / n,
        y: sy / n,
        members: neighbourhood,
        cultureId: domCulture,
        representative: neighbourhood[0] as number,
      });
    }

    const inputs: SettlementInputs = {
      clusters,
      rng: this.masterRng.fork(`settlements@${tick}`),
      nameSettlement: (id, cultureId) => this.settlementName(id, cultureId),
      tick,
    };
    const events = this.settlements.recompute(inputs);
    this.emitSettlementEvents(events);
  }

  /** Translate settlement-layer events into chronicle events. */
  private emitSettlementEvents(events: readonly SettlementEvent[]): void {
    for (const ev of events) {
      if (ev.kind === 'grewCiudad') {
        this.recentCities++;
        this.lastNewCityId = ev.settlementId;
        this.lastNewCityName = ev.settlementName;
      }
      const kind = SETTLEMENT_EVENT_KINDS[ev.kind];
      const subjects = ev.subjectSlot >= 0 ? [ev.subjectSlot] : [];
      this.events.emit(
        kind,
        this.world.tick,
        subjects,
        {
          settlementName: ev.settlementName,
          settlementTier: TIER_KEYS[ev.tier],
          size: ev.population,
        },
        EMPTY_IDS,
        EMPTY_IDS,
        EMPTY_IDS,
        [ev.settlementId],
      );
    }
  }

  /** A stable settlement place name: fork a stream by id so it never drifts. */
  private settlementName(settlementId: number, cultureId: number): string {
    const phon = this.phonologies[cultureId % this.phonologies.length] as Phonology;
    return generateSettlementName(phon, this.masterRng.fork(`settlementname:${settlementId}`));
  }

  /**
   * Recompute polities: clans federate into nations when ALLIED (ADR-0007). An
   * alliance strength per neighbouring clan pair blends shared faith (belief
   * proximity), inter-clan affinity/kinship, and a common rival; a union-find over
   * alliances above the threshold forms federations, matched to prior polities for
   * identity continuity. The realm's capital = densest/most-enduring settlement in
   * its territory; its ruler = its most prominent member. Deterministic.
   */
  private runPolities(): void {
    const tick = this.world.tick;
    const clans = this.clans.all;
    const clanIds = clans.map((c) => c.id);

    // Build per-clan dominant-faith + a quick lookup for centroid/size/radius.
    const clanById = new Map<number, Clan>();
    for (const c of clans) clanById.set(c.id, c);
    const faithOfClan = new Map<number, number>();
    const faithBeliefOfClan = new Map<number, number[]>();
    for (const c of clans) {
      const faith = this.dominantFaithOfClan(c);
      faithOfClan.set(c.id, faith);
      if (faith >= 0) {
        const ideo = this.ideologies.ideologyById(faith);
        if (ideo !== undefined) faithBeliefOfClan.set(c.id, ideo.meanBelief);
      }
    }

    // Alliance strengths for neighbouring clan pairs (ascending a<b).
    const alliances: ClanAlliance[] = [];
    const cfg = this.config;
    for (let i = 0; i < clans.length; i++) {
      for (let j = i + 1; j < clans.length; j++) {
        const ca = clans[i] as Clan;
        const cb = clans[j] as Clan;
        const dx = ca.centroidX - cb.centroidX;
        const dy = ca.centroidY - cb.centroidY;
        const dist = sqrt(dx * dx + dy * dy);
        if (dist > cfg.clanNeighbourDistance) continue;
        // Proximity term: 1 when overlapping, →0 at the neighbour distance.
        const proximity = clamp01(1 - dist / cfg.clanNeighbourDistance);
        // Faith term: closeness of the two clans' dominant faiths in belief space.
        let faithTerm = 0;
        const fa = faithBeliefOfClan.get(ca.id);
        const fb = faithBeliefOfClan.get(cb.id);
        const faithA = faithOfClan.get(ca.id) ?? -1;
        const faithB = faithOfClan.get(cb.id) ?? -1;
        if (fa !== undefined && fb !== undefined) {
          faithTerm = clamp01(1 - beliefDistance(fa, fb) / 1.0);
        } else if (faithA >= 0 && faithA === faithB) {
          faithTerm = 1;
        }
        // Affinity/kinship term: cross-clan social bonds + gene similarity.
        const affinityTerm = this.interClanAffinity(ca, cb);
        // Common-rival term: both clans feud with a shared third clan.
        const rivalTerm = this.commonRival(ca.id, cb.id);
        const strength =
          cfg.allianceProximityWeight * proximity +
          cfg.allianceFaithWeight * faithTerm +
          cfg.allianceAffinityWeight * affinityTerm +
          cfg.allianceCommonRivalWeight * rivalTerm;
        if (strength > 0)
          alliances.push({ a: Math.min(ca.id, cb.id), b: Math.max(ca.id, cb.id), strength });
      }
    }

    const inputs: PolityInputs = {
      clanIds,
      clanSize: (id) => clanById.get(id)?.members.length ?? 0,
      clanCentroidX: (id) => clanById.get(id)?.centroidX ?? 0,
      clanCentroidY: (id) => clanById.get(id)?.centroidY ?? 0,
      clanRadius: (id) => clanById.get(id)?.radius ?? 0,
      clanCulture: (id) => clanById.get(id)?.dominantCulture ?? 0,
      clanFaith: (id) => faithOfClan.get(id) ?? -1,
      faithName: (ideologyId) => this.ideologies.ideologyById(ideologyId)?.name ?? '',
      alliances,
      rulerOf: (cids) => this.rulerOfClans(cids),
      capitalOf: (cids) => this.capitalOfClans(cids, clanById),
      rng: this.masterRng.fork(`polities@${tick}`),
      namePolity: (id, cultureId) => this.polityName(id, cultureId),
      tick,
    };
    const events = this.polities.recompute(inputs);
    this.emitPolityEvents(events);
  }

  /** Translate polity-layer events into chronicle events. */
  private emitPolityEvents(events: readonly PolityEvent[]): void {
    for (const ev of events) {
      if (ev.kind === 'fractured' || ev.kind === 'collapsed') {
        this.recentRealmFalls++;
        this.lastFallenRealmName = ev.polityName;
      }
      const kind = POLITY_EVENT_KINDS[ev.kind];
      const subjects = ev.subjectSlot >= 0 ? [ev.subjectSlot] : [];
      const polityIds = ev.otherPolityId >= 0 ? [ev.polityId, ev.otherPolityId] : [ev.polityId];
      // Wave 2: a founding names its ruler + archetype epithet (a face, not only a
      // realm). Pure read over derived state; no RNG, so the hash is unchanged.
      const protagonist =
        ev.kind === 'founded' ? this.protagonistOfPolity(ev.polityId) : { name: '', epithet: '' };
      this.events.emit(
        kind,
        this.world.tick,
        subjects,
        {
          polityName: ev.polityName,
          otherPolityName: ev.otherPolityName,
          name: ev.subjectName,
          size: ev.size,
          ...(protagonist.name !== ''
            ? { protagonist: protagonist.name, protagonistEpithet: protagonist.epithet }
            : {}),
        },
        EMPTY_IDS,
        EMPTY_IDS,
        polityIds,
      );
    }
  }

  /** A stable polity name: fork a stream by id so the name never drifts. */
  private polityName(polityId: number, cultureId: number): string {
    const phon = this.phonologies[cultureId % this.phonologies.length] as Phonology;
    return generatePolityName(phon, this.masterRng.fork(`polityname:${polityId}`));
  }

  /**
   * Derive each realm's DOCTRINE (Slice 2b, ADR-0018): build a per-realm aggregate
   * of member genes + beliefs (a pure projection over individuals, ADR-0007), then
   * let the doctrine registry pick the natural doctrine with switch hysteresis
   * (identity continuity) and emit adopt/shift events for the chronicle. The
   * doctrine is a DERIVED SIGNAL — it biases war initiation, expansion, and
   * conversion — never an agent. Deterministic.
   */
  private runDoctrines(): void {
    const aggregates: RealmAggregate[] = [];
    for (const polity of this.polities.all) {
      const members = this.realmMembers(polity.id);
      if (members.length === 0) continue;
      let aggr = 0;
      let amb = 0;
      let piety = 0;
      let conv = 0;
      let mil = 0;
      let com = 0;
      let trad = 0;
      let aus = 0;
      for (const slot of members) {
        aggr += this.world.getFast('genes', 'aggression', slot);
        amb += this.world.getFast('genes', 'ambition', slot);
        piety += this.world.getFast('genes', 'piety', slot);
        conv += this.world.getFast('belief', 'conviction', slot);
        mil += this.world.getFast('belief', BELIEF_AXES[BELIEF_INDEX.militance] as string, slot);
        com += this.world.getFast('belief', BELIEF_AXES[BELIEF_INDEX.communalism] as string, slot);
        trad += this.world.getFast('belief', BELIEF_AXES[BELIEF_INDEX.tradition] as string, slot);
        aus += this.world.getFast('belief', BELIEF_AXES[BELIEF_INDEX.austerity] as string, slot);
      }
      const n = members.length;
      aggregates.push({
        polityId: polity.id,
        meanAggression: aggr / n,
        meanAmbition: amb / n,
        meanPiety: piety / n,
        meanConviction: conv / n,
        meanMilitance: mil / n,
        meanCommunalism: com / n,
        meanTradition: trad / n,
        meanAusterity: aus / n,
      });
    }
    const live = new Set(this.polities.all.map((p) => p.id));
    const events = this.doctrines.recompute(aggregates, live);
    this.emitDoctrineEvents(events);
  }

  /** Translate doctrine adopt/shift events into chronicle events (Slice 2b). */
  private emitDoctrineEvents(events: readonly DoctrineEvent[]): void {
    for (const ev of events) {
      const polity = this.polities.polityById(ev.polityId);
      this.events.emit(
        ev.kind === 'adopted' ? EventKind.DoctrineAdopted : EventKind.DoctrineShifted,
        this.world.tick,
        [],
        {
          polityName: polity?.name ?? '',
          doctrine: ev.doctrine,
          previousDoctrine: ev.previous === 'none' ? '' : ev.previous,
        },
        EMPTY_IDS,
        EMPTY_IDS,
        [ev.polityId],
      );
    }
  }

  /** The doctrine signal of the realm a being belongs to (Slice 2b), neutral if
   * the being is unaffiliated or its realm has no doctrine yet. Pure read. */
  private doctrineSignalOfBeing(slot: number): DoctrineSignal {
    const clanId = this.clans.clanIdOf(slot);
    if (clanId < 0) return NEUTRAL_SIGNAL;
    const polityId = this.polities.polityIdOfClan(clanId);
    if (polityId < 0) return NEUTRAL_SIGNAL;
    return this.doctrines.signalOf(polityId);
  }

  /**
   * Recompute wars: build per-pair pressures for neighbouring polities (the three
   * owner-confirmed triggers — resource scarcity, ideological distance, inherited
   * clan feud), escalate/resolve each pair, and record wars on the nation pages.
   * Deterministic.
   */
  private runWars(): void {
    const tick = this.world.tick;
    const polities = this.polities.all;
    const live = new Set(polities.map((p) => p.id));
    const cfg = this.config;

    const pressures: PairPressure[] = [];
    for (let i = 0; i < polities.length; i++) {
      for (let j = i + 1; j < polities.length; j++) {
        const pa = polities[i] as Polity;
        const pb = polities[j] as Polity;
        const dx = pa.centroidX - pb.centroidX;
        const dy = pa.centroidY - pb.centroidY;
        const gap = sqrt(dx * dx + dy * dy) - (pa.radius + pb.radius);
        const neighbouring = gap <= cfg.polityNeighbourDistance;
        // Scarcity: how crowded the two realms' combined territory is (Malthusian
        // border pressure) + the active drought, in [0,1].
        const scarcity = this.borderScarcity(pa, pb);
        // Ideological distance between dominant faiths, in [0,1].
        const ideoDist = this.faithDistanceBetween(pa.dominantFaith, pb.dominantFaith);
        // Inherited clan feud across the realms, normalised to [0,1].
        const feud = this.realmFeud(pa, pb);
        // Slice 2b (ADR-0018): the INITIATION GATE — how readily this pair turns
        // pressure into an actual raid/declaration. The MAX of the two realms'
        // militance/doctrine war-willingness (either an eager aggressor suffices
        // to start a war; a pacifist defender does not prevent being attacked).
        const initiationGate = Math.max(
          this.realmWarWillingness(pa.id),
          this.realmWarWillingness(pb.id),
        );
        pressures.push({
          a: pa.id,
          b: pb.id,
          neighbouring,
          scarcity,
          ideologicalDistance: ideoDist,
          feud,
          initiationGate,
        });
      }
    }

    const inputs: WarInputs = {
      pressures,
      livePolities: live,
      polityName: (id) => this.polities.polityById(id)?.name ?? '',
      tick,
    };
    const events = this.wars.recompute(inputs);
    this.emitWarEvents(events);
    // Record active wars on each realm's nation page.
    for (const r of this.wars.all) {
      if (r.phase >= WarPhase.Raid) {
        this.polities.recordWar(r.a, r.id);
        this.polities.recordWar(r.b, r.id);
      }
    }
    // Conquest/sacking: in an OPEN war, the stronger side (more war effort) may
    // sack an enemy settlement near the contested border. Deterministic: a seeded
    // roll per War-phase relation on the war cadence, so it is reproducible.
    const sackRng = this.masterRng.fork(`sack@${tick}`);
    for (const r of this.wars.all) {
      if (r.phase !== WarPhase.War) continue;
      if (sackRng.nextFloat() > cfg.warSackChance) continue;
      const aggressor = r.effortA >= r.effortB ? r.a : r.b;
      const defender = aggressor === r.a ? r.b : r.a;
      const defenderPolity = this.polities.polityById(defender);
      const aggressorPolity = this.polities.polityById(aggressor);
      if (defenderPolity === undefined || aggressorPolity === undefined) continue;
      // Pick the defender's capital (or densest settlement near its centroid).
      const target = this.settlements.capitalNear(
        defenderPolity.centroidX,
        defenderPolity.centroidY,
        defenderPolity.radius + cfg.clanNeighbourDistance,
      );
      if (target.id < 0) continue;
      const sackEvent = this.settlements.sack(target.id, tick);
      if (sackEvent !== null) {
        this.emitSettlementEvents([sackEvent]);
        const conquest = this.wars.conquest(r.id, aggressor, defender);
        if (conquest !== null) {
          // Fill in the realm names the war layer left blank for the conquest line.
          this.events.emit(
            EventKind.Conquest,
            tick,
            [],
            {
              polityName: aggressorPolity.name,
              otherPolityName: defenderPolity.name,
              settlementName: target.name,
              size: r.casualties,
            },
            EMPTY_IDS,
            EMPTY_IDS,
            [aggressor, defender],
            [target.id],
          );
        }
      }
    }
  }

  /** Translate war-layer events into chronicle events; track war-scale drama. */
  private emitWarEvents(events: readonly WarEvent[]): void {
    for (const ev of events) {
      if (ev.kind === 'warDeclared') this.recentWarDeclarations++;
      const kind = WAR_EVENT_KINDS[ev.kind];
      const subjects = ev.subjectSlot >= 0 ? [ev.subjectSlot] : [];
      const polityIds = ev.otherPolityId >= 0 ? [ev.polityId, ev.otherPolityId] : [ev.polityId];
      // Wave 2: a war DECLARATION names the aggressor realm's ruler + epithet, so
      // the headline war beat has a face. Pure read; no RNG, hash unchanged.
      const protagonist =
        ev.kind === 'warDeclared'
          ? this.protagonistOfPolity(ev.polityId)
          : { name: '', epithet: '' };
      const payload: EventPayload = {
        polityName: ev.polityName,
        otherPolityName: ev.otherPolityName,
        name: ev.subjectName,
        size: ev.size,
        // The war-end line names the outcome ('victory'/'exhaustion'/'peace').
        ...(ev.kind === 'warEnded' ? { outcome: ev.subjectName } : {}),
        ...(protagonist.name !== ''
          ? { protagonist: protagonist.name, protagonistEpithet: protagonist.epithet }
          : {}),
      };
      this.events.emit(kind, this.world.tick, subjects, payload, EMPTY_IDS, EMPTY_IDS, polityIds);
    }
  }

  /**
   * War hostilities: a hot war between two realms makes INDIVIDUALS act hostilely
   * (ADR-0007 — no army token). Each tick, for each hot war, a seeded subset of
   * the two realms' members (biased by the aggression gene + war intensity) may
   * strike an enemy: health damage that can kill via the normal death path. A
   * fallen combatant with high salience becomes a hero/martyr (feeding the Phase-3
   * martyr→faith loop). Casualties + effort feed the war's exhaustion/victory.
   * Deterministic: ascending-slot iteration, seeded rolls.
   */
  private systemWarHostilities(rng: Rng): void {
    const hot = this.wars.hotWars;
    if (hot.length === 0) return;
    const health = this.world.column('life', 'health') as Float64Array;
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const cfg = this.config;

    for (const war of hot) {
      // Members of each realm (via its clans' members).
      const membersA = this.realmMembers(war.a);
      const membersB = this.realmMembers(war.b);
      if (membersA.length === 0 || membersB.length === 0) continue;
      // Each side strikes with a probability scaled by intensity. We iterate the
      // SMALLER side's attackers against the larger to bound the work.
      this.resolveStrikes(war, membersA, membersB, war.a, war.b, rng, health, px, py, cfg);
      this.resolveStrikes(war, membersB, membersA, war.b, war.a, rng, health, px, py, cfg);
    }
  }

  /** One side's attackers strike the other; applies damage + effort + casualties. */
  private resolveStrikes(
    war: HotWar,
    attackers: readonly number[],
    defenders: readonly number[],
    attackerPolity: number,
    defenderPolity: number,
    rng: Rng,
    health: Float64Array,
    px: Float64Array,
    py: Float64Array,
    cfg: WorldConfig,
  ): void {
    if (defenders.length === 0) return;
    for (const a of attackers) {
      const aggr = this.world.getFast('genes', 'aggression', a);
      // Slice 2b (ADR-0018): belief drives conduct in battle too. A being strikes
      // OFFENSIVELY only in proportion to its willingness to INITIATE violence —
      // a convicted pacifist (initiateWillingness ~0) holds back even when its
      // realm is at war (it defends, it does not seek the kill), while a militant
      // (appetite >1) strikes hard. This is why a pacifist realm bleeds less.
      const behavior = this.behaviorOf(a);
      const chance =
        cfg.warCasualtyRate *
        war.intensity *
        (0.4 + aggr) *
        behavior.aggressionAppetite *
        (0.25 + 0.75 * behavior.initiateWillingness);
      if (rng.nextFloat() > chance) continue;
      // Pick the nearest enemy (deterministic: nearest, slot tiebreak).
      const ax = px[a] as number;
      const ay = py[a] as number;
      let target = -1;
      let bestD2 = Infinity;
      for (const d of defenders) {
        const dx = (px[d] as number) - ax;
        const dy = (py[d] as number) - ay;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2 || (d2 === bestD2 && d < target)) {
          bestD2 = d2;
          target = d;
        }
      }
      if (target < 0) continue;
      // Damage scales with the attacker's aggression; war effort accrues.
      const dmg = 0.12 + 0.2 * aggr;
      health[target] = clamp01((health[target] as number) - dmg);
      this.wars.addEffort(war.relationId, attackerPolity, dmg);
      void defenderPolity;
    }
  }

  /** The live member slots of a realm (ascending), via its clans. */
  private realmMembers(polityId: number): number[] {
    const polity = this.polities.polityById(polityId);
    if (polity === undefined) return [];
    const out: number[] = [];
    for (const clanId of polity.memberClans) {
      const clan = this.clans.clanById(clanId);
      if (clan !== undefined) out.push(...clan.members);
    }
    out.sort((a, b) => a - b);
    return out;
  }

  // --- Phase 4 derived-signal helpers (pure projections over derived state) ---

  /** The dominant faith (ideology id) among a clan's members, or -1. */
  private dominantFaithOfClan(clan: Clan): number {
    const counts = new Map<number, number>();
    for (const slot of clan.members) {
      const iid = this.ideologies.ideologyIdOf(slot);
      if (iid >= 0) counts.set(iid, (counts.get(iid) ?? 0) + 1);
    }
    let best = -1;
    let bestCount = 0;
    for (const id of [...counts.keys()].sort((a, b) => a - b)) {
      const cnt = counts.get(id) ?? 0;
      if (cnt > bestCount) {
        bestCount = cnt;
        best = id;
      }
    }
    return best;
  }

  /** Cross-clan affinity in [0,1]: mean tie weight between the clans' members,
   * sampled cheaply (the affinity graph is already sparse/bounded). */
  private interClanAffinity(a: Clan, b: Clan): number {
    let sum = 0;
    let pairs = 0;
    // Sample up to a bounded number of members per clan to keep this cheap.
    const sampleA = a.members.slice(0, 12);
    const sampleB = new Set(b.members.slice(0, 24));
    for (const m of sampleA) {
      for (const t of this.affinity.tiesOf(m)) {
        if (sampleB.has(t.other)) {
          sum += clamp01(t.weight);
          pairs++;
        }
      }
    }
    return pairs > 0 ? clamp01(sum / pairs) : 0;
  }

  /** Common-rival term in [0,1]: do both clans feud with a shared third clan? */
  private commonRival(a: number, b: number): number {
    const rivalsA = new Set<number>();
    for (const f of this.clans.allFeuds) {
      if (!f.ignited) continue;
      if (f.a === a) rivalsA.add(f.b);
      else if (f.b === a) rivalsA.add(f.a);
    }
    if (rivalsA.size === 0) return 0;
    let best = 0;
    for (const f of this.clans.allFeuds) {
      if (!f.ignited) continue;
      let other = -1;
      if (f.a === b) other = f.b;
      else if (f.b === b) other = f.a;
      if (other >= 0 && rivalsA.has(other) && other !== a) {
        best = Math.max(best, clamp01(f.rivalry));
      }
    }
    return best;
  }

  /** The most prominent member being of a set of clans (ruler): highest salience,
   * slot tiebreak. Returns slot + name. */
  private rulerOfClans(clanIds: readonly number[]): { slot: number; name: string } {
    let bestSlot = -1;
    let bestSalience = -1;
    for (const clanId of clanIds) {
      const clan = this.clans.clanById(clanId);
      if (clan === undefined) continue;
      for (const slot of clan.members) {
        const rec = this.records[slot];
        if (rec === undefined) continue;
        if (rec.salience > bestSalience || (rec.salience === bestSalience && slot < bestSlot)) {
          bestSalience = rec.salience;
          bestSlot = slot;
        }
      }
    }
    const name = bestSlot >= 0 ? (this.records[bestSlot]?.name ?? '') : '';
    return { slot: bestSlot, name };
  }

  /**
   * The named PROTAGONIST of a realm for a macro chronicle line (Wave 2): its
   * most-salient member (the ruler) + their derived archetype epithet key, so a
   * founding/war beat names a person, not only a realm. Pure read over derived
   * state (salience + genes), no RNG. Returns empty name when the realm is empty.
   */
  private protagonistOfPolity(polityId: number): { name: string; epithet: string } {
    const polity = this.polities.polityById(polityId);
    if (polity === undefined) return { name: '', epithet: '' };
    // Prefer the polity's recorded ruler slot; fall back to the most-salient
    // member of its clans (ruler may be stale between recomputes).
    const rulerSlot =
      polity.rulerSlot >= 0 && this.records[polity.rulerSlot] !== undefined
        ? polity.rulerSlot
        : this.rulerOfClans(polity.memberClans).slot;
    if (rulerSlot < 0 || this.records[rulerSlot] === undefined) return { name: '', epithet: '' };
    const geneVec: Record<GeneKey, number> = {} as Record<GeneKey, number>;
    for (const g of GENE_KEYS) geneVec[g] = this.world.getFast('genes', g, rulerSlot);
    return { name: this.records[rulerSlot]?.name ?? '', epithet: classifyArchetype(geneVec) };
  }

  /** The capital settlement of a realm: densest/most-enduring settlement near the
   * realm's clan-territory. */
  private capitalOfClans(
    clanIds: readonly number[],
    clanById: Map<number, Clan>,
  ): { id: number; name: string } {
    // Realm centroid (population-weighted) + reach to probe nearby settlements.
    let wx = 0;
    let wy = 0;
    let pop = 0;
    let reach = 0;
    for (const clanId of clanIds) {
      const clan = clanById.get(clanId);
      if (clan === undefined) continue;
      const size = clan.members.length;
      wx += clan.centroidX * size;
      wy += clan.centroidY * size;
      pop += size;
      reach = Math.max(reach, clan.radius);
    }
    if (pop === 0) return { id: -1, name: '' };
    return this.settlements.capitalNear(
      wx / pop,
      wy / pop,
      reach + this.config.clanNeighbourDistance,
    );
  }

  /** Border scarcity in [0,1] for a realm pair: crowding of their combined
   * population against the food their shared territory can regrow, + any drought. */
  private borderScarcity(a: Polity, b: Polity): number {
    // Mean hunger of the two realms' members is a direct Malthusian signal.
    const members = [...this.realmMembers(a.id), ...this.realmMembers(b.id)];
    if (members.length === 0) return 0;
    const hunger = this.world.column('needs', 'hunger') as Float64Array;
    let sum = 0;
    for (const m of members) sum += hunger[m] as number;
    let scarcity = clamp01(sum / members.length);
    // A drought sharpens scarcity directly (the Director's seeded pressure).
    if (this.pressure === 'drought') scarcity = clamp01(scarcity + 0.35);
    return scarcity;
  }

  /** Ideological distance in [0,1] between two realms' dominant faiths. */
  private faithDistanceBetween(faithA: number, faithB: number): number {
    if (faithA < 0 || faithB < 0) return 0;
    if (faithA === faithB) return 0;
    const ia = this.ideologies.ideologyById(faithA);
    const ib = this.ideologies.ideologyById(faithB);
    if (ia === undefined || ib === undefined) return 0;
    // Belief space has max distance 2.0; normalise to [0,1].
    return clamp01(beliefDistance(ia.meanBelief, ib.meanBelief) / 2.0);
  }

  /** Inherited clan feud across two realms in [0,1]: the hottest rivalry between
   * any clan of A and any clan of B (normalised). */
  private realmFeud(a: Polity, b: Polity): number {
    let hottest = 0;
    for (const ca of a.memberClans) {
      for (const cb of b.memberClans) {
        const r = this.clans.rivalryBetween(ca, cb);
        if (r > hottest) hottest = r;
      }
    }
    return clamp01(hottest / 2);
  }

  /**
   * A realm's WAR WILLINGNESS in [0,1] (Slice 2b, ADR-0018): how readily it will
   * turn pressure into an actual raid/declaration, from its members' aggregate
   * MILITANCE belief and its DOCTRINE's war-initiation bias. A pacifist-majority /
   * aislacionista / mercantil realm → low (rarely initiates, defends if attacked);
   * a militant / expansionista / zelote realm → high (escalates readily). Floored
   * so extreme scarcity/feud can still, rarely, drag a placid realm into war. Pure
   * read of derived realm + doctrine state (ADR-0007).
   */
  private realmWarWillingness(polityId: number): number {
    const members = this.realmMembers(polityId);
    if (members.length === 0) return 0;
    // Aggregate militance of the realm (the belief, not the gene).
    let mil = 0;
    for (const slot of members) {
      mil += this.world.getFast('belief', BELIEF_AXES[BELIEF_INDEX.militance] as string, slot);
    }
    const meanMilitance = mil / members.length;
    // Doctrine bias (expansionista/zelote > 1; aislacionista/mercantil < 1).
    const doctrine = this.doctrines.doctrineOf(polityId);
    const bias =
      doctrine === 'none'
        ? NEUTRAL_SIGNAL.warInitiationBias
        : DOCTRINE_SIGNALS[doctrine].warInitiationBias;
    // Blend: militance weighted by the gate weight, then scaled by the doctrine
    // bias, floored so a world is never perfectly pacifist-locked.
    const c = this.config;
    const base = c.warMilitanceGateWeight * meanMilitance;
    const gate = clamp01(base * bias + c.warInitiationGateFloor * (1 - base));
    return clamp01(Math.max(gate, c.warInitiationGateFloor));
  }

  /** The id of a hot-war relation this being's realm is a party to, or -1. */
  private warTouchingBeing(slot: number): number {
    const clanId = this.clans.clanIdOf(slot);
    if (clanId < 0) return -1;
    const polityId = this.polities.polityIdOfClan(clanId);
    if (polityId < 0) return -1;
    for (const r of this.wars.hotWars) {
      if (r.a === polityId || r.b === polityId) return r.relationId;
    }
    return -1;
  }

  /** Whether two beings share lineage (a parent name in common, or parent/child). */
  private areKin(a: BeingRecord, b: BeingRecord): boolean {
    if (a.parentNames.length === 0 && b.parentNames.length === 0) return false;
    // Siblings: shared parent name. Parent/child: one's name in the other's parents.
    for (const p of a.parentNames) {
      if (p === b.name) return true;
      if (b.parentNames.includes(p)) return true;
    }
    for (const p of b.parentNames) {
      if (p === a.name) return true;
    }
    return false;
  }

  /** Count recent events that both beings witnessed (shared history). */
  private sharedMemoryCount(a: number, b: number): number {
    const evA = this.events.forEntity(a, 8);
    let shared = 0;
    for (const e of evA) if (e.subjects.includes(b)) shared++;
    return shared;
  }

  private readGenesArray(slot: number): number[] {
    const out: number[] = new Array(GENE_KEYS.length);
    for (let i = 0; i < GENE_KEYS.length; i++) {
      out[i] = this.world.getFast('genes', GENE_KEYS[i] as string, slot);
    }
    return out;
  }

  // --- Director --------------------------------------------------------------

  private runDirector(): void {
    const age = this.world.column('life', 'age') as Float64Array;
    const lifespan = this.world.column('life', 'lifespan') as Float64Array;
    const health = this.world.column('life', 'health') as Float64Array;
    const status = this.world.column('needs', 'status') as Float64Array;
    const reproNeed = this.world.column('needs', 'reproduction') as Float64Array;

    const inputs: BeingSalienceInput[] = [];
    let healthSum = 0;
    let count = 0;
    this.world.query(BEING_COMPONENTS, (e) => {
      const i = e.index;
      const rec = this.records[i];
      if (rec === undefined) return;
      let extremity = 0;
      for (const g of GENE_KEYS) {
        const dev = Math.abs(this.world.getFast('genes', g, i) - 0.5);
        if (dev > extremity) extremity = dev;
      }
      const memCount = this.events.forEntity(i, 8).length;
      inputs.push({
        slot: i,
        age: age[i] as number,
        lifespan: lifespan[i] as number,
        health: health[i] as number,
        status: status[i] as number,
        reproduction: reproNeed[i] as number,
        offspring: rec.offspring,
        geneExtremity: extremity,
        memoryCount: memCount,
      });
      healthSum += health[i] as number;
      count++;
    });

    const meanHealth = count > 0 ? healthSum / count : 1;
    const population = count;

    // Clan-level signals (Phase 2) for the social-scale drama terms.
    const clanSignals = this.computeClanSignals(population);
    // Faith-level signals (Phase 3) for the faith-scale drama terms.
    const ideoSignals = this.computeIdeologySignals(population);
    const thread = pickIdeologicalThread({
      recentSchisms: this.recentSchisms,
      recentProphets: this.recentProphets,
      topIdeologyShare: ideoSignals.topIdeologyShare,
      hottestFervour: ideoSignals.hottestFervour,
      tornClans: ideoSignals.tornClans,
      splinters: ideoSignals.splinters,
    });

    // Wave 2: the hottest active war (phase + casualties) feeds the event-driven
    // drama spike so an open war keeps drama high while it bleeds.
    let hotWarPhase = 0;
    let hotWarCasualties = 0;
    for (const r of this.wars.all) {
      if (r.phase <= WarPhase.Peace) continue;
      if (r.phase > hotWarPhase || (r.phase === hotWarPhase && r.casualties > hotWarCasualties)) {
        hotWarPhase = r.phase;
        hotWarCasualties = r.casualties;
      }
    }

    const worldDrama = (peak: number): WorldDramaInput => ({
      population,
      carryingCapacity: this.config.carryingCapacity,
      recentBirths: this.recentBirths,
      recentDeaths: this.recentDeaths,
      peakSalience: peak,
      meanHealth,
      clanCount: clanSignals.clanCount,
      topClanShare: clanSignals.topClanShare,
      hottestFeudRivalry: clanSignals.hottestFeudRivalry,
      borderlings: clanSignals.borderlings,
      ideologyCount: ideoSignals.ideologyCount,
      topIdeologyShare: ideoSignals.topIdeologyShare,
      hottestFervour: ideoSignals.hottestFervour,
      recentSchisms: this.recentSchisms,
      tornClans: ideoSignals.tornClans,
      // --- Wave 2: event-driven spike inputs ---
      recentWarDeclarations: this.recentWarDeclarations,
      warPhase: hotWarPhase,
      warCasualties: hotWarCasualties,
      recentRealmFalls: this.recentRealmFalls,
      recentCities: this.recentCities,
    });

    this.director = directorStep(
      inputs,
      worldDrama(0),
      (slot) => (((slot * 2246822519) >>> 0) / 4294967296) * 0.001,
      {
        topClanId: clanSignals.topClanId,
        topClanShare: clanSignals.topClanShare,
        hottestFeudRivalry: clanSignals.hottestFeudRivalry,
      },
      {
        topIdeologyId: ideoSignals.topIdeologyId,
        topIdeologyShare: ideoSignals.topIdeologyShare,
        hottestFervour: ideoSignals.hottestFervour,
        thread,
      },
    );

    // Record each being's salience for biography/render, and compute peak.
    let peak = 0;
    for (const input of inputs) {
      const s = salienceOf(input);
      const rec = this.records[input.slot];
      if (rec !== undefined) rec.salience = s;
      if (s > peak) peak = s;
    }
    // Recompute drama now that we know the real peak salience.
    const drama = directorStep([], worldDrama(peak), () => 0).drama;
    this.director = { ...this.director, drama };

    // --- Full Director (Phase 4): featured arc + pacing + seeded pressure ----
    this.selectArcAndPace(peak, meanHealth, population);
    this.maybeInjectPressure(drama, population);
  }

  /**
   * Select the single FEATURED ARC across every scale (individual/clan/faith/
   * nation/war) and derive the pacing suggestion (ADR-0006). Presentation only:
   * it nudges the camera + headline and the ticks-per-frame hint, never the sim.
   */
  private selectArcAndPace(peak: number, meanHealth: number, population: number): void {
    // The hottest war (highest phase, then most casualties).
    let hotRel = -1;
    let hotPhase = 0;
    let hotA = -1;
    let hotB = -1;
    let hotAName = '';
    let hotBName = '';
    let hotCasualties = 0;
    for (const r of this.wars.all) {
      if (r.phase <= WarPhase.Peace) continue;
      if (r.phase > hotPhase || (r.phase === hotPhase && r.casualties > hotCasualties)) {
        hotPhase = r.phase;
        hotRel = r.id;
        hotA = r.a;
        hotB = r.b;
        hotAName = this.polities.polityById(r.a)?.name ?? '';
        hotBName = this.polities.polityById(r.b)?.name ?? '';
        hotCasualties = r.casualties;
      }
    }
    // The rising realm (largest population share).
    let risingId = -1;
    let risingName = '';
    let risingShare = 0;
    for (const p of this.polities.all) {
      const share = population > 0 ? p.population / population : 0;
      if (share > risingShare) {
        risingShare = share;
        risingId = p.id;
        risingName = p.name;
      }
    }
    const arcInput: FeaturedArcInput = {
      peakSalience: peak,
      focusSlot: this.director.focusSlot,
      focusName: this.records[this.director.focusSlot]?.name ?? '',
      warPhase: hotPhase,
      warRelationId: hotRel,
      warAId: hotA,
      warBId: hotB,
      warAName: hotAName,
      warBName: hotBName,
      warCasualties: hotCasualties,
      risingRealmId: risingId,
      risingRealmName: risingName,
      risingRealmShare: risingShare,
      realmFell: this.recentRealmFalls > 0,
      fallenRealmName: this.lastFallenRealmName,
      newCityId: this.recentCities > 0 ? this.lastNewCityId : -1,
      newCityName: this.lastNewCityName,
      recentSchisms: this.recentSchisms,
      crusadeShare: this.director.topIdeologyShare,
      crusadeFervour: this.director.hottestFervour,
      topFaithId: this.director.topIdeologyId,
      topFaithName: this.ideologies.ideologyById(this.director.topIdeologyId)?.name ?? '',
      peril: clamp01(1 - meanHealth),
    };
    this.featuredArc = selectFeaturedArc(arcInput);
    this.pacing = pacingSuggestion(this.director.drama, this.featuredArc);
    // The featured arc may override the camera focus toward the macro thread's
    // representative being (the war's/realm's ruler), when there is one.
    if (this.featuredArc.focusSlot >= 0) {
      this.director = { ...this.director, focusSlot: this.featuredArc.focusSlot };
    }
  }

  /**
   * SEEDED environmental pressure (ADR-0006): when the world flatlines (low
   * trailing drama) and enough time has passed, the Director may inject a drought
   * or abundance to break the stall. The roll is drawn from the seeded sim RNG and
   * the decision is part of hashed state — fully reproducible, not an out-of-band
   * hack. A drought bites a crowded world (scarcity → conflict); abundance spurs a
   * sparse one.
   */
  private maybeInjectPressure(drama: number, population: number): void {
    // Maintain the trailing drama window.
    this.dramaWindow.push(drama);
    if (this.dramaWindow.length > this.config.dramaWindowSamples) this.dramaWindow.shift();
    if (this.pressure !== 'none') return; // one shock at a time
    let sum = 0;
    for (const d of this.dramaWindow) sum += d;
    const avg = this.dramaWindow.length > 0 ? sum / this.dramaWindow.length : 1;
    const roll = this.masterRng.fork(`pressure@${this.world.tick}`).nextFloat();
    const decision = decidePressure(
      {
        ticksSinceLast: this.world.tick - this.lastPressureTick,
        dramaAverage: avg,
        load: this.config.carryingCapacity > 0 ? population / this.config.carryingCapacity : 0,
      },
      {
        minGapTicks: this.config.pressureMinGapTicks,
        stagnationDrama: this.config.pressureStagnationDrama,
        injectChance: this.config.pressureInjectChance,
      },
      roll,
    );
    if (decision !== 'none') {
      this.pressure = decision;
      this.pressureUntilTick = this.world.tick + this.config.pressureDurationTicks;
      this.lastPressureTick = this.world.tick;
    }
  }

  /** Summarise the derived ideology landscape for the Director's faith drama. */
  private computeIdeologySignals(population: number): {
    ideologyCount: number;
    topIdeologyId: number;
    topIdeologyShare: number;
    hottestFervour: number;
    tornClans: number;
    splinters: number;
  } {
    const ideologies = this.ideologies.all;
    let topId = -1;
    let topSize = 0;
    let hottestFervour = 0;
    let splinters = 0;
    let adherents = 0;
    for (const ideo of ideologies) {
      adherents += ideo.members.length;
      if (ideo.members.length > topSize) {
        topSize = ideo.members.length;
        topId = ideo.id;
      }
      const fervour = ideo.meanConviction + ideo.martyrFervour;
      if (fervour > hottestFervour) hottestFervour = fervour;
      if (ideo.members.length <= this.config.ideologyMinSize + 1) splinters++;
    }
    // Torn clans: a clan whose members span 2+ distinct ideologies (the seed of
    // Phase-4 ideological conflict — faith cross-cuts blood).
    let tornClans = 0;
    for (const clan of this.clans.all) {
      const faiths = new Set<number>();
      for (const slot of clan.members) {
        const iid = this.ideologies.ideologyIdOf(slot);
        if (iid >= 0) faiths.add(iid);
        if (faiths.size >= 2) break;
      }
      if (faiths.size >= 2) tornClans++;
    }
    const share = adherents > 0 ? topSize / adherents : population > 0 ? topSize / population : 0;
    return {
      ideologyCount: ideologies.length,
      topIdeologyId: topId,
      topIdeologyShare: share,
      hottestFervour: clamp01(hottestFervour),
      tornClans,
      splinters,
    };
  }

  /** Summarise the derived clan landscape for the Director's social drama terms. */
  private computeClanSignals(population: number): {
    clanCount: number;
    topClanId: number;
    topClanShare: number;
    hottestFeudRivalry: number;
    borderlings: number;
  } {
    const clans = this.clans.all;
    let topClanId = -1;
    let topSize = 0;
    for (const clan of clans) {
      if (clan.members.length > topSize) {
        topSize = clan.members.length;
        topClanId = clan.id;
      }
    }
    let hottest = 0;
    for (const f of this.clans.allFeuds) if (f.rivalry > hottest) hottest = f.rivalry;
    // Borderlings: unaffiliated beings surrounded by >1 clan nearby (torn).
    let borderlings = 0;
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const R = this.config.socialRadius;
    this.world.query(BEING_COMPONENTS, (e) => {
      const i = e.index;
      if (this.clans.clanIdOf(i) >= 0) return;
      const x = px[i] as number;
      const y = py[i] as number;
      const seen = new Set<number>();
      this.grid.queryCircle(x, y, R, (slot) => {
        if (slot === i || this.records[slot] === undefined) return;
        const cid = this.clans.clanIdOf(slot);
        if (cid >= 0) seen.add(cid);
      });
      if (seen.size >= 2) borderlings++;
    });
    return {
      clanCount: clans.length,
      topClanId,
      topClanShare: population > 0 ? topSize / population : 0,
      hottestFeudRivalry: hottest,
      borderlings,
    };
  }

  // --- Projections -----------------------------------------------------------

  get tick(): number {
    return this.world.tick;
  }

  /** The sim's terrain (Slice 2a, ADR-0017): land/water + habitability queries.
   * Read-only access for the renderer-parity + acceptance tests (water occupancy,
   * reachability). Pure reads; never mutated. */
  get terrainField(): TerrainField {
    return this.terrain;
  }

  /** Whether a being slot currently stands on water (for the acceptance test that
   * asserts NO being ever occupies water). Dead/non-being slots return false. */
  isBeingOnWater(slot: number): boolean {
    if (!this.world.isSlotAlive(slot) || this.records[slot] === undefined) return false;
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    return this.terrain.isWater(px[slot] as number, py[slot] as number);
  }

  /** A being's current distance from its home anchor (Slice 2a). Used by the
   * homebody-vs-wanderer roaming-radius acceptance test. -1 for non-beings. */
  homeDistanceOf(slot: number): number {
    if (!this.world.isSlotAlive(slot) || this.records[slot] === undefined) return -1;
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const hx = this.world.getFast('life', 'homeX', slot);
    const hy = this.world.getFast('life', 'homeY', slot);
    const dx = (px[slot] as number) - hx;
    const dy = (py[slot] as number) - hy;
    return sqrt(dx * dx + dy * dy);
  }

  /** The number of live beings (entities with a being record). */
  countBeings(): number {
    let n = 0;
    this.world.query(BEING_COMPONENTS, () => {
      n++;
    });
    return n;
  }

  /** The current drama score (ADR-0006 readout). */
  get drama(): number {
    return this.director.drama;
  }

  /** The currently-active seeded environmental pressure (read-only diagnostic). */
  get currentPressure(): EnvironmentalPressure {
    return this.pressure;
  }

  /** The event log (read-only access for the chronicle). */
  get eventLog(): EventLog {
    return this.events;
  }

  /** A stable digest of world state + event stream + society at the current tick.
   * The affinity graph and clan/feud state are folded in so Phase-2 social state
   * is captured by regression hashing (ADR-0002). */
  hash(): string {
    const hasher = new Hasher();
    this.world.hashInto(hasher);
    hasher.writeUint32(this.events.count >>> 0);
    hasher.writeUint32(this.events.digest >>> 0);
    this.affinity.hashInto(hasher);
    this.clans.hashInto(hasher);
    this.ideologies.hashInto(hasher);
    // Phase 4: civilization + conflict + the Director's seeded pressure state.
    this.polities.hashInto(hasher);
    this.settlements.hashInto(hasher);
    this.wars.hashInto(hasher);
    // Slice 2b (ADR-0018): the derived per-realm doctrine is hashed state.
    this.doctrines.hashInto(hasher);
    hasher.writeUint32(pressureOrdinal(this.pressure));
    hasher.writeUint32(this.pressureUntilTick >>> 0);
    return hasher.digestHex();
  }

  projectReadModel(): WorldReadModel {
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const vx = this.world.column('velocity', 'vx') as Float64Array;
    const radius = this.world.column('visual', 'radius') as Float64Array;
    const hue = this.world.column('visual', 'hue') as Float64Array;
    const vkind = this.world.column('visual', 'kind') as Uint32Array;
    const health = this.world.column('life', 'health') as Float64Array;
    const ageCol = this.world.column('life', 'age') as Float64Array;
    const lifespanCol = this.world.column('life', 'lifespan') as Float64Array;
    const resFood = this.world.column('resource', 'food') as Float64Array;
    const resMax = this.world.column('resource', 'max') as Float64Array;

    const entities: RenderEntity[] = [];
    this.world.query(['position', 'visual'], (e) => {
      const i = e.index;
      const kind = vkind[i] as number as DrawKind;
      const isBeing = kind === DrawKind.Being;
      const vitality = isBeing
        ? clamp01(health[i] as number)
        : clamp01((resFood[i] as number) / Math.max(1, resMax[i] as number));
      // Beings are colored by their DERIVED clan hue when affiliated (Phase 2);
      // unaffiliated beings and resources keep their base (culture/food) hue.
      const clanId = isBeing ? this.clans.clanIdOf(i) : -1;
      let drawHue = hue[i] as number;
      if (clanId >= 0) {
        const clan = this.clans.clanById(clanId);
        if (clan !== undefined) drawHue = clan.hue;
      }
      // Ideology mark (Phase 3): a being's faith id + hue, so the renderer can
      // draw a secondary ring / color-by-ideology toggle (marca = ideología).
      const ideologyId = isBeing ? this.ideologies.ideologyIdOf(i) : -1;
      let ideologyHue = -1;
      if (ideologyId >= 0) {
        const ideo = this.ideologies.ideologyById(ideologyId);
        if (ideo !== undefined) ideologyHue = ideo.hue;
      }
      // Polity allegiance (Phase 4): a being's realm id + banner hue (via its
      // clan's polity), so the renderer can offer a color-by-nation mode.
      let polityId = -1;
      let polityHue = -1;
      let isRuler = false;
      if (isBeing && clanId >= 0) {
        polityId = this.polities.polityIdOfClan(clanId);
        if (polityId >= 0) {
          const p = this.polities.polityById(polityId);
          if (p !== undefined) {
            polityHue = p.banner.hue;
            isRuler = p.rulerSlot === i;
          }
        }
      }
      // Cozy-pixel legibility (ADR-0015): size = age, crown = ruler, halo =
      // prophet. All read directly from existing sim state; nothing is mutated,
      // so the hashed world state is untouched (render-only projection).
      let ageFrac = 0;
      let juvenile = false;
      let isProphet = false;
      if (isBeing) {
        const lifespan = Math.max(1, lifespanCol[i] as number);
        ageFrac = clamp01((ageCol[i] as number) / lifespan);
        juvenile = (ageCol[i] as number) < this.config.maturityAge;
        if (ideologyId >= 0) {
          const ideo = this.ideologies.ideologyById(ideologyId);
          if (ideo !== undefined && ideo.prophetSlot === i) isProphet = true;
        }
      }
      const facing = isBeing && (vx[i] as number) < 0 ? -1 : 1;
      // Cosmetic resource variety (projection only): a stable look derived from
      // the node's slot so the Mundo view can draw bushes/grain/water. Not sim.
      const resourceLook = isBeing ? 0 : (Math.imul(i, 2654435761) >>> 0) % 3;
      // Tanda-1 legibility (projection-only): current action (for affect cues),
      // derived archetype (subtle badge), aggression (red-flash). All READ from
      // existing columns; nothing mutated, so the hashed world state is untouched.
      let actionIdx = -1;
      let archetypeIdx = -1;
      let aggression = 0;
      if (isBeing) {
        actionIdx = this.world.getFast('life', 'action', i) | 0;
        aggression = this.world.getFast('genes', 'aggression', i);
        const geneVec: Record<GeneKey, number> = {} as Record<GeneKey, number>;
        for (const g of GENE_KEYS) geneVec[g] = this.world.getFast('genes', g, i);
        archetypeIdx = archetypeId(classifyArchetype(geneVec));
      }
      entities.push({
        id: i,
        x: px[i] as number,
        y: py[i] as number,
        radius: radius[i] as number,
        hue: drawHue,
        kind,
        vitality,
        highlighted: i === this.director.focusSlot,
        clanId,
        ideologyId,
        ideologyHue,
        polityId,
        polityHue,
        ageFrac,
        juvenile,
        isRuler,
        isProphet,
        facing,
        resourceLook: resourceLook as RenderEntity['resourceLook'],
        actionId: actionIdx,
        archetype: archetypeIdx,
        aggression,
      });
    });

    const clans = this.clans.all.map((c) => ({
      id: c.id,
      name: c.name,
      hue: c.hue,
      centroidX: c.centroidX,
      centroidY: c.centroidY,
      radius: c.radius,
      size: c.members.length,
    }));

    const ideologies = this.ideologies.all.map((i) => ({
      id: i.id,
      name: i.name,
      hue: i.hue,
      size: i.members.length,
    }));
    // Dominant faith = the ideology with the most adherents (ascending-id tiebreak).
    let domName = '';
    let domHue = -1;
    let domSize = 0;
    for (const i of this.ideologies.all) {
      if (i.members.length > domSize) {
        domSize = i.members.length;
        domName = i.name;
        domHue = i.hue;
      }
    }

    // Phase 4 derived structures for the renderer.
    const atWarPolities = new Set<number>();
    for (const r of this.wars.all) {
      if (r.phase >= WarPhase.Raid) {
        atWarPolities.add(r.a);
        atWarPolities.add(r.b);
      }
    }
    const polities = this.polities.all.map((p) => {
      const capital =
        p.capitalSettlement >= 0 ? this.settlements.settlementById(p.capitalSettlement) : undefined;
      return {
        id: p.id,
        name: p.name,
        hue: p.banner.hue,
        accentHue: p.banner.accentHue,
        sigil: p.banner.sigil,
        division: p.banner.division,
        centroidX: p.centroidX,
        centroidY: p.centroidY,
        radius: p.radius,
        population: p.population,
        capitalX: capital !== undefined ? capital.x : NaN,
        capitalY: capital !== undefined ? capital.y : NaN,
        atWar: atWarPolities.has(p.id),
        doctrine: this.doctrines.doctrineOf(p.id),
      };
    });
    const settlements = this.settlements.all.map((s) => ({
      id: s.id,
      name: s.name,
      tier: s.tier as number,
      x: s.x,
      y: s.y,
      population: s.population,
      sacked: this.world.tick < s.sackedUntilTick,
    }));
    const wars: RenderWar[] = [];
    for (const r of this.wars.all) {
      if (r.phase <= WarPhase.Peace) continue;
      const pa = this.polities.polityById(r.a);
      const pb = this.polities.polityById(r.b);
      if (pa === undefined || pb === undefined) continue;
      wars.push({
        aX: pa.centroidX,
        aY: pa.centroidY,
        bX: pb.centroidX,
        bY: pb.centroidY,
        phase: r.phase as number,
      });
    }

    return {
      tick: this.world.tick,
      worldWidth: this.config.worldWidth,
      worldHeight: this.config.worldHeight,
      terrainSeed: this.seed,
      entities,
      clans,
      ideologies,
      polities,
      settlements,
      wars,
      population: this.countBeings(),
      clanCount: this.clans.all.length,
      ideologyCount: this.ideologies.all.length,
      polityCount: this.polities.all.length,
      dominantIdeologyName: domName,
      dominantIdeologyHue: domHue,
      drama: this.director.drama,
      focusSlot: this.director.focusSlot,
      featuredArcKey: this.featuredArc.key,
      featuredArcSubject: this.featuredArc.subjectName,
      featuredArcOther: this.featuredArc.otherName,
      featuredArcScale: this.featuredArc.scale,
      featuredArcSubjectId: this.featuredArc.subjectId,
      pacing: this.pacing,
      pressure: this.pressure,
    };
  }

  /** Build a biography for a given entity slot, or null if it is not a being. */
  biographyOf(slot: number): BeingBiography | null {
    const rec = this.records[slot];
    if (rec === undefined) return null;
    const alive = this.world.isSlotAlive(slot);
    if (!alive) return null;
    const action = actionOf(this.world.getFast('life', 'action', slot));
    const genes: Record<GeneKey, number> = {} as Record<GeneKey, number>;
    for (const g of GENE_KEYS) genes[g] = this.world.getFast('genes', g, slot);
    const needs: Record<NeedKey, number> = {} as Record<NeedKey, number>;
    for (const nd of NEED_KEYS) needs[nd] = this.world.getFast('needs', nd, slot);
    const age = this.world.getFast('life', 'age', slot);
    const clanId = this.clans.clanIdOf(slot);
    const clan = clanId >= 0 ? this.clans.clanById(clanId) : undefined;
    // Realm / polity (Phase 4), via the being's clan.
    const polityId = clanId >= 0 ? this.polities.polityIdOfClan(clanId) : -1;
    const polity = polityId >= 0 ? this.polities.polityById(polityId) : undefined;
    // Belief + faith (Phase 3).
    const beliefs: Record<BeliefAxis, number> = {} as Record<BeliefAxis, number>;
    for (const axis of BELIEF_AXES) beliefs[axis] = this.world.getFast('belief', axis, slot);
    const conviction = this.world.getFast('belief', 'conviction', slot);
    const ideologyId = this.ideologies.ideologyIdOf(slot);
    const ideology = ideologyId >= 0 ? this.ideologies.ideologyById(ideologyId) : undefined;
    // The clan's leader (top-salience member), for relationship typing (Tanda 1).
    const clanLeaderSlot = clanId >= 0 ? this.rulerOfClans([clanId]).slot : -1;
    // Strongest social ties: resolve partner names + whether they are clanmates,
    // plus the Tanda-1 enrichment (partner slot, clan-leader, feuding-rival) so the
    // live ficha can TYPE and rank relationships (all projection-only).
    const ties = this.affinity
      .tiesOf(slot)
      .slice(0, 6)
      .map((t) => {
        const partner = this.records[t.other];
        const otherClan = this.clans.clanIdOf(t.other);
        const isRival =
          clanId >= 0 &&
          otherClan >= 0 &&
          otherClan !== clanId &&
          this.clans.rivalryBetween(clanId, otherClan) > 0;
        return {
          slot: t.other,
          name: partner?.name ?? '',
          weight: t.weight,
          sameClan: clanId >= 0 && otherClan === clanId,
          isClanLeader: t.other === clanLeaderSlot,
          isRival,
        };
      })
      .filter((t) => t.name !== '');
    // Is this being its clan's leader? Is its faith a tiny splinter (heretic)?
    const isClanLeader = clanLeaderSlot === slot;
    const inSplinterFaith =
      ideology !== undefined && ideology.members.length > 0 && ideology.members.length <= 3;
    return {
      slot,
      name: rec.name,
      cultureId: rec.cultureId,
      sex: this.world.getFast('life', 'sex', slot),
      age,
      lifespan: this.world.getFast('life', 'lifespan', slot),
      health: this.world.getFast('life', 'health', slot),
      mature: age >= this.config.maturityAge,
      alive,
      action,
      genes,
      needs,
      parentNames: rec.parentNames,
      offspringCount: rec.offspring,
      deeds: this.events.forEntity(slot, 12),
      salience: rec.salience,
      clanId,
      clanName: clan?.name ?? '',
      ties,
      beliefs,
      conviction,
      ideologyId,
      ideologyName: ideology?.name ?? '',
      isProphet: ideology !== undefined && ideology.prophetSlot === slot,
      polityId,
      polityName: polity?.name ?? '',
      isRuler: polity !== undefined && polity.rulerSlot === slot,
      isClanLeader,
      inSplinterFaith,
    };
  }

  /**
   * Assemble the LIVE subject panel ("ficha viva") for a being (Tanda 1). A
   * projection-only derivation: it reuses the biography projection and derives the
   * archetype/role/mood + ranked relationships (subject-panel.ts). Returns null if
   * the slot is not a living being. Never mutates sim state (ADR-0016).
   */
  subjectPanelOf(slot: number): SubjectPanel | null {
    const bio = this.biographyOf(slot);
    if (bio === null) return null;
    const ties = bio.ties.map((t) => ({
      slot: t.slot,
      name: t.name,
      weight: t.weight,
      sameClan: t.sameClan,
      isClanLeader: t.isClanLeader,
      isRival: t.isRival,
    }));
    return assembleSubjectPanel(bio, {
      ties,
      events: this.events.recent(),
      isClanLeader: bio.isClanLeader,
      inSplinterFaith: bio.inSplinterFaith,
    });
  }

  /** Build the compact dynasty (lineage) tree around a being (Tanda 1). */
  dynastyOf(slot: number): Dynasty | null {
    if (!this.world.isSlotAlive(slot) || this.records[slot] === undefined) return null;
    return buildDynasty(slot, this.events.recent());
  }

  /**
   * The on-demand relationship LINES for a followed being (Tanda 1): segments to
   * its key relations (kin/mate/rivals), in world space. Projection-only; the
   * renderer styles them by kind/strength. Returns [] if the slot is not a being.
   */
  relationLinesOf(slot: number): RelationLine[] {
    const panel = this.subjectPanelOf(slot);
    if (panel === null) return [];
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const self = { x: px[slot] as number, y: py[slot] as number };
    return buildRelationLines(slot, self.x, self.y, panel.relationships, (other) => {
      if (!this.world.isSlotAlive(other) || this.records[other] === undefined) return null;
      return { x: px[other] as number, y: py[other] as number };
    });
  }

  /**
   * A flat, searchable index of named, positioned entities (beings, clans,
   * realms, settlements) for the search / jump-to feature (Tanda 1). Projection-
   * only; recomputed on demand. Beings are included by name so "jump to X" works.
   */
  searchIndex(): SearchEntity[] {
    const out: SearchEntity[] = [];
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    for (let slot = 0; slot < this.records.length; slot++) {
      const rec = this.records[slot];
      if (rec === undefined) continue;
      if (!this.world.isSlotAlive(slot)) continue;
      out.push({
        kind: 'being',
        id: slot,
        name: rec.name,
        x: px[slot] as number,
        y: py[slot] as number,
        weight: 1 + rec.offspring,
      });
    }
    for (const c of this.clans.all) {
      out.push({
        kind: 'clan',
        id: c.id,
        name: c.name,
        x: c.centroidX,
        y: c.centroidY,
        weight: c.members.length,
      });
    }
    for (const p of this.polities.all) {
      out.push({
        kind: 'realm',
        id: p.id,
        name: p.name,
        x: p.centroidX,
        y: p.centroidY,
        weight: p.population,
      });
    }
    for (const s of this.settlements.all) {
      out.push({
        kind: 'settlement',
        id: s.id,
        name: s.name,
        x: s.x,
        y: s.y,
        weight: s.population,
      });
    }
    return out;
  }

  /** The world-space position of a being slot (for the camera jump-to). */
  positionOf(slot: number): { x: number; y: number } | null {
    if (!this.world.isSlotAlive(slot) || this.records[slot] === undefined) return null;
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    return { x: px[slot] as number, y: py[slot] as number };
  }

  /** Build a clan saga for a given clan id, or null if the clan is unknown. */
  sagaOf(clanId: number): ClanSaga | null {
    const clan = this.clans.clanById(clanId);
    if (clan === undefined) return null;
    return this.buildSaga(clan);
  }

  /** Build an ideology page for a given ideology id, or null if unknown. */
  ideologyPageOf(ideologyId: number): IdeologyPage | null {
    const ideo = this.ideologies.ideologyById(ideologyId);
    if (ideo === undefined) return null;
    return this.buildIdeologyPage(ideo);
  }

  /** The ideology a being adheres to, or -1. Lets the UI open a page from a being. */
  ideologyIdOfBeing(slot: number): number {
    return this.ideologies.ideologyIdOf(slot);
  }

  /** The clan a being belongs to, or -1. Lets the UI open a saga from a being. */
  clanIdOfBeing(slot: number): number {
    return this.clans.clanIdOf(slot);
  }

  /** The live rivalry score between two clans (0 if none). For the territorial-
   * avoidance acceptance test (how rarely rival-clan beings sit on enemy ground). */
  rivalryBetweenClans(a: number, b: number): number {
    return this.clans.rivalryBetween(a, b);
  }

  /** Whether a being is currently standing DEEP in a RIVAL clan's territory
   * (Slice 2a) — the same Voronoi-style test the avoidance mechanic uses (past the
   * border, closer to the rival heart than to its own). A pure read of derived
   * clan state, used by the acceptance test to measure cross-territory rarity.
   * `ignoreExemptions=true` measures geography alone (counts even bold/at-war
   * beings) so the test can compare the full population. */
  isBeingInRivalTerritory(slot: number, ignoreExemptions = false): boolean {
    if (!this.world.isSlotAlive(slot) || this.records[slot] === undefined) return false;
    const myClan = this.clans.clanIdOf(slot);
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const x = px[slot] as number;
    const y = py[slot] as number;
    if (ignoreExemptions) {
      // Geometry-only: closer to a rival heartland than to own, inside its radius.
      let ownD2 = Infinity;
      if (myClan >= 0) {
        const own = this.clans.clanById(myClan);
        if (own !== undefined) {
          const ox = own.centroidX - x;
          const oy = own.centroidY - y;
          ownD2 = ox * ox + oy * oy;
        }
      }
      for (const clan of this.clans.all) {
        if (clan.id === myClan) continue;
        const dx = clan.centroidX - x;
        const dy = clan.centroidY - y;
        const d2 = dx * dx + dy * dy;
        if (d2 > clan.radius * clan.radius || d2 >= ownD2) continue;
        if (myClan < 0 || this.clans.rivalryBetween(myClan, clan.id) > 0) return true;
      }
      return false;
    }
    const genes = this.readGenes(slot);
    return this.nearestRivalCentroid(slot, x, y, myClan, genes) !== null;
  }

  /** The clan whose territory contains a world-space point, or -1 (for picking a
   * clan by clicking its territory). Picks the nearest centroid within radius. */
  clanAt(x: number, y: number): number {
    let best = -1;
    let bestD2 = Infinity;
    for (const clan of this.clans.all) {
      const dx = clan.centroidX - x;
      const dy = clan.centroidY - y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= clan.radius * clan.radius && d2 < bestD2) {
        bestD2 = d2;
        best = clan.id;
      }
    }
    return best;
  }

  // --- Phase 4 accessors + page builders -------------------------------------

  /** Build a nation page for a given polity id, or null if unknown. */
  nationPageOf(polityId: number): NationPage | null {
    const polity = this.polities.polityById(polityId);
    if (polity === undefined) return null;
    return this.buildNationPage(polity);
  }

  /** Build a settlement page for a given settlement id, or null if unknown. */
  settlementPageOf(settlementId: number): SettlementPage | null {
    const settlement = this.settlements.settlementById(settlementId);
    if (settlement === undefined) return null;
    return this.buildSettlementPage(settlement);
  }

  /** The polity a being belongs to (via its clan), or -1. Lets the UI open a
   * nation page from a being/clan. */
  polityIdOfBeing(slot: number): number {
    const clanId = this.clans.clanIdOf(slot);
    if (clanId < 0) return -1;
    return this.polities.polityIdOfClan(clanId);
  }

  /** The polity a clan belongs to, or -1 (so a clan saga can link to its realm). */
  polityIdOfClan(clanId: number): number {
    return this.polities.polityIdOfClan(clanId);
  }

  /** The polity whose territory contains a world point, or -1 (for picking). */
  polityAt(x: number, y: number): number {
    let best = -1;
    let bestD2 = Infinity;
    for (const p of this.polities.all) {
      const dx = p.centroidX - x;
      const dy = p.centroidY - y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= p.radius * p.radius && d2 < bestD2) {
        bestD2 = d2;
        best = p.id;
      }
    }
    return best;
  }

  /** The settlement whose footprint contains a world point, or -1 (for picking). */
  settlementAt(x: number, y: number): number {
    return this.settlements.settlementAt(x, y);
  }

  /**
   * The member-clan ids and settlement ids of a realm, for the chronicle's
   * "Civilización" follow mode (ADR-0015). Projection/read-only — it inspects
   * derived structures and never mutates sim state. Settlements are attributed
   * to the realm whose territory currently contains them.
   */
  realmScopeOf(polityId: number): { clanIds: number[]; settlementIds: number[] } {
    const polity = this.polities.polityById(polityId);
    if (polity === undefined) return { clanIds: [], settlementIds: [] };
    const clanIds = polity.memberClans.slice();
    const settlementIds: number[] = [];
    for (const s of this.settlements.all) {
      if (this.polityAt(s.x, s.y) === polityId) settlementIds.push(s.id);
    }
    return { clanIds, settlementIds };
  }

  private buildNationPage(polity: Polity): NationPage {
    const memberClans: NationClan[] = [];
    const notablePool: { slot: number; name: string; salience: number }[] = [];
    for (const clanId of polity.memberClans) {
      const clan = this.clans.clanById(clanId);
      if (clan === undefined) continue;
      memberClans.push({ id: clan.id, name: clan.name, hue: clan.hue, size: clan.members.length });
      for (const slot of clan.members) {
        const rec = this.records[slot];
        if (rec !== undefined) notablePool.push({ slot, name: rec.name, salience: rec.salience });
      }
    }
    notablePool.sort((a, b) =>
      b.salience !== a.salience ? b.salience - a.salience : a.slot - b.slot,
    );
    const notables: NationNotable[] = notablePool.slice(0, 5).map((n) => ({
      slot: n.slot,
      name: n.name,
      salience: n.salience,
      isRuler: n.slot === polity.rulerSlot,
    }));

    // Wars (ongoing + from history), newest-first by relation id.
    const wars: NationWarEntry[] = [];
    const seen = new Set<number>();
    const addWar = (relationId: number): void => {
      if (seen.has(relationId)) return;
      seen.add(relationId);
      const r = this.wars.relationById(relationId);
      if (r === undefined) return;
      const rivalId = r.a === polity.id ? r.b : r.a;
      const rival = this.polities.polityById(rivalId);
      const active = r.phase > WarPhase.Peace;
      wars.push({
        relationId: r.id,
        rivalName: rival?.name ?? '',
        stateKey: active ? warPhaseKey(r.phase) : outcomeKeyOf(r.outcome),
        casualties: r.casualties,
        active,
      });
    };
    for (const r of this.wars.relationsOf(polity.id)) addWar(r.id);
    for (const wid of [...polity.warHistory].reverse()) addWar(wid);

    return {
      id: polity.id,
      name: polity.name,
      banner: polity.banner,
      foundedTick: polity.foundedTick,
      population: polity.population,
      centroidX: polity.centroidX,
      centroidY: polity.centroidY,
      radius: polity.radius,
      capitalName: polity.capitalName,
      dominantFaithName: polity.dominantFaithName,
      dominantFaithId: polity.dominantFaith,
      doctrine: this.doctrines.doctrineOf(polity.id),
      rulerName: polity.rulerName,
      rulerSlot: polity.rulerSlot,
      memberClans,
      notables,
      wars,
      populationHistory: polity.populationHistory.slice(),
      events: this.events.forPolity(polity.id, 16),
    };
  }

  private buildSettlementPage(s: Settlement): SettlementPage {
    // Which realm sits here (if any)?
    const polityId = this.polityAt(s.x, s.y);
    const polity = polityId >= 0 ? this.polities.polityById(polityId) : undefined;
    const isCapital = polity !== undefined && polity.capitalSettlement === s.id;
    return {
      id: s.id,
      name: s.name,
      tier: s.tier,
      foundedTick: s.foundedTick,
      population: s.population,
      peakPopulation: s.peakPopulation,
      x: s.x,
      y: s.y,
      sacked: this.world.tick < s.sackedUntilTick,
      realmName: polity?.name ?? '',
      realmId: polityId,
      isCapital,
      populationHistory: s.populationHistory.slice(),
      events: this.events.forSettlement(s.id, 16),
    };
  }

  private buildSaga(clan: Clan): ClanSaga {
    const meanGenes: Record<GeneKey, number> = {} as Record<GeneKey, number>;
    for (let i = 0; i < GENE_KEYS.length; i++) {
      meanGenes[GENE_KEYS[i] as GeneKey] = clan.meanGenes[i] as number;
    }
    // Notables: the clan's most salient members (Director salience), top 5.
    const notables: ClanNotable[] = [];
    for (const slot of clan.members) {
      const rec = this.records[slot];
      if (rec === undefined) continue;
      notables.push({ slot, name: rec.name, salience: rec.salience });
    }
    notables.sort((a, b) =>
      b.salience !== a.salience ? b.salience - a.salience : a.slot - b.slot,
    );
    const topNotables = notables.slice(0, 5);

    // Rivalries: this clan's feuds, strongest-first.
    const rivalries: ClanRivalry[] = [];
    for (const f of this.clans.allFeuds) {
      let otherId = -1;
      if (f.a === clan.id) otherId = f.b;
      else if (f.b === clan.id) otherId = f.a;
      else continue;
      const other = this.clans.clanById(otherId);
      if (other === undefined) continue;
      rivalries.push({
        otherClanId: otherId,
        otherClanName: other.name,
        rivalry: f.rivalry,
        ignited: f.ignited,
      });
    }
    rivalries.sort((a, b) => b.rivalry - a.rivalry);

    return {
      id: clan.id,
      name: clan.name,
      hue: clan.hue,
      foundedTick: clan.foundedTick,
      size: clan.members.length,
      centroidX: clan.centroidX,
      centroidY: clan.centroidY,
      radius: clan.radius,
      meanGenes,
      sizeHistory: clan.sizeHistory.slice(),
      notables: topNotables,
      rivalries,
      events: this.events.forClan(clan.id, 16),
      dominantCulture: clan.dominantCulture,
      polityId: this.polities.polityIdOfClan(clan.id),
      polityName: this.polities.polityById(this.polities.polityIdOfClan(clan.id))?.name ?? '',
    };
  }

  /** Build an ideology page projection from a derived ideology (Phase 3). */
  private buildIdeologyPage(ideo: Ideology): IdeologyPage {
    const meanBelief: Record<BeliefAxis, number> = {} as Record<BeliefAxis, number>;
    for (let i = 0; i < BELIEF_AXES.length; i++) {
      meanBelief[BELIEF_AXES[i] as BeliefAxis] = ideo.meanBelief[i] as number;
    }
    // Notables: the ideology's most salient adherents (Director salience), top 5,
    // with the prophet flagged.
    const notables: IdeologyNotable[] = [];
    for (const slot of ideo.members) {
      const rec = this.records[slot];
      if (rec === undefined) continue;
      notables.push({
        slot,
        name: rec.name,
        salience: rec.salience,
        isProphet: slot === ideo.prophetSlot,
      });
    }
    notables.sort((a, b) => {
      if (a.isProphet !== b.isProphet) return a.isProphet ? -1 : 1;
      return b.salience !== a.salience ? b.salience - a.salience : a.slot - b.slot;
    });
    const topNotables = notables.slice(0, 5);

    // Children: sects that schismed from this ideology (parent/child tree).
    const children: IdeologyChild[] = [];
    for (const other of this.ideologies.all) {
      if (other.parentId === ideo.id) children.push({ id: other.id, name: other.name });
    }
    const parent =
      ideo.parentId >= 0
        ? (() => {
            const p = this.ideologies.ideologyById(ideo.parentId);
            return p !== undefined ? { id: p.id, name: p.name } : null;
          })()
        : null;

    return {
      id: ideo.id,
      name: ideo.name,
      hue: ideo.hue,
      foundedTick: ideo.foundedTick,
      size: ideo.members.length,
      meanBelief,
      meanConviction: ideo.meanConviction,
      tenetKeys: dogmaTenetKeys(ideo.meanBelief, 0.18),
      sizeHistory: ideo.sizeHistory.slice(),
      prophetName: ideo.prophetName,
      prophetSlot: ideo.prophetSlot,
      parent,
      children,
      notables: topNotables,
      martyrs: ideo.martyrs.slice(),
      carriedByRealms: this.polities.all
        .filter((p) => p.dominantFaith === ideo.id)
        .map((p) => ({ id: p.id, name: p.name })),
      events: this.events.forIdeology(ideo.id, 16),
    };
  }

  dispose(): void {
    this.records.length = 0;
    this.affinity.clear();
    this.clans.clear();
    this.ideologies.clear();
    this.polities.clear();
    this.settlements.clear();
    this.wars.clear();
    this.doctrines.clear();
  }

  // --- Slice 2b telemetry (presentation/tests only, NOT hashed) --------------

  /** Cumulative count of belief-driven share transfers (communalism telemetry). */
  get shareTransferCount(): number {
    return this.totalShareTransfers;
  }

  /** Cumulative count of innovation events (change-axis telemetry). */
  get innovationCount(): number {
    return this.totalInnovations;
  }

  /** The current doctrine key of a realm, or 'none' (for the nation page + tests). */
  doctrineOfPolity(polityId: number): string {
    return this.doctrines.doctrineOf(polityId);
  }

  // --- Small helpers ---------------------------------------------------------

  private readGenes(slot: number): GeneVector {
    const out: Record<GeneKey, number> = {} as Record<GeneKey, number>;
    for (const g of GENE_KEYS) out[g] = this.world.getFast('genes', g, slot);
    return out;
  }

  private readNeeds(slot: number): NeedVector {
    const out: Record<NeedKey, number> = {} as Record<NeedKey, number>;
    for (const nd of NEED_KEYS) out[nd] = this.world.getFast('needs', nd, slot);
    return out;
  }

  /**
   * Derive a being's belief→behavior profile (Slice 2b, ADR-0018): the four axes
   * + conviction turned into bounded modulators the existing systems apply. Reads
   * the ECS belief columns into a reused scratch array (no per-call alloc on the
   * hot path) and runs the pure `deriveBehavior`. The individual is still the only
   * agent (ADR-0007) — this is just how its utility-AI / rates read its own beliefs.
   */
  private behaviorOf(slot: number): BehaviorProfile {
    const b = this.behaviorBeliefScratch;
    for (let i = 0; i < BELIEF_AXES.length; i++) {
      b[i] = this.world.getFast('belief', BELIEF_AXES[i] as string, slot);
    }
    const conviction = this.world.getFast('belief', 'conviction', slot);
    return deriveBehavior(b, conviction, this.beliefBehaviorCfg);
  }

  private needColumns(): Record<NeedKey, Float64Array> {
    const out: Record<NeedKey, Float64Array> = {} as Record<NeedKey, Float64Array>;
    for (const nd of NEED_KEYS) out[nd] = this.world.column('needs', nd) as Float64Array;
    return out;
  }
}

// --- Free functions ----------------------------------------------------------

/** A stable small ordinal for an environmental pressure (for world hashing). */
function pressureOrdinal(p: EnvironmentalPressure): number {
  return p === 'drought' ? 1 : p === 'abundance' ? 2 : 0;
}

/** A stable English state key for an active war phase (grammar maps to Spanish). */
function warPhaseKey(phase: WarPhase): string {
  switch (phase) {
    case WarPhase.War:
      return 'war';
    case WarPhase.Raid:
      return 'raid';
    case WarPhase.BorderTension:
      return 'tension';
    default:
      return 'peace';
  }
}

/** A stable English key for a concluded war's outcome (grammar maps to Spanish). */
function outcomeKeyOf(outcome: WarOutcome): string {
  const key = outcomeKey(outcome);
  return key === '' ? 'peace' : key;
}

/** The angle (radians) from (x0,y0) toward (x1,y1), using simMath. */
function angleTo(x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  // atan2 is an engine-variant transcendental; approximate deterministically.
  return atan2Approx(dy, dx);
}

/**
 * A deterministic atan2 approximation (polynomial), bit-stable across engines.
 * Accuracy ~0.01 rad is ample for steering. Based on the standard rational
 * approximation of atan on [-1,1] with octant folding.
 */
function atan2Approx(y: number, x: number): number {
  if (x === 0 && y === 0) return 0;
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  const a = Math.min(ax, ay) / Math.max(ax, ay);
  const s = a * a;
  // Polynomial approximation of atan(a) for a in [0,1].
  let r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * a + a;
  if (ay > ax) r = 1.5707963267948966 - r;
  if (x < 0) r = 3.141592653589793 - r;
  if (y < 0) r = -r;
  return r;
}

/** Normalise an angle to [-PI, PI). */
function normalizeAngle(a: number): number {
  let r = a;
  while (r >= Math.PI) r -= TWO_PI;
  while (r < -Math.PI) r += TWO_PI;
  return r;
}

/**
 * Blend two angles by weight `t` in [0,1] (0 = `from`, 1 = `to`) along the
 * shortest arc. Deterministic; used for mild clan cohesion steering (ADR-0007).
 */
function blendAngle(from: number, to: number, t: number): number {
  const diff = normalizeAngle(to - from);
  return normalizeAngle(from + diff * t);
}
