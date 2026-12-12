// Arcadia — FIXTURE for the determinism lint rule test. NOT real source.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// This file deliberately contains ambient non-determinism that ADR-0002 forbids
// in sim/engine code. The lint-rule test (tests/lint-rule.test.ts) runs ESLint
// over this fixture *as if it lived in src/sim/** and asserts the rule fires.
// It is excluded from the normal project lint via eslint.config.js ignores, so
// it never breaks `npm run lint`.

export function badRandom(): number {
  // Violation: ambient randomness.
  return Math.random();
}

export function badClock(): number {
  // Violation: wall-clock reads.
  return Date.now() + performance.now();
}

export function badDate(): number {
  // Violation: constructing from the ambient clock.
  return new Date().getTime();
}

export function badTranscendental(x: number): number {
  // Violation: engine-variant transcendental in a sim path.
  return Math.sin(x) + Math.pow(x, 2);
}
