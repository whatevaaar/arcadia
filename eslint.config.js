// Arcadia — ESLint flat configuration.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.

import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import arcadia from './tools/eslint-rules/no-ambient-nondeterminism.js';

export default tseslint.config(
  {
    // Not linted. `.claude/**` holds local agent scratch/worktrees (untracked and
    // git-ignored); it must never be linted as if it were project source.
    ignores: [
      'dist/**',
      'coverage/**',
      'node_modules/**',
      '.vite/**',
      '.claude/**',
      'tests/fixtures/**',
      'playwright-report/**',
      'test-results/**',
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  // Browser source (TypeScript).
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      globals: { ...globals.browser },
    },
    plugins: { arcadia },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },

  // ADR-0002: ban ambient non-determinism in the simulation and engine only.
  // Render (src/render/**) and UI (src/ui/**) are deliberately NOT covered —
  // they may read the real clock for interpolation/presentation.
  {
    files: ['src/sim/**/*.ts', 'src/engine/**/*.ts'],
    plugins: { arcadia },
    rules: {
      'arcadia/no-ambient-nondeterminism': 'error',
    },
  },

  // Tooling / config / tests run in Node.
  {
    files: [
      'e2e/**/*.ts',
      'tests/**/*.ts',
      'tools/**/*.js',
      '*.config.ts',
      '*.config.js',
      'eslint.config.js',
    ],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
);
