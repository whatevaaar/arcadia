// Arcadia — event taxonomy + deterministic ordered event log (ADR-0006).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Events are first-class structured facts (ADR-0006): sim systems and the
// Director emit them; the chronicle renders them to Spanish later. Events never
// contain rendered prose — only entity ids and structured payload — so the same
// event can be re-rendered in a live feed, a biography, or a future chronicle
// page. The log is append-only and part of hashed state (a rolling digest), so
// the event stream is reproducible per seed for regression tests.

/** The Phase-1 event taxonomy. Extended in later phases (clans, beliefs, war). */
export enum EventKind {
  Birth = 'birth',
  DeathStarvation = 'death_starvation',
  DeathAge = 'death_age',
  ComingOfAge = 'coming_of_age',
  Pairing = 'pairing',
  Reproduction = 'reproduction',
  Milestone = 'milestone',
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

  /** Emit a new event; returns the stored record. Subjects are copied. */
  emit(
    kind: EventKind,
    tick: number,
    subjects: readonly number[],
    payload: EventPayload,
  ): SimEvent {
    const event: SimEvent = {
      id: this.nextId++,
      kind,
      tick,
      subjects: subjects.slice(),
      payload,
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

  /** The most recent events touching a given entity slot, newest-first. */
  forEntity(slot: number, limit: number): SimEvent[] {
    const out: SimEvent[] = [];
    for (let i = this.ring.length - 1; i >= 0 && out.length < limit; i--) {
      const e = this.ring[i] as SimEvent;
      if (e.subjects.includes(slot)) out.push(e);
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
    this.streamDigest = h >>> 0;
  }
}

const KIND_ORDER: readonly EventKind[] = [
  EventKind.Birth,
  EventKind.DeathStarvation,
  EventKind.DeathAge,
  EventKind.ComingOfAge,
  EventKind.Pairing,
  EventKind.Reproduction,
  EventKind.Milestone,
];

/** The stable ordinal of an event kind (for the hash-folded digest). */
export function kindOrdinal(kind: EventKind): number {
  const i = KIND_ORDER.indexOf(kind);
  return i < 0 ? 255 : i;
}
