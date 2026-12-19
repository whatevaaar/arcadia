import { CREEDS } from '../sim/genesis/culture.js';
import type { Creed } from '../sim/genesis/culture.js';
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
  eat: 'Come',
  chop: 'Recoge leña',
  deposit: 'Lleva provisiones',
  build: 'Construye',
  ritual: 'Hace un ritual',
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
  store: 'Busca provisiones',
  shortage: 'No encuentra alimento',
  supply: 'Abastece el almacén',
  wood: 'Busca madera',
  build: 'Trabaja en una obra colectiva',
  oath: 'Respeta su voto',
  remember: 'Honra a quienes ya no están',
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
    case 'foundation':
      return `${a} inició una obra: ${BUILDING[e.detail] ?? e.detail}.`;
    case 'construction':
      return `${a} terminó de construir: ${BUILDING[e.detail] ?? e.detail}.`;
    case 'forecast':
      return 'Se acerca una estación seca: peligran las reservas.';
    case 'pressure':
      return `${a} tiene hambre y no encuentra reservas.`;
    case 'recovery':
      return `${a} consiguió alimentarse de nuevo.`;
    case 'faith':
      return `${a} fundó ${CREEDS[e.detail as Creed]} tras lo ocurrido.`;
    case 'ritual':
      return `${a} realizó un rito de recuerdo.`;
    case 'taboo':
      return `${a} tomó una ración reservada, rompiendo un voto.`;
    case 'apostasy':
      return `${a} abandonó ${CREEDS[e.detail as Creed]}.`;
    case 'succession':
      return `${a} asumió el liderazgo de ${CREEDS[e.detail as Creed]}.`;
    case 'conversion':
      return `${a} aprendió de ${b} la tradición de ${CREEDS[e.detail as Creed]}.`;
    case 'discovery':
      return `${a} hizo un descubrimiento.`;
  }
}

export const BUILDING: Record<string, string> = {
  hearth: 'Fogón',
  granary: 'Granero',
  farm: 'Huerto',
  shelter: 'Refugio',
  hall: 'Casa comunal',
};
