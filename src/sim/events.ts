// Arcadia — event taxonomy + deterministic ordered event log (ADR-0006).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Events are first-class structured facts (ADR-0006): sim systems and the
// Director emit them; the chronicle renders them to Spanish later. Events never
// contain rendered prose — only entity ids and structured payload — so the same
// event can be re-rendered in a live feed, a biography, or a future chronicle
// page. The log is append-only and part of hashed state (a rolling digest), so
// the event stream is reproducible per seed for regression tests.

/** The event taxonomy. Phase 1 (life) + Phase 2 (society/clans). */
export enum EventKind {
  Birth = 'birth',
  DeathStarvation = 'death_starvation',
  DeathAge = 'death_age',
  ComingOfAge = 'coming_of_age',
  Pairing = 'pairing',
  Reproduction = 'reproduction',
  Milestone = 'milestone',
  // --- Phase 2: society / clans (ADR-0007/0009) ---
  /** A new clan coalesced from the affinity graph. */
  ClanFounded = 'clan_founded',
  /** A being joined an existing clan. */
  ClanJoined = 'clan_joined',
  /** A being left a clan (drifted out of its social cluster). */
  ClanLeft = 'clan_left',
  /** Two clans merged into one (their social graphs fused). */
  ClanMerged = 'clan_merged',
  /** A clan split into two (a schism of its social graph). */
  ClanSplit = 'clan_split',
  /** A clan died out (lost all members). */
  ClanDissolved = 'clan_dissolved',
  /** A clan migrated (its territory centroid shifted markedly). */
  ClanMigration = 'clan_migration',
  /** A feud ignited between two clans (rivalry crossed a threshold). */
  FeudIgnited = 'feud_ignited',
  /** A feud cooled between two clans (rivalry fell back down). */
  FeudCooled = 'feud_cooled',
  // --- Phase 3: beliefs / ideologies (ADR-0010/0013) ---
  /** A new faith/ideology coalesced from belief space. */
  FaithFounded = 'faith_founded',
  /** A being rose as a prophet/founder of a faith. */
  ProphetRises = 'prophet_rises',
  /** An ideology schismed into a parent faith + a sect (heresy). */
  Schism = 'schism',
  /** An ideology grew markedly in adherents (it spread). */
  IdeologySpreads = 'ideology_spreads',
  /** An ideology lost many adherents (it declined). */
  IdeologyDeclines = 'ideology_declines',
  /** An ideology died out (lost all adherents). */
  IdeologyExtinct = 'ideology_extinct',
  /** A notable adherent/prophet was martyred, strengthening their faith. */
  Martyrdom = 'martyrdom',
  // --- Phase 4: civilization / polities (ADR-0014) ---
  /** A new polity/nation federated from allied clans. */
  PolityFounded = 'polity_founded',
  /** A clan joined an existing realm. */
  PolityClanJoined = 'polity_clan_joined',
  /** A clan broke away from a realm. */
  PolityClanLeft = 'polity_clan_left',
  /** Two realms merged into one. */
  PolityUnion = 'polity_union',
  /** A realm fractured into two. */
  PolityFractured = 'polity_fractured',
  /** A realm collapsed (lost cohesion / members). */
  PolityCollapsed = 'polity_collapsed',
  /** A new ruler rose over a realm. */
  PolityCrowned = 'polity_crowned',
  // --- Phase 4: settlements / cities (ADR-0014) ---
  /** A camp (settlement) was founded from a density blob. */
  SettlementFounded = 'settlement_founded',
  /** A camp grew into an aldea (village). */
  SettlementAldea = 'settlement_aldea',
  /** An aldea grew into a ciudad (city). */
  SettlementCiudad = 'settlement_ciudad',
  /** A settlement was abandoned (its density dispersed). */
  SettlementAbandoned = 'settlement_abandoned',
  /** A settlement was sacked in war. */
  SettlementSacked = 'settlement_sacked',
  // --- Phase 4: war / conflict (ADR-0014) ---
  /** Friction began at the border between two realms. */
  BorderTension = 'border_tension',
  /** A raid/skirmish broke out between two realms. */
  Raid = 'raid',
  /** Open war was declared between two realms. */
  WarDeclared = 'war_declared',
  /** A champion distinguished themselves in battle (hero). */
  WarHero = 'war_hero',
  /** A realm sacked/seized a settlement in war (conquest). */
  Conquest = 'conquest',
  /** A war ended (victory / exhaustion / peace). */
  WarEnded = 'war_ended',
  // --- Slice 2b: belief→behavior keystone (ADR-0018) ---
  /** A realm adopted its first doctrine (expansionista/mercantil/…). */
  DoctrineAdopted = 'doctrine_adopted',
  /** A realm shifted from one doctrine to another. */
  DoctrineShifted = 'doctrine_shifted',
  /** A change-oriented being innovated, seeding a new belief drift. */
  Innovation = 'innovation',
}

/** Structured payload fields an event may carry (all optional, numeric/string). */
export interface EventPayload {
  /** The being's generated name (denormalised for stable biography rendering). */
  readonly name?: string;
  /** A partner/other being's name, for pairing/reproduction. */
  readonly otherName?: string;
  /** A child's name, for reproduction. */
  readonly childName?: string;
  /** Age in ticks at the moment of the event (e.g. age at death). */
  readonly age?: number;
  /** A free milestone label key (English; mapped to Spanish by the grammar). */
  readonly milestone?: string;
  /** A salience hint computed at emission (Director uses it; chronicle too). */
  readonly salience?: number;
  // --- Wave 2: gender agreement + callback/continuity -----------------------
  /** The subject's numeric sex (0 = female, 1 = male), for Spanish gender
   * agreement in the chronicle (death/coming-of-age/birth lines, ADR-0001). */
  readonly sex?: number;
  /** The tick the subject was born (a continuity ref: "que viste nacer…"). The
   * chronicle fires a callback variant when the subject is young enough that the
   * observer plausibly "saw them born". */
  readonly bornTick?: number;
  /** A named PROTAGONIST for a macro (war/polity/faith) event — the realm's
   * ruler / faith's prophet — so macro lines name a person, not only a realm. */
  readonly protagonist?: string;
  /** The protagonist's archetype epithet key (English; mapped to Spanish by the
   * grammar via ARCHETYPE_LABELS). Fires a "{protagonist}, {epithet}" variant. */
  readonly protagonistEpithet?: string;
  // --- Phase 2: clan event fields -------------------------------------------
  /** The subject clan's display name (denormalised for stable rendering). */
  readonly clanName?: string;
  /** A second clan's display name (merge/split/feud). */
  readonly otherClanName?: string;
  /** A member count (clan founded/dissolved: the size at that moment). */
  readonly size?: number;
  // --- Phase 3: ideology event fields ---------------------------------------
  /** The subject ideology's display name (denormalised for stable rendering). */
  readonly ideologyName?: string;
  /** A second ideology's display name (schism parent/child). */
  readonly otherIdeologyName?: string;
  // --- Phase 4: polity / settlement / war event fields ----------------------
  /** The subject polity/realm's display name. */
  readonly polityName?: string;
  /** A second polity's display name (union/fracture/war). */
  readonly otherPolityName?: string;
  /** A settlement's display name. */
  readonly settlementName?: string;
  /** A settlement tier key ('aldea'/'ciudad'), for growth/sack lines. */
  readonly settlementTier?: string;
  /** A war outcome key ('victory'/'exhaustion'/'peace'), for the end line. */
  readonly outcome?: string;
  // --- Slice 2b: doctrine event fields (ADR-0018) ---------------------------
  /** A doctrine key ('expansionista'/'mercantil'/'aislacionista'/'zelote'). */
  readonly doctrine?: string;
  /** The previous doctrine key, or '' on first adoption. */
  readonly previousDoctrine?: string;
}

/** A structured, deterministic event record (ADR-0006). */
export interface SimEvent {
  /** Monotonic event id (ascending in emission order). */
  readonly id: number;
  readonly kind: EventKind;
  /** The sim tick at which it occurred. */
  readonly tick: number;
  /** The entities involved (subject first). Stable slot indices. */
  readonly subjects: readonly number[];
  readonly payload: EventPayload;
  /** Clan ids this event concerns (for clan-saga lookup), or empty. Phase 2. */
  readonly clanIds: readonly number[];
  /** Ideology ids this event concerns (for ideology-page lookup), or empty. Phase 3. */
  readonly ideologyIds: readonly number[];
  /** Polity ids this event concerns (for nation-page lookup), or empty. Phase 4. */
  readonly polityIds: readonly number[];
  /** Settlement ids this event concerns (for settlement-page lookup), or empty. Phase 4. */
  readonly settlementIds: readonly number[];
}

/**
 * An append-only, bounded event log. Keeps the most recent `capacity` events for
 * the live feed and biographies, and folds every event into a rolling 32-bit
 * digest so the full event stream is captured in the hashed world state without
 * retaining every event forever.
 */
export class EventLog {
  private readonly capacity: number;
  private readonly ring: SimEvent[] = [];
  private nextId = 0;
  /** FNV-1a-style rolling digest over (kind, tick, subjects) of every event. */
  private streamDigest = 2166136261;
  private totalCount = 0;

  constructor(capacity = 256) {
    this.capacity = capacity;
  }

  /** Emit a new event; returns the stored record. Subject/macro ids are copied. */
  emit(
    kind: EventKind,
    tick: number,
    subjects: readonly number[],
    payload: EventPayload,
    clanIds: readonly number[] = EMPTY_CLANS,
    ideologyIds: readonly number[] = EMPTY_CLANS,
    polityIds: readonly number[] = EMPTY_CLANS,
    settlementIds: readonly number[] = EMPTY_CLANS,
  ): SimEvent {
    const event: SimEvent = {
      id: this.nextId++,
      kind,
      tick,
      subjects: subjects.slice(),
      payload,
      clanIds: clanIds.length > 0 ? clanIds.slice() : EMPTY_CLANS,
      ideologyIds: ideologyIds.length > 0 ? ideologyIds.slice() : EMPTY_CLANS,
      polityIds: polityIds.length > 0 ? polityIds.slice() : EMPTY_CLANS,
      settlementIds: settlementIds.length > 0 ? settlementIds.slice() : EMPTY_CLANS,
    };
    this.ring.push(event);
    if (this.ring.length > this.capacity) this.ring.shift();
    this.foldIntoDigest(event);
    this.totalCount++;
    return event;
  }

  /** The most recent events, oldest-first (for the live feed / biography scan). */
  recent(): readonly SimEvent[] {
    return this.ring;
  }

  /**
   * Whether a Birth event for `slot` is still retained in the live window (Wave
   * 2: the chronicle fires a "que viste nacer" callback only when the observer
   * could literally still scroll to the birth). Deterministic ring scan, no RNG.
   */
  hasRecentBirth(slot: number): boolean {
    for (let i = this.ring.length - 1; i >= 0; i--) {
      const e = this.ring[i] as SimEvent;
      if (e.kind === EventKind.Birth && e.subjects.includes(slot)) return true;
    }
    return false;
  }

  /** The most recent events touching a given entity slot, newest-first. */
  forEntity(slot: number, limit: number): SimEvent[] {
    const out: SimEvent[] = [];
    for (let i = this.ring.length - 1; i >= 0 && out.length < limit; i--) {
      const e = this.ring[i] as SimEvent;
      if (e.subjects.includes(slot)) out.push(e);
    }
    return out;
  }

  /** The most recent events concerning a given clan id, newest-first (Phase 2). */
  forClan(clanId: number, limit: number): SimEvent[] {
    const out: SimEvent[] = [];
    for (let i = this.ring.length - 1; i >= 0 && out.length < limit; i--) {
      const e = this.ring[i] as SimEvent;
      if (e.clanIds.includes(clanId)) out.push(e);
    }
    return out;
  }

  /** The most recent events concerning a given ideology id, newest-first (Phase 3). */
  forIdeology(ideologyId: number, limit: number): SimEvent[] {
    const out: SimEvent[] = [];
    for (let i = this.ring.length - 1; i >= 0 && out.length < limit; i--) {
      const e = this.ring[i] as SimEvent;
      if (e.ideologyIds.includes(ideologyId)) out.push(e);
    }
    return out;
  }

  /** The most recent events concerning a given polity id, newest-first (Phase 4). */
  forPolity(polityId: number, limit: number): SimEvent[] {
    const out: SimEvent[] = [];
    for (let i = this.ring.length - 1; i >= 0 && out.length < limit; i--) {
      const e = this.ring[i] as SimEvent;
      if (e.polityIds.includes(polityId)) out.push(e);
    }
    return out;
  }

  /** The most recent events concerning a given settlement id, newest-first (Phase 4). */
  forSettlement(settlementId: number, limit: number): SimEvent[] {
    const out: SimEvent[] = [];
    for (let i = this.ring.length - 1; i >= 0 && out.length < limit; i--) {
      const e = this.ring[i] as SimEvent;
      if (e.settlementIds.includes(settlementId)) out.push(e);
    }
    return out;
  }

  /** Total number of events ever emitted (part of the world state). */
  get count(): number {
    return this.totalCount;
  }

  /** The rolling stream digest as an unsigned 32-bit int (for world hashing). */
  get digest(): number {
    return this.streamDigest >>> 0;
  }

  private foldIntoDigest(event: SimEvent): void {
    const FNV_PRIME = 16777619;
    let h = this.streamDigest;
    const mix = (v: number): void => {
      h ^= v & 0xffff;
      h = Math.imul(h, FNV_PRIME);
    };
    // Encode kind as a stable small integer by its position in the enum values.
    mix(kindOrdinal(event.kind));
    mix(event.tick | 0);
    for (const s of event.subjects) mix(s | 0);
    for (const c of event.clanIds) mix((c | 0) ^ 0x5c1a);
    for (const i of event.ideologyIds) mix((i | 0) ^ 0x1de0);
    for (const p of event.polityIds) mix((p | 0) ^ 0x9031);
    for (const s of event.settlementIds) mix((s | 0) ^ 0x7e55);
    this.streamDigest = h >>> 0;
  }
}

/** Shared empty clan-id array (avoids per-event allocation for life events). */
const EMPTY_CLANS: readonly number[] = [];

const KIND_ORDER: readonly EventKind[] = [
  EventKind.Birth,
  EventKind.DeathStarvation,
  EventKind.DeathAge,
  EventKind.ComingOfAge,
  EventKind.Pairing,
  EventKind.Reproduction,
  EventKind.Milestone,
  EventKind.ClanFounded,
  EventKind.ClanJoined,
  EventKind.ClanLeft,
  EventKind.ClanMerged,
  EventKind.ClanSplit,
  EventKind.ClanDissolved,
  EventKind.ClanMigration,
  EventKind.FeudIgnited,
  EventKind.FeudCooled,
  EventKind.FaithFounded,
  EventKind.ProphetRises,
  EventKind.Schism,
  EventKind.IdeologySpreads,
  EventKind.IdeologyDeclines,
  EventKind.IdeologyExtinct,
  EventKind.Martyrdom,
  EventKind.PolityFounded,
  EventKind.PolityClanJoined,
  EventKind.PolityClanLeft,
  EventKind.PolityUnion,
  EventKind.PolityFractured,
  EventKind.PolityCollapsed,
  EventKind.PolityCrowned,
  EventKind.SettlementFounded,
  EventKind.SettlementAldea,
  EventKind.SettlementCiudad,
  EventKind.SettlementAbandoned,
  EventKind.SettlementSacked,
  EventKind.BorderTension,
  EventKind.Raid,
  EventKind.WarDeclared,
  EventKind.WarHero,
  EventKind.Conquest,
  EventKind.WarEnded,
  EventKind.DoctrineAdopted,
  EventKind.DoctrineShifted,
  EventKind.Innovation,
];

/** The stable ordinal of an event kind (for the hash-folded digest). */
export function kindOrdinal(kind: EventKind): number {
  const i = KIND_ORDER.indexOf(kind);
  return i < 0 ? 255 : i;
}
