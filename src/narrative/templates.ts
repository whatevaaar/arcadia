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

  // --- Phase 3: beliefs / ideologies ---------------------------------------
  // {ideology} = faith name, {other} = a second faith, {name} = a person
  // (prophet/martyr), {size} = adherent count.
  faith_founded: [
    'Nace una nueva fe en la pradera: {ideology}, #creed_birth#.',
    'De corazones afines surge {ideology}; #creed_birth#.',
    'Se proclama por primera vez {ideology}, y los convencidos se reconocen.',
    'Cuaja una creencia compartida: {ideology} tiene ya sus primeros fieles.',
  ],
  creed_birth: [
    'un credo que une a quienes lo abrazan',
    'una verdad que pasa de voz en voz',
    'un sentir común hecho doctrina',
    'una luz que algunos juran seguir',
  ],

  prophet_rises: [
    '{name} se alza como profeta de {ideology}; su fervor arrastra a los demás.',
    'En {name} halla {ideology} su voz: predica con ardor y gana adeptos.',
    'La convicción de {name} enciende {ideology}; muchos le siguen.',
    '{name} proclama la palabra de {ideology} y se vuelve su guía.',
  ],

  // Schism WITH a named sect (parent {ideology} -> child {other}). Every variant
  // names both faiths, so a schism event always reads with its two creeds.
  schism: [
    'Una herejía parte {ideology}: de ella nace {other}.',
    'La duda quiebra {ideology}; los disidentes fundan {other}.',
    'Lo que era una sola fe se escinde: de {ideology} brota la secta {other}.',
    'El cisma divide a los fieles de {ideology}; surge {other}.',
    'La discordia rompe {ideology} en dos: así aparece {other}.',
  ],

  // Schism WITHOUT a named sect (a faith whose internal doctrine is fracturing,
  // variance-only heresy) — names only {ideology}.
  schism_internal: [
    'Crece la discordia dentro de {ideology}; su doctrina amenaza con quebrarse.',
    'La herejía fermenta en {ideology}: los fieles ya no creen lo mismo.',
    'Se agrietan las certezas de {ideology}; el cisma se avecina.',
    'Las dudas carcomen {ideology} desde dentro.',
  ],

  ideology_spreads: [
    'La fe {ideology} se extiende; cada vez más almas la abrazan.',
    'Gana terreno {ideology}: sus fieles se multiplican en la pradera.',
    'Prende {ideology} entre los indecisos y crece su rebaño.',
    'Avanza {ideology}, y su credo llega a nuevos corazones.',
  ],

  ideology_declines: [
    'Mengua {ideology}; sus fieles la abandonan poco a poco.',
    'Pierde fuerza {ideology}: su voz se apaga entre los vivos.',
    'Se enfría la fe en {ideology} y sus filas se adelgazan.',
    'Flaquea {ideology}; el fervor que la sostenía se disipa.',
  ],

  ideology_extinct: [
    'Muere la última llama de {ideology}; su dogma pasa al olvido.',
    'Nadie profesa ya {ideology}; la fe se extingue.',
    'Se apaga {ideology}: no quedan fieles que la sostengan.',
    'Queda sin creyentes {ideology}, y su nombre se vuelve recuerdo.',
  ],

  martyrdom: [
    'Cae {name}, fiel de {ideology}, y su muerte vuelve sagrada la fe.',
    'La pérdida de {name} forja un mártir: {ideology} arde con nuevo fervor.',
    'Muere {name}, y su memoria endurece la creencia de {ideology}.',
    '{name} parte, pero su sacrificio consagra a {ideology} entre los suyos.',
  ],
};
