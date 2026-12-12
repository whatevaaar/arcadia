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
import type { ActionKind } from '../sim/utility-ai.js';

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
