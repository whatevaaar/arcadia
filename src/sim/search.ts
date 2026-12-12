// Arcadia — search / jump-to by entity name (being/clan/realm) (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PURE, DETERMINISTIC projection logic (ADR-0016). Given a query string and the
// named, positioned entities already in the projection (beings, clans, realms),
// it returns the best jump-to matches, ranked by match quality. Read-only; never
// mutates sim state. Case/diacritic-insensitive prefix+substring matching; pure.
// Unit-tested in isolation (tests/search.test.ts).

/** The kind of a searchable entity (drives which camera target the app uses). */
export type SearchKind = 'being' | 'clan' | 'realm' | 'settlement';

/** One searchable, positioned entity. */
export interface SearchEntity {
  readonly kind: SearchKind;
  /** The entity id (being slot / clan id / realm id / settlement id). */
  readonly id: number;
  readonly name: string;
  /** World-space position to jump the camera to. */
  readonly x: number;
  readonly y: number;
  /** A size hint (members/population) used to break ties toward prominent ones. */
  readonly weight: number;
}

/** A ranked search hit. */
export interface SearchHit extends SearchEntity {
  /** Match quality in [0,1] (exact=1, prefix>substring). */
  readonly score: number;
}

/** Normalise a string for matching: lowercase + strip diacritics + trim. */
export function normalize(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}

/**
 * Score how well `name` matches `query` (both already present), in [0,1]:
 *   - exact match           → 1
 *   - name starts with query → 0.8..0.95 (shorter remainder scores higher)
 *   - query is a substring   → 0.5..0.7
 *   - otherwise              → 0
 * Pure + deterministic.
 */
export function matchScore(name: string, query: string): number {
  const n = normalize(name);
  const q = normalize(query);
  if (q === '') return 0;
  if (n === q) return 1;
  if (n.startsWith(q)) return 0.8 + 0.15 * (q.length / Math.max(1, n.length));
  const idx = n.indexOf(q);
  if (idx >= 0) return 0.5 + 0.2 * (q.length / Math.max(1, n.length));
  return 0;
}

/**
 * Rank the entities that match a query, best-first. Ties break by kind priority
 * (realm > clan > settlement > being, so a search tends to land on the biggest
 * named thing), then by weight desc, then id asc for determinism. Returns up to
 * `limit` hits with a positive score.
 */
export function searchEntities(
  entities: readonly SearchEntity[],
  query: string,
  limit = 8,
): SearchHit[] {
  const kindRank: Record<SearchKind, number> = { realm: 3, clan: 2, settlement: 1, being: 0 };
  const hits: SearchHit[] = [];
  for (const e of entities) {
    const score = matchScore(e.name, query);
    if (score > 0) hits.push({ ...e, score });
  }
  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (kindRank[b.kind] !== kindRank[a.kind]) return kindRank[b.kind] - kindRank[a.kind];
    if (b.weight !== a.weight) return b.weight - a.weight;
    return a.id - b.id;
  });
  return hits.slice(0, limit);
}
