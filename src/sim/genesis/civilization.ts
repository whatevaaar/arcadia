import { govern, policyOf, transmitKnowledge } from './society.js';
import { canLeaveFamily, rememberSeparation } from './family.js';
import { alive, bound, DAY_TICKS, distanceSquared } from './model.js';
import type { Being, GenesisState, Intention, Point } from './model.js';
import type { Village } from './economy.js';
import { capacity, home } from './economy.js';
import { birth, relationship } from './world.js';
import { record } from './history.js';
import { faith } from './culture.js';

export interface Expedition {
  id: number;
  from: number;
  to: number;
  point: Point;
  members: number[];
  arrived: number[];
  cargoFood: number;
  cargoWood: number;
  leader: number;
  event: number;
  founded: boolean;
  closed: boolean;
}
export interface Agreement {
  id: number;
  from: number;
  to: number;
  actor: number;
  food: number;
  price: number;
  event: number;
  status: 'travel' | 'fulfilled' | 'failed';
}
export interface VillageKnowledge {
  village: number;
  teacher: number;
  origin: number;
  learned: number;
}
export interface Snapshot {
  tick: number;
  villages: { id: number; name: string; population: number; food: number; buildings: string[] }[];
}
export interface Civilization {
  nextExpedition: number;
  nextAgreement: number;
  expeditions: Expedition[];
  agreements: Agreement[];
  knowledge: VillageKnowledge[];
  councils: { village: number; leader: number | null; event: number | null }[];
  snapshots: Snapshot[];
}
export function newCivilization(): Civilization {
  return {
    nextExpedition: 1,
    nextAgreement: 1,
    expeditions: [],
    agreements: [],
    knowledge: [],
    councils: [],
    snapshots: [],
  };
}
function journey(kind: 'migrate' | 'trade', point: Point, object: number): Intention {
  return {
    kind,
    target: null,
    point: { x: point.x, y: point.y },
    object,
    remaining: 20,
    reason: kind,
  };
}
export function travelIntention(s: GenesisState, b: Being): Intention | null {
  const exp = s.civilization.expeditions.find(
    (e) => !e.closed && e.members.includes(b.id) && !e.arrived.includes(b.id),
  );
  if (exp) return journey('migrate', exp.point, exp.id);
  const agreement = s.civilization.agreements.find(
    (a) => a.actor === b.id && a.status === 'travel',
  );
  const destination = s.economy.villages.find((v) => v.id === agreement?.to);
  if (agreement && destination) return journey('trade', destination, agreement.id);
  return null;
}
export function launchExpedition(
  s: GenesisState,
  v: Village,
  leader: Being,
  followers: Being[],
  point: Point,
): Expedition | undefined {
  if (
    s.economy.villages.length >= 3 ||
    v.food < 12 ||
    v.wood < 4 ||
    followers.length < 2 ||
    leader.home !== v.id ||
    !alive(leader) ||
    distanceSquared(v, point) < 180 ** 2 ||
    s.civilization.expeditions.some((e) => !e.closed)
  )
    return undefined;
  const members = [leader, ...followers].filter((b) => alive(b) && b.age >= 18 && b.home === v.id);
  if (!members.includes(leader) || !canLeaveFamily(s, members)) return undefined;
  if (new Set(members.map((b) => b.id)).size < 3) return undefined;
  const council = s.civilization.councils.find((c) => c.village === v.id);
  const sponsor = s.beings.find((b) => b.id === council?.leader && alive(b));
  if (
    (policyOf(v) === 'reserve' || (sponsor && faith(s, sponsor)?.creed === 'keepers')) &&
    v.food < 24
  )
    return undefined;
  v.food -= 8;
  v.wood -= 4;
  const e = record(
    s,
    'departure',
    leader,
    sponsor ?? null,
    String(v.id),
    [],
    council?.event ? [council.event] : [],
  );
  const exp: Expedition = {
    id: s.civilization.nextExpedition++,
    from: v.id,
    to: Math.max(0, ...s.economy.villages.map((v) => v.id)) + 1,
    point: { x: point.x, y: point.y },
    members: members.map((b) => b.id),
    arrived: [],
    cargoFood: 8,
    cargoWood: 4,
    leader: leader.id,
    event: e.id,
    founded: false,
    closed: false,
  };
  s.civilization.expeditions.push(exp);
  for (const b of members) b.intention = null;
  return exp;
}
export function launchTrade(
  s: GenesisState,
  from: Village,
  to: Village,
  actor: Being,
): Agreement | undefined {
  if (
    from.id === to.id ||
    from.food < 18 ||
    to.food >= 8 ||
    actor.home !== from.id ||
    !alive(actor) ||
    actor.age < 18 ||
    to.wood < 2 ||
    s.civilization.agreements.some(
      (a) => a.status === 'travel' && (a.actor === actor.id || a.to === to.id),
    )
  )
    return undefined;
  const sourceCouncil = s.civilization.councils.find((c) => c.village === from.id);
  const targetCouncil = s.civilization.councils.find((c) => c.village === to.id);
  const sourceLeader = s.beings.find((b) => alive(b) && b.id === sourceCouncil?.leader);
  const recipient = s.beings.find((b) => alive(b) && b.id === targetCouncil?.leader);
  if (
    (policyOf(from) === 'reserve' ||
      (sourceLeader && faith(s, sourceLeader)?.creed === 'keepers')) &&
    from.food < 28
  )
    return undefined;
  from.food -= 8;
  const event = record(
    s,
    'agreement',
    actor,
    recipient ?? null,
    to.name,
    [],
    [
      ...new Set(
        [sourceCouncil?.event, targetCouncil?.event].filter(
          (id): id is number => typeof id === 'number',
        ),
      ),
    ],
  );
  const a: Agreement = {
    id: s.civilization.nextAgreement++,
    from: from.id,
    to: to.id,
    actor: actor.id,
    food: 8,
    price: 2,
    event: event.id,
    status: 'travel',
  };
  s.civilization.agreements.push(a);
  actor.intention = null;
  return a;
}
export function completeTravel(s: GenesisState, b: Being, i: Intention): void {
  if (i.kind === 'migrate') {
    const e = s.civilization.expeditions.find(
      (e) =>
        e.id === i.object && !e.closed && e.members.includes(b.id) && !e.arrived.includes(b.id),
    );
    if (!e || distanceSquared(b, e.point) > 24 ** 2) return;
    let v = s.economy.villages.find((v) => v.id === e.to);
    if (!v) {
      const id = s.economy.nextBuildingId++;
      const event = record(s, 'settled', b, null, e.to === 2 ? 'Los Sauces' : 'La Linde', [
        e.event,
      ]);
      v = {
        id: e.to,
        name: e.to === 2 ? 'Los Sauces' : 'La Linde',
        x: e.point.x,
        y: e.point.y,
        food: e.cargoFood,
        wood: e.cargoWood,
        founded: s.tick,
        abandoned: null,
        buildings: [
          {
            id,
            kind: 'hearth',
            x: e.point.x,
            y: e.point.y,
            status: 'complete',
            labor: 0,
            required: 0,
            builders: [b.id],
            created: s.tick,
            completed: s.tick,
            event: event.id,
          },
        ],
      };
      s.economy.villages.push(v);
      e.founded = true;
      e.cargoFood = 0;
      e.cargoWood = 0;
    }
    b.home = v.id;
    e.arrived.push(b.id);
    const migration = record(s, 'migration', b, null, v.name, [e.event]);
    rememberSeparation(s, b, migration.id, e.members);
    if (
      e.members.every(
        (id) => e.arrived.includes(id) || !s.beings.some((a) => a.id === id && alive(a)),
      )
    )
      e.closed = true;
  }
  if (i.kind === 'trade') {
    const a = s.civilization.agreements.find(
      (a) => a.id === i.object && a.actor === b.id && a.status === 'travel',
    );
    const dest = s.economy.villages.find((v) => v.id === a?.to);
    if (!a || !dest || distanceSquared(b, dest) > 24 ** 2) return;
    if (dest.wood < a.price || capacity(dest) - dest.food < a.food) {
      const origin = s.economy.villages.find((v) => v.id === a.from);
      // Rejected goods cannot teleport back; the courier carries them and may lose excess.
      b.food += a.food;
      a.status = 'failed';
      record(s, 'breach', b, null, origin?.name ?? '', [a.event]);
      return;
    }
    dest.food += a.food;
    dest.wood -= a.price;
    b.wood += a.price;
    a.status = 'fulfilled';
    record(s, 'trade', b, null, dest.name, [a.event]);
  }
}
export function noteHarvest(s: GenesisState, b: Being, amount: number, building?: number): void {
  if (amount <= 0 || b.trait !== 'curious') return;
  b.harvestSkill = Math.min(20, b.harvestSkill + amount);
  const v = home(s, b),
    farm = v?.buildings.find((p) => p.kind === 'farm' && p.status === 'complete');
  if (
    !v ||
    !farm ||
    farm.id !== building ||
    b.harvestSkill < 15 ||
    s.civilization.knowledge.some((k) => k.village === v.id)
  )
    return;
  const event = record(
    s,
    'discovery',
    b,
    null,
    'irrigation',
    farm.event === null ? [] : [farm.event],
  );
  s.civilization.knowledge.push({
    village: v.id,
    teacher: b.id,
    origin: event.id,
    learned: s.tick,
  });
  b.goalProgress = bound(b.goalProgress + 25);
}
function formFamily(s: GenesisState, v: Village, members: Being[]): void {
  if (members.length >= 18 || s.beings.filter(alive).length >= 36 || v.food < 18) return;
  const candidates = members.filter(
    (b) => b.age >= 18 && b.age < 78 && b.hunger < 45 && s.tick - b.lastBirth >= DAY_TICKS * 14,
  );
  for (const a of candidates) {
    const mate = candidates.find(
      (b) =>
        b.id !== a.id &&
        distanceSquared(a, b) < 110 ** 2 &&
        a.relationships.some((r) => r.other === b.id && r.affection >= 45) &&
        b.relationships.some((r) => r.other === a.id && r.affection >= 30) &&
        !a.parents.includes(b.id) &&
        !b.parents.includes(a.id) &&
        !a.parents.some((p) => b.parents.includes(p)),
    );
    if (!mate) continue;
    v.food -= 5;
    a.lastBirth = s.tick;
    mate.lastBirth = s.tick;
    const child = birth(s, v, [a.id, mate.id]);
    child.food = 1;
    child.home = v.id;
    const tradition = faith(s, a);
    if (tradition) {
      child.memories.push({ event: tradition.origin, about: a.id, feeling: 15 });
    }
    relationship(a, mate.id).affection = bound(relationship(a, mate.id).affection + 10);
    return;
  }
}
export function advanceCivilization(s: GenesisState): void {
  const c = s.civilization;
  if (s.tick % 120 !== 0) return;
  for (const a of c.agreements.filter((a) => a.status === 'travel')) {
    const b = s.beings.find((b) => b.id === a.actor);
    if (b && !alive(b)) {
      a.status = 'failed';
      record(s, 'breach', b, null, 'courier', [a.event]);
    }
  }
  for (const e of c.expeditions.filter((e) => !e.closed)) {
    if (
      e.members.every(
        (id) => e.arrived.includes(id) || !s.beings.some((b) => b.id === id && alive(b)),
      )
    )
      e.closed = true;
  }
  const living = s.beings.filter(alive);
  for (const v of s.economy.villages)
    transmitKnowledge(
      s,
      v,
      living.filter((b) => b.home === v.id),
    );
  if (s.tick % DAY_TICKS !== 0) return;
  for (const v of [...s.economy.villages]) {
    const members = living.filter((b) => b.home === v.id);
    let council = c.councils.find((k) => k.village === v.id);
    if (!council) {
      council = { village: v.id, leader: null, event: null };
      c.councils.push(council);
    }
    const current = members.find((b) => b.id === council!.leader && b.age >= 18);
    const mandate = (b: Being) =>
      members.reduce((n, p) => {
        const r = p.relationships.find((r) => r.other === b.id);
        return n + (r?.trust ?? 0) - (r?.resentment ?? 0);
      }, 0);
    const candidate = members
      .filter((b) => b.age >= 18)
      .sort((a, b) => mandate(b) - mandate(a) || a.id - b.id)[0];
    if (
      !current ||
      (candidate && s.tick % (DAY_TICKS * 6) === 0 && mandate(candidate) > mandate(current) + 35)
    ) {
      council.leader = candidate?.id ?? null;
      if (candidate)
        council.event = record(
          s,
          'council',
          candidate,
          current ?? null,
          v.name,
          [],
          council.event === null ? [] : [council.event],
        ).id;
    }
    const leader = members.find((b) => b.id === council!.leader);
    if (leader) govern(s, v, leader, members);

    if (s.tick >= DAY_TICKS * 6) formFamily(s, v, members);
    if (
      s.tick >= DAY_TICKS * 6 &&
      members.length >= (s.economy.villages.length === 1 ? 11 : 17) &&
      v.food >= 16 &&
      (s.economy.villages.length === 1 || v.food < 38) &&
      v.wood >= 4 &&
      s.economy.villages.length < 3
    ) {
      const leader = members.find(
        (b) =>
          b.trait === 'curious' &&
          b.person.habit !== 'hearth' &&
          b.person.guard < 50 &&
          b.goal === 'discover' &&
          b.age >= 18 &&
          b.hunger < 45 &&
          b.food >= 1,
      );
      if (leader) {
        const followers = members
          .filter(
            (b) =>
              b.id !== leader.id &&
              b.age >= 18 &&
              b.hunger < 48 &&
              (b.goal === 'discover' ||
                b.relationships.some((r) => r.other === leader.id && r.trust >= 18)),
          )
          .sort((a, b) => distanceSquared(a, leader) - distanceSquared(b, leader))
          .slice(0, 3);
        if (followers.length >= 2)
          launchExpedition(
            s,
            v,
            leader,
            followers,
            s.economy.villages.length === 1 ? { x: 755, y: 280 } : { x: 160, y: 400 },
          );
      }
    }
    const destination = s.economy.villages.find(
      (w) => w.id !== v.id && w.food < 8 && w.wood >= 2 && w.abandoned === null,
    );
    const trader = members.find(
      (b) =>
        b.age >= 18 &&
        b.hunger < 45 &&
        b.energy > 55 &&
        b.goal === 'provide' &&
        !travelIntention(s, b),
    );
    if (destination && trader) launchTrade(s, v, destination, trader);
  }
  for (const child of living.filter((b) => b.age >= 4 && b.parents.length > 0 && !faith(s, b))) {
    const parent = living.find(
      (p) => child.parents.includes(p.id) && distanceSquared(p, child) < 65 ** 2 && faith(s, p),
    );
    if (!parent) continue;
    const institution = faith(s, parent)!;
    institution.membership.push(child.id);
    record(s, 'conversion', child, parent, institution.creed, [institution.origin]);
  }
  if (s.tick % (DAY_TICKS * 6) === 0)
    c.snapshots.push({
      tick: s.tick,
      villages: s.economy.villages.map((v) => ({
        id: v.id,
        name: v.name,
        population: living.filter((b) => b.home === v.id).length,
        food: v.food,
        buildings: v.buildings.map((b) => b.kind + ':' + b.status),
      })),
    });
}
