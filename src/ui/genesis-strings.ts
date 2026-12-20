import { POLICIES } from '../sim/genesis/society.js';
import type { Policy } from '../sim/genesis/society.js';
import { STAGE } from '../sim/genesis/family.js';
import type { LifeStage } from '../sim/genesis/family.js';
import { CREEDS } from '../sim/genesis/culture.js';
import type { Creed } from '../sim/genesis/culture.js';
import type {
  Action,
  Intention,
  GenesisState,
  HistoryEvent,
  EventKind,
  Trait,
  Goal,
} from '../sim/genesis/model.js';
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
  request: 'Pide comida',
  refuse: 'Se niega a compartir',
  reconcile: 'Intenta reconciliarse',
  eat: 'Come',
  chop: 'Recoge leña',
  deposit: 'Lleva provisiones',
  build: 'Construye',
  ritual: 'Hace un ritual',
  migrate: 'Migra',
  trade: 'Transporta un intercambio',
};
const ROUTINES: Record<string, string> = {
  'quiet-moment': 'Se aparta a su rincón',
  'hearth-moment': 'Se calienta al fogón',
  'company-moment': 'Busca a alguien familiar',
  'craft-moment': 'Talla una pequeña figura',
  memorial: 'Visita una tumba',
};
export function actionLabel(i: Intention): string {
  return ROUTINES[i.reason] ?? ACTION[i.kind];
}
const REASONS: Record<string, string> = {
  hungry: 'Tiene hambre',
  tired: 'Necesita recuperar fuerzas',
  cares: 'Alguien necesita ayuda',
  provide: 'Quiere cuidar a su comunidad',
  grudge: 'Guarda un resentimiento por un hecho concreto',
  values: 'Discute la norma de la aldea con alguien de otra fe',
  repair: 'Quiere reparar la relación',
  'ask-food': 'No encuentra comida y pide ayuda',
  'protect-self': 'Teme quedarse sin su última ración',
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
  migrate: 'Busca un nuevo hogar',
  trade: 'Cumple un acuerdo entre aldeas',
  child: 'Alimenta a un menor a su cuidado',
  dependent: 'Permanece cerca de su cuidador',
  childhood: 'Juega con otros menores',
  lesson: 'Acude a la casa comunal para transmitir conocimientos',
  'care-provision': 'Busca comida para un menor',
  promise: 'Cumple una promesa personal',
  sacrifice: 'Entrega su última ración a alguien querido',
  grief: 'Busca el lugar de alguien que perdió',
  refuge: 'Vuelve a su rincón predilecto',
  'quiet-moment': 'Necesita un rato de silencio',
  'hearth-moment': 'Le reconforta el fuego',
  'company-moment': 'Disfruta la compañía de alguien cercano',
  'craft-moment': 'Trabaja con las manos para tranquilizarse',
  memorial: 'Recuerda a quien perdió',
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
    case 'commitment':
      return `${a} decidió no dejar a ${b} a su suerte.`;
    case 'mourning':
      return `${a} empezó a guardar duelo por ${b}.`;
    case 'sacrifice':
      return `${a} entregó su última ración a ${b}, aun teniendo hambre.`;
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
      if (e.detail === 'values')
        return `${a} y ${b} discutieron si debían compartir las reservas o protegerlas.`;
      return e.detail === 'rejected'
        ? `${a} rechazó la compañía de ${b}.`
        : `${a} reprochó a ${b} una ofensa anterior.`;
    case 'request':
      return `${a} pidió comida a ${b}.`;
    case 'refusal':
      return e.detail === 'last-ration'
        ? `${a} decidió guardar su última ración en vez de alimentar a ${b}.`
        : `${a} tenía comida, pero rechazó la petición de ${b}.`;
    case 'reconciliation':
      return `${a} y ${b} intentaron dejar atrás su rencor.`;
    case 'law':
      return `${a} adoptó una norma de gobierno: ${POLICIES[e.detail as Policy]}.`;
    case 'observer-ration':
      return `El observador apartó una ración de ${e.detail} para ${a}.`;
    case 'rationing':
      return `${a} no pudo retirar comida de las reservas de ${e.detail}.`;
    case 'coming-of-age':
      return `${a} entró en una nueva etapa: ${STAGE[e.detail as LifeStage].toLowerCase()}.`;
    case 'adoption':
      return `${a} se hizo cargo de ${b}.`;
    case 'mentorship':
      return `${a} enseñó a ${b} lo que sabía de la cosecha.`;
    case 'separation':
      return `${a} y ${b} quedaron separados por la distancia.`;
    case 'change':
      return `${a} ${e.detail === 'guarded' ? 'empezó a desconfiar' : e.detail === 'open' ? 'aprendió a confiar' : 'se volvió más prudente'}.`;
    case 'play':
      return `${a} pasó un rato jugando con ${b}.`;
    case 'foundation':
      return `${a} inició una obra: ${BUILDING[e.detail] ?? e.detail}.`;
    case 'construction':
      return `${a} terminó de construir: ${BUILDING[e.detail] ?? e.detail}.`;
    case 'forecast':
      return e.detail === 'frost'
        ? 'Se acerca una helada: las bayas dejarán de crecer durante cuatro días.'
        : 'Se acerca una estación seca: peligran las reservas.';
    case 'pressure':
      return `${a} tiene hambre y no encuentra reservas.`;
    case 'recovery':
      return recoveryText(e, a, b);
    case 'faith':
      return `${a} fundó ${CREEDS[e.detail as Creed]} tras lo ocurrido.`;
    case 'ritual':
      return `${a} realizó un rito de recuerdo.`;
    case 'taboo':
      return `${a} tomó una ración reservada, rompiendo un voto.`;
    case 'goal':
      return `${a} logró cumplir su propósito: ${GOAL[e.detail as Goal]}.`;
    case 'schism':
      return `${a} rompió con los votos de ${CREEDS[e.detail as Creed]} y fundó una tradición disidente.`;
    case 'apostasy':
      return `${a} abandonó ${CREEDS[e.detail as Creed]}.`;
    case 'succession':
      return `${a} asumió el liderazgo de ${CREEDS[e.detail as Creed]}.`;
    case 'conversion':
      return `${a} aprendió de ${b} la tradición de ${CREEDS[e.detail as Creed]}.`;
    case 'departure':
      return `${a} partió con provisiones para fundar otra aldea.`;
    case 'settled':
      return `${a} encendió el primer fogón de ${e.detail}.`;
    case 'migration':
      return `${a} llegó a su nuevo hogar en ${e.detail}.`;
    case 'agreement':
      return `${a} aceptó llevar comida a ${e.detail} a cambio de madera.`;
    case 'trade':
      return `${a} entregó las provisiones y recibió madera de ${e.detail}.`;
    case 'breach':
      return `${a} no logró cumplir el intercambio.`;
    case 'council':
      return `${a} asumió la coordinación de ${e.detail}.`;
    case 'discovery':
      return e.detail === 'irrigation'
        ? `${a} descubrió cómo regar el huerto; aumentó su cosecha futura.`
        : e.detail === 'landmark'
          ? `${a} exploró una zona que no conocía.`
          : `${a} hizo un descubrimiento.`;
  }
}

export const BUILDING: Record<string, string> = {
  hearth: 'Fogón',
  granary: 'Granero',
  farm: 'Huerto',
  shelter: 'Refugio',
  hall: 'Casa comunal',
  workshop: 'Taller',
};

/** Editorial category, never an inference about what the character felt. */
export const EVENT_CHAPTER = {
  birth: 'Familia',
  adoption: 'Familia',
  'coming-of-age': 'Familia',
  mentorship: 'Familia',
  death: 'Pérdida',
  mourning: 'Pérdida',
  separation: 'Pérdida',
  bond: 'Vínculos',
  play: 'Vínculos',
  commitment: 'Vínculos',
  reconciliation: 'Vínculos',
  help: 'Cuidados',
  recovery: 'Cuidados',
  sacrifice: 'Cuidados',
  request: 'Cuidados',
  'observer-ration': 'Cuidados',
  injury: 'Crisis',
  argument: 'Crisis',
  forecast: 'Crisis',
  pressure: 'Crisis',
  refusal: 'Crisis',
  breach: 'Crisis',
  rationing: 'Crisis',
  discovery: 'Exploración',
  departure: 'Exploración',
  settled: 'Exploración',
  migration: 'Exploración',
  goal: 'Exploración',
  foundation: 'Asentamiento',
  construction: 'Asentamiento',
  trade: 'Asentamiento',
  agreement: 'Comunidad',
  succession: 'Comunidad',
  council: 'Comunidad',
  law: 'Comunidad',
  faith: 'Tradiciones',
  ritual: 'Tradiciones',
  taboo: 'Tradiciones',
  apostasy: 'Tradiciones',
  schism: 'Tradiciones',
  conversion: 'Tradiciones',
  change: 'Tradiciones',
} as const satisfies Record<EventKind, string>;

function recoveryText(e: HistoryEvent, a: string, b: string): string {
  return e.detail === 'promise-safety'
    ? `${a} y ${b} están a salvo del hambre por ahora.`
    : `${a} consiguió alimentarse de nuevo.`;
}
