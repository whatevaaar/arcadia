// Arcadia — Wave 4 B: ficha identity composers (creed + realm doctrine strings).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The ficha surfaces clan/faith/realm MEANING from already-derived tenet keys +
// doctrine. These pure Spanish composers (dogmaText / beliefTendency / doctrineLabel)
// must be total, deterministic, and degrade gracefully on empty/unknown input.

import { describe, it, expect } from 'vitest';
import { dogmaText, beliefTendency, doctrineLabel } from '../src/ui/strings.js';

describe('Wave 4 B — faith creed composers', () => {
  it('dogmaText renders the dominant tenet lines in order (strongest-first)', () => {
    const text = dogmaText(['militance_high', 'communalism_low']);
    expect(text).toContain('La fuerza defiende la verdad');
    expect(text).toContain('libre de la manada');
    // Order preserved: militance line comes before communalism line.
    expect(text.indexOf('La fuerza')).toBeLessThan(text.indexOf('libre de la manada'));
  });

  it('dogmaText is empty for no tenets and ignores unknown keys', () => {
    expect(dogmaText([])).toBe('');
    expect(dogmaText(['not_a_tenet'])).toBe('');
  });

  it('beliefTendency composes a "credo <adj> y <adj>" line from the two strongest', () => {
    expect(beliefTendency(['militance_high', 'communalism_high'])).toBe(
      'credo militante y comunal',
    );
    // Only the two strongest axes read best, even if more are supplied.
    expect(beliefTendency(['militance_high', 'communalism_high', 'tradition_high'])).toBe(
      'credo militante y comunal',
    );
  });

  it('beliefTendency composes a single-adjective line and is empty when faithless', () => {
    expect(beliefTendency(['austerity_low'])).toBe('credo indulgente');
    expect(beliefTendency([])).toBe('');
  });

  it('doctrineLabel maps known keys to Spanish and falls back for unknown/none', () => {
    expect(doctrineLabel('expansionista')).toBe('expansionista');
    expect(doctrineLabel('zelote')).toBe('zelote');
    expect(doctrineLabel('none')).toBe('sin doctrina');
    expect(doctrineLabel('garbage')).toBe('sin doctrina');
  });

  it('all composers are deterministic for identical input', () => {
    const keys = ['tradition_high', 'militance_low'];
    expect(dogmaText(keys)).toBe(dogmaText(keys));
    expect(beliefTendency(keys)).toBe(beliefTendency(keys));
    expect(doctrineLabel('mercantil')).toBe(doctrineLabel('mercantil'));
  });
});
