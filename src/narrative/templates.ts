// Arcadia — Spanish chronicle templates per event kind (ADR-0006).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Evocative, varied Spanish for each Phase-1 event kind, in two registers:
// a terse live-feed line and (reused) a chronicle sentence. All Spanish lives
// here, in strings.ts, and in morphology.ts (the i18n boundary, ADR-0001/0006).
// Slots ({name}, {other}, {child}, {age}) are filled from structured events; the
// grammar module chooses variants deterministically from the seeded RNG so the
// same events narrate identically per seed, but repeated kinds do not read the
// same way.

import type { Grammar } from './grammar.js';

/**
 * The live-feed grammar: one root rule per event kind, each with several evocative
 * phrasings. Flavour sub-rules (#dawn#, #end#, …) add variation without repeating
 * whole sentences.
 */
export const LIVE_FEED_GRAMMAR: Grammar = {
  // Births.
  birth: [
    '{name} abre los ojos al mundo por primera vez.',
    'Ha nacido {name}; #dawn#.',
    'Un nuevo aliento recorre la pradera: {name} vino al mundo.',
    '{name} llega a la vida entre #dawn#.',
  ],
  dawn: [
    'la luz tenue del amanecer',
    'el rumor de los vivos',
    'la promesa de días por venir',
    'el calor de los suyos',
  ],

  // Deaths.
  death_starvation: [
    'El hambre venció a {name} tras {age} de lucha.',
    '{name} sucumbió al hambre; #end#.',
    'Sin alimento, {name} se apagó a los {age}.',
    'La escasez se llevó a {name}; #end#.',
  ],
  death_age: [
    '{name} cerró los ojos por última vez, colmada de {age}.',
    'Tras {age}, {name} descansó al fin; #end#.',
    'La vejez reclamó a {name}; #end#.',
    '{name} partió serenamente a los {age}.',
  ],
  end: [
    'su historia pasa a la memoria de los suyos',
    'la pradera guarda su silencio',
    'queda su rastro en quienes la siguen',
    'el mundo sigue su curso sin ella',
  ],

  // Coming of age.
  coming_of_age: [
    '{name} alcanza la madurez y mira el horizonte con nuevos ojos.',
    'Ya adulta, {name} se abre paso entre los suyos.',
    '{name} deja atrás la juventud; #ahead#.',
    'Con {age} a cuestas, {name} entra en la edad adulta.',
  ],
  ahead: [
    'el porvenir la aguarda',
    'nuevas sendas se despliegan ante ella',
    'el deseo y la ambición despiertan en su pecho',
  ],

  // Pairing.
  pairing: [
    '{name} y {other} se encuentran y algo nace entre ellos.',
    'Las miradas de {name} y {other} se cruzan; #spark#.',
    '{name} se acerca a {other}; #spark#.',
    'Entre {name} y {other} florece un vínculo.',
  ],
  spark: [
    'un lazo se teje en silencio',
    'el cortejo comienza',
    'la pradera es testigo de su acercamiento',
  ],

  // Reproduction.
  reproduction: [
    '{name} y {other} traen al mundo a {child}.',
    'De la unión de {name} y {other} nace {child}.',
    'Un linaje se prolonga: {name} y {other} engendran a {child}.',
    '{child} hereda la sangre de {name} y {other}.',
  ],

  // Generic milestone (reserved; mapped by key in the chronicler).
  milestone: ['{name} vive un momento digno de memoria.'],

  // --- Phase 2: society / clans --------------------------------------------
  // {clan} = clan name, {other} = a second clan, {size} = member count.
  clan_founded: [
    'Un nuevo clan se alza en la pradera: los {clan}, #bond#.',
    'Los {clan} se reconocen por primera vez como uno solo; #bond#.',
    'De tantos encuentros nace un pueblo: los {clan}.',
    'Los {clan} tejen su primer lazo común y toman nombre.',
  ],
  bond: [
    'unidos por la sangre y la cercanía',
    'hermanados por el trato de cada día',
    'un linaje que comparte tierra y memoria',
    'quienes antes vagaban solos ahora marchan juntos',
  ],

  clan_merged: [
    'Los {clan} y los {other} funden sus destinos en uno solo.',
    'Dos pueblos se vuelven uno: los {other} se suman a los {clan}.',
    'Cae la frontera entre los {clan} y los {other}; ahora son un mismo clan.',
    'La unión de los {clan} y los {other} forja un pueblo más grande.',
  ],

  clan_split: [
    'Una grieta parte a los {clan}: de ellos nacen los {other}.',
    'Los {clan} se escinden; los {other} siguen su propio camino.',
    'Lo que era un pueblo se quiebra en dos: los {clan} y los {other}.',
    'El cisma divide a los {clan}; los {other} se marchan.',
  ],

  clan_dissolved: [
    'Los {clan} se disuelven; sus últimos lazos se deshacen en la pradera.',
    'Nada queda ya de los {clan}; su nombre pasa a la memoria.',
    'El pueblo de los {clan} se dispersa y se apaga.',
    'Los {clan} dejan de ser; cada cual sigue su rumbo a solas.',
  ],

  clan_migration: [
    'Los {clan} levantan sus pasos y buscan tierras nuevas.',
    'Un éxodo mueve a los {clan} hacia otro confín de la pradera.',
    'Los {clan} abandonan su antiguo asiento y migran.',
    'El corazón del territorio de los {clan} se desplaza.',
  ],

  feud_ignited: [
    'Prende la enemistad entre los {clan} y los {other}.',
    'Los {clan} y los {other} se miran ya con recelo: nace una rivalidad.',
    'La tensión en la frontera estalla: los {clan} y los {other} entran en disputa.',
    'Se enciende el rencor entre los {clan} y los {other}.',
  ],

  feud_cooled: [
    'Se apaga al fin la rivalidad entre los {clan} y los {other}.',
    'Los {clan} y los {other} dejan reposar su vieja enemistad.',
    'La disputa entre los {clan} y los {other} se enfría.',
    'Vuelve la calma entre los {clan} y los {other}.',
  ],
};
