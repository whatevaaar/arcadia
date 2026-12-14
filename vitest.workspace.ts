// Arcadia — Vitest workspace: FAST and SLOW test projects.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// Two projects share the root `test` config (vitest.config.ts) but select
// different files, so the suite can be run whole or in halves:
//
//   vitest run                  → both projects (everything; what `npm test` does)
//   vitest run --project fast   → FAST only  (unit/property, < ~10s)   → test:fast
//   vitest run --project slow   → SLOW only  (headless sims, ~10 min)  → test:slow
//
// The split lives in tests/suite-split.ts (single source of truth). See that file
// and .github/workflows/ci.yml for the rationale (fast gate vs nightly regressions).

import { defineWorkspace } from 'vitest/config';
import { SLOW_TEST_GLOBS, ALL_TEST_GLOBS } from './tests/suite-split.js';

export default defineWorkspace([
  {
    extends: './vitest.config.ts',
    test: {
      name: 'fast',
      // Everything except the heavy headless-simulation tests. A project's own
      // `exclude` replaces (not merges with) the extended one, so re-state the
      // default vendor/throwaway excludes here alongside the SLOW set.
      include: [...ALL_TEST_GLOBS],
      exclude: [
        '**/node_modules/**',
        '**/dist/**',
        '**/.vite/**',
        '**/zzz-*.test.ts',
        ...SLOW_TEST_GLOBS,
      ],
    },
  },
  {
    extends: './vitest.config.ts',
    test: {
      name: 'slow',
      // Only the heavy headless-simulation tests.
      include: [...SLOW_TEST_GLOBS],
    },
  },
]);
