import { alive, bound, DAY_TICKS, distanceSquared } from './model.js';
import type { Being, GenesisState, HistoryEvent, Intention } from './model.js';
import { record } from './history.js';
import { capacity, home } from './economy.js';

export type Creed = 'open-hand' | 'keepers' | 'remembrance';
export interface Institution {
  id: number;
  name: string;
  creed: Creed;
  village: number;
  founder: number;
  leader: number | null;
  origin: number;
  parent?: number;
  membership: number[];
  formed: number;
  lastRitual: number;
  dissent: number[];
  marker: { x: number; y: number };
}
export interface Culture {
  nextId: number;
  lastEvent: number;
  institutions: Institution[];
}
export const CREEDS: Record<Creed, string> = {
  'open-hand': 'La Mano Abierta',
  keepers: 'Custodios del Mañana',
  remembrance: 'Los que Recuerdan',
};
export const OATHS: Record<Creed, string> = {
  'open-hand': 'Nadie pasa hambre a solas; comparte tu última ración cuando puedas.',
  keepers: 'Guarda una parte de la cosecha y no retires la reserva sin necesidad.',
  remembrance: 'Recuerda a los ausentes; dedica tiempo a transmitir su historia.',
};
export function newCulture(): Culture {
  return { nextId: 1, lastEvent: 0, institutions: [] };
}
export function faith(state: GenesisState, b: Being): Institution | undefined {
  return state.culture.institutions.find((i) => i.membership.includes(b.id));
}
function accepts(b: Being, c: Creed): boolean {
  return c === 'open-hand'
    ? b.trait === 'kind' || b.goal === 'provide'
    : c === 'keepers'
      ? b.trait === 'steadfast'
      : b.trait === 'curious' || b.goal === 'belong';
}
export function foundInstitution(
  s: GenesisState,
  actor: Being,
  creed: Creed,
  origin: HistoryEvent,
): Institution | undefined {
  const v = home(s, actor);
  if (
    !v ||
    actor.age < 18 ||
    faith(s, actor) ||
    s.culture.institutions.some((i) => i.creed === creed && i.village === v.id)
  )
    return undefined;
  const followers = s.beings
    .filter(
      (b) =>
        alive(b) &&
        b.age >= 18 &&
        b.home === v.id &&
        b.id !== actor.id &&
        !faith(s, b) &&
        accepts(b, creed) &&
        (distanceSquared(b, actor) < 180 ** 2 ||
          b.relationships.some((r) => r.other === actor.id && r.trust >= 15)),
    )
    .slice(0, 4);
  if (followers.length === 0) return undefined;
  const c: Institution = {
    id: s.culture.nextId++,
    name: CREEDS[creed],
    creed,
    village: v.id,
    founder: actor.id,
    leader: actor.id,
    origin: origin.id,
    membership: [actor.id, ...followers.map((b) => b.id)],
    formed: s.tick,
    lastRitual: s.tick,
    dissent: [],
    marker: { x: v.x - 33 + (s.culture.institutions.length % 3) * 32, y: v.y + 31 },
  };
  s.culture.institutions.push(c);
  record(s, 'faith', actor, null, creed, [origin.id]);
  return c;
}
export function culturalIntention(s: GenesisState, b: Being): Intention | null {
  const c = faith(s, b),
    v = home(s, b);
  if (!c || !v) return null;
  const needy = s.beings
    .filter((a) => alive(a) && a.id !== b.id && a.home === b.home && a.hunger > 68)
    .sort((a, z) => distanceSquared(b, a) - distanceSquared(b, z))[0];
  if (
    c.creed === 'open-hand' &&
    needy &&
    b.food > 0 &&
    b.hunger < 58 &&
    s.tick - b.lastSocial >= 180
  )
    return {
      kind: 'share',
      target: needy.id,
      point: { x: needy.x, y: needy.y },
      remaining: 65,
      reason: 'oath',
    };
  if (c.creed === 'keepers' && b.food >= 2 && v.food < capacity(v) && b.hunger < 50)
    return {
      kind: 'deposit',
      target: null,
      point: { x: v.x, y: v.y },
      remaining: 55,
      reason: 'oath',
    };
  if (
    c.creed === 'remembrance' &&
    s.tick - b.lastRitual >= DAY_TICKS * 2 &&
    b.hunger < 48 &&
    b.energy > 45
  )
    return {
      kind: 'ritual',
      target: null,
      point: { x: c.marker.x, y: c.marker.y },
      object: c.id,
      remaining: 100,
      reason: 'remember',
    };
  return null;
}
export function performRitual(s: GenesisState, b: Being, i: Intention): void {
  const c = faith(s, b);
  if (!c || c.id !== i.object || distanceSquared(b, c.marker) > 24 ** 2) return;
  b.lastRitual = s.tick;
  b.energy = bound(b.energy - 12);
  b.mood = bound(b.mood + 20);
  const e = record(s, 'ritual', b, null, c.creed, [c.origin]);
  b.memories.push({ event: e.id, about: c.founder, feeling: 18 });
  c.lastRitual = s.tick;
}
export function onStoreWithdrawal(s: GenesisState, b: Being): void {
  const c = faith(s, b),
    v = home(s, b);
  if (!c || !v || c.creed !== 'keepers' || v.food >= 6 || b.hunger >= 82) return;
  const e = record(s, 'taboo', b, null, c.creed, [c.origin]);
  b.memories.push({ event: e.id, about: c.leader, feeling: -20 });
  if (!c.dissent.includes(b.id)) c.dissent.push(b.id);
  const leader = s.beings.find((a) => a.id === c.leader && alive(a));
  if (leader && leader.id !== b.id) {
    let r = leader.relationships.find((r) => r.other === b.id);
    if (!r) {
      r = { other: b.id, trust: 0, affection: 0, resentment: 0 };
      leader.relationships.push(r);
    }
    r.resentment = bound(r.resentment + 20);
    r.trust = bound(r.trust - 15);
  }
  const violations = s.history.filter(
    (e) => e.kind === 'taboo' && e.actor === b.id && e.causes.includes(c.origin),
  );
  const dissenters = s.beings.filter(
    (p) =>
      alive(p) &&
      c.membership.includes(p.id) &&
      c.dissent.includes(p.id) &&
      s.history.filter((e) => e.kind === 'taboo' && e.actor === p.id && e.causes.includes(c.origin))
        .length >= 2,
  );
  if (dissenters.length >= 2 && !s.culture.institutions.some((i) => i.parent === c.id)) {
    const origin = record(s, 'schism', b, null, c.creed, [e.id, c.origin]);
    const reform: Institution = {
      id: s.culture.nextId++,
      name: 'Mano Disidente',
      creed: 'open-hand',
      village: c.village,
      founder: b.id,
      leader: b.id,
      origin: origin.id,
      parent: c.id,
      membership: dissenters.map((p) => p.id),
      formed: s.tick,
      lastRitual: s.tick,
      dissent: [],
      marker: { x: c.marker.x + 14, y: c.marker.y + 18 },
    };
    c.membership = c.membership.filter((id) => !reform.membership.includes(id));
    s.culture.institutions.push(reform);
  } else if (violations.length >= 2 && b.trait === 'bold') {
    c.membership = c.membership.filter((id) => id !== b.id);
    record(s, 'apostasy', b, null, c.creed, [e.id]);
  }
}
export function advanceCulture(s: GenesisState): void {
  if (s.tick % 120 !== 0) return;
  const c = s.culture;
  const events = s.history.filter((e) => e.id > c.lastEvent);
  for (const e of events) {
    c.lastEvent = e.id;
    const a = s.beings.find((b) => b.id === e.actor && alive(b));
    if (
      e.kind === 'help' &&
      e.detail === 'food' &&
      a &&
      s.tick > DAY_TICKS * 2 &&
      a.trait === 'kind' &&
      s.history.filter(
        (h) => h.kind === 'help' && h.detail === 'food' && h.actor === a.id && h.tick < e.tick,
      ).length >= 1
    )
      foundInstitution(s, a, 'open-hand', e);
    if (e.kind === 'construction' && e.detail === 'granary' && a)
      foundInstitution(s, a, 'keepers', e);
    if (e.kind === 'death') {
      const mourner = s.beings.find(
        (b) =>
          alive(b) && !faith(s, b) && b.memories.some((m) => m.event === e.id && m.feeling < -15),
      );
      if (mourner) foundInstitution(s, mourner, 'remembrance', e);
    }
  }
  for (const i of c.institutions) {
    const members = s.beings.filter((b) => alive(b) && i.membership.includes(b.id));
    if (!members.some((b) => b.id === i.leader)) {
      const next = members
        .filter((b) => b.age >= 18)
        .sort((a, b) => b.age - a.age || a.id - b.id)[0];
      i.leader = next?.id ?? null;
      if (next) record(s, 'succession', next, null, i.creed, [i.origin]);
    }
    // Learning is an observed conversation with a member, not population clustering.
    const teacher = s.beings.find((b) => b.id === i.leader && alive(b));
    if (!teacher || s.tick % (DAY_TICKS * 2) !== 0) continue;
    const pupil = s.beings.find(
      (b) =>
        alive(b) &&
        b.age >= 12 &&
        b.home === i.village &&
        !faith(s, b) &&
        accepts(b, i.creed) &&
        distanceSquared(b, teacher) < 55 ** 2 &&
        b.relationships.some((r) => r.other === teacher.id && r.trust >= 25),
    );
    if (pupil) {
      i.membership.push(pupil.id);
      record(s, 'conversion', pupil, teacher, i.creed, [i.origin]);
    }
  }
}
