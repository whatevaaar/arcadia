// Arcadia — the conflict layer: wars between polities as DERIVED, tracked relations
// (Phase 4). Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (ADR-0008).
//
// War is NEVER an agent (ADR-0007). A war is a DERIVED relation per polity-pair:
// its intensity rises from INDIVIDUAL-GROUNDED pressures between two neighbouring
// realms and is tracked here so the chronicle can name "war". The actual killing
// is done by individuals (the living world turns a hot war into hostile actions
// under allegiance + aggression genes); this module only tracks the pair-state,
// decides escalation/resolution, and emits events.
//
// TENSION is a weighted blend of three owner-confirmed triggers, each tunable:
//   - resource scarcity / Malthusian pressure at the shared border,
//   - ideological distance between the realms' dominant faiths,
//   - inherited clan feud rivalry across the realms (Phase-2 rivalry).
// Only NEIGHBOURING realms (territories close enough to contest) build tension.
//
// Escalation ladder (per pair): peace -> borderTension -> raid -> war -> (end).
// Resolution: a war ends by one side's exhaustion/attrition (victory), by mutual
// exhaustion, or by cooling tension (peace). Everything is deterministic and
// folded into the world hash (ADR-0002).

import type { Hasher } from '../engine/hash.js';

/** The escalation phase of a polity-pair relation. */
export enum WarPhase {
  /** No active hostility. */
  Peace = 0,
  /** Border friction building (skirmishing risk). */
  BorderTension = 1,
  /** Active raids/skirmishes (deaths possible, not yet total war). */
  Raid = 2,
  /** Open war between the realms (sustained killing, sacking, conquest). */
  War = 3,
}

/** The outcome recorded when a war ends. */
export enum WarOutcome {
  /** Still ongoing. */
  None = 0,
  /** One realm prevailed (attacker/defender broken). */
  Victory = 1,
  /** Both realms spent; the war petered out. */
  Exhaustion = 2,
  /** Tension cooled; the realms made peace. */
  Peace = 3,
}

/** A tracked relation between two polity ids (keyed a<b). */
export interface WarRelation {
  /** Stable relation id (for the nation page + chronicle lookup). */
  readonly id: number;
  readonly a: number;
  readonly b: number;
  /** Accumulated tension in ~[0,few]. */
  tension: number;
  /** Current escalation phase. */
  phase: WarPhase;
  /** Cumulative "war effort" spent by each side (attrition / exhaustion proxy). */
  effortA: number;
  effortB: number;
  /** Deaths attributed to this conflict (for the chronicle + exhaustion). */
  casualties: number;
  /** The tick the current phase was entered (for min-duration + narration). */
  phaseSinceTick: number;
  /** The tick war was declared (phase reached War), or -1. */
  declaredTick: number;
  /** The recorded outcome once ended (None while ongoing). */
  outcome: WarOutcome;
  /** The winning polity id if a Victory, else -1. */
  winner: number;
  /** The last initiation gate (Slice 2b) read for this pair, in [0,1]: the
   * militance/doctrine war-willingness that gates raid/war escalation. */
  initiationGate: number;
}

/** A war event the conflict layer produces for the chronicler to narrate. */
export interface WarEvent {
  readonly kind: WarEventKind;
  readonly relationId: number;
  readonly polityId: number;
  readonly otherPolityId: number;
  /** A representative being slot (a combatant/hero), or -1. */
  readonly subjectSlot: number;
  readonly polityName: string;
  readonly otherPolityName: string;
  /** For a hero/champion event, the being's name, else ''. */
  readonly subjectName: string;
  /** Casualty count or effort, for flavour. */
  readonly size: number;
}

export type WarEventKind =
  | 'borderTension' // friction began at the border
  | 'raid' // a raid/skirmish broke out
  | 'warDeclared' // open war between realms
  | 'hero' // a champion distinguished themselves in battle
  | 'conquest' // a realm sacked/seized a settlement in war
  | 'warEnded'; // the war ended (outcome in payload)

/** Per-pair trigger inputs the living world supplies each conflict cadence. */
export interface PairPressure {
  readonly a: number;
  readonly b: number;
  /** Whether the realms' territories are close enough to contest (neighbours). */
  readonly neighbouring: boolean;
  /** Resource scarcity / Malthusian pressure at the shared border, in [0,1]. */
  readonly scarcity: number;
  /** Ideological distance between dominant faiths, in [0,1]. */
  readonly ideologicalDistance: number;
  /** Inherited clan feud rivalry across the realms, in [0,1] (normalised). */
  readonly feud: number;
  /** INITIATION GATE in [0,1] (Slice 2b, ADR-0018): the MAX over the two realms'
   * militance/doctrine war-willingness — how readily this pair would turn pressure
   * into an ACTUAL raid/declaration. A pacifist/aislacionista/mercantil pair → ~0
   * (rarely initiates, only defends); a militant/expansionista/zelote pair → ~1
   * (escalates readily). It scales the offensive tension gain AND gates crossing
   * into Raid/War, so belief/doctrine strongly weight whether pressure becomes war. */
  readonly initiationGate: number;
}

/** Snapshot inputs the conflict layer reads per recomputation. */
export interface WarInputs {
  /** Per-pair pressures for all currently-neighbouring polity pairs. */
  readonly pressures: readonly PairPressure[];
  /** Live polity ids (to prune relations whose realms vanished). */
  readonly livePolities: ReadonlySet<number>;
  /** A polity's display name (for the chronicle). */
  readonly polityName: (polityId: number) => string;
  readonly tick: number;
}

/** Tunables the conflict layer needs (subset of WorldConfig). The three trigger
 * weights are the owner-confirmed knobs: scarcity + faith distance + feud. */
export interface WarConfig {
  /** Weight of resource scarcity in the tension increment. */
  readonly warScarcityWeight: number;
  /** Weight of ideological distance in the tension increment. */
  readonly warIdeologyWeight: number;
  /** Weight of inherited clan feud in the tension increment. */
  readonly warFeudWeight: number;
  /** Per-cadence tension gain scale (multiplies the weighted blend). */
  readonly warTensionGain: number;
  /** Tension retention per cadence when a pair is calm (decay). */
  readonly warTensionRetain: number;
  /** Tension thresholds for each escalation step. */
  readonly borderTensionThreshold: number;
  readonly raidThreshold: number;
  readonly warThreshold: number;
  /** Min ticks in a phase before it can de-escalate (prevents flicker). */
  readonly warMinPhaseTicks: number;
  /** War effort accrued per cadence while at war (drives exhaustion). */
  readonly warEffortPerCadence: number;
  /** Total effort (both sides) above which a war ends by exhaustion. */
  readonly warExhaustionEffort: number;
  /** Effort imbalance ratio above which the stronger side wins (victory). */
  readonly warVictoryRatio: number;
  /** Tension below which an active war/raid cools to peace. */
  readonly warPeaceThreshold: number;
  /** Minimum initiation gate (Slice 2b) required to cross into Raid, then War.
   * Below this a pair builds border tension (defensive friction) but will not
   * escalate to offensive raids/war — the pacifist/aislacionista "defend-only"
   * behaviour. A floor on how placid a realm can be before it simply won't start. */
  readonly warInitiationGateRaid: number;
  readonly warInitiationGateWar: number;
  /** Multiplier applied to the OFFENSIVE share of the tension gain by the
   * initiation gate (so a bellicose pair's tension climbs faster). The remaining
   * (1-this) fraction of the gain is "defensive" friction that accrues regardless
   * (a besieged pacifist realm still feels border tension). */
  readonly warGateTensionWeight: number;
}

/** A hot pair the living world should turn into individual hostilities. */
export interface HotWar {
  readonly relationId: number;
  readonly a: number;
  readonly b: number;
  readonly phase: WarPhase;
  /** Intensity in [0,1]: scales how many hostile actions / casualties occur. */
  readonly intensity: number;
}

/**
 * The war registry: owns the tracked polity-pair relations + the escalation and
 * resolution logic. Recomputed on the conflict cadence from fresh pair pressures;
 * the living world reads {@link hotWars} to drive individual hostilities, and
 * reports casualties back via {@link recordCasualty}.
 */
export class WarRegistry {
  private relations: WarRelation[] = [];
  private nextId = 0;
  private readonly config: WarConfig;

  constructor(config: WarConfig) {
    this.config = config;
  }

  /** The current tracked relations (ascending by a,b). */
  get all(): readonly WarRelation[] {
    return this.relations;
  }

  /** The relations currently at raid/war, as hot pairs for the living world. */
  get hotWars(): HotWar[] {
    const out: HotWar[] = [];
    for (const r of this.relations) {
      if (r.phase === WarPhase.Raid || r.phase === WarPhase.War) {
        const intensity = r.phase === WarPhase.War ? 1 : 0.45;
        out.push({ relationId: r.id, a: r.a, b: r.b, phase: r.phase, intensity });
      }
    }
    return out;
  }

  /** Look up a relation by id. */
  relationById(id: number): WarRelation | undefined {
    for (const r of this.relations) if (r.id === id) return r;
    return undefined;
  }

  /** The active relations (phase > Peace) a polity is involved in. */
  relationsOf(polityId: number): WarRelation[] {
    return this.relations.filter(
      (r) => (r.a === polityId || r.b === polityId) && r.phase > WarPhase.Peace,
    );
  }

  /**
   * Record a casualty attributed to a war relation (fed back by the living world
   * when a being dies in a hot war). Increments the losing side's... actually
   * both sides' effort is tracked separately via {@link addEffort}; here we just
   * bump the casualty count used for exhaustion + narration.
   */
  recordCasualty(relationId: number, count = 1): void {
    const r = this.relationById(relationId);
    if (r !== undefined) r.casualties += count;
  }

  /** Add war effort to one side of a relation (attrition the living world spends). */
  addEffort(relationId: number, side: number, amount: number): void {
    const r = this.relationById(relationId);
    if (r === undefined) return;
    if (side === r.a) r.effortA += amount;
    else if (side === r.b) r.effortB += amount;
  }

  /**
   * Recompute the escalation of all tracked relations from fresh pair pressures.
   * Returns the war events produced (tension/raid/declaration/end/conquest).
   * Deterministic given (inputs).
   */
  recompute(inputs: WarInputs): WarEvent[] {
    const events: WarEvent[] = [];
    const c = this.config;

    // Index existing relations by (a,b).
    const byKey = new Map<number, WarRelation>();
    for (const r of this.relations) byKey.set(pairKey(r.a, r.b), r);

    // 1. Apply pressures: build/decay tension for every neighbouring pair.
    for (const p of inputs.pressures) {
      const lo = Math.min(p.a, p.b);
      const hi = Math.max(p.a, p.b);
      if (lo === hi) continue;
      if (!inputs.livePolities.has(lo) || !inputs.livePolities.has(hi)) continue;
      const key = pairKey(lo, hi);
      let rel = byKey.get(key);
      if (rel === undefined) {
        // Only create a relation for a pair that is actually contesting (a
        // neighbouring pair with some pressure): a distant pair with no prior
        // relation never spawns an ephemeral one (which would churn ids and be
        // pruned the same cadence).
        if (!p.neighbouring) continue;
        rel = {
          id: this.nextId++,
          a: lo,
          b: hi,
          tension: 0,
          phase: WarPhase.Peace,
          effortA: 0,
          effortB: 0,
          casualties: 0,
          phaseSinceTick: inputs.tick,
          declaredTick: -1,
          outcome: WarOutcome.None,
          winner: -1,
          initiationGate: 0,
        };
        byKey.set(key, rel);
        this.relations.push(rel);
      }
      if (p.neighbouring) {
        // The weighted blend of the three owner-confirmed triggers.
        const blend =
          c.warScarcityWeight * p.scarcity +
          c.warIdeologyWeight * p.ideologicalDistance +
          c.warFeudWeight * p.feud;
        // Slice 2b (ADR-0018): belief/doctrine strongly weight whether pressure
        // becomes war. The gain splits into a DEFENSIVE part (always accrues — a
        // pacifist realm still feels friction at a pressed border) and an
        // OFFENSIVE part scaled by the pair's initiation gate (militance +
        // doctrine). A bellicose pair's tension climbs much faster than a placid
        // one under the SAME scarcity/feud/ideology pressure.
        const gate = clamp01(p.initiationGate);
        const offensive = c.warGateTensionWeight * gate;
        const defensive = 1 - c.warGateTensionWeight;
        rel.tension += c.warTensionGain * blend * (defensive + offensive);
        rel.initiationGate = gate;
      } else {
        rel.tension *= c.warTensionRetain;
      }
    }

    // 2. Decay tension for relations with no pressure this cadence (not listed).
    const pressured = new Set<number>();
    for (const p of inputs.pressures)
      pressured.add(pairKey(Math.min(p.a, p.b), Math.max(p.a, p.b)));
    for (const r of this.relations) {
      if (!pressured.has(pairKey(r.a, r.b))) r.tension *= c.warTensionRetain;
    }

    // 3. Escalate / de-escalate each relation (edge-triggered events). Also
    //    accrue war effort and resolve DECLARED wars by victory/exhaustion/peace.
    for (const r of this.relations) {
      if (!inputs.livePolities.has(r.a) || !inputs.livePolities.has(r.b)) continue;
      const nameA = inputs.polityName(r.a);
      const nameB = inputs.polityName(r.b);

      // Accrue effort while actively fighting (raid/war) — drives exhaustion.
      if (r.phase === WarPhase.Raid || r.phase === WarPhase.War) {
        r.effortA += c.warEffortPerCadence;
        r.effortB += c.warEffortPerCadence;
      }

      // Escalation upward on rising tension. At most one step per cadence; the
      // phase just entered is resolved only on a LATER cadence (its own
      // min-duration is measured from this tick), so a war cannot be declared
      // and ended in the same cadence.
      // Slice 2b (ADR-0018): crossing into OFFENSIVE phases (raid, open war)
      // requires the pair's initiation gate to clear a threshold — the aggressor
      // realm's militance + doctrine must actually sanction striking first. Border
      // tension (defensive friction) is NOT gated, so a pacifist realm under
      // pressure still bristles at its border but refuses to raid/declare.
      if (r.phase === WarPhase.Peace && r.tension >= c.borderTensionThreshold) {
        this.enterPhase(r, WarPhase.BorderTension, inputs.tick);
        events.push(this.event('borderTension', r, nameA, nameB));
        continue;
      } else if (
        r.phase === WarPhase.BorderTension &&
        r.tension >= c.raidThreshold &&
        r.initiationGate >= c.warInitiationGateRaid
      ) {
        this.enterPhase(r, WarPhase.Raid, inputs.tick);
        events.push(this.event('raid', r, nameA, nameB));
        continue;
      } else if (
        r.phase === WarPhase.Raid &&
        r.tension >= c.warThreshold &&
        r.initiationGate >= c.warInitiationGateWar
      ) {
        this.enterPhase(r, WarPhase.War, inputs.tick);
        r.declaredTick = inputs.tick;
        events.push(this.event('warDeclared', r, nameA, nameB));
        continue;
      }

      // `inPhaseFor` is read AFTER the escalation block (which may continue), so
      // it always reflects time spent in the CURRENT phase (ADR-0014).
      const inPhaseFor = inputs.tick - r.phaseSinceTick;
      const minPassed = inPhaseFor >= c.warMinPhaseTicks;

      // Resolution applies ONLY to a DECLARED war (phase War): a war that ends
      // was first declared, so warDeclared/warEnded always pair up.
      if (r.phase === WarPhase.War && minPassed) {
        const totalEffort = r.effortA + r.effortB;
        const strong = Math.max(r.effortA, r.effortB);
        const weak = Math.max(1e-6, Math.min(r.effortA, r.effortB));
        // Victory: a decisive effort imbalance once enough has been spent.
        if (totalEffort >= c.warExhaustionEffort * 0.5 && strong / weak >= c.warVictoryRatio) {
          r.winner = r.effortA >= r.effortB ? r.a : r.b;
          this.endWar(r, WarOutcome.Victory, inputs.tick);
          events.push(this.endEvent(r, nameA, nameB));
          continue;
        }
        // Exhaustion: both sides spent.
        if (totalEffort >= c.warExhaustionEffort) {
          this.endWar(r, WarOutcome.Exhaustion, inputs.tick);
          events.push(this.endEvent(r, nameA, nameB));
          continue;
        }
        // Peace: tension cooled below the floor.
        if (r.tension <= c.warPeaceThreshold) {
          this.endWar(r, WarOutcome.Peace, inputs.tick);
          events.push(this.endEvent(r, nameA, nameB));
          continue;
        }
      }

      // De-escalate a RAID back to border tension if it cools (never narrated as
      // a "war ended" — it was never a declared war).
      if (r.phase === WarPhase.Raid && r.tension <= c.warPeaceThreshold && minPassed) {
        this.enterPhase(r, WarPhase.BorderTension, inputs.tick);
        continue;
      }
      // De-escalate border tension back to peace if it cools.
      if (r.phase === WarPhase.BorderTension && r.tension <= c.warPeaceThreshold && minPassed) {
        this.enterPhase(r, WarPhase.Peace, inputs.tick);
      }
    }

    // 4. Prune. A relation whose polity vanished is dropped — but if it was an
    //    ACTIVE war/raid, narrate its end first (by exhaustion) so every declared
    //    war resolves on-screen rather than silently disappearing when a realm
    //    re-forms under a new identity.
    const survivors: WarRelation[] = [];
    for (const r of this.relations) {
      const alive = inputs.livePolities.has(r.a) && inputs.livePolities.has(r.b);
      if (alive) {
        if (r.phase > WarPhase.Peace || r.tension > 0.05) survivors.push(r);
        continue;
      }
      if (r.phase === WarPhase.War || r.phase === WarPhase.Raid) {
        const nameA = inputs.polityName(r.a) || r.a.toString();
        const nameB = inputs.polityName(r.b) || r.b.toString();
        this.endWar(r, WarOutcome.Exhaustion, inputs.tick);
        events.push(this.endEvent(r, nameA, nameB));
      }
    }
    this.relations = survivors;

    return events;
  }

  /** A champion/hero event in a hot war (edge-triggered by the living world). */
  hero(relationId: number, slot: number, name: string): WarEvent | null {
    const r = this.relationById(relationId);
    if (r === undefined) return null;
    return {
      kind: 'hero',
      relationId: r.id,
      polityId: r.a,
      otherPolityId: r.b,
      subjectSlot: slot,
      polityName: '',
      otherPolityName: '',
      subjectName: name,
      size: r.casualties,
    };
  }

  /** A conquest event: a settlement sacked/seized in war (narrated by the war
   * layer; the settlement layer records the actual sack). */
  conquest(relationId: number, aggressorPolity: number, defenderPolity: number): WarEvent | null {
    const r = this.relationById(relationId);
    if (r === undefined) return null;
    return {
      kind: 'conquest',
      relationId: r.id,
      polityId: aggressorPolity,
      otherPolityId: defenderPolity,
      subjectSlot: -1,
      polityName: '',
      otherPolityName: '',
      subjectName: '',
      size: r.casualties,
    };
  }

  /** Fold the war state into a hasher (deterministic order). */
  hashInto(hasher: Hasher): void {
    const sorted = this.relations.slice().sort((x, y) => (x.a !== y.a ? x.a - y.a : x.b - y.b));
    hasher.writeUint32(sorted.length >>> 0);
    for (const r of sorted) {
      hasher.writeUint32(r.a >>> 0);
      hasher.writeUint32(r.b >>> 0);
      hasher.writeUint32(r.phase >>> 0);
      hasher.writeUint32(Math.round(r.tension * 1000) >>> 0);
      hasher.writeUint32(Math.round(r.effortA) >>> 0);
      hasher.writeUint32(Math.round(r.effortB) >>> 0);
      hasher.writeUint32(r.casualties >>> 0);
      hasher.writeUint32(r.outcome >>> 0);
      hasher.writeUint32((r.winner + 1) >>> 0);
      hasher.writeUint32(Math.round(r.initiationGate * 1000) >>> 0);
    }
  }

  /** Clear everything (dispose / new world). */
  clear(): void {
    this.relations = [];
    this.nextId = 0;
  }

  // --- Internals -------------------------------------------------------------

  private enterPhase(r: WarRelation, phase: WarPhase, tick: number): void {
    r.phase = phase;
    r.phaseSinceTick = tick;
  }

  private endWar(r: WarRelation, outcome: WarOutcome, tick: number): void {
    r.outcome = outcome;
    r.phase = WarPhase.Peace;
    r.phaseSinceTick = tick;
    // A resolved war releases its tension so the pair can rest before any relapse.
    r.tension = 0;
    // Effort banks down so a future war starts fresh.
    r.effortA = 0;
    r.effortB = 0;
  }

  private event(kind: WarEventKind, r: WarRelation, nameA: string, nameB: string): WarEvent {
    return {
      kind,
      relationId: r.id,
      polityId: r.a,
      otherPolityId: r.b,
      subjectSlot: -1,
      polityName: nameA,
      otherPolityName: nameB,
      subjectName: '',
      size: r.casualties,
    };
  }

  private endEvent(r: WarRelation, nameA: string, nameB: string): WarEvent {
    // The winner's name leads when there is one, so victory reads clearly.
    const winnerName = r.winner === r.a ? nameA : r.winner === r.b ? nameB : nameA;
    const loserName = r.winner === r.a ? nameB : r.winner === r.b ? nameA : nameB;
    return {
      kind: 'warEnded',
      relationId: r.id,
      polityId: r.winner >= 0 ? r.winner : r.a,
      otherPolityId: r.winner === r.a ? r.b : r.winner === r.b ? r.a : r.b,
      subjectSlot: -1,
      polityName: winnerName,
      otherPolityName: loserName,
      subjectName: outcomeKey(r.outcome),
      size: r.casualties,
    };
  }
}

/** Clamp to [0,1]. */
function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** A stable key for an unordered polity pair (a<b packed into one number). */
function pairKey(a: number, b: number): number {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return lo * 100003 + hi;
}

/** A stable English key for a war outcome (the grammar maps it to Spanish). */
export function outcomeKey(outcome: WarOutcome): string {
  switch (outcome) {
    case WarOutcome.Victory:
      return 'victory';
    case WarOutcome.Exhaustion:
      return 'exhaustion';
    case WarOutcome.Peace:
      return 'peace';
    default:
      return '';
  }
}
