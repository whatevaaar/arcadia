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
import { years, genderBindings } from './morphology.js';
import { doctrinePhrase, archetypeLabel } from '../ui/strings.js';

/**
 * A salience-driven intensity TIER in {0,1,2} for an event (Wave 1). Presentation-
 * only and deterministic: a pure function of the event. The feed grades its
 * register by this tier — the gravest beats (a notable death, a schism, a war
 * declaration/conquest/sack) get a heavier Spanish variant. The tier is seeded by
 * the kind's inherent weight, raised by any `salience` the payload carries and by
 * the legible proxies already on the payload (age at death, casualties/size), so
 * the heaviest beats escalate even before the sim populates `salience`.
 */
export function intensityTier(event: SimEvent): 0 | 1 | 2 {
  if (!GRADED_KINDS.has(event.kind)) return 0;
  const p = event.payload;
  // Normalised signal in ~[0,1]: the explicit salience hint if present, plus the
  // event-family proxies that read as "this one mattered".
  let signal = clamp01((p.salience ?? 0) / 5);
  if (event.kind === EventKind.DeathAge || event.kind === EventKind.DeathStarvation) {
    // A long life (high age at death) reads as a weightier passing.
    signal = Math.max(signal, clamp01((p.age ?? 0) / 9000));
  }
  if (
    event.kind === EventKind.WarDeclared ||
    event.kind === EventKind.Conquest ||
    event.kind === EventKind.SettlementSacked
  ) {
    // Casualties/size ride on the war payload; more blood → graver register.
    signal = Math.max(signal, clamp01((p.size ?? 0) / 12));
  }
  if (event.kind === EventKind.Schism) {
    // A schism is inherently an upheaval: it floors into the mid tier.
    signal = Math.max(signal, 0.5);
  }
  if (signal >= 0.66) return 2;
  if (signal >= 0.33) return 1;
  return 0;
}

/** The event kinds that have a register-graded (grave) variant family. */
const GRADED_KINDS = new Set<EventKind>([
  EventKind.DeathAge,
  EventKind.DeathStarvation,
  EventKind.Schism,
  EventKind.WarDeclared,
  EventKind.Conquest,
  EventKind.SettlementSacked,
]);

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** Map an event to its grammar root rule name. Most kinds map 1:1 to a rule by
 * their enum value; a schism picks a parent→child vs internal-only phrasing based
 * on whether a sect name is present (so the line always reads with the right
 * number of faith names). Wave 1: a high-salience beat routes to the GRAVE
 * register variant (a heavier Spanish phrasing) when one exists. */
function rootRuleFor(event: SimEvent): string {
  const grave = intensityTier(event) >= 2;
  const p = event.payload;
  if (event.kind === EventKind.Schism) {
    const named = (p.otherIdeologyName ?? '') !== '';
    const base = named ? 'schism' : 'schism_internal';
    return grave ? `${base}_grave` : base;
  }
  // Wave 2 — NAMED-PROTAGONIST variants: a macro founding/war with a named ruler
  // reads with a face. These take priority over the grave register (the named
  // variant already carries weight); only fire when the protagonist is present.
  const hasProtagonist = (p.protagonist ?? '') !== '';
  if (hasProtagonist && event.kind === EventKind.PolityFounded) return 'polity_founded_named';
  if (hasProtagonist && event.kind === EventKind.WarDeclared) return 'war_declared_named';
  // Wave 2 — CONTINUITY callback: a coming-of-age for a being we "saw born". The
  // sim sets `bornTick` on the payload ONLY when the being's Birth event is still
  // in the retained live window (the observer could literally scroll back to it),
  // so the presence of the field is itself the deterministic "seen" signal.
  if (event.kind === EventKind.ComingOfAge && p.bornTick !== undefined) {
    return 'coming_of_age_seen';
  }
  if (grave && GRADED_KINDS.has(event.kind)) {
    return `${event.kind}_grave`; // e.g. 'war_declared' → 'war_declared_grave'
  }
  return event.kind; // enum values match the grammar root rule names by construction.
}

/** Spanish tier words per the (English) settlement tier key (i18n boundary). */
const TIER_WORDS: Record<string, string> = {
  camp: 'campamento',
  aldea: 'aldea',
  ciudad: 'ciudad',
};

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
  const isIdeology = isIdeologyEvent(event.kind);
  const isPolityOrWar = isPolityEvent(event.kind) || isWarEvent(event.kind);
  // A war-end line needs its outcome sub-phrase expanded first (so {realm}/{other}
  // bind inside it); it is then substituted as the {outcome} slot.
  let outcomeLine = '';
  if (event.kind === EventKind.WarEnded) {
    const outcomeKey = event.payload.outcome ?? 'peace';
    outcomeLine = expandRule(
      LIVE_FEED_GRAMMAR,
      `outcome_${outcomeKey}`,
      {
        realm: event.payload.polityName ?? '',
        other: event.payload.otherPolityName ?? '',
      },
      rng,
    );
  }
  const bindings: Bindings = {
    // Wave 2 — gender-agreement slots (la/el, colmada/colmado, …) for the subject.
    ...genderBindings(event.payload.sex),
    name: event.payload.name ?? '',
    // Wave 2 — named macro protagonist + its Spanish archetype epithet.
    protagonist: event.payload.protagonist ?? '',
    epithet: event.payload.protagonistEpithet
      ? archetypeLabel(event.payload.protagonistEpithet)
      : '',
    // {other} binds to the partner being (life), the second clan (clan), the
    // second faith (ideology), or the rival realm (polity/war), by event family.
    // This keeps the i18n boundary clean: the sim carries structured fields; the
    // grammar names them.
    other: isClan
      ? (event.payload.otherClanName ?? '')
      : isIdeology
        ? (event.payload.otherIdeologyName ?? '')
        : event.kind === EventKind.DoctrineShifted
          ? doctrinePhrase(event.payload.previousDoctrine ?? '')
          : isPolityOrWar
            ? (event.payload.otherPolityName ?? '')
            : (event.payload.otherName ?? ''),
    clan: event.payload.clanName ?? '',
    ideology: event.payload.ideologyName ?? '',
    realm: event.payload.polityName ?? '',
    doctrine: doctrinePhrase(event.payload.doctrine ?? ''),
    settlement: event.payload.settlementName ?? '',
    tier: event.payload.settlementTier ? (TIER_WORDS[event.payload.settlementTier] ?? '') : '',
    outcome: outcomeLine,
    child: event.payload.childName ?? '',
    size: event.payload.size !== undefined ? String(event.payload.size) : '',
    age: event.payload.age !== undefined ? ageToYears(event.payload.age, opts.ticksPerYear) : '',
  };
  return expandRule(LIVE_FEED_GRAMMAR, rootRuleFor(event), bindings, rng);
}

/** Render a batch of events (oldest-first) to lines, newest-last. */
export function renderEvents(events: readonly SimEvent[], opts: ChronicleOptions): string[] {
  return events.map((e) => renderEvent(e, opts));
}

/**
 * Whether an event kind belongs in the LIVE firehose scroll (Wave 2, item A).
 * PRESENTATION-ONLY: `pairing` is emitted on every reproduction attempt and was
 * measured at 32–39% of all feed events, drowning wars/schisms/cities ~9:1. We
 * HIDE it from the live "all" scroll to lift the dramatic signal above the
 * routine noise — but it STAYS in the hashed event log, in biographies, and in a
 * followed being's own thread (where a courtship is relevant, not noise). This is
 * a display filter: it does NOT touch emission, so the world hash is unchanged.
 */
export function isFeedVisible(kind: EventKind): boolean {
  return kind !== EventKind.Pairing;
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
    kind === EventKind.FeudIgnited ||
    // Phase 3: faith upheavals are inherently dramatic.
    kind === EventKind.FaithFounded ||
    kind === EventKind.ProphetRises ||
    kind === EventKind.Schism ||
    kind === EventKind.Martyrdom ||
    kind === EventKind.IdeologyExtinct ||
    // Phase 4: civilization + war are the headline-grade events.
    kind === EventKind.PolityFounded ||
    kind === EventKind.PolityUnion ||
    kind === EventKind.PolityFractured ||
    kind === EventKind.PolityCollapsed ||
    kind === EventKind.SettlementCiudad ||
    kind === EventKind.SettlementSacked ||
    kind === EventKind.Raid ||
    kind === EventKind.WarDeclared ||
    kind === EventKind.WarHero ||
    kind === EventKind.Conquest ||
    kind === EventKind.WarEnded ||
    // Slice 2b: a realm defining/changing its doctrine is a legible turn.
    kind === EventKind.DoctrineAdopted ||
    kind === EventKind.DoctrineShifted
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

/** Whether an event kind is a Phase-3 ideology/faith event. */
export function isIdeologyEvent(kind: EventKind): boolean {
  return (
    kind === EventKind.FaithFounded ||
    kind === EventKind.ProphetRises ||
    kind === EventKind.Schism ||
    kind === EventKind.IdeologySpreads ||
    kind === EventKind.IdeologyDeclines ||
    kind === EventKind.IdeologyExtinct ||
    kind === EventKind.Martyrdom
  );
}

/** Whether an event kind is a Phase-4 polity/nation event. */
export function isPolityEvent(kind: EventKind): boolean {
  return (
    kind === EventKind.PolityFounded ||
    kind === EventKind.PolityClanJoined ||
    kind === EventKind.PolityClanLeft ||
    kind === EventKind.PolityUnion ||
    kind === EventKind.PolityFractured ||
    kind === EventKind.PolityCollapsed ||
    kind === EventKind.PolityCrowned ||
    // Slice 2b: doctrine adopt/shift are realm-scoped (bind {realm}).
    kind === EventKind.DoctrineAdopted ||
    kind === EventKind.DoctrineShifted
  );
}

/** Whether an event kind is a Phase-4 war/conflict event. */
export function isWarEvent(kind: EventKind): boolean {
  return (
    kind === EventKind.BorderTension ||
    kind === EventKind.Raid ||
    kind === EventKind.WarDeclared ||
    kind === EventKind.WarHero ||
    kind === EventKind.Conquest ||
    kind === EventKind.WarEnded
  );
}
