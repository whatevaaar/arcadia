// Arcadia — seed parsing (from the URL) and generation (from injected entropy).
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// The app layer may read the browser URL and gather entropy at bootstrap. The
// crucial ADR-0002 rule: no ambient randomness is read INSIDE src/sim/** or
// src/engine/**. Here, in src/app/**, we accept an explicit entropy number
// (gathered once at startup by the bootstrap) and derive a seed string from it
// deterministically. The sim then derives its whole world from that seed string.

import { xmur3 } from '../engine/prng.js';
import { ORIGIN_PREFIX } from '../sim/genesis/origin.js';

export const SEED_QUERY_PARAM = 'seed';

/** Read the `?seed=` value from a query string, or null if absent/empty. */
export function parseSeedFromSearch(search: string): string | null {
  const params = new URLSearchParams(search);
  const raw = params.get(SEED_QUERY_PARAM);
  if (raw === null) return null;
  const trimmed = raw.trim();
  return trimmed.length === 0 ? null : trimmed;
}

/**
 * Derive a short, human-shareable seed string from an injected entropy number.
 * Deterministic given the input, so it is itself testable. The entropy is
 * gathered by the bootstrap from the browser (e.g. crypto/time) — never read
 * inside the sim/engine.
 */
export function generateSeedFromEntropy(entropy: number): string {
  // Mix the entropy through xmur3 and emit a base36 token. Two words give a
  // roomy, collision-unlikely, copy-pasteable seed.
  const hash = xmur3(String(entropy));
  const a = hash().toString(36);
  const b = hash().toString(36);
  return `${a}${b}`;
}

/** New Genesis seeds have an explicit ruleset prefix; old URLs remain reproducible. */
export function generateGenesisSeed(entropy: number): string {
  return ORIGIN_PREFIX + generateSeedFromEntropy(entropy);
}

/** Build a shareable URL for a given seed, based on a current location. */
export function buildWorldUrl(origin: string, pathname: string, seed: string): string {
  const params = new URLSearchParams();
  params.set(SEED_QUERY_PARAM, seed);
  return `${origin}${pathname}?${params.toString()}`;
}
