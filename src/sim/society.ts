// Arcadia — the society layer: clans as DERIVED views over individuals (Phase 2).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Clans are NEVER agents (ADR-0007). This module recomputes them each clan
// cadence from the affinity graph (community detection, ADR-0009), then:
//   - matches new communities to the previous clans by membership overlap so a
//     clan keeps a stable id/name/color/founding across recomputations (identity
//     continuity, ADR-0007) instead of flickering;
//   - derives each clan's attributes (name via culturegen, color, membership,
//     centroid + territory radius, mean genes, age, notable members);
//   - emits chronicle events for formation / join / leave / merge / split /
//     dissolution / migration;
//   - maintains an inter-clan FEUD rivalry score (state, not an agent) that rises
//     from cross-clan contact at territorial borders and surfaces narratively.
//
// Everything here is a pure function of individual state + the seeded RNG, run on
// a sub-cadence; the whole thing is folded into the world hash so the social
// state is captured by regression hashing (ADR-0002).

import type { Hasher } from '../engine/hash.js';
import type { Rng } from '../engine/prng.js';
import { sqrt } from '../engine/sim-math.js';
import { GENE_KEYS } from './genes.js';
import type { Partition } from './community.js';

/** The number of distinguishable clan hues cycled through (golden-angle spread). */
const HUE_GOLDEN_STEP = 137.508;

/** A derived clan: an id + membership + attributes computed from its members. */
export interface Clan {
  /** Stable clan id (carried across recomputations by identity matching). */
  readonly id: number;
  /** Display name (culturegen), stable with the id. */
  readonly name: string;
  /** Stable hue in [0,360) for rendering. */
  readonly hue: number;
  /** Member being slots, ascending (deterministic). */
  members: number[];
  /** Territory centroid (mean member position). */
  centroidX: number;
  centroidY: number;
  /** Territory radius: ~2 std-dev of member distance from the centroid. */
  radius: number;
  /** Mean gene vector (a nascent culture signature), aligned to GENE_KEYS. */
  meanGenes: number[];
  /** Founding tick (when this identity first appeared). */
  readonly foundedTick: number;
  /** The culture id the founding seed-member belonged to (for the name's sound). */
  readonly cultureId: number;
  /** Size history samples (tick, size) for the saga's growth curve. */
  readonly sizeHistory: { tick: number; size: number }[];
  /** The dominant culture id among members (for the saga). */
  dominantCulture: number;
}

/** A directed-symmetric feud rivalry between two clan ids (keyed a<b). */
export interface Feud {
  readonly a: number;
  readonly b: number;
  rivalry: number;
  /** Whether this feud is currently "ignited" (for edge-triggered narration). */
  ignited: boolean;
}

/** A clan event the society layer produces for the chronicler to narrate. */
export interface ClanEvent {
  readonly kind: ClanEventKind;
  /** Primary clan id. */
  readonly clanId: number;
  /** Secondary clan id (merge/split/feud), or -1. */
  readonly otherClanId: number;
  /** A representative member slot (for camera focus), or -1. */
  readonly subjectSlot: number;
  readonly clanName: string;
  readonly otherClanName: string;
  readonly size: number;
}

export type ClanEventKind =
  'founded' | 'merged' | 'split' | 'dissolved' | 'migration' | 'feudIgnited' | 'feudCooled';

/** Snapshot inputs the society layer reads per recomputation (pure projection). */
export interface SocietyInputs {
  /** Live being slots, ascending. */
  readonly slots: readonly number[];
  /** Position accessor. */
  readonly posX: (slot: number) => number;
  readonly posY: (slot: number) => number;
  /** Gene accessor (aligned to GENE_KEYS). */
  readonly genes: (slot: number) => number[];
  /** Culture id of a being. */
  readonly culture: (slot: number) => number;
  /** A fork of the master RNG for this recomputation (naming tie-breaks). */
  readonly rng: Rng;
  /** Build a stable clan name for a brand-new clan id (uses culturegen). */
  readonly nameClan: (clanId: number, cultureId: number) => string;
  readonly tick: number;
}

/** Tunables the society layer needs (subset of WorldConfig). */
export interface SocietyConfig {
  readonly clanMinSize: number;
  readonly clanContinuityJaccard: number;
  readonly clanMigrationDistance: number;
  readonly feudIgniteThreshold: number;
  readonly feudCoolThreshold: number;
  readonly clanSizeHistoryCap: number;
}

/**
 * The clan registry: owns the current clans, the inter-clan feuds, and the
 * identity-continuity logic. Recomputed on the clan cadence from a fresh
 * partition; between recomputations the current clans are the cached derived
 * view individuals read (ADR-0007).
 */
export class ClanRegistry {
  private clans: Clan[] = [];
  private feuds: Feud[] = [];
  private nextClanId = 0;
  private readonly config: SocietyConfig;
  /** clanIdOfSlot[slot] = the clan id a being belongs to, or -1. */
  private readonly clanOfSlot: Int32Array;

  constructor(config: SocietyConfig, maxSlots: number) {
    this.config = config;
    this.clanOfSlot = new Int32Array(maxSlots).fill(-1);
  }

  /** The current clans (derived view), ascending by id. */
  get all(): readonly Clan[] {
    return this.clans;
  }

  /** The current feuds. */
  get allFeuds(): readonly Feud[] {
    return this.feuds;
  }

  /** The clan id a being belongs to, or -1 if unaffiliated. */
  clanIdOf(slot: number): number {
    if (slot < 0 || slot >= this.clanOfSlot.length) return -1;
    return this.clanOfSlot[slot] as number;
  }

  /** Look up a clan by id, or undefined. */
  clanById(id: number): Clan | undefined {
    for (const c of this.clans) if (c.id === id) return c;
    return undefined;
  }

  /** The rivalry between two clan ids (0 if none). */
  rivalryBetween(a: number, b: number): number {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    for (const f of this.feuds) if (f.a === lo && f.b === hi) return f.rivalry;
    return 0;
  }

  /**
   * Recompute clans from a fresh community partition. Returns the clan events
   * produced (formation/merge/split/dissolution/migration) for the chronicle.
   * Deterministic given (partition, inputs).
   */
  recompute(partition: Partition, inputs: SocietyInputs): ClanEvent[] {
    const events: ClanEvent[] = [];

    // 1. Group member slots by community id (ascending community, ascending slot).
    const bySlotCommunity = new Map<number, number[]>();
    for (let node = 0; node < partition.n; node++) {
      const c = partition.community[node] as number;
      const slot = partition.slotOf[node] as number;
      let arr = bySlotCommunity.get(c);
      if (arr === undefined) {
        arr = [];
        bySlotCommunity.set(c, arr);
      }
      arr.push(slot);
    }

    // 2. Keep only communities of at least clanMinSize as candidate clans.
    const candidates: number[][] = [];
    const communityIds = [...bySlotCommunity.keys()].sort((p, q) => p - q);
    for (const cid of communityIds) {
      const members = (bySlotCommunity.get(cid) as number[]).slice().sort((p, q) => p - q);
      if (members.length >= this.config.clanMinSize) candidates.push(members);
    }

    // 3. Identity continuity: match each candidate to the best-overlapping old
    //    clan by Jaccard. A candidate inherits that clan's id/name/color/founding
    //    if overlap exceeds the threshold; otherwise it is a NEW clan.
    const prevById = new Map<number, Clan>();
    for (const c of this.clans) prevById.set(c.id, c);
    const usedPrev = new Set<number>();

    interface Matched {
      members: number[];
      matchedPrevId: number; // -1 if new
      bestJaccard: number;
    }
    const matched: Matched[] = [];
    for (const members of candidates) {
      let bestId = -1;
      let bestJ = 0;
      for (const prev of this.clans) {
        const j = jaccard(members, prev.members);
        if (j > bestJ) {
          bestJ = j;
          bestId = prev.id;
        }
      }
      const inherit = bestJ >= this.config.clanContinuityJaccard && bestId >= 0;
      matched.push({ members, matchedPrevId: inherit ? bestId : -1, bestJaccard: bestJ });
    }

    // Resolve contested inheritance: if two candidates matched the same prev id,
    // the one with the greater Jaccard keeps it; the other becomes new.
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

    // 4. Build the new clan list, detecting merges and splits for narration.
    const newClans: Clan[] = [];
    // Track, for each prev clan, how many new clans claim a slice of it (split),
    // and for each new clan, how many distinct prev clans fed it (merge).
    for (const m of matched) {
      const prev = m.matchedPrevId >= 0 ? prevById.get(m.matchedPrevId) : undefined;
      const seed = m.members[0] as number;
      const cultureId = inputs.culture(seed);
      let clan: Clan;
      if (prev !== undefined) {
        usedPrev.add(prev.id);
        clan = {
          id: prev.id,
          name: prev.name,
          hue: prev.hue,
          members: m.members,
          centroidX: 0,
          centroidY: 0,
          radius: 0,
          meanGenes: new Array(GENE_KEYS.length).fill(0) as number[],
          foundedTick: prev.foundedTick,
          cultureId: prev.cultureId,
          sizeHistory: prev.sizeHistory,
          dominantCulture: prev.dominantCulture,
        };
      } else {
        const id = this.nextClanId++;
        clan = {
          id,
          name: inputs.nameClan(id, cultureId),
          hue: hueForClan(id),
          members: m.members,
          centroidX: 0,
          centroidY: 0,
          radius: 0,
          meanGenes: new Array(GENE_KEYS.length).fill(0) as number[],
          foundedTick: inputs.tick,
          cultureId,
          sizeHistory: [],
          dominantCulture: cultureId,
        };
      }
      this.deriveAttributes(clan, inputs);
      newClans.push(clan);
    }

    // 5. Determine merges/splits by comparing prev memberships to new ones.
    //    MERGE: a new clan absorbed members from >1 distinct prev clans whose
    //    prev identity vanished. SPLIT: a prev clan's members scattered into >1
    //    new clans. We narrate these from the membership deltas.
    const mergeSplitEvents = this.detectMergesAndSplits(this.clans, newClans);
    events.push(...mergeSplitEvents);

    // 6. Formation events for brand-new clans (not from inheritance/merge).
    const mergedTargets = new Set(
      mergeSplitEvents.filter((e) => e.kind === 'merged').map((e) => e.clanId),
    );
    for (const clan of newClans) {
      const isInherited = usedPrev.has(clan.id) && prevById.has(clan.id);
      if (!isInherited && !mergedTargets.has(clan.id)) {
        events.push({
          kind: 'founded',
          clanId: clan.id,
          otherClanId: -1,
          subjectSlot: clan.members[0] ?? -1,
          clanName: clan.name,
          otherClanName: '',
          size: clan.members.length,
        });
      }
    }

    // 7. Dissolution events: prev clans with no surviving identity.
    for (const prev of this.clans) {
      if (!usedPrev.has(prev.id)) {
        // Was it a split (handled) or a true dissolution?
        const splitInto = mergeSplitEvents.some((e) => e.kind === 'split' && e.clanId === prev.id);
        if (!splitInto) {
          events.push({
            kind: 'dissolved',
            clanId: prev.id,
            otherClanId: -1,
            subjectSlot: -1,
            clanName: prev.name,
            otherClanName: '',
            size: prev.members.length,
          });
        }
      }
    }

    // 8. Migration events: a surviving clan whose centroid shifted markedly.
    for (const clan of newClans) {
      const prev = prevById.get(clan.id);
      if (prev === undefined || !usedPrev.has(clan.id)) continue;
      const dx = clan.centroidX - prev.centroidX;
      const dy = clan.centroidY - prev.centroidY;
      const dist = sqrt(dx * dx + dy * dy);
      if (dist >= this.config.clanMigrationDistance) {
        events.push({
          kind: 'migration',
          clanId: clan.id,
          otherClanId: -1,
          subjectSlot: clan.members[0] ?? -1,
          clanName: clan.name,
          otherClanName: '',
          size: clan.members.length,
        });
      }
    }

    // 9. Record size history samples (bounded) for the saga growth curve.
    for (const clan of newClans) {
      clan.sizeHistory.push({ tick: inputs.tick, size: clan.members.length });
      if (clan.sizeHistory.length > this.config.clanSizeHistoryCap) {
        clan.sizeHistory.shift();
      }
    }

    // 10. Commit the new clan list (ascending id) and the slot->clan index.
    newClans.sort((p, q) => p.id - q.id);
    this.clans = newClans;
    this.clanOfSlot.fill(-1);
    for (const clan of this.clans) {
      for (const slot of clan.members) {
        if (slot >= 0 && slot < this.clanOfSlot.length) this.clanOfSlot[slot] = clan.id;
      }
    }

    // 11. Prune feuds referencing clans that no longer exist.
    const liveIds = new Set(this.clans.map((c) => c.id));
    this.feuds = this.feuds.filter((f) => liveIds.has(f.a) && liveIds.has(f.b));

    return events;
  }

  /**
   * Reinforce the rivalry between two clans by `delta` (cross-clan border
   * contact). Creates the feud if absent. Deterministic. Called during the
   * affinity/feud cadence by the living world.
   */
  reinforceRivalry(clanA: number, clanB: number, delta: number): void {
    if (clanA === clanB || clanA < 0 || clanB < 0) return;
    const lo = Math.min(clanA, clanB);
    const hi = Math.max(clanA, clanB);
    for (const f of this.feuds) {
      if (f.a === lo && f.b === hi) {
        f.rivalry += delta;
        return;
      }
    }
    this.feuds.push({ a: lo, b: hi, rivalry: delta, ignited: false });
  }

  /**
   * Decay every feud's rivalry and emit ignite/cool events on threshold
   * crossings (edge-triggered so narration fires once). Deterministic; events
   * are produced in ascending (a,b) order.
   */
  decayFeuds(retain: number): ClanEvent[] {
    const events: ClanEvent[] = [];
    this.feuds.sort((x, y) => (x.a !== y.a ? x.a - y.a : x.b - y.b));
    for (const f of this.feuds) {
      f.rivalry *= retain;
      const clanA = this.clanById(f.a);
      const clanB = this.clanById(f.b);
      if (clanA === undefined || clanB === undefined) continue;
      if (!f.ignited && f.rivalry >= this.config.feudIgniteThreshold) {
        f.ignited = true;
        events.push({
          kind: 'feudIgnited',
          clanId: f.a,
          otherClanId: f.b,
          subjectSlot: clanA.members[0] ?? -1,
          clanName: clanA.name,
          otherClanName: clanB.name,
          size: 0,
        });
      } else if (f.ignited && f.rivalry <= this.config.feudCoolThreshold) {
        f.ignited = false;
        events.push({
          kind: 'feudCooled',
          clanId: f.a,
          otherClanId: f.b,
          subjectSlot: clanA.members[0] ?? -1,
          clanName: clanA.name,
          otherClanName: clanB.name,
          size: 0,
        });
      }
    }
    // Drop feuds that have fully cooled to negligible rivalry.
    this.feuds = this.feuds.filter((f) => f.rivalry > 0.01);
    return events;
  }

  /** Fold the society state into a hasher (deterministic order) for world hash. */
  hashInto(hasher: Hasher): void {
    hasher.writeUint32(this.clans.length >>> 0);
    for (const clan of this.clans) {
      hasher.writeUint32(clan.id >>> 0);
      hasher.writeUint32(clan.members.length >>> 0);
      // Members are already ascending; fold them for sensitivity to membership.
      for (const slot of clan.members) hasher.writeUint32(slot >>> 0);
      hasher.writeUint32(Math.round(clan.centroidX) >>> 0);
      hasher.writeUint32(Math.round(clan.centroidY) >>> 0);
    }
    // Feuds (ascending).
    const feuds = this.feuds.slice().sort((x, y) => (x.a !== y.a ? x.a - y.a : x.b - y.b));
    hasher.writeUint32(feuds.length >>> 0);
    for (const f of feuds) {
      hasher.writeUint32(f.a >>> 0);
      hasher.writeUint32(f.b >>> 0);
      hasher.writeUint32(Math.round(f.rivalry * 1000) >>> 0);
    }
  }

  /** Clear everything (dispose / new world). */
  clear(): void {
    this.clans = [];
    this.feuds = [];
    this.nextClanId = 0;
    this.clanOfSlot.fill(-1);
  }

  // --- Internals -------------------------------------------------------------

  /** Compute centroid, radius, mean genes, dominant culture for a clan. */
  private deriveAttributes(clan: Clan, inputs: SocietyInputs): void {
    const n = clan.members.length;
    if (n === 0) return;
    let sx = 0;
    let sy = 0;
    const meanGenes = new Array(GENE_KEYS.length).fill(0) as number[];
    const cultureCounts = new Map<number, number>();
    for (const slot of clan.members) {
      sx += inputs.posX(slot);
      sy += inputs.posY(slot);
      const g = inputs.genes(slot);
      for (let i = 0; i < meanGenes.length; i++) {
        meanGenes[i] = (meanGenes[i] as number) + (g[i] as number);
      }
      const cult = inputs.culture(slot);
      cultureCounts.set(cult, (cultureCounts.get(cult) ?? 0) + 1);
    }
    clan.centroidX = sx / n;
    clan.centroidY = sy / n;
    for (let i = 0; i < meanGenes.length; i++) meanGenes[i] = (meanGenes[i] as number) / n;
    clan.meanGenes = meanGenes;

    // Radius: 2x the RMS distance of members from the centroid (a density blob).
    let varSum = 0;
    for (const slot of clan.members) {
      const dx = inputs.posX(slot) - clan.centroidX;
      const dy = inputs.posY(slot) - clan.centroidY;
      varSum += dx * dx + dy * dy;
    }
    clan.radius = 2 * sqrt(varSum / n);

    // Dominant culture (ascending id tiebreak for determinism).
    let bestCult = -1;
    let bestCount = -1;
    const cults = [...cultureCounts.keys()].sort((p, q) => p - q);
    for (const c of cults) {
      const cnt = cultureCounts.get(c) ?? 0;
      if (cnt > bestCount) {
        bestCount = cnt;
        bestCult = c;
      }
    }
    clan.dominantCulture = bestCult;
  }

  /**
   * Compare previous and new clan memberships to narrate merges and splits.
   *   - MERGE: a surviving/new clan whose members come substantially from >= 2
   *     distinct previous clans that did NOT themselves survive as that clan.
   *   - SPLIT: a previous clan whose members landed in >= 2 distinct new clans.
   * Heuristic and deterministic; produces at most one event per pairing so the
   * chronicle stays legible, not spammy.
   */
  private detectMergesAndSplits(
    prevClans: readonly Clan[],
    newClans: readonly Clan[],
  ): ClanEvent[] {
    const events: ClanEvent[] = [];
    // slot -> prev clan id.
    const prevOf = new Map<number, number>();
    for (const p of prevClans) for (const s of p.members) prevOf.set(s, p.id);

    // For each new clan, tally where its members came from.
    for (const nc of newClans) {
      const fromCounts = new Map<number, number>();
      for (const s of nc.members) {
        const pid = prevOf.get(s);
        if (pid !== undefined) fromCounts.set(pid, (fromCounts.get(pid) ?? 0) + 1);
      }
      // Significant source clans: contributed >= clanMinSize members AND >=35%.
      const significant: number[] = [];
      for (const [pid, cnt] of [...fromCounts.entries()].sort((a, b) => a[0] - b[0])) {
        const prev = prevClans.find((p) => p.id === pid);
        if (prev === undefined) continue;
        const frac = cnt / Math.max(1, prev.members.length);
        if (cnt >= this.config.clanMinSize && frac >= 0.35) significant.push(pid);
      }
      if (significant.length >= 2) {
        // This new clan drew significant membership from 2+ prior clans: a merge.
        // The "other" clan is a significant source whose identity the new clan
        // did NOT keep (so the chronicle names two distinct clans).
        const absorbedId = significant.find((id) => id !== nc.id);
        const absorbed =
          absorbedId !== undefined ? prevClans.find((p) => p.id === absorbedId) : undefined;
        if (absorbed !== undefined) {
          events.push({
            kind: 'merged',
            clanId: nc.id,
            otherClanId: absorbed.id,
            subjectSlot: nc.members[0] ?? -1,
            clanName: nc.name,
            otherClanName: absorbed.name,
            size: nc.members.length,
          });
        }
      }
    }

    // For each prev clan, tally where its members went.
    const newOf = new Map<number, number>();
    for (const nc of newClans) for (const s of nc.members) newOf.set(s, nc.id);
    for (const pc of prevClans) {
      const toCounts = new Map<number, number>();
      for (const s of pc.members) {
        const nid = newOf.get(s);
        if (nid !== undefined) toCounts.set(nid, (toCounts.get(nid) ?? 0) + 1);
      }
      const significant: number[] = [];
      for (const [nid, cnt] of [...toCounts.entries()].sort((a, b) => a[0] - b[0])) {
        const frac = cnt / Math.max(1, pc.members.length);
        if (cnt >= this.config.clanMinSize && frac >= 0.3) significant.push(nid);
      }
      if (significant.length >= 2) {
        // The splinter is the significant child that did NOT inherit the parent's
        // identity (its id differs), so the chronicle names two distinct clans.
        const splinterId = significant.find((id) => id !== pc.id);
        const splinter =
          splinterId !== undefined ? newClans.find((c) => c.id === splinterId) : undefined;
        if (splinter !== undefined) {
          events.push({
            kind: 'split',
            clanId: pc.id,
            otherClanId: splinter.id,
            subjectSlot: splinter.members[0] ?? -1,
            clanName: pc.name,
            otherClanName: splinter.name,
            size: pc.members.length,
          });
        }
      }
    }

    return events;
  }
}

/** Jaccard similarity of two ascending integer-slot arrays, |A∩B| / |A∪B|. */
export function jaccard(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  let i = 0;
  let j = 0;
  let inter = 0;
  while (i < a.length && j < b.length) {
    const av = a[i] as number;
    const bv = b[j] as number;
    if (av === bv) {
      inter++;
      i++;
      j++;
    } else if (av < bv) {
      i++;
    } else {
      j++;
    }
  }
  const union = a.length + b.length - inter;
  return union === 0 ? 0 : inter / union;
}

/** A stable, distinguishable hue for a clan id via the golden-angle sequence. */
export function hueForClan(id: number): number {
  return (id * HUE_GOLDEN_STEP) % 360;
}
