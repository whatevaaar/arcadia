// Arcadia — the legend / symbol-key content (Spanish) (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Presentation data for the legend panel (ADR-0016): what each glyph and color
// means, in Spanish (i18n boundary, ADR-0001/0006). The glyph CHARACTERS are the
// universal pictographs from src/render/glyphs.ts; here we attach their Spanish
// descriptions. Pure data — no DOM, no sim.

import { CLASH_GLYPH } from '../render/glyphs.js';
import { ARCHETYPE_ICONS } from '../render/glyphs.js';
import { ARCHETYPE_LABELS } from './strings.js';

/** One legend row: a glyph + its Spanish meaning. */
export interface LegendGlyph {
  readonly char: string;
  readonly meaning: string;
}

/** The ephemeral event glyphs + their Spanish meanings (legend §símbolos). */
export const GLYPH_LEGEND: readonly LegendGlyph[] = [
  { char: '❤', meaning: 'reproducción' },
  { char: '✦', meaning: 'nacimiento' },
  { char: '✝', meaning: 'muerte por vejez' },
  { char: '☠', meaning: 'muerte por hambre' },
  { char: '⚔', meaning: 'incursión / guerra' },
  { char: '🔥', meaning: 'saqueo / conquista' },
  { char: '🙏', meaning: 'conversión' },
  { char: '☀', meaning: 'profeta / fundación de fe' },
  { char: '⚡', meaning: 'cisma' },
  { char: '🕯', meaning: 'martirio' },
  { char: '❗', meaning: 'miedo / huida' },
  { char: '💤', meaning: 'descanso' },
  { char: '♔', meaning: 'coronación' },
  { char: '⚑', meaning: 'fundación (clan/reino/asentamiento)' },
  { char: '🏛', meaning: 'nace una ciudad' },
  { char: CLASH_GLYPH.char, meaning: 'choque de caracteres' },
];

/** The persistent archetype icons + their Spanish labels (legend §arquetipos). */
export const ARCHETYPE_LEGEND: readonly LegendGlyph[] = (
  Object.keys(ARCHETYPE_ICONS) as (keyof typeof ARCHETYPE_ICONS)[]
).map((key) => ({
  char: ARCHETYPE_ICONS[key],
  meaning: ARCHETYPE_LABELS[key] ?? String(key),
}));
