// Arcadia — Vitest configuration.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Engine/sim determinism tests run in Node; no DOM needed for them.
    // The few tests that touch DOM (URL/seed parsing helpers) opt in explicitly.
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    reporters: 'default',
  },
});
