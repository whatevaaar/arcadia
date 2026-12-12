// Arcadia — the faith layer: ideologies as DERIVED views over individuals (Phase 3).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Ideologies are NEVER agents (ADR-0007). This module recomputes them each
// ideology cadence from belief-space clusters (density clustering, ADR-0013),
// then:
//   - matches new clusters to the previous ideologies by membership overlap so an
//     ideology keeps a stable id/name/founding/prophet across recomputations
//     (identity continuity, ADR-0007) instead of flickering;
//   - derives each ideology's attributes (name via culturegen, mean belief vector
//     + Spanish-derivable dogma tenets, adherents, mean conviction, prophet,
//     parent ideology for schisms, notable adherents);
//   - emits chronicle events for founding (faith born) / conversion (adherents
//     shifting) / schism (a cluster splitting into parent + sect) / extinction;
//   - strengthens an ideology when one of its notable adherents is MARTYRED
//     (crystallised memory → stronger faith), closing the Phase-1/2/3 loop.
//
// Everything here is a pure function of individual belief state + the seeded RNG,
// run on a sub-cadence; the whole thing is folded into the world hash (ADR-0002).

import type { Hasher } from '../engine/hash.js';
import type { Rng } from '../engine/prng.js';
import { BELIEF_AXES } from './beliefs-axes.js';
import type { BeliefCluster } from './beliefs.js';
import { jaccard } from './society.js';

/** The number of distinguishable ideology hues (golden-angle spread, offset). */
const HUE_GOLDEN_STEP = 137.508;
/** Offset so ideology hues do not collide with clan hues at the same id. */
const HUE_OFFSET = 47;

/** A derived ideology: an id + membership + attributes computed from adherents. */
export interface Ideology {
  /** Stable ideology id (carried across recomputations by identity matching). */
  readonly id: number;
  /** Display name (culturegen), stable with the id. */
  readonly name: string;
  /** Stable hue in [0,360) for the ideology mark/ring. */
  readonly hue: number;
  /** Adherent being slots, ascending (deterministic). */
  members: number[];
  /** Mean belief vector (the dogma signature), aligned to BELIEF_AXES. */
  meanBelief: number[];
  /** Mean conviction (zeal) of the adherents — the faith's fervour. */
  meanConviction: number;
  /** Internal belief variance (the schism-pressure signal). */
  variance: number;
  /** The prophet/founder slot (the high-conviction, extreme anchor), or -1. */
  prophetSlot: number;
  /** The prophet's name at founding (kept for the chronicle even after death). */
  prophetName: string;
  /** Founding tick (when this identity first appeared). */
  readonly foundedTick: number;
  /** The culture id that seeded the name's sound. */
  readonly cultureId: number;
  /** Parent ideology id (for a sect born of a schism), or -1. */
  readonly parentId: number;
  /** Adherent-count history samples (tick, size) for the ideology page curve. */
  readonly sizeHistory: { tick: number; size: number }[];
  /** Martyr names venerated by this faith (crystallised memory). */
  readonly martyrs: string[];
  /** A one-shot fervour bonus from recent martyrdom (decays), added to drama. */
  martyrFervour: number;
}

/** An ideology event the faith layer produces for the chronicler to narrate. */
export interface IdeologyEvent {
  readonly kind: IdeologyEventKind;
  /** Primary ideology id. */
  readonly ideologyId: number;
  /** Secondary ideology id (schism parent/child), or -1. */
  readonly otherIdeologyId: number;
  /** A representative/subject being slot (prophet/martyr/convert), or -1. */
  readonly subjectSlot: number;
  readonly ideologyName: string;
  readonly otherIdeologyName: string;
  /** The subject being's name (prophet/martyr), or ''. */
  readonly subjectName: string;
  readonly size: number;
}

export type IdeologyEventKind =
  'founded' | 'prophet' | 'converted' | 'schism' | 'extinct' | 'martyr' | 'spreads' | 'declines';

/** Snapshot inputs the ideology layer reads per recomputation (pure projection). */
export interface IdeologyInputs {
  /** A fork of the master RNG for this recomputation (naming tie-breaks). */
  readonly rng: Rng;
  /** Build a stable ideology name for a brand-new id (uses culturegen). */
  readonly nameIdeology: (ideologyId: number, cultureId: number) => string;
  /** The culture id of a being (for the new ideology's name sound). */
  readonly culture: (slot: number) => number;
  /** A being's current display name (for prophet/convert naming). */
  readonly nameOf: (slot: number) => string;
  readonly tick: number;
}

/** Tunables the ideology layer needs (subset of WorldConfig). */
export interface IdeologyConfig {
  readonly ideologyMinSize: number;
  readonly ideologyContinuityJaccard: number;
  /** Variance above which a surviving ideology is deemed to have schismed. */
  readonly schismVariance: number;
  /** Adherent-share swing (fraction of pop) above which spread/decline narrates. */
  readonly ideologySpreadDelta: number;
  readonly ideologySizeHistoryCap: number;
  /** Martyr fervour retention per ideology cadence (decay). */
  readonly martyrFervourRetain: number;
  /** Fervour granted to a faith when one of its notables is martyred. */
  readonly martyrFervourGain: number;
}

/**
 * The ideology registry: owns the current ideologies and the identity-continuity
 * logic. Recomputed on the ideology cadence from fresh belief clusters; between
 * recomputations the current ideologies are the cached derived view individuals
 * read (ADR-0007).
 */
export class IdeologyRegistry {
  private ideologies: Ideology[] = [];
  private nextId = 0;
  private readonly config: IdeologyConfig;
  /** ideologyOfSlot[slot] = the ideology id a being adheres to, or -1. */
  private readonly ideologyOfSlot: Int32Array;

  constructor(config: IdeologyConfig, maxSlots: number) {
    this.config = config;
    this.ideologyOfSlot = new Int32Array(maxSlots).fill(-1);
  }

  /** The current ideologies (derived view), ascending by id. */
  get all(): readonly Ideology[] {
    return this.ideologies;
  }

  /** The ideology id a being adheres to, or -1 if unaffiliated. */
  ideologyIdOf(slot: number): number {
    if (slot < 0 || slot >= this.ideologyOfSlot.length) return -1;
    return this.ideologyOfSlot[slot] as number;
  }

  /** Look up an ideology by id, or undefined. */
  ideologyById(id: number): Ideology | undefined {
    for (const i of this.ideologies) if (i.id === id) return i;
    return undefined;
  }

  /**
   * Recompute ideologies from fresh belief clusters. Returns the ideology events
   * produced (founding/prophet/conversion/schism/extinction) for the chronicle.
   * Deterministic given (clusters, inputs).
   */
  recompute(clusters: readonly BeliefCluster[], inputs: IdeologyInputs): IdeologyEvent[] {
    const events: IdeologyEvent[] = [];

    // Keep only clusters of at least the minimum size as candidate ideologies.
    const candidates = clusters.filter((c) => c.members.length >= this.config.ideologyMinSize);

    // Identity continuity: match each candidate to the best-overlapping previous
    // ideology by Jaccard. A candidate inherits that ideology's id/name/founding/
    // prophet if overlap exceeds the threshold; otherwise it is NEW.
    const prevById = new Map<number, Ideology>();
    for (const ideo of this.ideologies) prevById.set(ideo.id, ideo);

    interface Matched {
      cluster: BeliefCluster;
      matchedPrevId: number; // -1 if new
      bestJaccard: number;
    }
    const matched: Matched[] = [];
    for (const cluster of candidates) {
      let bestId = -1;
      let bestJ = 0;
      for (const prev of this.ideologies) {
        const j = jaccard(cluster.members, prev.members);
        if (j > bestJ) {
          bestJ = j;
          bestId = prev.id;
        }
      }
      const inherit = bestJ >= this.config.ideologyContinuityJaccard && bestId >= 0;
      matched.push({ cluster, matchedPrevId: inherit ? bestId : -1, bestJaccard: bestJ });
    }

    // Resolve contested inheritance: if two candidates matched the same prev id,
    // the greater-Jaccard one keeps it; the other becomes a NEW sect (a schism).
    const byPrev = new Map<number, number>(); // prevId -> index of best candidate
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

    // Build the new ideology list.
    const newIdeologies: Ideology[] = [];
    const usedPrev = new Set<number>();
    for (const m of matched) {
      const prev = m.matchedPrevId >= 0 ? prevById.get(m.matchedPrevId) : undefined;
      const anchor = m.cluster.anchorSlot;
      const cultureId = anchor >= 0 ? inputs.culture(anchor) : 0;
      let ideo: Ideology;
      if (prev !== undefined) {
        usedPrev.add(prev.id);
        ideo = {
          id: prev.id,
          name: prev.name,
          hue: prev.hue,
          members: m.cluster.members,
          meanBelief: m.cluster.centroid.slice(),
          meanConviction: m.cluster.meanConviction,
          variance: m.cluster.variance,
          prophetSlot: prev.prophetSlot,
          prophetName: prev.prophetName,
          foundedTick: prev.foundedTick,
          cultureId: prev.cultureId,
          parentId: prev.parentId,
          sizeHistory: prev.sizeHistory,
          martyrs: prev.martyrs,
          martyrFervour: prev.martyrFervour,
        };
      } else {
        const id = this.nextId++;
        // A brand-new ideology whose members came largely from ONE prior ideology
        // is a SECT (schism); its parentId is that prior ideology.
        const parentId = this.dominantPriorIdeology(m.cluster.members);
        const prophetName = anchor >= 0 ? inputs.nameOf(anchor) : '';
        ideo = {
          id,
          name: inputs.nameIdeology(id, cultureId),
          hue: hueForIdeology(id),
          members: m.cluster.members,
          meanBelief: m.cluster.centroid.slice(),
          meanConviction: m.cluster.meanConviction,
          variance: m.cluster.variance,
          prophetSlot: anchor,
          prophetName,
          foundedTick: inputs.tick,
          cultureId,
          parentId,
          sizeHistory: [],
          martyrs: [],
          martyrFervour: 0,
        };
      }
      newIdeologies.push(ideo);
    }

    // Total adherent population (for share-based spread/decline narration).
    const popNow = newIdeologies.reduce((s, i) => s + i.members.length, 0);

    // Founding events for brand-new ideologies (faith born + prophet rises).
    for (const ideo of newIdeologies) {
      const isInherited = usedPrev.has(ideo.id) && prevById.has(ideo.id);
      if (isInherited) continue;
      if (ideo.parentId >= 0) {
        // A sect born of a schism: narrate the schism (parent → child) once here;
        // the parent-side schism is detected below too, but the birth-side event
        // carries both names for a complete line.
        const parent = prevById.get(ideo.parentId);
        events.push({
          kind: 'schism',
          ideologyId: ideo.parentId,
          otherIdeologyId: ideo.id,
          subjectSlot: ideo.prophetSlot,
          ideologyName: parent?.name ?? '',
          otherIdeologyName: ideo.name,
          subjectName: ideo.prophetName,
          size: ideo.members.length,
        });
      } else {
        events.push({
          kind: 'founded',
          ideologyId: ideo.id,
          otherIdeologyId: -1,
          subjectSlot: ideo.prophetSlot,
          ideologyName: ideo.name,
          otherIdeologyName: '',
          subjectName: ideo.prophetName,
          size: ideo.members.length,
        });
        if (ideo.prophetSlot >= 0 && ideo.prophetName !== '') {
          events.push({
            kind: 'prophet',
            ideologyId: ideo.id,
            otherIdeologyId: -1,
            subjectSlot: ideo.prophetSlot,
            ideologyName: ideo.name,
            otherIdeologyName: '',
            subjectName: ideo.prophetName,
            size: ideo.members.length,
          });
        }
      }
    }

    // Schism events for SURVIVING ideologies whose internal variance exploded
    // (heresy brewing even if the cluster has not yet fully split).
    for (const ideo of newIdeologies) {
      if (!usedPrev.has(ideo.id)) continue;
      const prev = prevById.get(ideo.id);
      if (prev === undefined) continue;
      if (
        ideo.variance >= this.config.schismVariance &&
        prev.variance < this.config.schismVariance
      ) {
        events.push({
          kind: 'schism',
          ideologyId: ideo.id,
          otherIdeologyId: -1,
          subjectSlot: ideo.prophetSlot,
          ideologyName: ideo.name,
          otherIdeologyName: '',
          subjectName: '',
          size: ideo.members.length,
        });
      }
    }

    // Extinction events: prev ideologies with no surviving identity (and not the
    // parent of a schism this cycle, which is narrated as a schism, not a death).
    const schismParents = new Set(
      events.filter((e) => e.kind === 'schism').map((e) => e.ideologyId),
    );
    for (const prev of this.ideologies) {
      if (usedPrev.has(prev.id)) continue;
      if (schismParents.has(prev.id)) continue;
      events.push({
        kind: 'extinct',
        ideologyId: prev.id,
        otherIdeologyId: -1,
        subjectSlot: -1,
        ideologyName: prev.name,
        otherIdeologyName: '',
        subjectName: prev.prophetName,
        size: prev.members.length,
      });
    }

    // Spread / decline events: a surviving faith whose adherent SHARE swung a lot.
    for (const ideo of newIdeologies) {
      const prev = prevById.get(ideo.id);
      if (prev === undefined || !usedPrev.has(ideo.id)) continue;
      const prevShare = sharePrev(prev, this.ideologies);
      const nowShare = popNow > 0 ? ideo.members.length / popNow : 0;
      const delta = nowShare - prevShare;
      if (delta >= this.config.ideologySpreadDelta) {
        events.push({
          kind: 'spreads',
          ideologyId: ideo.id,
          otherIdeologyId: -1,
          subjectSlot: ideo.prophetSlot,
          ideologyName: ideo.name,
          otherIdeologyName: '',
          subjectName: '',
          size: ideo.members.length,
        });
      } else if (delta <= -this.config.ideologySpreadDelta) {
        events.push({
          kind: 'declines',
          ideologyId: ideo.id,
          otherIdeologyId: -1,
          subjectSlot: ideo.prophetSlot,
          ideologyName: ideo.name,
          otherIdeologyName: '',
          subjectName: '',
          size: ideo.members.length,
        });
      }
    }

    // Decay martyr fervour + record size history.
    for (const ideo of newIdeologies) {
      ideo.martyrFervour *= this.config.martyrFervourRetain;
      ideo.sizeHistory.push({ tick: inputs.tick, size: ideo.members.length });
      if (ideo.sizeHistory.length > this.config.ideologySizeHistoryCap) {
        ideo.sizeHistory.shift();
      }
    }

    // Commit the new ideology list (ascending id) and the slot->ideology index.
    newIdeologies.sort((p, q) => p.id - q.id);
    this.ideologies = newIdeologies;
    this.ideologyOfSlot.fill(-1);
    for (const ideo of this.ideologies) {
      for (const slot of ideo.members) {
        if (slot >= 0 && slot < this.ideologyOfSlot.length) this.ideologyOfSlot[slot] = ideo.id;
      }
    }

    return events;
  }

  /**
   * Record a MARTYRDOM: a notable adherent (or prophet) of ideology `ideologyId`
   * has died. The faith that remembers them gains fervour and venerates the name
   * (crystallised memory → stronger faith, ADR-0013). Returns the event to
   * narrate, or null if the ideology is unknown. Edge-triggered by the caller.
   */
  martyr(ideologyId: number, name: string, subjectSlot: number): IdeologyEvent | null {
    const ideo = this.ideologyById(ideologyId);
    if (ideo === undefined) return null;
    ideo.martyrFervour += this.config.martyrFervourGain;
    if (name !== '' && !ideo.martyrs.includes(name)) {
      ideo.martyrs.push(name);
      if (ideo.martyrs.length > 8) ideo.martyrs.shift();
    }
    return {
      kind: 'martyr',
      ideologyId: ideo.id,
      otherIdeologyId: -1,
      subjectSlot,
      ideologyName: ideo.name,
      otherIdeologyName: '',
      subjectName: name,
      size: ideo.members.length,
    };
  }

  /** Fold the ideology state into a hasher (deterministic order) for world hash. */
  hashInto(hasher: Hasher): void {
    hasher.writeUint32(this.ideologies.length >>> 0);
    for (const ideo of this.ideologies) {
      hasher.writeUint32(ideo.id >>> 0);
      hasher.writeUint32(ideo.members.length >>> 0);
      for (const slot of ideo.members) hasher.writeUint32(slot >>> 0);
      // Quantise the mean belief so tiny float drift does not destabilise the hash.
      for (const v of ideo.meanBelief) hasher.writeUint32(Math.round(v * 1000) >>> 0);
      hasher.writeUint32(Math.round(ideo.meanConviction * 1000) >>> 0);
      hasher.writeUint32((ideo.parentId + 1) >>> 0);
      hasher.writeUint32((ideo.prophetSlot + 1) >>> 0);
    }
  }

  /** Clear everything (dispose / new world). */
  clear(): void {
    this.ideologies = [];
    this.nextId = 0;
    this.ideologyOfSlot.fill(-1);
  }

  // --- Internals -------------------------------------------------------------

  /**
   * The prior ideology that contributed the most members to a brand-new cluster
   * (its parent, for a schism). Returns -1 if no prior ideology dominates (a
   * genuinely new faith coalescing from the unaffiliated).
   */
  private dominantPriorIdeology(members: readonly number[]): number {
    const counts = new Map<number, number>();
    for (const s of members) {
      const prevId = this.ideologyIdOf(s);
      if (prevId >= 0) counts.set(prevId, (counts.get(prevId) ?? 0) + 1);
    }
    let bestId = -1;
    let bestCount = 0;
    // Ascending id tiebreak for determinism.
    for (const [id, cnt] of [...counts.entries()].sort((a, b) => a[0] - b[0])) {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestId = id;
      }
    }
    // Only count it a schism if a clear majority of the sect came from one faith.
    return bestCount >= Math.ceil(members.length * 0.5) ? bestId : -1;
  }
}

/** Jaccard share estimate for an ideology (members / total prior members). */
function sharePrev(ideo: Ideology, prevList: readonly Ideology[]): number {
  const total = prevList.reduce((s, i) => s + i.members.length, 0);
  return total > 0 ? ideo.members.length / total : 0;
}

/** A stable, distinguishable hue for an ideology id via the golden-angle sequence. */
export function hueForIdeology(id: number): number {
  return (HUE_OFFSET + id * HUE_GOLDEN_STEP) % 360;
}

/**
 * Derive stable TENET KEYS from a mean belief vector: for each axis whose mean is
 * near an extreme (beyond `extremity` from 0.5), emit the high- or low-pole tenet
 * key (English key; the narrative module maps it to a Spanish creed line). The
 * keys are ordered by how extreme the axis is (most extreme first), so a dogma
 * reads strongest-conviction-first. Pure/deterministic (no Spanish here).
 */
export function dogmaTenetKeys(meanBelief: readonly number[], extremity: number): string[] {
  const scored: { key: string; dev: number }[] = [];
  for (let i = 0; i < BELIEF_AXES.length; i++) {
    const v = meanBelief[i] as number;
    const dev = Math.abs(v - 0.5);
    if (dev < extremity) continue;
    const key = v >= 0.5 ? `${BELIEF_AXES[i] as string}_high` : `${BELIEF_AXES[i] as string}_low`;
    scored.push({ key, dev });
  }
  scored.sort((a, b) => b.dev - a.dev);
  return scored.map((s) => s.key);
}
