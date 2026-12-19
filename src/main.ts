// Arcadia — browser entry point. Gathers startup entropy and boots the app.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// The entropy gathered here is the ONE place ambient randomness/time is read to
// pick a default seed — and it lives in the app entry (src/main.ts), outside
// src/sim/** and src/engine/**. From the resolved seed string onward, everything
// the sim does is fully deterministic (ADR-0002).

import { App } from './app/app.js';
import { GENESIS_RULESET, parseRuleset } from './app/ruleset.js';
import { GenesisApp } from './app/genesis-app.js';
import { generateSeedFromEntropy, parseSeedFromSearch } from './app/seed.js';

/**
 * Gather a high-entropy startup number from the browser. Uses crypto when
 * available (preferred), falling back to the high-resolution clock. This is NOT
 * sim/engine code, so reading the clock/crypto here is allowed; the value only
 * seeds the default world when no `?seed=` is present.
 */
function gatherEntropy(): number {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj !== undefined && typeof cryptoObj.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    cryptoObj.getRandomValues(buf);
    return buf[0] as number;
  }
  // Fallback: combine the wall clock and a monotonic timer.
  return Date.now() ^ Math.floor(performance.now() * 1000);
}

function main(): void {
  const container = document.getElementById('app');
  if (container === null) throw new Error('Missing #app container');
  if (parseRuleset(window.location.search) === GENESIS_RULESET) {
    const seed =
      parseSeedFromSearch(window.location.search) ?? generateSeedFromEntropy(gatherEntropy());
    new GenesisApp(container, seed).start();
    return;
  }
  const app = new App(container, { entropy: gatherEntropy() });
  app.start();
}

main();
