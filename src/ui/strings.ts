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
} as const;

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
