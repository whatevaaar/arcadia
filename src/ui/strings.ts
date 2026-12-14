// Arcadia — centralized user-facing strings (Spanish). ADR-0001/0006/0011.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// ALL user-facing text lives here (Spanish). Code, identifiers and comments stay
// English; this is the single i18n boundary. No Spanish literals elsewhere
// (except the narrative grammar in src/narrative/**, the other half of the same
// i18n boundary — ADR-0006).

import type { GeneKey, NeedKey } from '../sim/genes.js';
import type { BeliefAxis } from '../sim/beliefs-axes.js';
import type { ActionKind } from '../sim/utility-ai.js';
import type { IdeologicalThread } from '../sim/director.js';

export const UI_STRINGS = {
  appTitle: 'Arcadia',
  newWorld: 'nuevo mundo',
  pause: 'pausa',
  resume: 'reanudar',
  speed: 'velocidad',
  copyWorld: 'copiar mundo',
  copied: '¡copiado!',
  seedLabel: 'semilla',
  tickLabel: 'época',
  populationLabel: 'población',
  clansLabel: 'clanes',
  dramaLabel: 'drama',
  stepOnce: 'avanzar un tick',
  sourceLink: 'código fuente',
  selectedEntity: 'ser seleccionado',
  none: 'ninguno',

  // Chronicle panel.
  chronicleTitle: 'crónica',

  // Biography drawer.
  bioClose: 'cerrar',
  bioGenes: 'genes',
  bioNeeds: 'necesidades',
  bioLineage: 'linaje',
  bioDeeds: 'hazañas',
  bioAge: 'edad',
  bioHealth: 'salud',
  bioAction: 'ahora',
  bioOffspring: 'descendencia',
  bioCulture: 'cultura',
  bioFounder: 'sin ascendencia conocida',
  bioNoDeeds: 'aún sin hazañas que contar',
  bioSalience: 'interés',
  bioMature: 'adulta',
  bioYoung: 'joven',
  bioStatus: 'estado',
  bioClan: 'clan',
  bioNoClan: 'sin clan',
  bioTies: 'vínculos',
  bioNoTies: 'aún sin vínculos fuertes',

  // Clan saga drawer.
  sagaClose: 'cerrar',
  sagaTitle: 'saga del clan',
  sagaFounded: 'fundado',
  sagaSize: 'miembros',
  sagaCulture: 'raíz',
  sagaTerritory: 'territorio',
  sagaMeanGenes: 'carácter del clan',
  sagaNotables: 'figuras notables',
  sagaRivalries: 'rivalidades',
  sagaNoRivalries: 'sin rivalidades conocidas',
  sagaEvents: 'crónica del clan',
  sagaNoEvents: 'aún sin crónica',
  sagaGrowth: 'tamaño en el tiempo',
  sagaFeudIgnited: 'enemistad viva',
  sagaFeudCooled: 'enemistad latente',

  // Ideology page drawer (Phase 3).
  ideoClose: 'cerrar',
  ideoFounded: 'fundada',
  ideoSize: 'fieles',
  ideoConviction: 'fervor',
  ideoDogma: 'dogma',
  ideoNoDogma: 'una fe aún sin credo definido',
  ideoProfile: 'carácter de la fe',
  ideoTendency: 'conducta',
  ideoProphet: 'profeta',
  ideoNoProphet: 'sin profeta conocido',
  ideoParent: 'escindida de',
  ideoChildren: 'sectas herederas',
  ideoNotables: 'fieles notables',
  ideoMartyrs: 'mártires',
  ideoNoMartyrs: 'aún sin mártires',
  ideoEvents: 'crónica de la fe',
  ideoNoEvents: 'aún sin crónica',
  ideoGrowth: 'fieles en el tiempo',
  ideoProphetTag: 'profeta',

  // Top bar + render toggle (Phase 3).
  ideologiesLabel: 'credos',
  faithLabel: 'fe dominante',
  colorByClan: 'color: clan',
  colorByIdeology: 'color: credo',

  // Biography faith section.
  bioBeliefs: 'creencias',
  bioConviction: 'fervor',
  bioFaith: 'fe',
  bioNoFaith: 'sin fe',
  bioProphet: 'profeta',

  // Biography civilization section (Phase 4).
  bioRealm: 'reino',
  bioNoRealm: 'sin reino',
  bioRuler: 'soberano',

  // Nation page drawer (Phase 4).
  nationClose: 'cerrar',
  nationFounded: 'fundado',
  nationPopulation: 'población',
  nationCapital: 'capital',
  nationNoCapital: 'sin capital',
  nationFaith: 'fe dominante',
  nationNoFaith: 'sin fe dominante',
  nationDoctrine: 'doctrina',
  nationNoDoctrine: 'sin doctrina',
  nationRuler: 'soberano',
  nationNoRuler: 'sin soberano',
  nationClans: 'clanes miembros',
  nationNotables: 'figuras notables',
  nationWars: 'guerras',
  nationNoWars: 'sin guerras conocidas',
  nationGrowth: 'población en el tiempo',
  nationEvents: 'crónica del reino',
  nationNoEvents: 'aún sin crónica',
  nationRulerTag: 'soberano',

  // Settlement page drawer (Phase 4).
  settlementClose: 'cerrar',
  settlementFounded: 'fundado',
  settlementTier: 'rango',
  settlementPopulation: 'población',
  settlementPeak: 'apogeo',
  settlementRealm: 'reino',
  settlementNoRealm: 'sin reino',
  settlementCapitalTag: 'capital',
  settlementSackedTag: 'saqueada',
  settlementGrowth: 'población en el tiempo',
  settlementEvents: 'crónica del asentamiento',
  settlementNoEvents: 'aún sin crónica',

  // Top bar + render toggles (Phase 4).
  realmsLabel: 'reinos',
  headlineLabel: 'titular',
  colorByNation: 'color: reino',
  pressureDrought: 'sequía',
  pressureAbundance: 'abundancia',

  // Ideology page: carrier realms (Phase 4).
  ideoRealms: 'reinos que la portan',

  // View switcher + cozy renderer (ADR-0015).
  viewLabel: 'vista',
  viewMundo: 'Mundo',
  viewDatos: 'Datos',

  // Chronicle follow modes (ADR-0015).
  followAll: 'todo',
  followCivilization: 'civilización',
  followBloodline: 'linaje',
  followIndividual: 'individuo',
  followingLabel: 'siguiendo a',
  followRelease: 'soltar',
  followAuto: 'automático',
  followNobody: 'el mundo entero',

  // --- Tanda 1: live subject panel ("ficha viva") --------------------------
  fichaClose: 'cerrar',
  fichaArchetype: 'arquetipo',
  fichaRole: 'rol',
  fichaMood: 'ánimo',
  fichaIntent: 'ahora',
  fichaBeliefs: 'creencias',
  fichaConviction: 'fervor',
  fichaFaith: 'fe',
  fichaRelations: 'relaciones',
  fichaNoRelations: 'aún sin lazos importantes',
  fichaThread: 'su hilo',
  fichaNoThread: 'aún sin sucesos',
  fichaLineage: 'linaje',
  fichaNoLineage: 'sin ascendencia ni descendencia conocida',
  fichaAncestors: 'antepasados',
  fichaDescendants: 'descendientes',
  fichaTabIndividual: 'individuo',
  fichaTabRealm: 'civilización',
  fichaTabLineage: 'linaje',
  fichaLiveTag: 'en vivo',

  // --- Wave 4: sticky protagonist pinned header ("siguiendo a …") -----------
  /** Prefix for the pinned "siguiendo a {nombre}" header on the protagonist. */
  fichaFollowing: 'siguiendo a',
  /** Suffix noun for the dwell time ("durante {N} ticks"). */
  fichaFollowingFor: 'durante',
  /** The unit word for the dwell time (the sim's tick). */
  fichaTicks: 'ticks',
  /** The badge noun for faith creed line (Wave 4 B). */
  fichaCreed: 'credo',
  /** "fundada en el año {N}" — realm founding (Wave 4 B). */
  fichaFoundedYear: 'fundada en el año',
  /** The realm doctrine label prefix (Wave 4 B). */
  fichaDoctrine: 'doctrina',

  // --- Tanda 1: legend / symbol key ----------------------------------------
  legendTitle: 'leyenda',
  legendColors: 'colores',
  legendColorClan: 'color = clan',
  legendColorFaith: 'color = credo',
  legendColorRealm: 'color = reino',
  legendGlyphs: 'símbolos',
  legendArchetypes: 'arquetipos',
  legendToggle: 'leyenda',
  onboardingHint: 'Rueda para acercar · arrastra para desplazar · clic en un ser para seguirlo',

  // --- Tanda 1: search / jump-to -------------------------------------------
  searchPlaceholder: 'buscar ser, clan o reino…',
  searchNoResults: 'sin coincidencias',
  searchTitle: 'buscar',

  // --- Tanda 1: minimap ----------------------------------------------------
  minimapTitle: 'mapa',

  // --- Tanda 1: relationship lines toggle ----------------------------------
  relationLinesOn: 'lazos: sí',
  relationLinesOff: 'lazos: no',
} as const;

/** Spanish labels for the derived personality archetypes (Tanda 1). */
export const ARCHETYPE_LABELS: Readonly<Record<string, string>> = {
  zealot: 'El Zelote',
  warlord: 'El Caudillo',
  sage: 'El Sabio',
  wanderer: 'El Errante',
  matriarch: 'La Matriarca',
  firebrand: 'El Agitador',
  loyalist: 'El Leal',
  hermit: 'El Ermitaño',
  schemer: 'El Intrigante',
  peacemaker: 'El Pacificador',
  everyperson: 'Alma común',
};

/** An archetype label by key, with a fallback. */
export function archetypeLabel(key: string): string {
  return ARCHETYPE_LABELS[key] ?? 'Alma común';
}

/** Spanish adjectives for the derived descriptive traits (Tanda 1). */
export const TRAIT_LABELS: Readonly<Record<string, string>> = {
  ambitious: 'ambiciosa',
  humble: 'humilde',
  devout: 'piadosa',
  impious: 'impía',
  loyal: 'leal',
  disloyal: 'desleal',
  fierce: 'feroz',
  gentle: 'apacible',
  curious: 'curiosa',
  incurious: 'conforme',
  gregarious: 'sociable',
  solitary: 'solitaria',
};

/** A trait label by key, with a fallback. */
export function traitLabel(key: string): string {
  return TRAIT_LABELS[key] ?? key;
}

/** Spanish labels for the derived social roles (Tanda 1). */
export const ROLE_LABELS: Readonly<Record<string, string>> = {
  ruler: 'gobernante',
  prophet: 'profeta',
  heretic: 'hereje',
  martyrToBe: 'mártir en potencia',
  clanLeader: 'líder de clan',
  elder: 'anciana',
  firebrand: 'agitadora',
  commoner: 'sin rango',
};

/** A role label by key, with a fallback. */
export function roleLabel(key: string): string {
  return ROLE_LABELS[key] ?? 'sin rango';
}

/** Spanish labels for the derived moods (Tanda 1). */
export const MOOD_LABELS: Readonly<Record<string, string>> = {
  starving: 'hambrienta',
  weary: 'exhausta',
  afraid: 'temerosa',
  amorous: 'anhelante',
  lonely: 'solitaria',
  ambitious: 'anhela estatus',
  content: 'serena',
};

/** A mood label by key, with a fallback. */
export function moodLabel(key: string): string {
  return MOOD_LABELS[key] ?? 'serena';
}

/** Spanish labels for the typed relationship kinds (Tanda 1). */
export const RELATION_LABELS: Readonly<Record<string, string>> = {
  parent: 'progenitor',
  child: 'descendiente',
  mate: 'pareja',
  kin: 'pariente de clan',
  clanLeader: 'líder de clan',
  rival: 'rival',
  friend: 'allegada',
};

/** A relationship-kind label by key, with a fallback. */
export function relationLabel(key: string): string {
  return RELATION_LABELS[key] ?? key;
}

/** Spanish labels for the heritable genes (display order matches GENE_KEYS). */
export const GENE_LABELS: Readonly<Record<GeneKey, string>> = {
  aggression: 'agresión',
  curiosity: 'curiosidad',
  piety: 'piedad',
  sociability: 'sociabilidad',
  ambition: 'ambición',
  loyalty: 'lealtad',
};

/** Spanish labels for the needs/drives. */
export const NEED_LABELS: Readonly<Record<NeedKey, string>> = {
  hunger: 'hambre',
  rest: 'descanso',
  safety: 'seguridad',
  reproduction: 'reproducción',
  belonging: 'pertenencia',
  status: 'estatus',
};

/** Spanish labels for the current action a being is performing. */
export const ACTION_LABELS: Readonly<Record<ActionKind, string>> = {
  wander: 'deambula',
  forage: 'busca alimento',
  eat: 'come',
  rest: 'descansa',
  flee: 'huye',
  seekMate: 'busca pareja',
  reproduce: 'se reproduce',
  socialize: 'convive',
};

/** Spanish labels for the four belief axes (named / high pole shown as the axis). */
export const BELIEF_LABELS: Readonly<Record<BeliefAxis, string>> = {
  communalism: 'comunalismo',
  tradition: 'tradición',
  austerity: 'austeridad',
  militance: 'militancia',
};

/**
 * Spanish creed lines per stable tenet key (ADR-0006 i18n boundary). A dogma is
 * assembled from the keys the ideology registry derives from its mean belief
 * vector (dogmaTenetKeys): an axis near its high/low pole yields one of these.
 */
export const DOGMA_TENETS: Readonly<Record<string, string>> = {
  communalism_high: 'Todo se comparte; el yo se diluye en los suyos.',
  communalism_low: 'Cada cual labra su propio destino, libre de la manada.',
  tradition_high: 'Lo que legaron los antiguos es sagrado e inmutable.',
  tradition_low: 'El mundo debe cambiar; nada atan las viejas costumbres.',
  austerity_high: 'La carencia purifica; el deseo es una cadena.',
  austerity_low: 'La vida se celebra; el goce es un don, no un pecado.',
  militance_high: 'La fuerza defiende la verdad; el combate es virtud.',
  militance_low: 'La paz por encima de todo; alzar la mano es caer.',
};

/** The Spanish line for the dominant tenet keys (strongest-first). */
export function dogmaText(tenetKeys: readonly string[]): string {
  const lines: string[] = [];
  for (const key of tenetKeys) {
    const line = DOGMA_TENETS[key];
    if (line !== undefined) lines.push(line);
  }
  return lines.join(' ');
}

/** Spanish labels for the Director's hottest ideological thread (presentation). */
export const IDEOLOGICAL_THREAD_LABELS: Readonly<Record<IdeologicalThread, string>> = {
  none: 'sin tensión de fe',
  prophet: 'un profeta en ascenso',
  schism: 'un gran cisma',
  crusade: 'una fe en expansión',
  heretic: 'un hereje solitario',
  tornClan: 'un clan dividido por la fe',
};

/** Spanish names for the three seeded cultures. */
export const CULTURE_LABELS: readonly string[] = ['los Vael', 'los Orin', 'los Suth'];

/** A culture label by id, with a fallback. */
export function cultureLabel(id: number): string {
  return CULTURE_LABELS[id] ?? `cultura ${id}`;
}

/** Format the speed multiplier as a user-facing label, e.g. "2×". */
export function formatSpeed(multiplier: number): string {
  return `${multiplier}×`;
}

/** Format a [0,1] value as a percentage string, e.g. "72%". */
export function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/** Spanish settlement tier words by tier index (0=camp,1=aldea,2=ciudad). */
export const SETTLEMENT_TIER_LABELS: readonly string[] = ['campamento', 'aldea', 'ciudad'];

/** A settlement tier label by index, with a fallback. */
export function settlementTierLabel(tier: number): string {
  return SETTLEMENT_TIER_LABELS[tier] ?? 'asentamiento';
}

/** Spanish labels for a war relation's active phase / concluded outcome key. */
export const WAR_STATE_LABELS: Readonly<Record<string, string>> = {
  tension: 'tensión fronteriza',
  raid: 'incursiones',
  war: 'guerra abierta',
  peace: 'en paz',
  victory: 'victoria',
  exhaustion: 'por agotamiento',
};

/** A war-state label by key, with a fallback. */
export function warStateLabel(key: string): string {
  return WAR_STATE_LABELS[key] ?? key;
}

/** The Spanish featured-arc headline per stable key (ADR-0006 i18n boundary).
 * Each is a template with {a} = the primary name, {b} = a secondary name. */
export const FEATURED_ARC_HEADLINES: Readonly<Record<string, string>> = {
  calm: 'La pradera respira en calma.',
  warRaging: 'Guerra abierta: {a} contra {b}.',
  warBrewing: 'Tambores de guerra entre {a} y {b}.',
  realmRising: 'Se alza un reino: {a}.',
  realmFalling: 'Se desmorona un reino: {a}.',
  cityRising: 'Florece una ciudad: {a}.',
  greatSchism: 'Un gran cisma sacude {a}.',
  crusade: 'La fe {a} se expande como cruzada.',
  risingLeader: 'Asciende una figura: {a}.',
  lastDays: 'Días aciagos: la vida pende de un hilo.',
};

/** Compose the Spanish headline for a featured arc key + names. */
export function featuredArcHeadline(key: string, subject: string, other: string): string {
  const template = FEATURED_ARC_HEADLINES[key] ?? FEATURED_ARC_HEADLINES.calm ?? '';
  return template.replace('{a}', subject || '—').replace('{b}', other || '—');
}

/** The Spanish label for the active seeded environmental pressure, or ''. */
export function pressureLabel(pressure: string): string {
  if (pressure === 'drought') return UI_STRINGS.pressureDrought;
  if (pressure === 'abundance') return UI_STRINGS.pressureAbundance;
  return '';
}

// --- Slice 2b: nation doctrines + belief behavioral tendency (ADR-0018) ------

/** Short Spanish badge label per doctrine key (the nation-page/badge noun). */
export const DOCTRINE_LABELS: Readonly<Record<string, string>> = {
  expansionista: 'expansionista',
  mercantil: 'mercantil',
  aislacionista: 'aislacionista',
  zelote: 'zelote',
  none: 'sin doctrina',
};

/** The Spanish badge label for a doctrine key, with a fallback. */
export function doctrineLabel(key: string): string {
  return DOCTRINE_LABELS[key] ?? DOCTRINE_LABELS.none ?? '';
}

/** Evocative Spanish NOUN PHRASE per doctrine key (used in the chronicle {doctrine}
 * slot, so a line reads "X abraza una doctrina: la expansión y la conquista"). */
export const DOCTRINE_PHRASES: Readonly<Record<string, string>> = {
  expansionista: 'la expansión y la conquista',
  mercantil: 'el comercio y la concordia',
  aislacionista: 'el repliegue y la defensa',
  zelote: 'la cruzada y la conversión',
  none: 'un rumbo aún incierto',
};

/** The evocative Spanish phrase for a doctrine key (chronicle), with a fallback. */
export function doctrinePhrase(key: string): string {
  if (key === '') return '';
  return DOCTRINE_PHRASES[key] ?? DOCTRINE_PHRASES.none ?? '';
}

/**
 * The Spanish BEHAVIORAL TENDENCY an ideology's axes imply (Slice 2b, ADR-0018):
 * ideology pages show the conduct a credo pushes (e.g. "credo militante y comunal")
 * from its tenet keys. Pure presentation: maps the derived (strongest-first) tenet
 * keys to short adjectives and composes a phrase. Empty if the creed is undefined.
 */
export const TENET_TENDENCY_ADJECTIVES: Readonly<Record<string, string>> = {
  militance_high: 'militante',
  militance_low: 'pacifista',
  communalism_high: 'comunal',
  communalism_low: 'individualista',
  tradition_high: 'tradicionalista',
  tradition_low: 'renovador',
  austerity_high: 'austero',
  austerity_low: 'indulgente',
};

/** Compose the "credo <adj> y <adj>…" behavioral-tendency line from tenet keys. */
export function beliefTendency(tenetKeys: readonly string[]): string {
  const adjectives: string[] = [];
  for (const key of tenetKeys) {
    const adj = TENET_TENDENCY_ADJECTIVES[key];
    if (adj !== undefined) adjectives.push(adj);
    if (adjectives.length >= 2) break; // the two strongest axes read best
  }
  if (adjectives.length === 0) return '';
  return `credo ${adjectives.join(' y ')}`;
}
