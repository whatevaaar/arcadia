// Stable personal habits, commitments and losses. These are simulation inputs,
// not adjectives attached after the fact.
import { Rng } from '../../engine/prng.js';
import { alive, bound, DAY_TICKS, distanceSquared } from './model.js';
import type { Being, GenesisState, Intention } from './model.js';
import { record } from './history.js';

export type Habit = 'hearth' | 'solitude' | 'company' | 'craft';
export interface Personhood {
  habit: Habit;
  keepsake: number;
  anchor: { x: number; y: number };
  attachment: number | null;
  promise: number | null;
  grief: { event: number; about: number; until: number }[];
  lastVisit: number;
  lastDilemma: number;
}
export const HABITS: Record<Habit, string> = {
  hearth: 'Busca el calor del fogón',
  solitude: 'Necesita sus ratos a solas',
  company: 'Prefiere estar acompañado',
  craft: 'Le tranquiliza construir',
};
export function makePersonhood(
  seed: string,
  id: number,
  point: { x: number; y: number },
): Personhood {
  const rng = Rng.fromSeed(seed + '/person/' + id);
  return {
    habit: rng.pick(['hearth', 'solitude', 'company', 'craft']),
    keepsake: (id - 1) % 8,
    anchor: { x: point.x, y: point.y },
    attachment: null,
    promise: null,
    grief: [],
    lastVisit: -DAY_TICKS,
    lastDilemma: -DAY_TICKS,
  };
}
export function emotionalCeiling(b: Being): number {
  return Math.min(
    100,
    100 - Math.max(0, b.hunger - 50) * 0.85,
    35 + b.health * 0.65,
    b.person.grief.length ? 68 : 100,
  );
}
export function constrainMood(b: Being): void {
  b.mood = bound(b.mood, 0, emotionalCeiling(b));
}
export function advancePersonhood(s: GenesisState, b: Being): void {
  b.person.grief = b.person.grief.filter((g) => g.until > s.tick);
  if (s.tick % 120 === 0) {
    const relationship = [...b.relationships]
      .filter((r) => r.affection >= 30 && s.beings.some((o) => o.id === r.other && alive(o)))
      .sort((a, c) => c.affection + c.trust - a.affection - a.trust || a.other - c.other)[0];
    // Attachments survive separation; bereavement cannot immediately be replaced.
    if (b.person.attachment === null && relationship) {
      b.person.attachment = relationship.other;
      const other = s.beings.find((o) => o.id === relationship.other)!;
      b.person.promise = record(s, 'commitment', b, other, 'stay').id;
    }
    if (b.person.grief.length && s.tick % DAY_TICKS === 0) b.mood = bound(b.mood - 6);
  }
  constrainMood(b);
}
export function rememberLoss(
  s: GenesisState,
  b: Being,
  dead: Being,
  event: number,
  affection: number,
): void {
  const close =
    b.parents.includes(dead.id) ||
    dead.parents.includes(b.id) ||
    b.person.attachment === dead.id ||
    affection >= 35;
  if (!close) return;
  b.person.grief.push({ event, about: dead.id, until: s.tick + DAY_TICKS * 6 });
  b.mood = bound(b.mood - 20);
  record(s, 'mourning', b, dead, 'loss', [event]);
  constrainMood(b);
}
export function personalIntention(s: GenesisState, b: Being, others: Being[]): Intention | null {
  const person = b.person;
  const tied = others.find((o) => o.id === person.attachment);
  const ready = s.tick - b.lastSocial >= 180;
  // A loved one can outweigh self-interest, at real cost, but not when death is imminent.
  if (ready && tied && tied.hunger >= 75 && b.food > 0 && b.hunger < 75 && b.energy > 25) {
    return {
      kind: 'share',
      target: tied.id,
      point: { x: tied.x, y: tied.y },
      remaining: 40,
      reason: b.food === 1 && b.hunger >= 48 ? 'sacrifice' : 'promise',
    };
  }
  if (ready && tied && tied.mood < 45 && b.hunger < 50 && b.energy > 40)
    return {
      kind: 'comfort',
      target: tied.id,
      point: { x: tied.x, y: tied.y },
      remaining: 50,
      reason: 'promise',
    };
  if (b.hunger > 42 || b.energy < 45 || s.tick - person.lastVisit < DAY_TICKS * 2) return null;
  const latest = person.grief.at(-1);
  if (latest) {
    const dead = s.beings.find((o) => o.id === latest.about);
    if (dead)
      return {
        kind: 'rest',
        target: null,
        point: { x: dead.x, y: dead.y },
        remaining: 80,
        reason: 'grief',
      };
  }
  if (person.habit === 'solitude' && distanceSquared(b, person.anchor) > 20 ** 2)
    return {
      kind: 'wander',
      target: null,
      point: { ...person.anchor },
      remaining: 65,
      reason: 'refuge',
    };
  if (person.habit === 'hearth') {
    const village = s.economy.villages.find((v) => v.id === b.home);
    if (village)
      return {
        kind: 'rest',
        target: null,
        point: { x: village.x, y: village.y },
        remaining: 65,
        reason: 'refuge',
      };
  }
  return null;
}
export function personalCompletion(s: GenesisState, b: Being, i: Intention): void {
  if (i.reason === 'refuge' || i.reason === 'grief') {
    b.person.lastVisit = s.tick;
    b.mood = bound(b.mood + 8);
  }
}
export function meaningfulMemories(s: GenesisState, b: Being, limit = 8) {
  const scores = new Map<number, number>();
  for (const m of b.memories)
    scores.set(m.event, Math.max(scores.get(m.event) ?? 0, Math.abs(m.feeling)));
  return s.history
    .filter((e) => e.actor === b.id || e.target === b.id || scores.has(e.id))
    .map((e) => ({
      e,
      score:
        (scores.get(e.id) ?? 0) +
        (['death', 'birth', 'mourning', 'commitment', 'sacrifice'].includes(e.kind)
          ? 80
          : ['faith', 'migration', 'conversion', 'bond', 'construction'].includes(e.kind)
            ? 45
            : ['play', 'discovery'].includes(e.kind)
              ? -40
              : 10),
    }))
    .sort((a, c) => c.score - a.score || c.e.id - a.e.id)
    .slice(0, limit)
    .map((x) => x.e)
    .sort((a, c) => c.id - a.id);
}
