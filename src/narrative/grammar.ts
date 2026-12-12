// Arcadia — a small in-house Tracery-like grammar expander (ADR-0006).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Deterministic, seeded template expansion (not the `tracery` npm package, so we
// control determinism, Spanish morphology, and the dependency surface — ADR-0001
// /0006). A template is a string that may contain:
//   - #rule#     : expands to one randomly-chosen (seeded) variant of `rule`.
//   - {slot}     : replaced by a provided binding value (verbatim).
// Rules can themselves contain #rule# / {slot}, so phrasing varies richly while
// staying reproducible: the same (grammar, rootRule, bindings, rng) always
// yields the same text.

import type { Rng } from '../engine/prng.js';

/** A grammar: each rule name maps to one or more variant templates. */
export type Grammar = Readonly<Record<string, readonly string[]>>;

/** Slot bindings substituted into a template ({slot} -> value). */
export type Bindings = Readonly<Record<string, string>>;

const MAX_DEPTH = 24;

/**
 * Expand `template` against `grammar` with `bindings`, using `rng` for all
 * variant choices. `#rule#` picks a seeded variant; `{slot}` substitutes a
 * binding (missing bindings expand to an empty string). Recursion is depth-
 * capped to guard against accidental cycles in the grammar data.
 */
export function expand(
  template: string,
  grammar: Grammar,
  bindings: Bindings,
  rng: Rng,
  depth = 0,
): string {
  if (depth > MAX_DEPTH) return '';
  let result = '';
  let i = 0;
  while (i < template.length) {
    const ch = template.charAt(i);
    if (ch === '#') {
      const end = template.indexOf('#', i + 1);
      if (end === -1) {
        result += ch;
        i += 1;
        continue;
      }
      const ruleName = template.slice(i + 1, end);
      const variants = grammar[ruleName];
      if (variants !== undefined && variants.length > 0) {
        const chosen = variants.length === 1 ? (variants[0] as string) : rng.pick(variants);
        result += expand(chosen, grammar, bindings, rng, depth + 1);
      }
      i = end + 1;
    } else if (ch === '{') {
      const end = template.indexOf('}', i + 1);
      if (end === -1) {
        result += ch;
        i += 1;
        continue;
      }
      const slot = template.slice(i + 1, end);
      result += bindings[slot] ?? '';
      i = end + 1;
    } else {
      result += ch;
      i += 1;
    }
  }
  return result;
}

/**
 * Expand a named root rule from a grammar. Convenience wrapper over {@link expand}
 * that starts from `#root#`.
 */
export function expandRule(
  grammar: Grammar,
  rootRule: string,
  bindings: Bindings,
  rng: Rng,
): string {
  return expand(`#${rootRule}#`, grammar, bindings, rng);
}
