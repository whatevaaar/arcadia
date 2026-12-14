// Arcadia — the live "ficha viva" subject-panel view model + assembly (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PURE, DETERMINISTIC projection logic (ADR-0016). It assembles the LIVE subject
// panel's data for a followed/selected INDIVIDUAL from existing projections: the
// biography, the derived personality archetype + role + mood, beliefs + conviction,
// recent personal events (their thread), and ranked, typed relationships. The
// panel is distinct from the click-only biography drawer (which stays).
//
// It never mutates sim state and is never hashed — a read-only derivation. Pure
// arithmetic + comparisons; unit-tested in isolation (tests/subject-panel.test.ts).
// English keys only; Spanish labels live in the strings module (ADR-0001/0006).

import type { BeingBiography } from './biography.js';
import type { SimEvent } from './events.js';
import type { Archetype } from './archetype.js';
import { deriveArchetype, deriveMood } from './archetype.js';
import type { MoodKey } from './archetype.js';
import { rankRelationships } from './relationships.js';
import type { Relationship, TieInput } from './relationships.js';
import { hueForClan } from './society.js';

/** A stable social ROLE key (mapped to a Spanish label by the UI). */
export type RoleKey =
  | 'ruler' // gobernante (realm ruler)
  | 'prophet' // profeta (faith founder)
  | 'heretic' // hereje (a lone zealot of a tiny/odd faith)
  | 'martyrToBe' // mártir-en-potencia (a frail, salient, zealous being)
  | 'clanLeader' // líder de clan
  | 'elder' // anciano (near end of a long life)
  | 'firebrand' // agitador (aggressive + salient)
  | 'commoner'; // sin rango notable

/** Inputs to {@link deriveRole} beyond the biography (already-derived flags). */
export interface RoleInput {
  readonly isRuler: boolean;
  readonly isProphet: boolean;
  /** Whether the being leads its clan (top-salience member). */
  readonly isClanLeader: boolean;
  /** Whether its ideology is a tiny splinter (heretic context). */
  readonly inSplinterFaith: boolean;
  readonly health: number;
  readonly ageFraction: number; // age / lifespan in [0,1]
  readonly salience: number; // Director salience (unbounded ~[0,8])
  readonly aggression: number;
  readonly piety: number;
}

/**
 * Derive a being's single most notable ROLE (pure, deterministic). A fixed
 * priority of legible social positions. Thresholds are explicit so it is tunable
 * and testable. Falls back to 'commoner'.
 */
export function deriveRole(r: RoleInput): RoleKey {
  if (r.isRuler) return 'ruler';
  if (r.isProphet) return 'prophet';
  // A martyr-in-waiting: a frail, salient, pious being (poised to die for a faith).
  if (r.health <= 0.35 && r.salience >= 3 && r.piety >= 0.55) return 'martyrToBe';
  if (r.inSplinterFaith && r.piety >= 0.6) return 'heretic';
  if (r.isClanLeader) return 'clanLeader';
  if (r.ageFraction >= 0.85) return 'elder';
  if (r.aggression >= 0.7 && r.salience >= 2.5) return 'firebrand';
  return 'commoner';
}

/** A compact belief reading for the panel (axis values + conviction). */
export interface BeliefReading {
  /** Per-axis belief values in [0,1], in canonical BELIEF_AXES order. */
  readonly axes: Readonly<Record<string, number>>;
  readonly conviction: number;
  /** The ideology name, or '' if faithless. */
  readonly faithName: string;
  readonly ideologyId: number;
  /** The faith's dominant TENET KEYS (strongest-first, English keys; the UI maps
   * them to the Spanish creed one-liner + tendency). Empty if faithless (Wave 4 B). */
  readonly tenetKeys: readonly string[];
}

/** The fully-assembled live subject-panel view model (one individual). */
export interface SubjectPanel {
  readonly slot: number;
  readonly name: string;
  readonly cultureId: number;
  readonly sex: number;
  /** Age in ticks (UI scales to years). */
  readonly age: number;
  readonly lifespan: number;
  readonly health: number;
  readonly alive: boolean;
  /** The being's current action key (→ Spanish intent). */
  readonly action: string;
  /** Clan / faith / realm context (names + ids for links). */
  readonly clanId: number;
  readonly clanName: string;
  /** The clan's stable hue in [0,360) (via `hueForClan`), or -1 if unaffiliated —
   * drives the color swatch on the clan line (Wave 4 B). Projection-only. */
  readonly clanHue: number;
  readonly polityId: number;
  readonly polityName: string;
  /** The derived personality archetype (label + icon + traits + intensity). */
  readonly archetype: Archetype;
  /** The derived social role. */
  readonly role: RoleKey;
  /** The derived current mood. */
  readonly mood: MoodKey;
  /** Beliefs + conviction + faith. */
  readonly beliefs: BeliefReading;
  /** The being's recent personal events, newest-first (their thread). */
  readonly recentEvents: readonly SimEvent[];
  /** Ranked, typed, clickable relationships. */
  readonly relationships: readonly Relationship[];
  readonly salience: number;
}

/** Everything the assembler needs beyond the biography. */
export interface SubjectPanelContext {
  /** The named, enriched affinity ties for the relationship ranker. */
  readonly ties: readonly TieInput[];
  /** The legible event window (for lineage + the personal thread). */
  readonly events: readonly SimEvent[];
  readonly isClanLeader: boolean;
  readonly inSplinterFaith: boolean;
}

/**
 * Assemble the live subject panel from a biography + context (pure). Derives the
 * archetype, role, mood, and ranked relationships. Deterministic over its inputs.
 */
export function assembleSubjectPanel(bio: BeingBiography, ctx: SubjectPanelContext): SubjectPanel {
  const archetype = deriveArchetype(bio.genes);
  const ageFraction = bio.lifespan > 0 ? bio.age / bio.lifespan : 1;
  const role = deriveRole({
    isRuler: bio.isRuler,
    isProphet: bio.isProphet,
    isClanLeader: ctx.isClanLeader,
    inSplinterFaith: ctx.inSplinterFaith,
    health: bio.health,
    ageFraction,
    salience: bio.salience,
    aggression: bio.genes.aggression,
    piety: bio.genes.piety,
  });
  const mood = deriveMood({
    hunger: bio.needs.hunger,
    rest: bio.needs.rest,
    safety: bio.needs.safety,
    reproduction: bio.needs.reproduction,
    belonging: bio.needs.belonging,
    status: bio.needs.status,
    health: bio.health,
  });
  const relationships = rankRelationships({
    subject: bio.slot,
    ties: ctx.ties,
    events: ctx.events,
  });
  return {
    slot: bio.slot,
    name: bio.name,
    cultureId: bio.cultureId,
    sex: bio.sex,
    age: bio.age,
    lifespan: bio.lifespan,
    health: bio.health,
    alive: bio.alive,
    action: bio.action,
    clanId: bio.clanId,
    clanName: bio.clanName,
    clanHue: bio.clanId >= 0 ? hueForClan(bio.clanId) : -1,
    polityId: bio.polityId,
    polityName: bio.polityName,
    archetype,
    role,
    mood,
    beliefs: {
      axes: bio.beliefs,
      conviction: bio.conviction,
      faithName: bio.ideologyName,
      ideologyId: bio.ideologyId,
      tenetKeys: bio.faithTenetKeys,
    },
    recentEvents: bio.deeds,
    relationships,
    salience: bio.salience,
  };
}
