import type { Personhood } from './personhood.js';
import type { Civilization } from './civilization.js';
import type { Culture } from './culture.js';
import type { Director } from './stories.js';
import type { Economy } from './economy.js';
// Second Genesis — persistent domain state. No ECS slot is a historical identity.
export const GENESIS_VERSION = 'genesis-v2' as const;
export const DAY_TICKS = 600;
export type BeingId = number;
export type EventId = number;
export type Trait = 'kind' | 'curious' | 'steadfast' | 'bold';
export type Goal = 'belong' | 'provide' | 'discover';
export type Action =
  | 'wander'
  | 'rest'
  | 'forage'
  | 'share'
  | 'play'
  | 'comfort'
  | 'argue'
  | 'request'
  | 'refuse'
  | 'reconcile'
  | 'eat'
  | 'chop'
  | 'deposit'
  | 'build'
  | 'ritual'
  | 'migrate'
  | 'trade';
export type Cause = 'age' | 'starvation' | 'injury';
export type EventKind =
  | 'birth'
  | 'death'
  | 'injury'
  | 'bond'
  | 'help'
  | 'argument'
  | 'play'
  | 'discovery'
  | 'foundation'
  | 'construction'
  | 'forecast'
  | 'pressure'
  | 'recovery'
  | 'faith'
  | 'ritual'
  | 'taboo'
  | 'apostasy'
  | 'succession'
  | 'goal'
  | 'schism'
  | 'conversion'
  | 'departure'
  | 'settled'
  | 'migration'
  | 'agreement'
  | 'trade'
  | 'breach'
  | 'council'
  | 'commitment'
  | 'mourning'
  | 'sacrifice'
  | 'request'
  | 'refusal'
  | 'reconciliation'
  | 'change'
  | 'adoption'
  | 'coming-of-age'
  | 'mentorship'
  | 'separation'
  | 'law'
  | 'rationing'
  | 'observer-ration';
export interface Point {
  x: number;
  y: number;
}
export interface Memory {
  event: EventId;
  about: BeingId | null;
  feeling: number;
}
export interface Relationship {
  other: BeingId;
  trust: number;
  affection: number;
  resentment: number;
}
export interface Intention {
  kind: Action;
  target: BeingId | null;
  object?: number;
  point: Point;
  remaining: number;
  reason: string;
}
export interface Being extends Point {
  id: BeingId;
  name: string;
  born: number;
  died: number | null;
  deathCause: Cause | null;
  parents: BeingId[];
  guardian: BeingId | null;
  trait: Trait;
  person: Personhood;
  goal: Goal;
  goalProgress: number;
  appearance: number;
  hue: number;
  age: number;
  hunger: number;
  energy: number;
  health: number;
  mood: number;
  social: number;
  lastSocial: number;
  lastRitual: number;
  lastBirth: number;
  harvestSkill: number;
  explored: number[];
  food: number;
  wood: number;
  home: number;
  memories: Memory[];
  relationships: Relationship[];
  intention: Intention | null;
}
export type SceneSubject = Pick<
  Being,
  'id' | 'appearance' | 'hue' | 'age' | 'health' | 'hunger' | 'mood' | 'food' | 'wood'
> & {
  person: Pick<Personhood, 'keepsake' | 'grief'>;
  intention: (Pick<Intention, 'kind'> & Partial<Pick<Intention, 'reason'>>) | null;
};
export interface HistoryEvent {
  id: EventId;
  tick: number;
  kind: EventKind;
  actor: BeingId;
  target: BeingId | null;
  point: Point;
  causes: EventId[];
  context?: EventId[];
  scene?: { actor: SceneSubject; target: SceneSubject | null };
  detail: string;
}
export interface GenesisState {
  version: typeof GENESIS_VERSION;
  seed: string;
  tick: number;
  nextBeingId: number;
  nextEventId: number;
  beings: Being[];
  history: HistoryEvent[];
  economy: Economy;
  director: Director;
  culture: Culture;
  civilization: Civilization;
}
export const alive = (being: Being): boolean => being.died === null;
export const bound = (value: number, min = 0, max = 100): number =>
  Math.max(min, Math.min(max, value));
export const distanceSquared = (a: Point, b: Point): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
