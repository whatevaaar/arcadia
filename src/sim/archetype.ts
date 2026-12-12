// Arcadia — personality archetypes + roles derived from gene vectors (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PURE, DETERMINISTIC projection logic (ADR-0016): given a being's heritable gene
// vector (+ a few already-derived flags), it labels a stable PERSONALITY
// ARCHETYPE and a ROLE, plus the strongest descriptive traits. This is a
// read-only derivation of existing sim state — it never mutates anything and is
// never folded into the world hash. It uses only +,-,*,/ and comparisons (no
// Math.random / Date.now), so it is safe to live under src/sim/** and is unit-
// tested in isolation (tests/archetype.test.ts). English keys only; the Spanish
// labels live in the strings module (i18n boundary, ADR-0001/0006).

import { GENE_KEYS } from './genes.js';
import type { GeneKey, GeneVector } from './genes.js';

/** A stable archetype key (mapped to a Spanish label + icon by the UI). */
export type ArchetypeKey =
  | 'zealot' // high piety + ambition (El Zelote)
  | 'warlord' // high aggression + ambition
  | 'sage' // high curiosity + piety, low aggression
  | 'wanderer' // high curiosity, low loyalty/sociability
  | 'matriarch' // high sociability + loyalty (the binder)
  | 'firebrand' // high aggression + curiosity (the agitator)
  | 'loyalist' // high loyalty, low ambition (the steadfast)
  | 'hermit' // low sociability, low ambition (the recluse)
  | 'schemer' // high ambition, low loyalty (the opportunist)
  | 'peacemaker' // low aggression, high sociability + piety
  | 'everyperson'; // no strong pole — an ordinary soul

/** The archetype keys in a stable order (the index is a compact render id). */
export const ARCHETYPE_KEYS = [
  'zealot',
  'warlord',
  'sage',
  'wanderer',
  'matriarch',
  'firebrand',
  'loyalist',
  'hermit',
  'schemer',
  'peacemaker',
  'everyperson',
] as const satisfies readonly ArchetypeKey[];

/** The compact numeric id of an archetype (for the render projection). */
export function archetypeId(key: ArchetypeKey): number {
  const i = ARCHETYPE_KEYS.indexOf(key);
  return i < 0 ? ARCHETYPE_KEYS.length - 1 : i;
}

/** The archetype key for a compact numeric id (safe fallback). */
export function archetypeKeyOf(id: number): ArchetypeKey {
  return (ARCHETYPE_KEYS[id] ?? 'everyperson') as ArchetypeKey;
}

/** A derived descriptive trait key (an adjective); strongest-first on a profile. */
export type TraitKey =
  | 'ambitious'
  | 'humble'
  | 'devout'
  | 'impious'
  | 'loyal'
  | 'disloyal'
  | 'fierce'
  | 'gentle'
  | 'curious'
  | 'incurious'
  | 'gregarious'
  | 'solitary';

/** A compact, stable personality archetype projection for a being. */
export interface Archetype {
  /** The single archetype label key (→ Spanish label + icon). */
  readonly key: ArchetypeKey;
  /** The icon glyph key the renderer/legend draws for this archetype. */
  readonly icon: ArchetypeKey;
  /** The 2–3 strongest descriptive traits, strongest-first (→ Spanish). */
  readonly traits: readonly TraitKey[];
  /** How "extreme"/characterful this personality is in [0,1] (badge intensity). */
  readonly intensity: number;
}

/** The two-sided trait keys for a gene (its high pole and low pole). */
const GENE_TRAITS: Readonly<Record<GeneKey, { high: TraitKey; low: TraitKey }>> = {
  aggression: { high: 'fierce', low: 'gentle' },
  curiosity: { high: 'curious', low: 'incurious' },
  piety: { high: 'devout', low: 'impious' },
  sociability: { high: 'gregarious', low: 'solitary' },
  ambition: { high: 'ambitious', low: 'humble' },
  loyalty: { high: 'loyal', low: 'disloyal' },
};

/** How far from the neutral 0.5 a gene must be to count as a strong pole. */
const STRONG_POLE = 0.22;

/**
 * Derive the descriptive traits for a gene vector, strongest-first. A trait is
 * emitted for each gene whose value is far enough from 0.5 (high → its high-pole
 * adjective, low → its low-pole adjective). Deterministic: iteration is in the
 * canonical GENE_KEYS order; ties break by that order. Returns up to `limit`.
 */
export function deriveTraits(genes: GeneVector, limit = 3): TraitKey[] {
  const scored: { trait: TraitKey; strength: number }[] = [];
  for (const g of GENE_KEYS) {
    const v = genes[g];
    const dev = v - 0.5;
    const mag = dev < 0 ? -dev : dev;
    if (mag < STRONG_POLE) continue;
    const pair = GENE_TRAITS[g];
    scored.push({ trait: dev >= 0 ? pair.high : pair.low, strength: mag });
  }
  // Strongest-first; stable (GENE_KEYS order preserved for equal strengths since
  // Array.sort is stable in modern engines, but make it explicit for safety).
  scored.sort((a, b) => b.strength - a.strength);
  return scored.slice(0, limit).map((s) => s.trait);
}

/**
 * Overall personality intensity in [0,1]: the mean absolute deviation of the
 * genes from neutral, scaled so a fully-extreme being reads as 1. Drives how
 * loud the archetype badge is. Pure arithmetic.
 */
export function personalityIntensity(genes: GeneVector): number {
  let sum = 0;
  for (const g of GENE_KEYS) {
    const dev = genes[g] - 0.5;
    sum += dev < 0 ? -dev : dev;
  }
  // Max mean deviation is 0.5 (all genes at 0 or 1); normalise to [0,1].
  const mean = sum / GENE_KEYS.length;
  const v = mean / 0.5;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Classify a being's single personality archetype from its genes (pure,
 * deterministic). A fixed priority of legible personality "shapes": the strongest
 * characterful combination wins. Thresholds are explicit so this is tunable and
 * testable. Falls back to 'everyperson' for a being with no strong pole.
 */
export function classifyArchetype(genes: GeneVector): ArchetypeKey {
  const { aggression, curiosity, piety, sociability, ambition, loyalty } = genes;
  const hi = (v: number): boolean => v >= 0.62;
  const lo = (v: number): boolean => v <= 0.38;

  // Priority order: the most dramatic / legible shapes first.
  if (hi(piety) && hi(ambition)) return 'zealot';
  if (hi(aggression) && hi(ambition)) return 'warlord';
  if (hi(aggression) && hi(curiosity)) return 'firebrand';
  if (hi(ambition) && lo(loyalty)) return 'schemer';
  if (hi(curiosity) && hi(piety) && lo(aggression)) return 'sage';
  if (hi(curiosity) && (lo(loyalty) || lo(sociability))) return 'wanderer';
  if (hi(sociability) && hi(loyalty)) return 'matriarch';
  if (lo(aggression) && hi(sociability) && hi(piety)) return 'peacemaker';
  if (hi(loyalty) && lo(ambition)) return 'loyalist';
  if (lo(sociability) && lo(ambition)) return 'hermit';
  return 'everyperson';
}

/** Build the full archetype projection for a gene vector. */
export function deriveArchetype(genes: GeneVector): Archetype {
  const key = classifyArchetype(genes);
  return {
    key,
    icon: key,
    traits: deriveTraits(genes),
    intensity: personalityIntensity(genes),
  };
}

/** The current need/mood a being is feeling most strongly (→ Spanish mood). */
export type MoodKey =
  'starving' | 'weary' | 'afraid' | 'amorous' | 'lonely' | 'ambitious' | 'content';

/** Inputs to {@link deriveMood}: the being's current need levels [0,1]. */
export interface MoodInput {
  readonly hunger: number;
  readonly rest: number;
  readonly safety: number;
  readonly reproduction: number;
  readonly belonging: number;
  readonly status: number;
  /** Current health [0,1] (a low value tips toward peril moods). */
  readonly health: number;
}

/**
 * Derive the dominant mood from current needs (pure, deterministic). The most
 * pressing need wins; thresholds are explicit. `safety` here is the SAFETY need
 * (higher = less safe in this model's convention, as it rises while fleeing), so
 * a high safety-need reads as fear. Falls back to 'content' when nothing presses.
 */
export function deriveMood(m: MoodInput): MoodKey {
  // Weighted pressing-ness per candidate mood; the strongest above a floor wins.
  const cands: { mood: MoodKey; score: number }[] = [
    { mood: 'starving', score: m.hunger >= 0.8 ? m.hunger : 0 },
    { mood: 'afraid', score: m.safety >= 0.6 ? m.safety : 0 },
    { mood: 'weary', score: m.rest >= 0.75 ? m.rest : 0 },
    { mood: 'amorous', score: m.reproduction >= 0.7 ? m.reproduction * 0.95 : 0 },
    { mood: 'lonely', score: m.belonging >= 0.7 ? m.belonging * 0.9 : 0 },
    { mood: 'ambitious', score: m.status >= 0.7 ? m.status * 0.85 : 0 },
  ];
  let best: { mood: MoodKey; score: number } = { mood: 'content', score: 0.3 };
  for (const c of cands) {
    if (c.score > best.score) best = c;
  }
  return best.mood;
}
