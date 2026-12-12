// Arcadia — type declaration for the custom ESLint plugin (authored in JS).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).

import type { ESLint, Rule } from 'eslint';

/** The local ESLint plugin exposing `arcadia/no-ambient-nondeterminism`. */
declare const plugin: ESLint.Plugin & {
  rules: { 'no-ambient-nondeterminism': Rule.RuleModule };
};

export default plugin;
