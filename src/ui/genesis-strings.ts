import type { Action, GenesisState, HistoryEvent, Trait, Goal } from '../sim/genesis/model.js';
export const TRAIT: Record<Trait, string> = {
  kind: 'Bondadoso',
  curious: 'Curioso',
  steadfast: 'Perseverante',
  bold: 'Impulsivo',
};
export const GOAL: Record<Goal, string> = {
  belong: 'Encontrar su gente',
  provide: 'Cuidar a los suyos',
  discover: 'Explorar lo desconocido',
};
export const ACTION: Record<Action, string> = {
  wander: 'Explora',
  rest: 'Descansa',
  forage: 'Recolecta',
  share: 'Comparte comida',
  play: 'Juega',
  comfort: 'Consuela',
  argue: 'Discute',
};
const REASONS: Record<string, string> = {
  hungry: 'Tiene hambre',
  tired: 'Necesita recuperar fuerzas',
  cares: 'Alguien necesita ayuda',
  provide: 'Quiere cuidar a su comunidad',
  grudge: 'Guarda un resentimiento',
  lonely: 'Busca compañía',
  gather: 'Busca alimento',
  discover: 'Quiere descubrir algo nuevo',
  explore: 'Curiosea por el prado',
};
export function reasonLabel(reason: string): string {
  return REASONS[reason] ?? 'Sigue su instinto';
}
export function eventText(s: GenesisState, e: HistoryEvent): string {
  const a = s.beings.find((b) => b.id === e.actor)?.name ?? 'Alguien';
  const b = s.beings.find((b) => b.id === e.target)?.name ?? 'otro ser';
  switch (e.kind) {
    case 'birth':
      return e.detail === 'founder' ? `${a} llegó al prado.` : `Nació ${a}.`;
    case 'death':
      return e.detail === 'starvation'
        ? `${a} murió de hambre.`
        : e.detail === 'injury'
          ? `${a} sucumbió a sus heridas.`
          : `${a} llegó al final de su vida.`;
    case 'injury':
      return `${a} hirió a ${b}.`;
    case 'bond':
      return `${a} y ${b} empezaron a ser amigos.`;
    case 'help':
      return e.detail === 'food' ? `${a} compartió su comida con ${b}.` : `${a} consoló a ${b}.`;
    case 'argument':
      return `${a} y ${b} discutieron.`;
    case 'play':
      return `${a} pasó un rato jugando con ${b}.`;
    case 'discovery':
      return `${a} hizo un descubrimiento.`;
  }
}
