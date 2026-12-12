// Arcadia — Spanish morphology helpers for the chronicle grammar (ADR-0006).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Centralised Spanish grammar helpers so templates stay readable: articles,
// gender/number agreement, and simple pluralisation. This is the ONLY place,
// together with templates.ts and strings.ts, where Spanish text lives (the i18n
// boundary, ADR-0001/0006). Code and identifiers remain English.

/** Grammatical gender used for agreement (female/male). */
export type Gender = 'f' | 'm';

/** Map a being's numeric sex (0 = female, 1 = male) to a grammatical gender. */
export function genderOf(sex: number): Gender {
  return sex === 0 ? 'f' : 'm';
}

/** The definite article ("la"/"el") agreeing with gender. */
export function definiteArticle(gender: Gender): string {
  return gender === 'f' ? 'la' : 'el';
}

/** The indefinite article ("una"/"un") agreeing with gender. */
export function indefiniteArticle(gender: Gender): string {
  return gender === 'f' ? 'una' : 'un';
}

/** Agree a two-form adjective/noun ("-a"/"-o") with gender. */
export function agree(stemFeminine: string, stemMasculine: string, gender: Gender): string {
  return gender === 'f' ? stemFeminine : stemMasculine;
}

/** Spanish pluralisation (naive but correct for the chronicle's vocabulary). */
export function pluralize(word: string): string {
  if (word.length === 0) return word;
  const last = word.charAt(word.length - 1).toLowerCase();
  const vowels = 'aeiouáéíóú';
  if (vowels.includes(last)) return `${word}s`;
  if (last === 'z') return `${word.slice(0, -1)}ces`;
  return `${word}es`;
}

/** "N año(s)" with correct singular/plural. */
export function years(n: number): string {
  return n === 1 ? '1 año' : `${n} años`;
}

/** Capitalise the first letter of a rendered sentence. */
export function capitalize(text: string): string {
  if (text.length === 0) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
