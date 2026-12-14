// Arcadia — event→glyph mapping + archetype/clash glyph vocabulary (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PURE, RENDER-TIME presentation logic (ADR-0016). It maps the existing sim event
// stream to EPHEMERAL floating glyphs (a heart on reproduction, swords on war, a
// skull on death, a halo/prayer on conversion, a lightning on schism, "!" on
// flee, zzz on rest, a crown on coronation, a flag on founding, a broken heart on
// bereavement, …) and defines the persistent ARCHETYPE icons + the CLASH glyph.
//
// This lives in src/render/** (presentation only). It reads events but never
// mutates sim state; the glyph OBJECTS it drives are pooled and animated by the
// renderer's own real clock (allowed in src/render/**, ADR-0002/0004). The pure
// MAPPING here is unit-tested in isolation (tests/glyphs.test.ts). The glyph
// characters are universal pictographs, not localized text, so they are not part
// of the Spanish i18n boundary (ADR-0001/0006).

import { EventKind } from '../sim/events.js';
import type { ArchetypeKey } from '../sim/archetype.js';

/** A stable glyph identity (what pictograph + how it should feel). */
export interface GlyphSpec {
  /** The pictograph to draw (emoji/unicode; universal, not localized). */
  readonly char: string;
  /** A hue hint in [0,360) for a colored accent, or -1 to use the subject hue. */
  readonly hue: number;
  /** How long the ephemeral glyph floats, in milliseconds (render clock). */
  readonly ttlMs: number;
  /** Whether this is a "dramatic" glyph (bigger, slower, emphasized). */
  readonly dramatic: boolean;
}

/**
 * Map a sim event kind to an ephemeral glyph, or null if the event should not
 * spawn a floating glyph (most macro/structural events are shown elsewhere).
 * Pure + deterministic. The renderer spawns a pooled, animated glyph over the
 * event's subject when this returns non-null.
 */
export function glyphForEvent(kind: EventKind): GlyphSpec | null {
  switch (kind) {
    // --- Life (the core ephemeral beats) ---
    case EventKind.Reproduction:
      return { char: '❤', hue: 340, ttlMs: 1600, dramatic: false };
    case EventKind.Pairing:
      return { char: '💞', hue: 330, ttlMs: 1400, dramatic: false };
    case EventKind.Birth:
      return { char: '✦', hue: 55, ttlMs: 1500, dramatic: false };
    case EventKind.DeathAge:
      return { char: '✝', hue: 220, ttlMs: 1900, dramatic: true };
    case EventKind.DeathStarvation:
      return { char: '☠', hue: 0, ttlMs: 1900, dramatic: true };
    case EventKind.ComingOfAge:
      return { char: '✧', hue: 150, ttlMs: 1300, dramatic: false };
    case EventKind.Milestone:
      return { char: '★', hue: 48, ttlMs: 1500, dramatic: false };
    // --- Faith ---
    case EventKind.IdeologySpreads:
      return { char: '🙏', hue: 275, ttlMs: 1500, dramatic: false };
    case EventKind.ProphetRises:
    case EventKind.FaithFounded:
      return { char: '☀', hue: 50, ttlMs: 2000, dramatic: true };
    case EventKind.Schism:
      return { char: '⚡', hue: 285, ttlMs: 2000, dramatic: true };
    case EventKind.Martyrdom:
      return { char: '🕯', hue: 45, ttlMs: 2200, dramatic: true };
    // --- Society / civilization ---
    case EventKind.ClanFounded:
    case EventKind.SettlementFounded:
    case EventKind.PolityFounded:
      return { char: '⚑', hue: 200, ttlMs: 1800, dramatic: false };
    case EventKind.PolityCrowned:
      return { char: '♔', hue: 48, ttlMs: 2100, dramatic: true };
    case EventKind.SettlementCiudad:
      return { char: '🏛', hue: 40, ttlMs: 2000, dramatic: true };
    case EventKind.FeudIgnited:
      return { char: '✶', hue: 20, ttlMs: 1500, dramatic: false };
    // --- War ---
    case EventKind.Raid:
    case EventKind.WarDeclared:
      return { char: '⚔', hue: 5, ttlMs: 2100, dramatic: true };
    case EventKind.WarHero:
      return { char: '⚜', hue: 45, ttlMs: 2000, dramatic: true };
    case EventKind.Conquest:
    case EventKind.SettlementSacked:
      return { char: '🔥', hue: 18, ttlMs: 2200, dramatic: true };
    default:
      return null;
  }
}

/**
 * The runtime-affect glyphs a renderer may spawn directly from a being's PROJECTED
 * action/mood (not from an event) — "!" when fleeing, "z" when resting, a fork for
 * eating, a sprig for foraging, two faces for socialising, a heart for courting.
 * Keyed by the action name string (ActionKind) so the renderer can poll them.
 * Monochrome unicode pictographs are preferred over emoji: they stay crisp at the
 * small floating sizes and take the glyph stroke/halo cleanly.
 */
export function glyphForAction(action: string): GlyphSpec | null {
  switch (action) {
    case 'flee':
      return { char: '❗', hue: 0, ttlMs: 900, dramatic: false };
    case 'rest':
      // "sleep" cue — the zzz pictograph, legible even tiny.
      return { char: '💤', hue: 210, ttlMs: 1100, dramatic: false };
    case 'eat':
      return { char: '🍴', hue: 35, ttlMs: 1000, dramatic: false };
    case 'forage':
      return { char: '🌿', hue: 120, ttlMs: 1000, dramatic: false };
    case 'socialize':
      return { char: '💬', hue: 200, ttlMs: 1100, dramatic: false };
    case 'seekMate':
    case 'reproduce':
      // "mate"/courting cue — a soft heart, quieter than the reproduction EVENT.
      return { char: '❦', hue: 335, ttlMs: 1100, dramatic: false };
    default:
      return null;
  }
}

/**
 * Persistent dominant-need pictographs, indexed to match the sim's NEED_KEYS order
 * (hunger, rest, safety, reproduction, belonging, status). The renderer draws the
 * one for a being's {@link RenderEntity.dominantNeed} as a small, always-on badge in
 * the Detail band — a legible "what does this creature want right now" at a glance.
 * Monochrome unicode pictographs, universal (not localized, ADR-0001/0006).
 */
export const NEED_ICONS: readonly string[] = [
  '🍖', // hunger   — a drumstick (wants food)
  '🌙', // rest     — a crescent (wants sleep)
  '🛡', // safety   — a shield (feels unsafe / wants safety)
  '❦', //  reproduction — a heart flourish (wants a mate)
  '👥', // belonging — two figures (wants company)
  '⭑', //  status    — a star (wants standing)
];

/** The persistent need-badge pictograph for a dominant-need index, or '' if none. */
export function needIcon(index: number): string {
  return index >= 0 && index < NEED_ICONS.length ? (NEED_ICONS[index] as string) : '';
}

/**
 * The index of the most-pressing need over a need vector (argmax), or -1 when no
 * need rises above `floor` (so a content being shows no badge). Pure + deterministic
 * with a LOWEST-INDEX tie-break (NEED_KEYS order), so the same inputs always pick the
 * same badge. A read-only derivation — it never touches sim/hashed state (ADR-0016).
 */
export function dominantNeedIndex(needs: readonly number[], floor = 0.55): number {
  let best = -1;
  let bestVal = floor;
  for (let i = 0; i < needs.length; i++) {
    const v = needs[i] as number;
    if (v > bestVal) {
      bestVal = v;
      best = i;
    }
  }
  return best;
}

/** The persistent icon pictograph for each personality archetype (badge/ficha). */
export const ARCHETYPE_ICONS: Readonly<Record<ArchetypeKey, string>> = {
  zealot: '☀',
  warlord: '⚔',
  sage: '✶',
  wanderer: '➳',
  matriarch: '❦',
  firebrand: '✸',
  loyalist: '⛨',
  hermit: '☾',
  schemer: '✦',
  peacemaker: '☮',
  everyperson: '•',
};

/** The icon for an archetype key, with a safe fallback. */
export function archetypeIcon(key: ArchetypeKey): string {
  return ARCHETYPE_ICONS[key] ?? '•';
}

/** The CLASH glyph spawned when two incompatible archetypes produce friction. */
export const CLASH_GLYPH: GlyphSpec = { char: '✺', hue: 10, ttlMs: 1300, dramatic: true };
