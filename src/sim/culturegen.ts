// Arcadia — culturegen v1: per-culture phonology -> deterministic names (ADR-0006).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Each culture owns a seeded phonology profile: an inventory of onsets, nuclei
// (vowels) and codas, plus syllable-count preferences. Names for beings (and,
// reserved for later phases, places/clans/gods/ideologies) are generated purely
// from (cultureProfile, seededRng), so a name is reproducible from its seed and
// lineage context. No Spanish literals here — these are invented phonemes; the
// culture's human-facing label lives in the strings module.

import type { Rng } from '../engine/prng.js';

/** A seeded phonology profile: the sound inventory a culture draws names from. */
export interface Phonology {
  readonly id: number;
  readonly onsets: readonly string[];
  readonly nuclei: readonly string[];
  readonly codas: readonly string[];
  /** Probability a syllable ends in a coda. */
  readonly codaChance: number;
  /** Min/max syllables in a given name. */
  readonly minSyllables: number;
  readonly maxSyllables: number;
}

// Phoneme pools to sample culture inventories from. Kept phonetically plausible
// and pronounceable; these are sound fragments, not words in any language.
const ONSET_POOL = [
  'b',
  'd',
  'g',
  'k',
  'l',
  'm',
  'n',
  'p',
  'r',
  's',
  't',
  'v',
  'z',
  'th',
  'sh',
  'br',
  'dr',
  'kr',
  'tr',
  'vl',
  'kh',
  'gn',
  'sk',
  'st',
  'h',
  'f',
  'j',
];
const NUCLEUS_POOL = ['a', 'e', 'i', 'o', 'u', 'ae', 'ei', 'ia', 'io', 'ua', 'y'];
const CODA_POOL = ['n', 'r', 's', 'l', 'm', 'th', 'sh', 'k', 'd', 'x', 'nd', 'rn'];

/**
 * Build a deterministic phonology for a culture id. The profile is derived from
 * a forked RNG labelled by the culture id, so it is stable per (seed, cultureId)
 * and independent of other cultures.
 */
export function makePhonology(masterRng: Rng, cultureId: number): Phonology {
  const rng = masterRng.fork(`culture:${cultureId}`);
  const onsets = sample(rng, ONSET_POOL, 6 + rng.nextInt(0, 5));
  const nuclei = sample(rng, NUCLEUS_POOL, 4 + rng.nextInt(0, 3));
  const codas = sample(rng, CODA_POOL, 4 + rng.nextInt(0, 4));
  return {
    id: cultureId,
    onsets,
    nuclei,
    codas,
    codaChance: rng.nextRange(0.25, 0.65),
    minSyllables: 2,
    maxSyllables: 3 + rng.nextInt(0, 2),
  };
}

/**
 * Generate a being name from a phonology and a seeded RNG. The RNG is advanced,
 * so callers that want reproducible names from a fixed context should fork a
 * stream labelled by that context (e.g. the being's entity id + birth tick).
 */
export function generateName(phon: Phonology, rng: Rng): string {
  const syllables = phon.minSyllables + rng.nextInt(0, phon.maxSyllables - phon.minSyllables + 1);
  let name = '';
  for (let s = 0; s < syllables; s++) {
    name += rng.pick(phon.onsets);
    name += rng.pick(phon.nuclei);
    if (rng.nextFloat() < phon.codaChance) {
      name += rng.pick(phon.codas);
    }
  }
  // Capitalise and clean doubled letters at syllable seams for readability.
  name = name.replace(/(.)\1{2,}/g, '$1$1');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * A convenience that derives a reproducible name for a specific being from a
 * stable context string (so the same being always has the same name regardless
 * of call order). `contextSeed` is a string such as `being:<id>@<birthTick>`.
 */
export function nameForContext(masterRng: Rng, phon: Phonology, contextSeed: string): string {
  // Fork off a stream seeded by both the master state and the context, so names
  // are stable per (worldSeed, context) and decoupled from other RNG consumers.
  const stream = masterRng.fork(`name:${contextSeed}`);
  return generateName(phon, stream);
}

/**
 * Generate a CLAN name from a phonology (Phase 2). A clan name is a single
 * root word (slightly longer, coda-favouring, for a weightier sound than a
 * personal name), rendered bare here; the Spanish honorific ("los …", "clan …")
 * is applied in the strings module (i18n boundary, ADR-0006). Deterministic:
 * callers fork a stream labelled by the clan's stable identity so a clan keeps
 * its name across recomputations (ADR-0007 identity continuity).
 */
export function generateClanName(phon: Phonology, rng: Rng): string {
  const syllables = 2 + rng.nextInt(0, 2); // 2-3 syllables, a solid root
  let name = '';
  for (let s = 0; s < syllables; s++) {
    name += rng.pick(phon.onsets);
    name += rng.pick(phon.nuclei);
    // Clans favour a hard coda for a more monumental sound.
    if (s === syllables - 1 || rng.nextFloat() < phon.codaChance + 0.2) {
      name += rng.pick(phon.codas);
    }
  }
  name = name.replace(/(.)\1{2,}/g, '$1$1');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Generate an IDEOLOGY/faith name from a phonology (Phase 3). An ideology name is
 * an invented root word (2-4 syllables, vowel-favouring for a liturgical sound),
 * rendered bare here; the Spanish framing ("la fe de …", "el culto …", "los …")
 * is applied in the strings/narrative modules (i18n boundary, ADR-0006).
 * Deterministic: callers fork a stream labelled by the ideology's stable identity
 * so a faith keeps its name across recomputations (ADR-0007 identity continuity).
 */
export function generateIdeologyName(phon: Phonology, rng: Rng): string {
  const syllables = 2 + rng.nextInt(0, 3); // 2-4 syllables, a flowing creed-word
  let name = '';
  for (let s = 0; s < syllables; s++) {
    name += rng.pick(phon.onsets);
    name += rng.pick(phon.nuclei);
    // Faiths favour OPEN syllables (fewer codas) for a softer, liturgical sound.
    if (s < syllables - 1 && rng.nextFloat() < phon.codaChance * 0.5) {
      name += rng.pick(phon.codas);
    }
  }
  name = name.replace(/(.)\1{2,}/g, '$1$1');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Generate a POLITY/nation name from a phonology (Phase 4). A realm name is a
 * weighty invented root (2-3 syllables, strong codas for a monumental sound),
 * rendered bare here; the Spanish framing ("el reino de …", "la liga …") is
 * applied in the narrative/strings modules (i18n boundary, ADR-0006).
 * Deterministic: callers fork a stream labelled by the polity's stable identity
 * so a realm keeps its name across recomputations (ADR-0007 identity continuity).
 */
export function generatePolityName(phon: Phonology, rng: Rng): string {
  const syllables = 2 + rng.nextInt(0, 2);
  let name = '';
  for (let s = 0; s < syllables; s++) {
    name += rng.pick(phon.onsets);
    name += rng.pick(phon.nuclei);
    // Realms favour a hard coda on the final syllable for a monumental sound.
    if (s === syllables - 1 || rng.nextFloat() < phon.codaChance + 0.3) {
      name += rng.pick(phon.codas);
    }
  }
  name = name.replace(/(.)\1{2,}/g, '$1$1');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Generate a SETTLEMENT/place name from a phonology (Phase 4). A place name is a
 * short invented root (1-2 syllables), rendered bare here; the Spanish tier word
 * ("el campamento de …", "la aldea …", "la ciudad de …") is applied in the
 * narrative/strings modules (i18n boundary, ADR-0006). Deterministic.
 */
export function generateSettlementName(phon: Phonology, rng: Rng): string {
  const syllables = 1 + rng.nextInt(0, 2);
  let name = '';
  for (let s = 0; s < syllables; s++) {
    name += rng.pick(phon.onsets);
    name += rng.pick(phon.nuclei);
    if (rng.nextFloat() < phon.codaChance) name += rng.pick(phon.codas);
  }
  name = name.replace(/(.)\1{2,}/g, '$1$1');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Deterministically sample `count` distinct items from a pool (no repeats). */
function sample<T>(rng: Rng, pool: readonly T[], count: number): T[] {
  const copy = pool.slice();
  rng.shuffle(copy);
  return copy.slice(0, Math.min(count, copy.length));
}
