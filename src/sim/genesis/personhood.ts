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
  crafted: number;
  anchor: { x: number; y: number };
  attachment: number | null;
  promise: number | null;
  grief: { event: number; about: number; until: number }[];
  lastVisit: number;
  lastMemorial: number;
  lastDilemma: number;
  guard: number;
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
    crafted: 0,
    anchor: { x: point.x, y: point.y },
    attachment: null,
    promise: null,
    grief: [],
    lastVisit: -DAY_TICKS,
    lastMemorial: -DAY_TICKS * 6,
    lastDilemma: -DAY_TICKS,
    guard: rng.nextInt(10, 36),
  };
}
export const KEEPSAKES = [
  'Cinta roja',
  'Broche de cobre',
  'Bufanda',
  'Horquilla de madera',
  'Sombrero azul',
  'Medallón de barro',
  'Bolsa bordada',
  'Amuleto de hueso',
] as const;
export function keepsakeLabel(b: Being): string {
  return KEEPSAKES[b.person.keepsake % KEEPSAKES.length] ?? KEEPSAKES[0];
}

export function disposition(b: Being): string {
  return b.person.guard >= 60
    ? 'Le cuesta confiar'
    : b.person.guard <= 20
      ? 'Se abre a los demás'
      : 'Mide cuánto puede arriesgar';
}

/** Learned caution is durable; crossing a threshold is a biographical fact, not flavor. */
export function learn(s: GenesisState, b: Being, delta: number, cause: number): void {
  const before = disposition(b);
  b.person.guard = bound(b.person.guard + delta);
  if (disposition(b) !== before)
    record(
      s,
      'change',
      b,
      null,
      b.person.guard >= 60 ? 'guarded' : b.person.guard <= 20 ? 'open' : 'cautious',
      [cause],
    );
}

/** A real grievance can be confronted once; old wounds do not create infinite identical arguments. */
export function grievance(s: GenesisState, b: Being, other: Being): number | undefined {
  const wound = [...b.memories].reverse().find((m) => m.about === other.id && m.feeling <= -18);
  if (!wound) return undefined;
  const event = s.history.find((e) => e.id === wound.event);
  if (!event || s.tick - event.tick < DAY_TICKS / 2) return undefined;
  if (
    s.history.some(
      (e) =>
        ['argument', 'reconciliation'].includes(e.kind) &&
        e.actor === b.id &&
        e.target === other.id &&
        e.causes.includes(wound.event),
    )
  )
    return undefined;
  return wound.event;
}

export function rememberedLosses(s: GenesisState, b: Being) {
  return s.history
    .filter((event) => event.kind === 'mourning' && event.actor === b.id)
    .map((event) => s.beings.find((person) => person.id === event.target))
    .filter((person): person is Being => person !== undefined);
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
      .filter(
        (r) =>
          r.affection >= 30 &&
          s.beings.some((o) => o.id === r.other && alive(o) && o.age >= 18 && o.home === b.home),
      )
      .sort((a, c) => c.affection + c.trust - a.affection - a.trust || a.other - c.other)[0];
    // Attachments survive separation; bereavement cannot immediately be replaced.
    if (b.age >= 18 && b.person.attachment === null && relationship) {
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
    b.guardian === dead.id ||
    dead.guardian === b.id ||
    dead.parents.includes(b.id) ||
    b.person.attachment === dead.id ||
    affection >= 35;
  if (!close) return;
  b.person.grief.push({ event, about: dead.id, until: s.tick + DAY_TICKS * 6 });
  b.mood = bound(b.mood - 20);
  record(s, 'mourning', b, dead, 'loss', [event]);
  learn(s, b, 15, event);
  constrainMood(b);
}
export function personalIntention(s: GenesisState, b: Being, others: Being[]): Intention | null {
  if (b.age < 18) return null;
  const person = b.person;
  const tied = others.find((o) => o.id === person.attachment && o.home === b.home);
  const ready = s.tick - b.lastSocial >= 180;
  // A loved one can outweigh self-interest, at real cost, but not when death is imminent.
  if (ready && tied && tied.hunger >= 75 && b.food > 0 && b.hunger < 75 && b.energy > 25) {
    const r = b.relationships.find((r) => r.other === tied.id);
    const costly = b.food === 1 && b.hunger >= 48;
    const trust = (r?.affection ?? 0) + (r?.trust ?? 0) * 0.4 - (r?.resentment ?? 0);
    const guarded = costly && trust - b.person.guard * 0.55 - b.hunger * 0.45 < 10;
    if (guarded && person.lastDilemma >= 0 && s.tick - person.lastDilemma < DAY_TICKS * 3)
      return null;
    return {
      kind: guarded ? 'refuse' : 'share',
      target: tied.id,
      point: { x: tied.x, y: tied.y },
      remaining: 40,
      reason: guarded ? 'protect-self' : costly ? 'sacrifice' : 'promise',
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
  const memorial =
    s.tick - person.lastMemorial >= DAY_TICKS * 6 ? rememberedLosses(s, b).at(-1) : undefined;
  if (memorial && memorial.home === b.home && distanceSquared(b, memorial) > 15 ** 2)
    return {
      kind: 'rest',
      target: null,
      point: { x: memorial.x, y: memorial.y },
      remaining: 90,
      reason: 'memorial',
    };
  if (person.habit === 'solitude' && distanceSquared(b, quietPlace(s, b)) > 20 ** 2)
    return {
      kind: 'wander',
      target: null,
      point: quietPlace(s, b),
      remaining: 65,
      reason: 'quiet-moment',
    };
  if (person.habit === 'hearth') {
    const village = s.economy.villages.find((v) => v.id === b.home);
    if (village)
      return {
        kind: 'rest',
        target: null,
        point: { x: village.x, y: village.y },
        remaining: 65,
        reason: 'hearth-moment',
      };
  }
  if (person.habit === 'company' && ready) {
    const companion = [...others]
      .filter((o) => o.age >= 4 && o.hunger < 65 && o.energy > 25)
      .sort((a, c) => familiarity(b, c) - familiarity(b, a) || a.id - c.id)[0];
    if (companion)
      return {
        kind: 'play',
        target: companion.id,
        point: { x: companion.x, y: companion.y },
        remaining: 55,
        reason: 'company-moment',
      };
  }
  if (person.habit === 'craft') {
    const village = s.economy.villages.find((v) => v.id === b.home);
    const place = village?.buildings.find((p) => p.kind === 'workshop' && p.status === 'complete');
    if (village)
      return {
        kind: 'wander',
        target: null,
        point: { x: (place ?? village).x, y: (place ?? village).y },
        remaining: 70,
        reason: 'craft-moment',
      };
  }
  return null;
}
function quietPlace(s: GenesisState, b: Being) {
  const village = s.economy.villages.find((v) => v.id === b.home);
  const anchor = b.person.anchor;
  return village && distanceSquared(village, anchor) > 145 ** 2
    ? { x: village.x + (b.id % 2 ? 70 : -70), y: village.y + 45 }
    : { ...anchor };
}
function familiarity(b: Being, other: Being): number {
  const r = b.relationships.find((rel) => rel.other === other.id);
  return (r?.affection ?? 0) + (r?.trust ?? 0) - (r?.resentment ?? 0);
}
export function personalCompletion(s: GenesisState, b: Being, i: Intention): void {
  if (i.reason === 'memorial') b.person.lastMemorial = s.tick;
  if (
    i.reason === 'refuge' ||
    i.reason === 'grief' ||
    i.reason === 'memorial' ||
    i.reason.endsWith('-moment')
  ) {
    b.person.lastVisit = s.tick;
    if (i.reason === 'craft-moment') b.person.crafted++;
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
        ([
          'death',
          'birth',
          'mourning',
          'commitment',
          'sacrifice',
          'refusal',
          'reconciliation',
          'observer-ration',
          'change',
        ].includes(e.kind)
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
