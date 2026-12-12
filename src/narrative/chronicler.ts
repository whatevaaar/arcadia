// Arcadia — the chronicler: renders structured events to evocative Spanish.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The chronicler is the bridge from the sim's structured event log (ADR-0006) to
// the Spanish live feed and biographies. It is DETERMINISTIC: each event is
// rendered with an RNG forked from the world seed by the event id, so variant
// choices are reproducible per seed yet differ between events. The sim never
// holds Spanish literals; all phrasing lives in templates.ts / morphology.ts.

import { Rng } from '../engine/prng.js';
import { EventKind } from '../sim/events.js';
import type { SimEvent } from '../sim/events.js';
import { expandRule } from './grammar.js';
import type { Bindings } from './grammar.js';
import { LIVE_FEED_GRAMMAR } from './templates.js';
import { years } from './morphology.js';

/** Map an event kind to its grammar root rule name. */
function rootRuleFor(kind: EventKind): string {
  return kind; // enum values match the grammar root rule names by construction.
}

/**
 * Convert an age in TICKS to a human "años" phrase. The sim runs at 30 Hz and a
 * "year" of life is scaled for readability: we present age in whole in-world
 * years where one year ~ the maturity span, so numbers read naturally. The exact
 * scale is presentation-only (it never feeds sim state).
 */
function ageToYears(ageTicks: number, ticksPerYear: number): string {
  const y = Math.max(0, Math.floor(ageTicks / ticksPerYear));
  return years(y);
}

/** Options controlling presentation-only age formatting. */
export interface ChronicleOptions {
  /** Ticks that map to one displayed "año" (presentation scaling). */
  readonly ticksPerYear: number;
  /** A per-world salt so different worlds vary phrasing (from the seed). */
  readonly worldSalt: string;
}

/**
 * Render one event to a Spanish live-feed line. Deterministic given the event
 * and options: the RNG is seeded from (worldSalt, event id).
 */
export function renderEvent(event: SimEvent, opts: ChronicleOptions): string {
  const rng = Rng.fromSeed(`${opts.worldSalt}:ev:${event.id}`);
  const isClan = isClanEvent(event.kind);
  const bindings: Bindings = {
    name: event.payload.name ?? '',
    // For clan events, {clan}/{other} bind to the clan names; for life events,
    // {other} binds to the partner being. This keeps the i18n boundary clean:
    // the sim carries structured fields; the grammar names them in Spanish.
    other: isClan ? (event.payload.otherClanName ?? '') : (event.payload.otherName ?? ''),
    clan: event.payload.clanName ?? '',
    child: event.payload.childName ?? '',
    size: event.payload.size !== undefined ? String(event.payload.size) : '',
    age: event.payload.age !== undefined ? ageToYears(event.payload.age, opts.ticksPerYear) : '',
  };
  return expandRule(LIVE_FEED_GRAMMAR, rootRuleFor(event.kind), bindings, rng);
}

/** Render a batch of events (oldest-first) to lines, newest-last. */
export function renderEvents(events: readonly SimEvent[], opts: ChronicleOptions): string[] {
  return events.map((e) => renderEvent(e, opts));
}

/** Whether an event kind is dramatic enough to accentuate in the feed. */
export function isDramatic(kind: EventKind): boolean {
  return (
    kind === EventKind.DeathStarvation ||
    kind === EventKind.DeathAge ||
    kind === EventKind.Reproduction ||
    // Phase 2: social upheavals are inherently dramatic.
    kind === EventKind.ClanMerged ||
    kind === EventKind.ClanSplit ||
    kind === EventKind.ClanDissolved ||
    kind === EventKind.FeudIgnited
  );
}

/** Whether an event kind is a Phase-2 clan/society event. */
export function isClanEvent(kind: EventKind): boolean {
  return (
    kind === EventKind.ClanFounded ||
    kind === EventKind.ClanJoined ||
    kind === EventKind.ClanLeft ||
    kind === EventKind.ClanMerged ||
    kind === EventKind.ClanSplit ||
    kind === EventKind.ClanDissolved ||
    kind === EventKind.ClanMigration ||
    kind === EventKind.FeudIgnited ||
    kind === EventKind.FeudCooled
  );
}
