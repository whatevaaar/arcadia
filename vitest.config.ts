// Arcadia — Vitest configuration.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.

import { defineConfig } from 'vitest/config';

// Shared root config. The FAST/SLOW split lives in vitest.workspace.ts, whose two
// projects `extends` this file and set their own `include`/`exclude`. Running
// `vitest` with no `--project` runs both projects (the whole suite).
export default defineConfig({
  test: {
    // Engine/sim determinism tests run in Node; no DOM needed for them.
    // The few tests that touch DOM (URL/seed parsing helpers) opt in explicitly.
    environment: 'node',
    // Default include; each workspace project narrows this. Kept so a bare
    // `vitest run --config vitest.config.ts` (no workspace) still finds tests.
    include: ['tests/**/*.test.ts'],
    // Never pick up local throwaway probes (the `zzz-` prefix convention) or the
    // usual build/vendor dirs. Throwaways are untracked and must not land in
    // either suite — see tests/suite-split.ts.
    exclude: ['**/node_modules/**', '**/dist/**', '**/.vite/**', '**/zzz-*.test.ts'],
    reporters: 'default',
    coverage: {
      provider: 'v8',
      all: true,
      include: [
        'src/sim/genesis/**/*.ts',
        'src/app/{genesis-app,loop,observation,seed}.ts',
        'src/render/genesis-*.ts',
        'src/ui/genesis-strings.ts',
        'src/engine/{hash,prng,sim-math,time}.ts',
        'src/main.ts',
      ],
      reporter: ['text', 'json-summary', 'lcov'],
      thresholds: {
        lines: 83,
        statements: 83,
        branches: 90,
        functions: 88,
        'src/sim/genesis/**': { lines: 85, branches: 80 },
      },
    },
  },
});
