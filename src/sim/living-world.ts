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
import type { WorldReadModel, RenderEntity } from '../render/read-model.js';
import { DrawKind } from '../render/read-model.js';
import { DEFAULT_WORLD_CONFIG } from './config.js';
import type { WorldConfig } from './config.js';
import { GENE_KEYS, NEED_KEYS } from './genes.js';
import type { GeneKey, GeneVector, NeedKey, NeedVector } from './genes.js';
import { BELIEF_AXES } from './beliefs-axes.js';
import type { BeliefAxis } from './beliefs-axes.js';
import { POSITION, VELOCITY, GENES, NEEDS, LIFE, BELIEF, RESOURCE, VISUAL } from './components.js';
import { SpatialHash } from './spatial-hash.js';
import { EventLog, EventKind } from './events.js';
import {
  makePhonology,
  generateName,
  generateClanName,
  generateIdeologyName,
} from './culturegen.js';
import type { Phonology } from './culturegen.js';
import { selectAction, actionId, actionOf } from './utility-ai.js';
import type { PerceptionContext } from './utility-ai.js';
import { directorStep, salienceOf, pickIdeologicalThread } from './director.js';
import type { BeingSalienceInput, DirectorState, WorldDramaInput } from './director.js';
import type { BeingBiography } from './biography.js';
import { AffinityGraph, affinityIncrement, geneDistanceL1 } from './affinity.js';
import { buildGraph, detectCommunities } from './community.js';
import { ClanRegistry } from './society.js';
import type { Clan, ClanEvent, SocietyInputs } from './society.js';
import type { ClanSaga, ClanNotable, ClanRivalry } from './clan-saga.js';
import { deffuantInteract, clusterBeliefs } from './beliefs.js';
import type { BeliefPoint } from './beliefs.js';
import { IdeologyRegistry, dogmaTenetKeys } from './ideology.js';
import type { Ideology, IdeologyEvent, IdeologyInputs } from './ideology.js';
import type { IdeologyPage, IdeologyNotable, IdeologyChild } from './ideology-page.js';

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

export class LivingWorld implements SimLifecycle {
  private readonly world: World;
  private readonly masterRng: Rng;
  private readonly config: WorldConfig;
  private readonly grid: SpatialHash;
  private readonly events: EventLog;
  private readonly phonologies: Phonology[] = [];

  /** Side table keyed by entity slot; undefined for non-being slots. */
  private readonly records: (BeingRecord | undefined)[] = [];

  /** Phase 2 society substrate: per-individual affinity graph + derived clans. */
  private readonly affinity: AffinityGraph;
  private readonly clans: ClanRegistry;

  /** Phase 3 faith substrate: derived ideologies over per-individual beliefs. */
  private readonly ideologies: IdeologyRegistry;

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

  constructor(seed: string, config: WorldConfig = DEFAULT_WORLD_CONFIG) {
    this.config = config;
    this.masterRng = Rng.fromSeed(seed);
    this.world = new World(config.maxBeings + config.resourceNodes + 8);
    this.grid = new SpatialHash(config.worldWidth, config.worldHeight, config.cellSize);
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
      this.world.set(e, 'position', 'x', rng.nextRange(0, this.config.worldWidth));
      this.world.set(e, 'position', 'y', rng.nextRange(0, this.config.worldHeight));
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
      this.spawnBeing(
        rng.nextRange(0, this.config.worldWidth),
        rng.nextRange(0, this.config.worldHeight),
        genes,
        cultureId,
        [],
        rng,
        // Founders start partway through life so the first generation is mixed.
        rng.nextRange(0, this.config.maturityAge * 1.5),
      );
    }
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

    // Director on a sub-cadence (fixed phase 0).
    if (tick % this.config.directorCadence === 0) {
      this.runDirector();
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

  /** Resource regrowth: logistic toward each node's max (per-tick rates). */
  private systemResources(_dt: number): void {
    const food = this.world.column('resource', 'food') as Float64Array;
    const max = this.world.column('resource', 'max') as Float64Array;
    const regen = this.config.resourceRegen;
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
          if (aggr > 0.7 && d < R * 0.4) {
            let contribution = (aggr - 0.7) * (1 - d / (R * 0.4));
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
          break;
        case 'eat':
        case 'rest':
        case 'reproduce':
          // Stationary actions: keep heading, movement system will slow them.
          break;
      }
      heading[i] = normalizeAngle(targetHeading);
    });
  }

  private wanderHeading(current: number, rng: Rng): number {
    return current + rng.nextRange(-this.config.wanderJitter, this.config.wanderJitter);
  }

  /** Integrate movement from heading/action, reflect off world bounds. */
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

    this.world.query(BEING_COMPONENTS, (e) => {
      const i = e.index;
      const kind = actionOf(action[i] as number);
      // Stationary actions move little; active ones move at full speed.
      const sp =
        kind === 'eat' || kind === 'rest' || kind === 'reproduce' || kind === 'socialize'
          ? speed * 0.1
          : speed;
      const h = heading[i] as number;
      vx[i] = cos(h) * sp;
      vy[i] = sin(h) * sp;

      let x = (px[i] as number) + (vx[i] as number) * dt;
      let y = (py[i] as number) + (vy[i] as number) * dt;
      if (x < 0) {
        x = -x;
        heading[i] = normalizeAngle(Math.PI - h);
      } else if (x > W) {
        x = 2 * W - x;
        heading[i] = normalizeAngle(Math.PI - h);
      }
      if (y < 0) {
        y = -y;
        heading[i] = normalizeAngle(-h);
      } else if (y > H) {
        y = 2 * H - y;
        heading[i] = normalizeAngle(-h);
      }
      px[i] = clamp(x, 0, W);
      py[i] = clamp(y, 0, H);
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
      // mature; belonging rises when isolated.
      needsCols.hunger[i] = clamp01((needsCols.hunger[i] as number) + c.hungerRate);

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
        this.events.emit(EventKind.ComingOfAge, this.world.tick, [i], {
          name: rec?.name ?? '',
          age: now,
        });
      }

      // Visual radius scales gently with age/status (size = age/status).
      const lifeFrac = clamp01(now / c.baseLifespan);
      radius[i] = 2.4 + lifeFrac * 2.2 + (needsCols.status[i] as number) * 1.6;
    });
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
    const successChance = clamp01(1.1 - load); // ~1 when empty, ~0 near capacity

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

      // Carrying-capacity gated success.
      if (rng.nextFloat() > successChance) {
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
      const childX = clamp((x + (px[partner] as number)) * 0.5, 0, c.worldWidth);
      const childY = clamp((y + (py[partner] as number)) * 0.5, 0, c.worldHeight);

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
      this.events.emit(
        starved ? EventKind.DeathStarvation : EventKind.DeathAge,
        this.world.tick,
        [slot],
        { name: rec?.name ?? '', age: Math.floor(deathAge) },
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
        const weightA = convB * affFactor; // how strongly A is pulled toward B
        const weightB = convA * affFactor; // how strongly B is pulled toward A
        const upd = deffuantInteract(beliefA, beliefB, weightA, weightB, params);
        if (!upd.converged && !upd.diverged) return;
        for (let k = 0; k < dim; k++) {
          const col = axisCols[k] as Float64Array;
          beliefA[k] = clamp01((beliefA[k] as number) + (upd.deltaA[k] as number));
          col[a] = beliefA[k] as number;
          col[b] = clamp01((col[b] as number) + (upd.deltaB[k] as number));
        }
      });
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
    return hasher.digestHex();
  }

  projectReadModel(): WorldReadModel {
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const radius = this.world.column('visual', 'radius') as Float64Array;
    const hue = this.world.column('visual', 'hue') as Float64Array;
    const vkind = this.world.column('visual', 'kind') as Uint32Array;
    const health = this.world.column('life', 'health') as Float64Array;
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

    return {
      tick: this.world.tick,
      worldWidth: this.config.worldWidth,
      worldHeight: this.config.worldHeight,
      entities,
      clans,
      ideologies,
      population: this.countBeings(),
      clanCount: this.clans.all.length,
      ideologyCount: this.ideologies.all.length,
      dominantIdeologyName: domName,
      dominantIdeologyHue: domHue,
      drama: this.director.drama,
      focusSlot: this.director.focusSlot,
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
    // Belief + faith (Phase 3).
    const beliefs: Record<BeliefAxis, number> = {} as Record<BeliefAxis, number>;
    for (const axis of BELIEF_AXES) beliefs[axis] = this.world.getFast('belief', axis, slot);
    const conviction = this.world.getFast('belief', 'conviction', slot);
    const ideologyId = this.ideologies.ideologyIdOf(slot);
    const ideology = ideologyId >= 0 ? this.ideologies.ideologyById(ideologyId) : undefined;
    // Strongest social ties: resolve partner names + whether they are clanmates.
    const ties = this.affinity
      .tiesOf(slot)
      .slice(0, 5)
      .map((t) => {
        const partner = this.records[t.other];
        return {
          name: partner?.name ?? '',
          weight: t.weight,
          sameClan: clanId >= 0 && this.clans.clanIdOf(t.other) === clanId,
        };
      })
      .filter((t) => t.name !== '');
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
    };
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
      events: this.events.forIdeology(ideo.id, 16),
    };
  }

  dispose(): void {
    this.records.length = 0;
    this.affinity.clear();
    this.clans.clear();
    this.ideologies.clear();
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

  private needColumns(): Record<NeedKey, Float64Array> {
    const out: Record<NeedKey, Float64Array> = {} as Record<NeedKey, Float64Array>;
    for (const nd of NEED_KEYS) out[nd] = this.world.column('needs', nd) as Float64Array;
    return out;
  }
}

// --- Free functions ----------------------------------------------------------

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
