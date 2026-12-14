// Arcadia — the minimal, deterministic Director + the drama metric (ADR-0006).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The Director is a transversal, DETERMINISTIC controller: a pure function of
// world state (+ seeded RNG for tie-breaks only). In Phase 1 it does two things
// the owner asked for explicitly:
//
//   1. Salience: score each being's "narrative interestingness" and pick the
//      single most interesting one to HIGHLIGHT (camera hint + chronicle
//      emphasis). This is presentation only — it never mutates sim state.
//   2. Drama metric: a measurable "narrative potential / drama" score that is a
//      PURE FUNCTION of world state, exposed as a debug readout so later-phase
//      tuning is empirical, not by vibes.
//
// Both run on a sub-cadence (ADR-0005): the Director recomputes every K ticks on
// a fixed phase, so the schedule is a pure function of the tick index.

/**
 * The per-being inputs the Director scores. These are cheap projections the
 * living world fills in once per cadence; the Director does not reach into ECS
 * columns itself, keeping it a pure scoring function (testable in isolation).
 */
export interface BeingSalienceInput {
  readonly slot: number;
  /** Age in ticks. */
  readonly age: number;
  readonly lifespan: number;
  readonly health: number;
  /** Current status need (a proxy for social prominence). */
  readonly status: number;
  /** Reproduction drive (romance potential). */
  readonly reproduction: number;
  /** Number of living children (a dynasty signal). */
  readonly offspring: number;
  /** Gene extremity: how far the most extreme gene is from 0.5 (0..0.5). */
  readonly geneExtremity: number;
  /** Count of notable memories (eventful lives are more interesting). */
  readonly memoryCount: number;
}

/** A snapshot of world-level signals used by the drama metric. */
export interface WorldDramaInput {
  readonly population: number;
  readonly carryingCapacity: number;
  /** Births in the recent window. */
  readonly recentBirths: number;
  /** Deaths in the recent window. */
  readonly recentDeaths: number;
  /** The best (max) per-being salience this cadence. */
  readonly peakSalience: number;
  /** Mean health across the population (0..1). */
  readonly meanHealth: number;
  // --- Phase 2: social-scale drama (clans) ----------------------------------
  /** Number of distinguishable clans (0 if society not yet computed). */
  readonly clanCount?: number;
  /** Fraction of the population in the largest clan (0..1): dominance. */
  readonly topClanShare?: number;
  /** The hottest inter-clan rivalry score (feud tension), unbounded ~[0,few]. */
  readonly hottestFeudRivalry?: number;
  /** Beings sitting between two clans (contested, cross-pressured), as a count. */
  readonly borderlings?: number;
  // --- Phase 3: faith-scale drama (ideologies) ------------------------------
  /** Number of distinguishable ideologies (0 if beliefs not yet clustered). */
  readonly ideologyCount?: number;
  /** Fraction of adherents in the dominant ideology (0..1): a rising faith. */
  readonly topIdeologyShare?: number;
  /** The mean conviction/fervour of the most zealous ideology (0..1). */
  readonly hottestFervour?: number;
  /** Recent schisms in the trailing window (a world in religious upheaval). */
  readonly recentSchisms?: number;
  /** Clans that are religiously torn (members split across 2+ ideologies). */
  readonly tornClans?: number;
  // --- Wave 2: EVENT-DRIVEN drama spikes (so one real crisis dominates) ------
  /** War declarations in the trailing window (a fresh war is a crisis spike). */
  readonly recentWarDeclarations?: number;
  /** The hottest active war's phase (0 none … 3 open war): sustained-crisis. */
  readonly warPhase?: number;
  /** The hottest active war's casualties so far (blood on the ground). */
  readonly warCasualties?: number;
  /** Realms that fell (fractured/collapsed) in the trailing window. */
  readonly recentRealmFalls?: number;
  /** Cities that rose in the trailing window (a legible milestone spike). */
  readonly recentCities?: number;
}

/** The Director's current focus + readouts (presentation only). */
export interface DirectorState {
  /** The slot of the highlighted being, or -1 if none. */
  readonly focusSlot: number;
  /** The salience of the focused being. */
  readonly focusSalience: number;
  /** The world-level drama score in [0,1] (the owner-requested metric). */
  readonly drama: number;
  // --- Phase 2 readouts (presentation only) ---------------------------------
  /** The id of the currently dominant clan, or -1. */
  readonly topClanId: number;
  /** The dominant clan's population share (0..1). */
  readonly topClanShare: number;
  /** The hottest feud's rivalry score. */
  readonly hottestFeudRivalry: number;
  // --- Phase 3 readouts (presentation only) ---------------------------------
  /** The id of the currently dominant ideology, or -1. */
  readonly topIdeologyId: number;
  /** The dominant ideology's adherent share (0..1). */
  readonly topIdeologyShare: number;
  /** The hottest faith's fervour (mean conviction). */
  readonly hottestFervour: number;
  /** The single hottest ideological thread (a stable English key), for the UI. */
  readonly ideologicalThread: IdeologicalThread;
}

/** The kind of the hottest ideological thread the Director is surfacing. */
export type IdeologicalThread =
  | 'none'
  | 'prophet' // a prophet rising / zealous founder
  | 'schism' // a great schism underway
  | 'crusade' // a zealous, expanding faith
  | 'heretic' // a lone heretic / tiny splinter
  | 'tornClan'; // a clan torn between faiths

/**
 * Score one being's salience (narrative interestingness). A weighted sum of
 * legible features; all weights are explicit so this is empirically tunable.
 * Higher = more interesting to foreground. Deterministic (pure arithmetic).
 */
export function salienceOf(b: BeingSalienceInput): number {
  const lifeFraction = b.lifespan > 0 ? b.age / b.lifespan : 1;
  // The very old (near death) and the elder-with-a-dynasty read as poignant.
  const twilight = lifeFraction > 0.85 ? (lifeFraction - 0.85) / 0.15 : 0;
  // Frailty: low health is dramatic (a struggle for survival).
  const frailty = 1 - b.health;
  // Romance: high reproduction drive + health.
  const romance = b.reproduction * b.health;
  // Prominence: status + a dynasty of offspring.
  const prominence = 0.6 * b.status + 0.4 * clamp01(b.offspring / 5);
  // Oddity: gene extremity (a zealot, a firebrand) stands out.
  const oddity = b.geneExtremity * 2; // in [0,1]
  // An eventful life (memories) is inherently more narratable.
  const eventful = clamp01(b.memoryCount / 6);

  return (
    1.4 * twilight +
    1.1 * frailty +
    1.0 * romance +
    1.2 * prominence +
    0.9 * oddity +
    0.8 * eventful
  );
}

/**
 * The drama metric: a pure function of world state in [0,1]. It rewards worlds
 * where something is HAPPENING and at stake, and is low for a flat, sleepy
 * world. This is the owner's explicit "narrative potential" readout; later
 * phases can tune its weights against observed sessions.
 *
 * Components (each normalised to ~[0,1] then weighted):
 *   - churn: how much birth/death turnover is happening (life at stake).
 *   - tension: population pressure against carrying capacity (scarcity looming).
 *   - peril: how low mean health is (collective struggle).
 *   - spotlight: the peak individual salience (a compelling protagonist exists).
 *   - fragility: being far from a comfortable mid-population (near-extinction or
 *     overcrowding both raise stakes).
 *
 * Phase 2 adds SOCIAL-SCALE terms (all optional so Phase-1 callers are
 * unaffected): a clan rising to dominance, a bitter feud, lone beings caught
 * between clans, and the churn of a great schism/merge. These lift the drama of
 * a world where societies — not just individuals — are in motion.
 *
 * WAVE 2 re-weight: the old formula was a flat weighted sum dominated by always-
 * on terms (tension = load, fragility = |load − 0.6|), so `drama` was a flat line
 * (measured stdev ~0.06) that never spiked on the actual dramatic beats. We now
 * split drama into two parts and let the SPIKE dominate:
 *   - a quiet BACKGROUND floor (the old always-on terms, scaled down), so a calm
 *     world reads low (~0.2–0.35) instead of hovering at ~0.6; plus
 *   - an EVENT SPIKE = the MAX of the event-driven crisis terms (a fresh war, an
 *     open war bleeding, a realm falling, a great schism, a notable death, a city
 *     rising). Taking the max means ONE real crisis lifts drama toward ~0.85–0.95
 *     instead of being diluted across 14 terms. `drama` finally MOVES.
 */
export function computeDrama(w: WorldDramaInput): number {
  const load = w.carryingCapacity > 0 ? w.population / w.carryingCapacity : 0;
  const churn = clamp01((w.recentBirths + w.recentDeaths) / 12);
  const peril = clamp01(1 - w.meanHealth);
  const spotlight = clamp01(w.peakSalience / 5);
  // Fragility peaks when the population is very low (near extinction) OR very
  // high (overcrowded); comfortable mid-range is least fragile.
  const fragility = clamp01(Math.abs(load - 0.6) / 0.6);
  // Social/faith standing tensions (structural, not event spikes).
  const dominance = clamp01(((w.topClanShare ?? 0) - 0.3) / 0.5);
  const feud = clamp01((w.hottestFeudRivalry ?? 0) / 2);
  const clans = w.clanCount ?? 0;
  const pluralism = clamp01(clans / 4);
  const borderTension = clamp01((w.borderlings ?? 0) / 8);
  const zeal = clamp01(((w.hottestFervour ?? 0) - 0.4) / 0.5);
  const creedDominance = clamp01(((w.topIdeologyShare ?? 0) - 0.3) / 0.5);
  const creeds = w.ideologyCount ?? 0;
  const creedPluralism = clamp01(creeds / 4);
  const tornTension = clamp01((w.tornClans ?? 0) / 3);

  // --- The quiet BACKGROUND floor: the structural state-of-the-world terms,
  // weighted to a modest ceiling (~0.45 when every structural tension is high),
  // so a merely-busy-but-stable world does NOT masquerade as high drama.
  const background = clamp01(
    0.1 * spotlight +
      0.08 * churn +
      0.07 * peril +
      0.05 * fragility +
      0.05 * feud +
      0.04 * dominance +
      0.03 * zeal +
      0.02 * creedDominance +
      0.02 * pluralism +
      0.02 * creedPluralism +
      0.02 * borderTension +
      0.02 * tornTension,
  );

  // --- The EVENT SPIKE: the single hottest dramatic beat happening right now.
  // A fresh war declaration is the loudest; an open war bleeding sustains it; a
  // realm falling, a schism, a notable death, a city rising each spike too. We
  // take the MAX so one genuine crisis DOMINATES instead of averaging out.
  const warPhase = w.warPhase ?? 0;
  const warDecl = clamp01((w.recentWarDeclarations ?? 0) / 1); // any fresh war → ~1
  const openWar =
    warPhase >= 3 ? 0.8 + clamp01((w.warCasualties ?? 0) / 20) * 0.2 : warPhase === 2 ? 0.55 : 0;
  const realmFall = clamp01((w.recentRealmFalls ?? 0) / 1);
  const schismSpike = clamp01((w.recentSchisms ?? 0) / 1);
  // A notable death: a high-salience protagonist dying amid turnover reads big.
  const notableDeath = clamp01(((w.recentDeaths ?? 0) > 0 ? spotlight : 0) * 1.0);
  const cityRise = 0.6 * clamp01((w.recentCities ?? 0) / 1);
  const spike = Math.max(
    0.95 * warDecl,
    openWar,
    0.85 * realmFall,
    0.8 * schismSpike,
    0.7 * notableDeath,
    cityRise,
  );

  // Blend: the spike dominates when present; otherwise the quiet floor shows.
  // `max` keeps a lone crisis loud even if the background is low; the additive
  // tail lets a crisis-ON-crisis world edge a touch higher.
  const raw = Math.max(spike, background) + 0.1 * Math.min(spike, background);
  return clamp01(raw);
}

/** Inputs to {@link pickIdeologicalThread} (the hottest faith storyline). */
export interface IdeologicalThreadInput {
  /** Recent schism events in the trailing window. */
  readonly recentSchisms: number;
  /** A newly-risen prophet this window (a founder emerged). */
  readonly recentProphets: number;
  /** The dominant faith's adherent share (0..1). */
  readonly topIdeologyShare: number;
  /** The hottest faith's fervour / mean conviction (0..1). */
  readonly hottestFervour: number;
  /** Clans torn between faiths (members across 2+ ideologies). */
  readonly tornClans: number;
  /** Count of tiny splinter faiths (lone heretics). */
  readonly splinters: number;
}

/**
 * Pick the single hottest ideological thread to surface (pure, deterministic).
 * A fixed priority of legible storylines: a great schism beats a new prophet
 * beats a torn clan beats a crusading faith beats a lone heretic. Thresholds are
 * explicit so this is tunable. Returns 'none' for a faithless/quiet world.
 */
export function pickIdeologicalThread(w: IdeologicalThreadInput): IdeologicalThread {
  if (w.recentSchisms >= 1) return 'schism';
  if (w.recentProphets >= 1) return 'prophet';
  if (w.tornClans >= 1) return 'tornClan';
  if (w.topIdeologyShare >= 0.5 && w.hottestFervour >= 0.55) return 'crusade';
  if (w.splinters >= 1) return 'heretic';
  return 'none';
}

/** Optional clan-level readout the Director surfaces (presentation only). */
export interface ClanDramaReadout {
  readonly topClanId: number;
  readonly topClanShare: number;
  readonly hottestFeudRivalry: number;
}

/** Optional faith-level readout the Director surfaces (presentation only). */
export interface IdeologyDramaReadout {
  readonly topIdeologyId: number;
  readonly topIdeologyShare: number;
  readonly hottestFervour: number;
  readonly thread: IdeologicalThread;
}

/**
 * Run one Director pass: find the most salient being and compute the drama
 * score. Pure over its inputs; the tiny RNG is only for deterministic tie-breaks
 * between equally-salient beings. Returns the new focus/readout state. The clan
 * readout (Phase 2) is passed through to the state for the UI/top bar.
 */
export function directorStep(
  beings: readonly BeingSalienceInput[],
  world: WorldDramaInput,
  tieJitterOf: (slot: number) => number,
  clan: ClanDramaReadout = EMPTY_CLAN_READOUT,
  ideology: IdeologyDramaReadout = EMPTY_IDEOLOGY_READOUT,
): DirectorState {
  let focusSlot = -1;
  let focusSalience = -1;
  for (const b of beings) {
    const s = salienceOf(b) + tieJitterOf(b.slot);
    if (s > focusSalience) {
      focusSalience = s;
      focusSlot = b.slot;
    }
  }
  const drama = computeDrama(world);
  return {
    focusSlot,
    focusSalience: Math.max(0, focusSalience),
    drama,
    topClanId: clan.topClanId,
    topClanShare: clan.topClanShare,
    hottestFeudRivalry: clan.hottestFeudRivalry,
    topIdeologyId: ideology.topIdeologyId,
    topIdeologyShare: ideology.topIdeologyShare,
    hottestFervour: ideology.hottestFervour,
    ideologicalThread: ideology.thread,
  };
}

const EMPTY_CLAN_READOUT: ClanDramaReadout = {
  topClanId: -1,
  topClanShare: 0,
  hottestFeudRivalry: 0,
};

const EMPTY_IDEOLOGY_READOUT: IdeologyDramaReadout = {
  topIdeologyId: -1,
  topIdeologyShare: 0,
  hottestFervour: 0,
  thread: 'none',
};

// ===========================================================================
// Phase 4: the FULL Director — featured-arc selection across all scales,
// deterministic pacing, and seeded environmental pressure injection.
// ===========================================================================

/** The scale at which the leading storyline is playing out. */
export type ArcScale = 'individual' | 'clan' | 'faith' | 'nation' | 'war';

/**
 * The featured arc: the single leading storyline the Director spotlights, chosen
 * by scoring the narrative potential of every scale. A stable English `key`
 * drives the Spanish headline (i18n boundary, ADR-0006). The `focusSlot` nudges
 * the camera; the `subjectId`/`otherId` name the macro structure(s) involved.
 */
export interface FeaturedArc {
  /** The scale of the leading thread. */
  readonly scale: ArcScale;
  /** A stable English key for the headline grammar (e.g. 'warDeclared'). */
  readonly key: FeaturedArcKey;
  /** The narrative-potential score that won (for debugging/tuning). */
  readonly score: number;
  /** A being slot to focus the camera on, or -1. */
  readonly focusSlot: number;
  /** The leading macro-structure id (clan/faith/nation/war relation), or -1. */
  readonly subjectId: number;
  /** A secondary macro-structure id (the rival realm in a war), or -1. */
  readonly otherId: number;
  /** The primary name for the headline (person/realm/faith), or ''. */
  readonly subjectName: string;
  /** The secondary name for the headline (rival realm), or ''. */
  readonly otherName: string;
}

/** The stable headline keys the featured-arc grammar renders (Spanish). */
export type FeaturedArcKey =
  | 'calm' // nothing much is happening (low drama)
  | 'warRaging' // an open war between realms
  | 'warBrewing' // a raid/border tension escalating
  | 'realmRising' // a nation federating / a dominant realm
  | 'realmFalling' // a realm fracturing / collapsing
  | 'cityRising' // a settlement grew to a city
  | 'greatSchism' // a faith schism underway
  | 'crusade' // a fervent faith expanding
  | 'risingLeader' // a prominent individual on the ascent
  | 'lastDays'; // a frail elder / dwindling population

/** The macro signals the featured-arc selector scores (all optional/defaulted). */
export interface FeaturedArcInput {
  /** Peak individual salience + the focused being slot + its name. */
  readonly peakSalience: number;
  readonly focusSlot: number;
  readonly focusName: string;
  /** The hottest war: phase (0..3), realm names/ids, casualties. */
  readonly warPhase: number;
  readonly warRelationId: number;
  readonly warAId: number;
  readonly warBId: number;
  readonly warAName: string;
  readonly warBName: string;
  readonly warCasualties: number;
  /** Nation signals: rising realm (largest/newest) + a falling realm. */
  readonly risingRealmId: number;
  readonly risingRealmName: string;
  readonly risingRealmShare: number; // share of world population
  readonly realmFell: boolean; // a realm fractured/collapsed this window
  readonly fallenRealmName: string;
  /** A settlement reached ciudad this window. */
  readonly newCityId: number;
  readonly newCityName: string;
  /** Faith signals (from the ideological thread + fervour). */
  readonly recentSchisms: number;
  readonly crusadeShare: number; // dominant faith share
  readonly crusadeFervour: number;
  readonly topFaithId: number;
  readonly topFaithName: string;
  /** World peril (low mean health / near-extinction). */
  readonly peril: number;
}

/**
 * Select the single FEATURED ARC: score the narrative potential of each scale
 * and return the winner (pure, deterministic). The priority encodes "narrative
 * wins" (ADR-0006): a live war beats a brewing one beats a realm rising/falling
 * beats a new city beats a schism/crusade beats an individual arc beats calm.
 * Scores are explicit weights so this is empirically tunable.
 */
export function selectFeaturedArc(w: FeaturedArcInput): FeaturedArc {
  interface Cand {
    scale: ArcScale;
    key: FeaturedArcKey;
    score: number;
    focusSlot: number;
    subjectId: number;
    otherId: number;
    subjectName: string;
    otherName: string;
  }
  const cands: Cand[] = [];

  // War — the most dramatic macro event. Open war scores highest; a brewing
  // raid/tension scores lower. Casualties amplify.
  if (w.warPhase >= 3) {
    cands.push({
      scale: 'war',
      key: 'warRaging',
      score: 3.0 + clamp01(w.warCasualties / 20),
      focusSlot: w.focusSlot,
      subjectId: w.warAId,
      otherId: w.warBId,
      subjectName: w.warAName,
      otherName: w.warBName,
    });
  } else if (w.warPhase === 2) {
    cands.push({
      scale: 'war',
      key: 'warBrewing',
      score: 2.2 + clamp01(w.warCasualties / 20),
      focusSlot: w.focusSlot,
      subjectId: w.warAId,
      otherId: w.warBId,
      subjectName: w.warAName,
      otherName: w.warBName,
    });
  } else if (w.warPhase === 1) {
    cands.push({
      scale: 'war',
      key: 'warBrewing',
      score: 1.4,
      focusSlot: w.focusSlot,
      subjectId: w.warAId,
      otherId: w.warBId,
      subjectName: w.warAName,
      otherName: w.warBName,
    });
  }

  // Nation — a realm falling is more dramatic than one merely rising.
  if (w.realmFell) {
    cands.push({
      scale: 'nation',
      key: 'realmFalling',
      score: 2.1,
      focusSlot: -1,
      subjectId: -1,
      otherId: -1,
      subjectName: w.fallenRealmName,
      otherName: '',
    });
  }
  if (w.risingRealmId >= 0) {
    cands.push({
      scale: 'nation',
      key: 'realmRising',
      score: 1.5 + clamp01((w.risingRealmShare - 0.2) / 0.5),
      focusSlot: w.focusSlot,
      subjectId: w.risingRealmId,
      otherId: -1,
      subjectName: w.risingRealmName,
      otherName: '',
    });
  }

  // A new city is a legible milestone.
  if (w.newCityId >= 0) {
    cands.push({
      scale: 'nation',
      key: 'cityRising',
      score: 1.7,
      focusSlot: -1,
      subjectId: w.newCityId,
      otherId: -1,
      subjectName: w.newCityName,
      otherName: '',
    });
  }

  // Faith — a schism, or a crusading dominant faith.
  if (w.recentSchisms >= 1) {
    cands.push({
      scale: 'faith',
      key: 'greatSchism',
      score: 1.8,
      focusSlot: -1,
      subjectId: w.topFaithId,
      otherId: -1,
      subjectName: w.topFaithName,
      otherName: '',
    });
  }
  if (w.crusadeShare >= 0.5 && w.crusadeFervour >= 0.55) {
    cands.push({
      scale: 'faith',
      key: 'crusade',
      score: 1.6,
      focusSlot: -1,
      subjectId: w.topFaithId,
      otherId: -1,
      subjectName: w.topFaithName,
      otherName: '',
    });
  }

  // World peril (near-extinction / collective struggle).
  if (w.peril >= 0.6) {
    cands.push({
      scale: 'individual',
      key: 'lastDays',
      score: 1.3 + w.peril,
      focusSlot: w.focusSlot,
      subjectId: -1,
      otherId: -1,
      subjectName: w.focusName,
      otherName: '',
    });
  }

  // An individual on the ascent (a compelling protagonist).
  if (w.peakSalience >= 3 && w.focusSlot >= 0) {
    cands.push({
      scale: 'individual',
      key: 'risingLeader',
      score: 1.0 + clamp01((w.peakSalience - 3) / 4),
      focusSlot: w.focusSlot,
      subjectId: -1,
      otherId: -1,
      subjectName: w.focusName,
      otherName: '',
    });
  }

  // Pick the highest score; ties break by scale priority then subjectId for
  // determinism. A calm fallback if nothing scored.
  if (cands.length === 0) {
    return {
      scale: 'individual',
      key: 'calm',
      score: 0,
      focusSlot: w.focusSlot,
      subjectId: -1,
      otherId: -1,
      subjectName: w.focusName,
      otherName: '',
    };
  }
  const scaleRank: Record<ArcScale, number> = {
    war: 4,
    nation: 3,
    faith: 2,
    individual: 1,
    clan: 0,
  };
  cands.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (scaleRank[b.scale] !== scaleRank[a.scale]) return scaleRank[b.scale] - scaleRank[a.scale];
    return a.subjectId - b.subjectId;
  });
  const win = cands[0] as Cand;
  return {
    scale: win.scale,
    key: win.key,
    score: win.score,
    focusSlot: win.focusSlot,
    subjectId: win.subjectId,
    otherId: win.otherId,
    subjectName: win.subjectName,
    otherName: win.otherName,
  };
}

/**
 * Pacing suggestion (ADR-0005/0006): a PRESENTATION-ONLY ticks-per-frame hint the
 * loop may use to fast-forward dull stretches and slow on drama. It never changes
 * the fixed step or the sim trajectory — only how fast identical ticks are shown.
 * Low drama → speed up (watch boredom fly by); a spike (war/schism/fall) → slow to
 * 1× so the observer catches it. Pure function of the drama score + featured arc.
 */
export function pacingSuggestion(drama: number, arc: FeaturedArc): number {
  // A hot arc pins pacing to 1× so a war/fall/schism is never skimmed past.
  if (arc.scale === 'war' || arc.key === 'realmFalling' || arc.key === 'greatSchism') return 1;
  if (drama >= 0.55) return 1;
  if (drama >= 0.4) return 2;
  if (drama >= 0.25) return 4;
  return 8; // a sleepy world: fly through it
}

/** The kind of seeded environmental pressure the Director may inject. */
export type EnvironmentalPressure = 'none' | 'drought' | 'abundance';

/** Inputs to the seeded-pressure decision (pure; the RNG is seeded + in-sim). */
export interface PressureInput {
  /** Ticks since the last pressure injection (so they are spaced out). */
  readonly ticksSinceLast: number;
  /** A trailing-window drama average in [0,1] (low → stagnation). */
  readonly dramaAverage: number;
  /** Population vs carrying capacity (load), to pick drought vs abundance. */
  readonly load: number;
}

/** Tunables for the seeded-pressure controller (subset of WorldConfig). */
export interface PressureConfig {
  /** Min ticks between injections (so pressure is an occasional shock). */
  readonly minGapTicks: number;
  /** Drama average BELOW which the world is deemed stagnant (a trigger). */
  readonly stagnationDrama: number;
  /** Probability of actually injecting when stagnant + eligible (seeded). */
  readonly injectChance: number;
}

/**
 * Decide whether to inject SEEDED environmental pressure to break a stall
 * (ADR-0006). This is a sanctioned, DETERMINISTIC input to the sim (it is drawn
 * from the seeded RNG and state and is part of the hash), NOT an out-of-band
 * hack. When the world has flatlined (low trailing drama) and enough time has
 * passed since the last shock, the Director may trigger a drought (when the world
 * is crowded, to force scarcity → conflict) or an abundance (when sparse, to spur
 * growth). Returns 'none' when it does not fire.
 *
 * `roll` is a seeded value in [0,1) the caller draws from the forked sim RNG.
 */
export function decidePressure(
  w: PressureInput,
  cfg: PressureConfig,
  roll: number,
): EnvironmentalPressure {
  if (w.ticksSinceLast < cfg.minGapTicks) return 'none';
  if (w.dramaAverage > cfg.stagnationDrama) return 'none';
  if (roll > cfg.injectChance) return 'none';
  // A crowded, stagnant world gets a drought (scarcity → movement, conflict);
  // a sparse, stagnant world gets abundance (spur reproduction + clustering).
  return w.load >= 0.55 ? 'drought' : 'abundance';
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
