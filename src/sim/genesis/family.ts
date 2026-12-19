import { alive, bound, DAY_TICKS } from './model.js';
import type { Being, GenesisState } from './model.js';
import { record } from './history.js';
import { relationship } from './world.js';

export type LifeStage = 'infant' | 'child' | 'adolescent' | 'adult' | 'elder';
export function lifeStage(age: number): LifeStage {
  return age < 4
    ? 'infant'
    : age < 12
      ? 'child'
      : age < 18
        ? 'adolescent'
        : age < 80
          ? 'adult'
          : 'elder';
}
export const STAGE: Record<LifeStage, string> = {
  infant: 'Bebé',
  child: 'Infancia',
  adolescent: 'Adolescencia',
  adult: 'Adultez',
  elder: 'Vejez',
};
export function caregiver(s: GenesisState, child: Being): Being | undefined {
  if (child.age >= 12) return undefined;
  const local = s.beings.filter((b) => alive(b) && b.age >= 18 && b.home === child.home);
  return (
    local.find((b) => b.id === child.guardian) ??
    local
      .filter((b) => child.parents.includes(b.id))
      .sort((a, b) => a.hunger - b.hunger || a.id - b.id)[0]
  );
}
export function advanceFamily(s: GenesisState, child: Being): void {
  if (child.age >= 12 || s.tick % 120 !== 0 || caregiver(s, child)) return;
  const adults = s.beings.filter(
    (b) => alive(b) && b.age >= 18 && b.home === child.home && b.hunger < 78,
  );
  const next = adults.sort((a, b) => {
    const score = (p: Being) =>
      (p.relationships.find((r) => r.other === child.id)?.affection ?? 0) +
      (p.trait === 'kind' ? 20 : 0) -
      p.hunger;
    return score(b) - score(a) || a.id - b.id;
  })[0];
  if (!next) return;
  const previous = s.history
    .filter(
      (e) => e.kind === 'death' && (child.parents.includes(e.actor) || e.actor === child.guardian),
    )
    .map((e) => e.id);
  child.guardian = next.id;
  relationship(next, child.id).affection = Math.max(40, relationship(next, child.id).affection);
  relationship(child, next.id).affection = Math.max(35, relationship(child, next.id).affection);
  const e = record(s, 'adoption', next, child, 'care', previous);
  child.memories.push({ event: e.id, about: next.id, feeling: 40 });
}

export function ageOneDay(s: GenesisState, b: Being): void {
  const previous = lifeStage(b.age);
  b.age++;
  const stage = lifeStage(b.age);
  if (previous === stage) return;
  b.intention = null;
  const e = record(s, 'coming-of-age', b, null, stage);
  if (stage === 'adolescent') {
    const mentor = s.beings
      .filter((p) => alive(p) && p.age >= 18 && p.home === b.home)
      .sort(
        (a, c) =>
          Number(b.parents.includes(c.id)) - Number(b.parents.includes(a.id)) ||
          c.harvestSkill - a.harvestSkill ||
          a.id - c.id,
      )[0];
    if (mentor) {
      b.harvestSkill = Math.max(b.harvestSkill, Math.floor(mentor.harvestSkill / 2));
      relationship(b, mentor.id).trust = Math.max(20, relationship(b, mentor.id).trust);
      const lesson = record(s, 'mentorship', mentor, b, 'harvest', [e.id]);
      b.memories.push({ event: lesson.id, about: mentor.id, feeling: 30 });
    }
  }
  if (stage === 'adult') b.goalProgress = 0;
}

/** Departure cannot abandon a dependent child without an adult remaining to care for them. */
export function canLeaveFamily(s: GenesisState, party: readonly Being[]): boolean {
  const ids = new Set(party.map((b) => b.id));
  return !s.beings.some(
    (child) =>
      alive(child) &&
      child.age < 12 &&
      (child.parents.some((id) => ids.has(id)) ||
        (child.guardian !== null && ids.has(child.guardian))) &&
      !s.beings.some(
        (p) =>
          alive(p) &&
          p.home === child.home &&
          p.age >= 18 &&
          !ids.has(p.id) &&
          (child.parents.includes(p.id) || p.id === child.guardian),
      ),
  );
}
export function rememberSeparation(
  s: GenesisState,
  b: Being,
  cause: number,
  traveling: readonly number[] = [],
): void {
  for (const other of s.beings.filter(
    (p) =>
      alive(p) &&
      p.home !== b.home &&
      !traveling.includes(p.id) &&
      (p.parents.includes(b.id) ||
        b.parents.includes(p.id) ||
        p.guardian === b.id ||
        b.guardian === p.id ||
        b.person.attachment === p.id),
  )) {
    if (
      s.history.some(
        (e) =>
          e.kind === 'separation' &&
          e.actor === b.id &&
          e.target === other.id &&
          e.causes.includes(cause),
      )
    )
      continue;
    const e = record(s, 'separation', b, other, 'distance', [cause]);
    for (const [a, c] of [
      [b, other],
      [other, b],
    ] as const) {
      a.mood = bound(a.mood - 18);
      a.memories.push({ event: e.id, about: c.id, feeling: -20 });
    }
  }
}
export function farFromFamily(s: GenesisState, b: Being): boolean {
  return s.history.some(
    (e) =>
      e.kind === 'separation' &&
      s.tick - e.tick < DAY_TICKS * 3 &&
      (e.actor === b.id || e.target === b.id),
  );
}
