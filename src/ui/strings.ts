// Arcadia — centralized user-facing strings (Spanish). ADR-0001/0006/0011.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// ALL user-facing text lives here (Spanish). Code, identifiers and comments stay
// English; this is the single i18n boundary. No Spanish literals elsewhere.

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
  stepOnce: 'avanzar un tick',
  sourceLink: 'código fuente',
  selectedEntity: 'ser seleccionado',
  none: 'ninguno',
} as const;

/** Format the speed multiplier as a user-facing label, e.g. "2×". */
export function formatSpeed(multiplier: number): string {
  return `${multiplier}×`;
}
