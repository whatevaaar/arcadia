// Arcadia — the gene and need vocabularies for beings (data over types, ADR-0003).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Genes are heritable traits in [0,1]; needs/drives are dynamic states in [0,1]
// that rise and fall with time and actions. Both are declared as ordered tuples
// so their ECS columns and hashing stay in a fixed, deterministic layout. These
// are English identifiers only; their Spanish labels live in the strings module.

/** The six heritable genes, in canonical (hash-stable) order. */
export const GENE_KEYS = [
  'aggression',
  'curiosity',
  'piety',
  'sociability',
  'ambition',
  'loyalty',
] as const;

export type GeneKey = (typeof GENE_KEYS)[number];

/** The six needs/drives, in canonical (hash-stable) order. */
export const NEED_KEYS = [
  'hunger',
  'rest',
  'safety',
  'reproduction',
  'belonging',
  'status',
] as const;

export type NeedKey = (typeof NEED_KEYS)[number];

/** A fixed-length gene vector (one value per GENE_KEYS entry, [0,1]). */
export type GeneVector = Readonly<Record<GeneKey, number>>;

/** A fixed-length need vector (one value per NEED_KEYS entry, [0,1]). */
export type NeedVector = Readonly<Record<NeedKey, number>>;
