import { faith } from './culture.js';
import { home } from './economy.js';
import { record } from './history.js';
import { alive, bound, DAY_TICKS, distanceSquared } from './model.js';
import type { Being, GenesisState, Intention } from './model.js';
import { relationship } from './world.js';

/** A disagreement is grounded in an actual law and two incompatible vows.
 * It is a social choice, not a random disaster injected by the chronicler.
 */
function disagreement(s: GenesisState, a: Being, b: Being): number[] {
  const own = faith(s, a);
  const other = faith(s, b);
  const law = home(s, a)?.charter;
  if (!own || !other || !law || own.creed === other.creed || a.home !== b.home) return [];
  if (!['reserve', 'mutual-aid'].includes(law.policy)) return [];
  if (
    ![own.creed, other.creed].includes('open-hand') ||
    ![own.creed, other.creed].includes('keepers')
  )
    return [];
  if (
    s.history.some(
      (e) =>
        e.kind === 'argument' &&
        e.detail === 'values' &&
        e.causes.includes(law.event) &&
        ((e.actor === a.id && e.target === b.id) || (e.actor === b.id && e.target === a.id)),
    )
  )
    return [];
  return [...new Set([law.event, own.origin, other.origin])];
}
export function valuesIntention(s: GenesisState, b: Being, others: Being[]): Intention | null {
  const village = home(s, b);
  if (
    !village ||
    s.tick < DAY_TICKS * 24 ||
    b.age < 18 ||
    b.hunger > 40 ||
    b.energy < 55 ||
    village.food < (others.length + 1) * 3 ||
    s.tick - b.lastSocial < DAY_TICKS / 2 ||
    s.history.some(
      (e) =>
        e.kind === 'argument' &&
        e.detail === 'values' &&
        s.tick - e.tick < DAY_TICKS * 6 &&
        s.beings.some((p) => p.id === e.actor && p.home === b.home),
    )
  )
    return null;
  const opponent = others.find(
    (other) =>
      other.age >= 18 &&
      other.hunger < 45 &&
      other.energy >= 40 &&
      b.relationships.some((r) => r.other === other.id && r.affection >= 25) &&
      disagreement(s, b, other).length > 0,
  );
  return opponent
    ? {
        kind: 'argue',
        point: { x: opponent.x, y: opponent.y },
        target: opponent.id,
        remaining: 65,
        reason: 'values',
      }
    : null;
}
export function debate(s: GenesisState, a: Being, b: Being): boolean {
  if (
    !alive(a) ||
    !alive(b) ||
    a.age < 18 ||
    b.age < 18 ||
    a.hunger > 58 ||
    b.hunger > 58 ||
    distanceSquared(a, b) > 32 ** 2
  )
    return false;
  const causes = disagreement(s, a, b);
  if (!causes.length) return false;
  const event = record(s, 'argument', a, b, 'values', causes);
  for (const [person, other] of [
    [a, b],
    [b, a],
  ] as const) {
    const r = relationship(person, other.id);
    r.trust = bound(r.trust - 12);
    r.resentment = bound(r.resentment + 22);
    person.mood = bound(person.mood - 8);
    person.memories.push({ event: event.id, about: other.id, feeling: -22 });
  }
  return true;
}
