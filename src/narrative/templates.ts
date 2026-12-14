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
    '{name} cerró los ojos por última vez, {g_colmada} de {age}.',
    'Tras {age}, {name} descansó al fin; #end#.',
    'La vejez reclamó a {name}; #end#.',
    '{name} partió serenamente a los {age}.',
  ],
  end: [
    'su historia pasa a la memoria de los suyos',
    'la pradera guarda su silencio',
    'queda su rastro en quienes {g_siguen_obj} siguen',
    'el mundo sigue su curso sin {g_pron}',
  ],

  // GRAVE register (high salience): a notable death weighs heavier in the feed.
  // Routed to by the chronicler when the event's intensity tier is highest; the
  // seeded variant choice stays deterministic (same (seed, id) → same line).
  death_starvation_grave: [
    'El hambre, implacable, se cobró a {name} tras {age} de lucha; #knell#.',
    'Nada pudo salvar a {name}: el hambre {g_la} venció a los {age}, y #knell#.',
    'Cayó {name}, {g_consumida} por la escasez tras {age}; #knell#.',
  ],
  death_age_grave: [
    'Se apaga una vida larga: {name} parte {g_colmada} de {age}, y #knell#.',
    'Tras {age}, descansa al fin {name}; #knell#.',
    'Cierra los ojos {name}, {g_cargada} de {age} y de memoria; #knell#.',
  ],
  knell: [
    'la pradera entera parece contener el aliento',
    'su nombre quedará grabado en quienes {g_siguen_obj} siguen',
    'una era se cierra con su partida',
    'el silencio que deja pesa sobre los suyos',
  ],

  // Coming of age.
  coming_of_age: [
    '{name} alcanza la madurez y mira el horizonte con nuevos ojos.',
    'Ya {g_adulta}, {name} se abre paso entre los suyos.',
    '{name} deja atrás la juventud; #ahead#.',
    'Con {age} a cuestas, {name} entra en la edad adulta.',
  ],
  ahead: [
    'el porvenir {g_la} aguarda',
    'nuevas sendas se despliegan ante {g_pron}',
    'el deseo y la ambición despiertan en su pecho',
  ],

  // CONTINUITY variant (Wave 2): fired when the subject is young enough that the
  // observer plausibly "saw them born" — a callback that ties the present line to
  // a past fact. Routed to by the chronicler only when payload.bornTick is recent.
  coming_of_age_seen: [
    '{name}, a quien viste nacer, alcanza ya la madurez.',
    'Aquel {name} recién nacido es hoy {g_adulta}; #ahead#.',
    '{name}, que ayer abría los ojos al mundo, entra en la edad adulta.',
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

  // GRAVE schism (high salience): a faith tearing apart reads as an upheaval.
  schism_grave: [
    'Un cisma devastador desgarra {ideology}: de sus ruinas se alza {other}.',
    'Se parte en dos la fe de {ideology}; nace {other} y nada volverá a ser igual.',
    'La herejía estalla sin remedio en {ideology}: surge {other} y los fieles se enfrentan.',
  ],
  schism_internal_grave: [
    'Una herejía profunda carcome {ideology}; su doctrina se desmorona desde dentro.',
    'Se quiebran sin remedio las certezas de {ideology}: el cisma es inevitable.',
    'Arde la discordia en el corazón de {ideology}; la fe amenaza con partirse.',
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

  // --- Phase 4: civilization / polities (nations) --------------------------
  // {realm} = polity name, {other} = a second realm, {name} = the ruler.
  polity_founded: [
    'Varios clanes se federan y alza su estandarte un nuevo reino: {realm}, #realm_birth#.',
    'Nace una nación en la pradera: {realm}, forjada por la alianza de clanes.',
    'Los clanes afines juran lealtad común y fundan {realm}.',
    'Bajo un mismo pendón se unen los clanes: así surge {realm}, y {name} lo encabeza.',
  ],
  realm_birth: [
    'unida por la fe, la sangre y un enemigo común',
    'una liga de clanes que comparten credo y frontera',
    'un pacto que funde pueblos en una sola corona',
    'quienes antes marchaban solos ahora alzan un mismo estandarte',
  ],

  polity_clan_joined: [
    'Un clan más jura lealtad a {realm} y engrosa sus filas.',
    'Crece {realm}: un nuevo clan se suma a su causa.',
    'Otro pueblo abraza el estandarte de {realm}.',
    'Se amplía el reino de {realm} con un clan recién federado.',
  ],

  polity_clan_left: [
    'Un clan rompe su juramento y abandona a {realm}.',
    'Mengua {realm}: uno de sus clanes sigue su propio camino.',
    'Se resquebraja la lealtad en {realm}; un pueblo se marcha.',
    'Un clan reniega del pendón de {realm} y se desliga.',
  ],

  polity_union: [
    'Dos coronas se funden en una: {other} se suma a {realm}.',
    'La unión de {realm} y {other} forja un reino mayor.',
    'Cae la frontera entre {realm} y {other}; ahora son una sola nación.',
    'Se abrazan {realm} y {other} bajo un mismo estandarte.',
  ],

  polity_fractured: [
    'Una grieta parte {realm}: de ella nace {other}.',
    'Se escinde {realm}; los disidentes fundan {other}.',
    'Lo que era un reino se quiebra en dos: {realm} y {other}.',
    'El pendón de {realm} se desgarra; surge {other}.',
  ],

  polity_collapsed: [
    'Se derrumba {realm}; su estandarte cae y su nombre pasa a la memoria.',
    'Nada queda ya de {realm}: la nación se disuelve.',
    'El reino de {realm} se desmorona y se dispersa.',
    'Cae para siempre {realm}; sus clanes vuelven a vagar sin corona.',
  ],

  polity_crowned: [
    '{name} ciñe la corona de {realm} y se alza como su guía.',
    'Un nuevo soberano gobierna {realm}: {name}.',
    '{name} asciende al trono de {realm}.',
    'Aclaman a {name} como cabeza de {realm}.',
  ],

  // NAMED-PROTAGONIST variants (Wave 2): fired when a macro event carries a named
  // ruler/prophet + archetype epithet, so a war/founding reads with a person, not
  // only a realm name. Routed to by the chronicler when payload.protagonist is set.
  polity_founded_named: [
    'Bajo el mando de {protagonist}, {epithet}, varios clanes se federan en un nuevo reino: {realm}.',
    '{protagonist}, {epithet}, funde a los clanes afines y alza {realm}.',
    'Nace {realm}, forjada por {protagonist}, {epithet}, de la alianza de clanes.',
  ],

  // --- Phase 4: settlements / cities ---------------------------------------
  // {settlement} = place name, {tier} = tier word, {size} = population.
  settlement_founded: [
    'Se levanta un campamento donde antes no había nada: {settlement}.',
    'Un puñado de seres echa raíces y nace {settlement}.',
    'Brota un asentamiento en la pradera: {settlement}.',
    'Donde muchos se reúnen surge {settlement}, primer rescoldo de un hogar.',
  ],

  settlement_aldea: [
    '{settlement} crece y se vuelve aldea.',
    'El campamento de {settlement} prospera hasta convertirse en aldea.',
    'Ya es aldea {settlement}: sus calles se pueblan.',
    'De campamento a aldea: {settlement} arraiga en la tierra.',
  ],

  settlement_ciudad: [
    '{settlement} florece hasta convertirse en ciudad.',
    'La aldea de {settlement} crece y se alza como ciudad.',
    'Ya es ciudad {settlement}, corazón palpitante de la pradera.',
    'De aldea a ciudad: {settlement} se vuelve un gran asiento de los vivos.',
  ],

  settlement_abandoned: [
    'Se vacía {settlement}; sus últimos moradores se dispersan.',
    'Queda desierto {settlement}: el viento recorre sus ruinas.',
    'Nadie habita ya {settlement}; el asentamiento se apaga.',
    'Se abandona {settlement}, y la pradera reclama su lugar.',
  ],

  settlement_sacked: [
    'Arde {settlement}, saqueada en la guerra.',
    'Cae {settlement} ante el enemigo: saqueo y ruina.',
    'Es asolada {settlement}; el fuego y la espada la arrasan.',
    'La guerra devora {settlement}: sus muros caen.',
  ],

  // --- Phase 4: war / conflict ---------------------------------------------
  // {realm} = a polity, {other} = the rival polity, {name} = a hero,
  // {outcome} = outcome word (victoria/agotamiento/paz).
  border_tension: [
    'Crece la tensión en la frontera entre {realm} y {other}.',
    '{realm} y {other} se miran con recelo a lo largo de su linde.',
    'Se tensa la frontera: {realm} y {other} rozan la disputa.',
    'La linde entre {realm} y {other} se vuelve un polvorín.',
  ],

  raid: [
    'Estalla una incursión entre {realm} y {other}; corre la primera sangre.',
    '{realm} y {other} se lanzan a la escaramuza en su frontera.',
    'Arden las lindes: una razia enfrenta a {realm} y {other}.',
    'Partidas de {realm} y {other} chocan en incursiones y saqueos.',
  ],

  war_declared: [
    'Se declara la guerra abierta entre {realm} y {other}.',
    '{realm} y {other} entran en guerra total; la pradera se tiñe de sangre.',
    'Suenan los tambores: {realm} marcha a la guerra contra {other}.',
    'Ya no hay tregua posible: {realm} y {other} libran la guerra.',
  ],

  // NAMED war declaration (Wave 2): names the aggressor's ruler + epithet, so the
  // headline war beat has a face. Routed to when payload.protagonist is present.
  war_declared_named: [
    '{protagonist}, {epithet}, lleva a {realm} a la guerra abierta contra {other}.',
    'Al mando de {protagonist}, {epithet}, {realm} declara la guerra a {other}.',
    'Suenan los tambores de {realm}: {protagonist}, {epithet}, marcha contra {other}.',
  ],

  // GRAVE register for the headline-grade war beats (high salience/casualties):
  // the chronicler routes here when a declaration/conquest/sack is at its heaviest.
  war_declared_grave: [
    'Se desata la guerra total entre {realm} y {other}: la pradera se tiñe de sangre.',
    'No hay vuelta atrás: {realm} y {other} se lanzan a una guerra sin cuartel.',
    'Estalla la guerra entre {realm} y {other}, y el horror se abate sobre ambos pueblos.',
  ],
  conquest_grave: [
    'A sangre y fuego, {realm} arrasa las tierras de {other} y no deja piedra en pie.',
    'Las huestes de {realm} asolan sin piedad un asiento de {other}: solo quedan cenizas.',
    'Cae devastada ante {realm} una plaza de {other}; la ruina lo cubre todo.',
  ],
  settlement_sacked_grave: [
    'Arde hasta los cimientos {settlement}, saqueada sin clemencia en la guerra.',
    'Cae {settlement} entre llamas y espanto: el saqueo no perdona a nadie.',
    'Es arrasada {settlement}; el fuego devora cuanto fue hogar.',
  ],

  war_hero: [
    '{name} se cubre de gloria en la batalla y se vuelve leyenda.',
    'En el fragor del combate, {name} despunta como campeón.',
    'La valentía de {name} en la guerra pasa a la memoria de los suyos.',
    '{name} cae luchando, y su nombre se forja en héroe.',
  ],

  conquest: [
    '{realm} arrasa las tierras de {other} y se cobra su botín.',
    'Las huestes de {realm} saquean un asiento de {other}.',
    '{realm} conquista por la fuerza lo que era de {other}.',
    'Cae ante {realm} una plaza de {other}: conquista y despojo.',
  ],

  war_ended: [
    'Termina la guerra entre {realm} y {other}: #outcome_line#.',
    'Calla al fin la guerra de {realm} contra {other}; #outcome_line#.',
    'Se cierra el conflicto entre {realm} y {other}: #outcome_line#.',
    'Deponen las armas {realm} y {other}; #outcome_line#.',
  ],
  // The outcome line is chosen by the {outcome} key via a dedicated rule so the
  // war-end sentence reads with the right resolution. The chronicler expands it.
  outcome_line: ['{outcome}'],
  outcome_victory: [
    '{realm} se alza victoriosa sobre {other}',
    'la victoria es de {realm}, y {other} se retira vencida',
    '{realm} impone su ley; {other} dobla la rodilla',
  ],
  outcome_exhaustion: [
    'ambos reinos, exhaustos, dejan de combatir',
    'el agotamiento vence a {realm} y a {other} por igual',
    'ninguno prevalece: la guerra se apaga por puro cansancio',
  ],
  outcome_peace: [
    '{realm} y {other} sellan al fin la paz',
    'la calma regresa a las lindes de {realm} y {other}',
    'se firma la paz y cesan las hostilidades',
  ],

  // --- Slice 2b: belief→behavior keystone (ADR-0018) -----------------------
  // {realm} = polity, {doctrine} = doctrine phrase, {other} = previous doctrine,
  // {name} = a being (the innovator).
  doctrine_adopted: [
    '{realm} abraza una doctrina: {doctrine}.',
    'Cuaja el carácter de {realm}: {doctrine}.',
    'Se define el rumbo de {realm}: {doctrine}.',
    '{realm} se reconoce en una vocación común: {doctrine}.',
  ],
  doctrine_shifted: [
    'Cambia el alma de {realm}: deja {other} y adopta {doctrine}.',
    '{realm} muda de doctrina, de {other} a {doctrine}.',
    'Un nuevo rumbo para {realm}: donde regía {other}, ahora impera {doctrine}.',
    '{realm} abandona {other} y se vuelca a {doctrine}.',
  ],
  innovation: [
    '{name} concibe una idea nunca oída y siembra una creencia nueva.',
    'La mente inquieta de {name} alumbra un credo inédito.',
    '{name} rompe con lo heredado y propone algo distinto.',
    'De la osadía de {name} brota una semilla de pensamiento nuevo.',
  ],
};
