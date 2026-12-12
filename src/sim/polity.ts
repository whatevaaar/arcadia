// Arcadia — the civilization layer: polities (nations) as DERIVED federations of
// clans (Phase 4). Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (ADR-0008).
//
// Polities are NEVER agents (ADR-0007). A polity is a DERIVED federation of clans:
// clans federate when they are ALLIED — pulled together by shared faith (belief
// proximity), inter-clan affinity/kinship, and/or a common rival — past a cohesion
// threshold. This module recomputes polities each polity cadence from the current
// clans + their pairwise alliance strengths, then:
//   - runs a deterministic union-find over clan-clan alliances above a threshold to
//     form federations (connected components of allied clans of >= minClans);
//   - matches new federations to the previous polities by member-clan overlap so a
//     polity keeps a stable id/name/banner/founding across recomputations (identity
//     continuity, ADR-0007) instead of flickering;
//   - derives each polity's attributes (name via culturegen, banner/emblem sigil
//     params, member clans, capital settlement, territory centroid + radius,
//     population, dominant faith, ruler = most prominent member);
//   - emits chronicle events for formation / clan joining / clan leaving / union /
//     fracture / collapse.
//
// Everything here is a pure function of derived clan/faith state + the seeded RNG,
// run on a sub-cadence; the whole thing is folded into the world hash (ADR-0002).

import type { Hasher } from '../engine/hash.js';
import type { Rng } from '../engine/prng.js';
import { sqrt } from '../engine/sim-math.js';
import { jaccard } from './society.js';

/** The number of distinguishable polity hues (golden-angle spread, offset). */
const HUE_GOLDEN_STEP = 137.508;
/** Offset so polity banner hues do not collide with clan/ideology hues at same id. */
const HUE_OFFSET = 97;

/**
 * A banner/emblem for a polity: deterministic sigil parameters derived from the
 * polity id (culturegen name + these numeric fields fully define the emblem, so
 * the renderer can draw a reproducible heraldic mark). Pure data (ADR-0004).
 */
export interface Banner {
  /** Primary (field) hue in [0,360). */
  readonly hue: number;
  /** Secondary (charge) hue in [0,360). */
  readonly accentHue: number;
  /** Sigil shape index (0..N): a small catalogue the renderer draws. */
  readonly sigil: number;
  /** Division pattern index (0..M): per/fess/pale/quarterly etc. */
  readonly division: number;
}

/** A derived polity (nation): an id + member clans + attributes from its members. */
export interface Polity {
  /** Stable polity id (carried across recomputations by identity matching). */
  readonly id: number;
  /** Display name (culturegen), stable with the id. */
  readonly name: string;
  /** The deterministic banner/emblem (stable with the id). */
  readonly banner: Banner;
  /** Member clan ids, ascending (deterministic). */
  memberClans: number[];
  /** Territory centroid (population-weighted mean of member clan centroids). */
  centroidX: number;
  centroidY: number;
  /** Territory radius (spans the member clans' territories). */
  radius: number;
  /** Total population (sum of member clan sizes). */
  population: number;
  /** The dominant faith (ideology id) across the realm, or -1. */
  dominantFaith: number;
  /** The dominant faith's name (denormalised for the chronicle), or ''. */
  dominantFaithName: string;
  /** The ruler being slot (most prominent member), or -1. */
  rulerSlot: number;
  /** The ruler's name at the last recompute (for the page), or ''. */
  rulerName: string;
  /** The capital settlement id (densest/most enduring), or -1. */
  capitalSettlement: number;
  /** The capital's display name (denormalised), or ''. */
  capitalName: string;
  /** Founding tick (when this identity first appeared). */
  readonly foundedTick: number;
  /** The culture id that seeded the name's sound. */
  readonly cultureId: number;
  /** Population history samples (tick, population) for the nation-page curve. */
  readonly populationHistory: { tick: number; population: number }[];
  /** Wars this polity has been involved in (ids), for the page (bounded). */
  readonly warHistory: number[];
}

/** A polity event the civilization layer produces for the chronicler to narrate. */
export interface PolityEvent {
  readonly kind: PolityEventKind;
  /** Primary polity id. */
  readonly polityId: number;
  /** Secondary polity id (union), or -1. */
  readonly otherPolityId: number;
  /** A representative member being slot (ruler/founder), or -1. */
  readonly subjectSlot: number;
  readonly polityName: string;
  readonly otherPolityName: string;
  /** The subject being's name (ruler), or ''. */
  readonly subjectName: string;
  /** A member-clan count or population, for flavour. */
  readonly size: number;
}

export type PolityEventKind =
  | 'founded' // a new nation federated from allied clans
  | 'clanJoined' // a clan joined an existing realm
  | 'clanLeft' // a clan broke away from a realm
  | 'union' // two realms merged into one
  | 'fractured' // a realm split into two
  | 'collapsed' // a realm dissolved (lost cohesion / members)
  | 'crowned'; // a new ruler rose (the prominent member changed)

/** A pairwise alliance strength between two clan ids (for federation). */
export interface ClanAlliance {
  readonly a: number;
  readonly b: number;
  /** Alliance strength in ~[0,1+]: faith proximity + affinity + common rival. */
  readonly strength: number;
}

/** Snapshot inputs the polity layer reads per recomputation (pure projection). */
export interface PolityInputs {
  /** Live clan ids, ascending. */
  readonly clanIds: readonly number[];
  /** A clan's member count (population contribution). */
  readonly clanSize: (clanId: number) => number;
  /** A clan's territory centroid. */
  readonly clanCentroidX: (clanId: number) => number;
  readonly clanCentroidY: (clanId: number) => number;
  readonly clanRadius: (clanId: number) => number;
  /** A clan's dominant culture id (for the realm's name sound). */
  readonly clanCulture: (clanId: number) => number;
  /** A clan's dominant faith (ideology id), or -1. */
  readonly clanFaith: (clanId: number) => number;
  /** A faith's display name (for the realm's dominant-faith label). */
  readonly faithName: (ideologyId: number) => string;
  /** Pairwise alliance strengths above zero (keyed a<b), any order. */
  readonly alliances: readonly ClanAlliance[];
  /** The most prominent member being of a set of clans (ruler), slot + name. */
  readonly rulerOf: (clanIds: readonly number[]) => { slot: number; name: string };
  /** The capital settlement for a set of clans: densest/most enduring, id + name. */
  readonly capitalOf: (clanIds: readonly number[]) => { id: number; name: string };
  /** A fork of the master RNG for this recomputation (naming tie-breaks). */
  readonly rng: Rng;
  /** Build a stable polity name for a brand-new id (uses culturegen). */
  readonly namePolity: (polityId: number, cultureId: number) => string;
  readonly tick: number;
}

/** Tunables the polity layer needs (subset of WorldConfig). */
export interface PolityConfig {
  /** Alliance strength above which two clans are considered federated. */
  readonly polityAllianceThreshold: number;
  /** Minimum member clans for a federation to be a named polity (>=2). */
  readonly polityMinClans: number;
  /** Jaccard overlap (over member clans) above which a new federation inherits
   * a previous polity's identity (identity continuity, ADR-0007). */
  readonly polityContinuityJaccard: number;
  /** Max population-history samples retained per polity (nation-page curve). */
  readonly polityHistoryCap: number;
}

/**
 * The polity registry: owns the current polities and the identity-continuity
 * logic. Recomputed on the polity cadence from fresh clan alliances; between
 * recomputations the current polities are the cached derived view individuals
 * read (ADR-0007).
 */
export class PolityRegistry {
  private polities: Polity[] = [];
  private nextId = 0;
  private readonly config: PolityConfig;
  /** polityOfClan[clanId] = the polity id a clan belongs to, or -1. */
  private readonly polityOfClan = new Map<number, number>();

  constructor(config: PolityConfig) {
    this.config = config;
  }

  /** The current polities (derived view), ascending by id. */
  get all(): readonly Polity[] {
    return this.polities;
  }

  /** The polity id a clan belongs to, or -1 if unaffiliated. */
  polityIdOfClan(clanId: number): number {
    return this.polityOfClan.get(clanId) ?? -1;
  }

  /** Look up a polity by id, or undefined. */
  polityById(id: number): Polity | undefined {
    for (const p of this.polities) if (p.id === id) return p;
    return undefined;
  }

  /**
   * Recompute polities from fresh clan alliances. Returns the polity events
   * produced (formation/join/leave/union/fracture/collapse/crowned) for the
   * chronicle. Deterministic given (inputs).
   */
  recompute(inputs: PolityInputs): PolityEvent[] {
    const events: PolityEvent[] = [];

    // 1. Federate: union-find over clan-clan alliances above the threshold. Only
    //    clans that currently exist can federate. Deterministic (ascending ids).
    const liveClans = [...inputs.clanIds].sort((p, q) => p - q);
    const parent = new Map<number, number>();
    for (const c of liveClans) parent.set(c, c);
    const find = (x: number): number => {
      let root = x;
      while ((parent.get(root) ?? root) !== root) root = parent.get(root) ?? root;
      // Path-compress for stability + speed.
      let cur = x;
      while (cur !== root) {
        const next = parent.get(cur) ?? cur;
        parent.set(cur, root);
        cur = next;
      }
      return root;
    };
    const union = (x: number, y: number): void => {
      const rx = find(x);
      const ry = find(y);
      if (rx === ry) return;
      // Lower id becomes the root (deterministic).
      if (rx < ry) parent.set(ry, rx);
      else parent.set(rx, ry);
    };
    // Sort alliances deterministically (ascending a, then b) before unioning so
    // the union order — and thus the path-compression state — is reproducible.
    const sortedAlliances = inputs.alliances
      .filter((al) => al.strength >= this.config.polityAllianceThreshold)
      .slice()
      .sort((x, y) => (x.a !== y.a ? x.a - y.a : x.b - y.b));
    for (const al of sortedAlliances) {
      if (parent.has(al.a) && parent.has(al.b)) union(al.a, al.b);
    }

    // 2. Group clans by federation root (ascending root, ascending clan).
    const byRoot = new Map<number, number[]>();
    for (const c of liveClans) {
      const r = find(c);
      let arr = byRoot.get(r);
      if (arr === undefined) {
        arr = [];
        byRoot.set(r, arr);
      }
      arr.push(c);
    }
    // Candidate federations: components with >= minClans allied clans.
    const candidates: number[][] = [];
    for (const root of [...byRoot.keys()].sort((p, q) => p - q)) {
      const clans = (byRoot.get(root) as number[]).slice().sort((p, q) => p - q);
      if (clans.length >= this.config.polityMinClans) candidates.push(clans);
    }

    // 3. Identity continuity: match each candidate to the best-overlapping prev
    //    polity by Jaccard over MEMBER CLANS. Inherit id/name/banner/founding if
    //    overlap exceeds the threshold; otherwise it is a NEW polity.
    const prevById = new Map<number, Polity>();
    for (const p of this.polities) prevById.set(p.id, p);

    interface Matched {
      clans: number[];
      matchedPrevId: number; // -1 if new
      bestJaccard: number;
    }
    const matched: Matched[] = [];
    for (const clans of candidates) {
      let bestId = -1;
      let bestJ = 0;
      for (const prev of this.polities) {
        const j = jaccard(clans, prev.memberClans);
        if (j > bestJ) {
          bestJ = j;
          bestId = prev.id;
        }
      }
      const inherit = bestJ >= this.config.polityContinuityJaccard && bestId >= 0;
      matched.push({ clans, matchedPrevId: inherit ? bestId : -1, bestJaccard: bestJ });
    }

    // Resolve contested inheritance: if two candidates matched the same prev id,
    // the greater-Jaccard one keeps it; the other becomes NEW (a fracture).
    const byPrev = new Map<number, number>();
    for (let i = 0; i < matched.length; i++) {
      const m = matched[i] as Matched;
      if (m.matchedPrevId < 0) continue;
      const existing = byPrev.get(m.matchedPrevId);
      if (existing === undefined) {
        byPrev.set(m.matchedPrevId, i);
      } else {
        const other = matched[existing] as Matched;
        if (m.bestJaccard > other.bestJaccard) {
          other.matchedPrevId = -1;
          byPrev.set(m.matchedPrevId, i);
        } else {
          m.matchedPrevId = -1;
        }
      }
    }

    // 4. Build the new polity list.
    const newPolities: Polity[] = [];
    const usedPrev = new Set<number>();
    for (const m of matched) {
      const prev = m.matchedPrevId >= 0 ? prevById.get(m.matchedPrevId) : undefined;
      const seedClan = m.clans[0] as number;
      const cultureId = inputs.clanCulture(seedClan);
      let polity: Polity;
      if (prev !== undefined) {
        usedPrev.add(prev.id);
        polity = {
          id: prev.id,
          name: prev.name,
          banner: prev.banner,
          memberClans: m.clans,
          centroidX: 0,
          centroidY: 0,
          radius: 0,
          population: 0,
          dominantFaith: -1,
          dominantFaithName: '',
          rulerSlot: prev.rulerSlot,
          rulerName: prev.rulerName,
          capitalSettlement: prev.capitalSettlement,
          capitalName: prev.capitalName,
          foundedTick: prev.foundedTick,
          cultureId: prev.cultureId,
          populationHistory: prev.populationHistory,
          warHistory: prev.warHistory,
        };
      } else {
        const id = this.nextId++;
        polity = {
          id,
          name: inputs.namePolity(id, cultureId),
          banner: bannerForPolity(id),
          memberClans: m.clans,
          centroidX: 0,
          centroidY: 0,
          radius: 0,
          population: 0,
          dominantFaith: -1,
          dominantFaithName: '',
          rulerSlot: -1,
          rulerName: '',
          capitalSettlement: -1,
          capitalName: '',
          foundedTick: inputs.tick,
          cultureId,
          populationHistory: [],
          warHistory: [],
        };
      }
      this.deriveAttributes(polity, inputs, events);
      newPolities.push(polity);
    }

    // 5. Union / fracture detection (member-clan deltas vs previous realms).
    events.push(...this.detectUnionsAndFractures(this.polities, newPolities));

    // 6. Formation events for brand-new polities (not inherited, not a union
    //    target). Also narrate clans joining/leaving surviving realms.
    const unionTargets = new Set(events.filter((e) => e.kind === 'union').map((e) => e.polityId));
    for (const polity of newPolities) {
      const isInherited = usedPrev.has(polity.id) && prevById.has(polity.id);
      if (!isInherited && !unionTargets.has(polity.id)) {
        events.push({
          kind: 'founded',
          polityId: polity.id,
          otherPolityId: -1,
          subjectSlot: polity.rulerSlot,
          polityName: polity.name,
          otherPolityName: '',
          subjectName: polity.rulerName,
          size: polity.memberClans.length,
        });
      } else if (isInherited) {
        // Narrate clans that joined/left a surviving realm.
        const prev = prevById.get(polity.id) as Polity;
        const prevSet = new Set(prev.memberClans);
        const nowSet = new Set(polity.memberClans);
        for (const c of polity.memberClans) {
          if (!prevSet.has(c)) {
            events.push({
              kind: 'clanJoined',
              polityId: polity.id,
              otherPolityId: -1,
              subjectSlot: polity.rulerSlot,
              polityName: polity.name,
              otherPolityName: '',
              subjectName: '',
              size: polity.memberClans.length,
            });
            break; // one line per recompute keeps the feed legible
          }
        }
        for (const c of prev.memberClans) {
          if (!nowSet.has(c)) {
            events.push({
              kind: 'clanLeft',
              polityId: polity.id,
              otherPolityId: -1,
              subjectSlot: -1,
              polityName: polity.name,
              otherPolityName: '',
              subjectName: '',
              size: polity.memberClans.length,
            });
            break;
          }
        }
        // Crowned: the ruler changed from the previous recompute (including the
        // FIRST ruler a realm gains after having had none).
        if (polity.rulerSlot >= 0 && polity.rulerSlot !== prev.rulerSlot) {
          events.push({
            kind: 'crowned',
            polityId: polity.id,
            otherPolityId: -1,
            subjectSlot: polity.rulerSlot,
            polityName: polity.name,
            otherPolityName: '',
            subjectName: polity.rulerName,
            size: polity.population,
          });
        }
      }
    }

    // 7. Collapse events: prev polities with no surviving identity that were NOT
    //    fractured (a fracture is narrated as a fracture, not a death).
    const fractureParents = new Set(
      events.filter((e) => e.kind === 'fractured').map((e) => e.polityId),
    );
    for (const prev of this.polities) {
      if (usedPrev.has(prev.id)) continue;
      if (fractureParents.has(prev.id)) continue;
      events.push({
        kind: 'collapsed',
        polityId: prev.id,
        otherPolityId: -1,
        subjectSlot: -1,
        polityName: prev.name,
        otherPolityName: '',
        subjectName: prev.rulerName,
        size: prev.population,
      });
    }

    // 8. Record population history (bounded) for the nation-page curve.
    for (const polity of newPolities) {
      polity.populationHistory.push({ tick: inputs.tick, population: polity.population });
      if (polity.populationHistory.length > this.config.polityHistoryCap) {
        polity.populationHistory.shift();
      }
    }

    // 9. Commit the new polity list (ascending id) and the clan->polity index.
    newPolities.sort((p, q) => p.id - q.id);
    this.polities = newPolities;
    this.polityOfClan.clear();
    for (const polity of this.polities) {
      for (const clanId of polity.memberClans) this.polityOfClan.set(clanId, polity.id);
    }

    return events;
  }

  /** Record that a polity took part in a war (for the nation page, bounded). */
  recordWar(polityId: number, warId: number): void {
    const p = this.polityById(polityId);
    if (p === undefined) return;
    if (!p.warHistory.includes(warId)) {
      p.warHistory.push(warId);
      if (p.warHistory.length > 16) p.warHistory.shift();
    }
  }

  /** Fold the polity state into a hasher (deterministic order) for world hash. */
  hashInto(hasher: Hasher): void {
    hasher.writeUint32(this.polities.length >>> 0);
    for (const p of this.polities) {
      hasher.writeUint32(p.id >>> 0);
      hasher.writeUint32(p.memberClans.length >>> 0);
      for (const c of p.memberClans) hasher.writeUint32(c >>> 0);
      hasher.writeUint32(Math.round(p.centroidX) >>> 0);
      hasher.writeUint32(Math.round(p.centroidY) >>> 0);
      hasher.writeUint32(p.population >>> 0);
      hasher.writeUint32((p.dominantFaith + 1) >>> 0);
      hasher.writeUint32((p.rulerSlot + 1) >>> 0);
      hasher.writeUint32((p.capitalSettlement + 1) >>> 0);
    }
  }

  /** Clear everything (dispose / new world). */
  clear(): void {
    this.polities = [];
    this.nextId = 0;
    this.polityOfClan.clear();
  }

  // --- Internals -------------------------------------------------------------

  /** Compute centroid, radius, population, dominant faith, ruler, capital. */
  private deriveAttributes(polity: Polity, inputs: PolityInputs, events: PolityEvent[]): void {
    const clans = polity.memberClans;
    let pop = 0;
    let wx = 0;
    let wy = 0;
    const faithWeight = new Map<number, number>();
    for (const clanId of clans) {
      const size = inputs.clanSize(clanId);
      pop += size;
      wx += inputs.clanCentroidX(clanId) * size;
      wy += inputs.clanCentroidY(clanId) * size;
      const faith = inputs.clanFaith(clanId);
      if (faith >= 0) faithWeight.set(faith, (faithWeight.get(faith) ?? 0) + size);
    }
    polity.population = pop;
    polity.centroidX = pop > 0 ? wx / pop : 0;
    polity.centroidY = pop > 0 ? wy / pop : 0;

    // Territory radius: spans the furthest member-clan rim from the centroid.
    let radius = 0;
    for (const clanId of clans) {
      const dx = inputs.clanCentroidX(clanId) - polity.centroidX;
      const dy = inputs.clanCentroidY(clanId) - polity.centroidY;
      const reach = sqrt(dx * dx + dy * dy) + inputs.clanRadius(clanId);
      if (reach > radius) radius = reach;
    }
    polity.radius = radius;

    // Dominant faith: the ideology holding the most realm population (ascending
    // id tiebreak). The realm "carries" that faith for the ideology page.
    let bestFaith = -1;
    let bestWeight = 0;
    for (const faith of [...faithWeight.keys()].sort((a, b) => a - b)) {
      const w = faithWeight.get(faith) ?? 0;
      if (w > bestWeight) {
        bestWeight = w;
        bestFaith = faith;
      }
    }
    polity.dominantFaith = bestFaith;
    polity.dominantFaithName = bestFaith >= 0 ? inputs.faithName(bestFaith) : '';

    // Ruler: the most prominent member being across the realm's clans. A change
    // of ruler on a surviving realm is narrated as "crowned" by the caller.
    const ruler = inputs.rulerOf(clans);
    polity.rulerSlot = ruler.slot;
    polity.rulerName = ruler.name;

    // Capital: the densest/most-enduring settlement in the realm's territory.
    const capital = inputs.capitalOf(clans);
    polity.capitalSettlement = capital.id;
    polity.capitalName = capital.name;
    void events;
  }

  /**
   * Compare previous and new member-clan sets to narrate unions and fractures.
   *   - UNION: a surviving/new realm whose member clans come substantially from
   *     >= 2 distinct previous realms that did not survive as that realm.
   *   - FRACTURE: a previous realm whose member clans landed in >= 2 new realms.
   * Heuristic and deterministic; at most one event per pairing.
   */
  private detectUnionsAndFractures(
    prev: readonly Polity[],
    next: readonly Polity[],
  ): PolityEvent[] {
    const events: PolityEvent[] = [];
    // clanId -> prev polity id.
    const prevOf = new Map<number, number>();
    for (const p of prev) for (const c of p.memberClans) prevOf.set(c, p.id);

    // Unions: a new realm drawing clans from >= 2 prior realms.
    for (const np of next) {
      const fromCounts = new Map<number, number>();
      for (const c of np.memberClans) {
        const pid = prevOf.get(c);
        if (pid !== undefined) fromCounts.set(pid, (fromCounts.get(pid) ?? 0) + 1);
      }
      const significant: number[] = [];
      for (const [pid, cnt] of [...fromCounts.entries()].sort((a, b) => a[0] - b[0])) {
        const prevPolity = prev.find((p) => p.id === pid);
        if (prevPolity === undefined) continue;
        const frac = cnt / Math.max(1, prevPolity.memberClans.length);
        if (frac >= 0.5) significant.push(pid);
      }
      if (significant.length >= 2) {
        const absorbedId = significant.find((id) => id !== np.id);
        const absorbed =
          absorbedId !== undefined ? prev.find((p) => p.id === absorbedId) : undefined;
        if (absorbed !== undefined) {
          events.push({
            kind: 'union',
            polityId: np.id,
            otherPolityId: absorbed.id,
            subjectSlot: np.rulerSlot,
            polityName: np.name,
            otherPolityName: absorbed.name,
            subjectName: np.rulerName,
            size: np.memberClans.length,
          });
        }
      }
    }

    // Fractures: a prev realm whose clans scattered into >= 2 new realms.
    const newOf = new Map<number, number>();
    for (const np of next) for (const c of np.memberClans) newOf.set(c, np.id);
    for (const pp of prev) {
      const toCounts = new Map<number, number>();
      for (const c of pp.memberClans) {
        const nid = newOf.get(c);
        if (nid !== undefined) toCounts.set(nid, (toCounts.get(nid) ?? 0) + 1);
      }
      const significant: number[] = [];
      for (const [nid, cnt] of [...toCounts.entries()].sort((a, b) => a[0] - b[0])) {
        const frac = cnt / Math.max(1, pp.memberClans.length);
        if (frac >= 0.3) significant.push(nid);
      }
      if (significant.length >= 2) {
        const splinterId = significant.find((id) => id !== pp.id);
        const splinter =
          splinterId !== undefined ? next.find((p) => p.id === splinterId) : undefined;
        if (splinter !== undefined) {
          events.push({
            kind: 'fractured',
            polityId: pp.id,
            otherPolityId: splinter.id,
            subjectSlot: splinter.rulerSlot,
            polityName: pp.name,
            otherPolityName: splinter.name,
            subjectName: '',
            size: pp.memberClans.length,
          });
        }
      }
    }

    return events;
  }
}

/**
 * A stable, deterministic banner/emblem for a polity id. The hue sequences use
 * the golden angle (well-spread, distinguishable), and the sigil/division are a
 * stable hash of the id into small catalogues the renderer knows how to draw.
 */
export function bannerForPolity(id: number): Banner {
  const hue = (HUE_OFFSET + id * HUE_GOLDEN_STEP) % 360;
  const accentHue = (hue + 150 + ((id * 53) % 60)) % 360;
  const sigil = ((id * 2654435761) >>> 0) % SIGIL_COUNT;
  const division = ((id * 40503) >>> 0) % DIVISION_COUNT;
  return { hue, accentHue, sigil, division };
}

/** The number of sigil shapes the renderer draws (kept small + legible). */
export const SIGIL_COUNT = 6;
/** The number of shield-division patterns the renderer draws. */
export const DIVISION_COUNT = 4;
