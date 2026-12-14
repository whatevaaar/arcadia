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

/**
 * The gender-agreement slot bindings the chronicle grammar reads for a subject
 * (Wave 2). Spanish death/coming-of-age/birth lines were hardcoded feminine
 * ("colmada", "sin ella", "adulta", "la aguarda"); these slots let the templates
 * agree with the subject's sex via {@link genderOf}. The keys are terse,
 * stable, and prefixed `g_` so they never collide with the data slots
 * ({name}, {age}, …). This is the ONLY place the Spanish forms live (ADR-0001).
 *
 * Pure, deterministic (a lookup on gender) — no RNG, no sim state.
 */
export function genderBindings(sex: number | undefined): Record<string, string> {
  // Default to feminine when sex is absent, preserving the legacy wording for any
  // event whose payload predates the `sex` field (keeps old lines valid Spanish).
  const g: Gender = sex === undefined ? 'f' : genderOf(sex);
  return {
    // Subject pronoun ("ella"/"él") and object-ish "ella"/"él" after a preposition.
    g_pron: agree('ella', 'él', g),
    // "colmada"/"colmado" — filled (with years/memory).
    g_colmada: agree('colmada', 'colmado', g),
    // "adulta"/"adulto".
    g_adulta: agree('adulta', 'adulto', g),
    // "cargada"/"cargado".
    g_cargada: agree('cargada', 'cargado', g),
    // "consumida"/"consumido".
    g_consumida: agree('consumida', 'consumido', g),
    // "vencida"/"vencido".
    g_vencida: agree('vencida', 'vencido', g),
    // "serena"/"sereno" style — "serenamente" is invariant, so we agree the few
    // adjectives that actually inflect; the article for the subject as object.
    g_la: agree('la', 'lo', g),
    // Possessive-ish follower phrasing: "quienes la siguen" / "quienes lo siguen".
    g_siguen_obj: agree('la', 'lo', g),
  };
}
