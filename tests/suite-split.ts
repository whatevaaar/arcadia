// Arcadia — test-suite split (FAST vs SLOW). Single source of truth.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// Why split the suite (ADR-0001 CI gating):
//   The full Vitest run takes ~10 minutes because a handful of acceptance /
//   regression tests construct a `LivingWorld` and tick it for thousands of
//   steps across several seeds — real multi-minute headless simulations. Those
//   are the SLOW suite. Everything else (pure unit / property tests over the
//   engine, sim math, derived-view builders, narrative, UI model assembly) runs
//   in well under a second per file; together they are the FAST suite
//   (< ~10s wall clock).
//
//   The CI fast gate (lint + typecheck + format + FAST tests) runs on every push
//   and PR so contributors are not blocked for ~10 minutes. The SLOW determinism
//   / homeostasis regressions still run — nightly and on demand — so a drift in
//   the simulation is caught within a day. See .github/workflows/ci.yml.
//
// Categorisation rule: a test is SLOW iff it runs a headless simulation (ticks a
// world thousands of steps). When adding such a test, add its file to
// SLOW_TEST_GLOBS below; otherwise it lands in the FAST suite automatically.

/**
 * The heavy headless-simulation tests. Each of these constructs a `LivingWorld`
 * and advances it for thousands of ticks, often across several seeds — the
 * acceptance / regression / divergence / geography suites. Measured runtimes
 * range from a few seconds to several minutes per file.
 *
 * Note: `tests/regression.test.ts` is deliberately NOT here — it exercises the
 * tiny Phase-0 `SmokeWorld` for only a few hundred ticks and runs in ~40ms, so
 * it belongs in the FAST suite.
 */
export const SLOW_TEST_GLOBS: readonly string[] = [
  'tests/life-regression.test.ts',
  'tests/clan-regression.test.ts',
  'tests/ideology-regression.test.ts',
  'tests/civilization-regression.test.ts',
  'tests/belief-divergence.test.ts',
  'tests/geography.test.ts',
  'tests/tanda1-hash-invariance.test.ts',
  'tests/wave4-hash-invariance.test.ts',
  'tests/inheritance.test.ts',
];

/** Every test file. The FAST suite is this set minus {@link SLOW_TEST_GLOBS}. */
export const ALL_TEST_GLOBS: readonly string[] = ['tests/**/*.test.ts'];
