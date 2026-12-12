// Arcadia — Vite configuration.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.

import { defineConfig } from 'vite';

export default defineConfig({
  // The app ships as a static bundle (ADR-0001). Relative base so it can be
  // served from any sub-path (e.g. GitHub Pages project sites).
  base: './',
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
