import { alive } from '../sim/genesis/model.js';
import type { Being, Action } from '../sim/genesis/model.js';
import { beingPose } from '../render/genesis-art.js';

const ACTIONS: Record<Action, string> = {
  wander: 'Explora',
  rest: 'Descansa',
  forage: 'Recolecta',
  share: 'Comparte',
  play: 'Juega',
  comfort: 'Consuela',
  argue: 'Discute',
  request: 'Pide ayuda',
  refuse: 'Se protege',
  reconcile: 'Se reconcilia',
  eat: 'Come',
  chop: 'Corta leña',
  deposit: 'Abastece',
  build: 'Construye',
  ritual: 'Ritual',
  migrate: 'Migra',
  trade: 'Intercambia',
};
const PERSONAL: Record<string, string> = {
  'quiet-moment': 'A solas',
  'hearth-moment': 'Al fogón',
  'company-moment': 'En compañía',
  'craft-moment': 'Talla madera',
  memorial: 'Recuerda',
  grief: 'De duelo',
};

/** A current fact, never a personality inferred from the portrait. */
export function castActivity(b: Being): string {
  if (!alive(b)) return 'Falleció';
  if (beingPose(b) === 'hungry') return 'En riesgo';
  if (b.intention) return PERSONAL[b.intention.reason] ?? ACTIONS[b.intention.kind];
  return b.person.grief.length ? 'De duelo' : 'Observa';
}

export function castPortraitKey(b: Being): string {
  return [castActivity(b), beingPose(b), b.mood < 35, b.mood > 60, b.wood > 0].join(':');
}
