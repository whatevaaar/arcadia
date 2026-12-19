import { alive, DAY_TICKS, bound, distanceSquared } from './model.js';
import type { Being, GenesisState, Intention } from './model.js';
import type { BuildingKind, Village } from './economy.js';
import { faith } from './culture.js';
import { caregiver } from './family.js';
import { record } from './history.js';

export type Policy = 'commons' | 'mutual-aid' | 'reserve' | 'memory';
export interface Charter {
  policy: Policy;
  since: number;
  event: number;
}
export const POLICIES: Record<Policy, string> = {
  commons: 'Comunidad del fogón',
  'mutual-aid': 'Primero los vulnerables',
  reserve: 'Reservas protegidas',
  memory: 'Casa de la memoria',
};
export const POLICY_EFFECT: Record<Policy, string> = {
  commons: 'Construye infraestructura básica y comparte el granero sin restricciones.',
  'mutual-aid': 'Prioriza huerto y refugio; aporta comida con mayor frecuencia.',
  reserve:
    'Prioriza granero y taller; protege las últimas seis raciones hasta que el hambre sea grave.',
  memory: 'Prioriza la casa comunal; allí los mayores transmiten su experiencia.',
};
export const policyOf = (v: Village): Policy => v.charter?.policy ?? 'commons';
const ORDERS: Record<Policy, BuildingKind[]> = {
  commons: ['granary', 'farm', 'shelter', 'hall'],
  'mutual-aid': ['farm', 'shelter', 'granary', 'hall'],
  reserve: ['granary', 'farm', 'workshop', 'shelter', 'hall'],
  memory: ['hall', 'shelter', 'farm', 'granary'],
};
export function buildingOrder(v: Village): BuildingKind[] {
  return ORDERS[policyOf(v)];
}
export function canWithdraw(v: Village, b: Being): boolean {
  return policyOf(v) !== 'reserve' || v.food > 6 || b.hunger >= 82 || b.age < 12;
}
export type Role =
  | 'dependent'
  | 'apprentice'
  | 'elder'
  | 'coordinator'
  | 'carer'
  | 'grower'
  | 'builder'
  | 'gatherer';
export const ROLES: Record<Role, string> = {
  dependent: 'A su cuidado',
  apprentice: 'Aprendiz',
  elder: 'Mayor',
  coordinator: 'Coordinación',
  carer: 'Cuidador',
  grower: 'Cultiva y recolecta',
  builder: 'Construcción',
  gatherer: 'Recolector',
};
export function roleOf(s: GenesisState, b: Being): Role {
  if (b.age < 12) return 'dependent';
  if (b.age < 18) return 'apprentice';
  if (s.civilization.councils.some((c) => c.leader === b.id && c.village === b.home))
    return 'coordinator';
  if (s.beings.some((child) => alive(child) && child.age < 12 && caregiver(s, child)?.id === b.id))
    return 'carer';
  if (b.age >= 80) return 'elder';
  if (b.harvestSkill >= 8 || (b.goal === 'provide' && b.trait === 'curious')) return 'grower';
  if (b.trait === 'steadfast' || b.person.habit === 'craft') return 'builder';
  return 'gatherer';
}
export function townStage(v: Village): string {
  const completed = v.buildings.filter((b) => b.status === 'complete');
  return completed.length >= 4
    ? 'Aldea consolidada'
    : completed.length >= 2
      ? 'Asentamiento'
      : 'Campamento';
}
export function recentVillageLosses(s: GenesisState, v: Village): number {
  return s.beings.filter(
    (b) => b.home === v.id && b.died !== null && s.tick - b.died < DAY_TICKS * 6,
  ).length;
}
export function villageCondition(s: GenesisState, v: Village): string {
  const living = s.beings.filter((b) => alive(b) && b.home === v.id).length;
  const loss = recentVillageLosses(s, v);
  if (!living) return 'Deshabitada';
  if (loss > 0 && loss >= living / 2) return 'Aldea diezmada';
  if (loss > 0) return 'Aldea en duelo';
  if (living === 1) return 'Último habitante';
  if (catastropheUnrecovered(s, v, living)) return 'Aldea en reconstrucción';
  return townStage(v);
}
/** A disaster is not erased by a full granary or the passage of six days.
 * The lost population must actually be replaced before recovery is declared.
 * Consecutive natural deaths across generations do not constitute a disaster.
 */
export function catastropheUnrecovered(s: GenesisState, v: Village, living: number): boolean {
  const deaths = s.beings
    .filter((b) => b.home === v.id && b.deathCause === 'starvation' && b.died !== null)
    .map((b) => b.died!)
    .sort((a, b) => a - b);
  let first = 0;
  for (let last = 0; last < deaths.length; last++) {
    while (deaths[last]! - deaths[first]! >= DAY_TICKS * 6) first++;
    const count = last - first + 1;
    if (count >= 3 && count >= living) return true;
  }
  return false;
}
const CREED_POLICY = {
  'open-hand': 'mutual-aid',
  keepers: 'reserve',
  remembrance: 'memory',
} as const;
export function policyVotes(
  s: GenesisState,
  v: Village,
  leader: Being,
  residents: Being[],
): Record<Policy, number> {
  const votes: Record<Policy, number> = { commons: 0, 'mutual-aid': 0, reserve: 0, memory: 0 };
  for (const b of residents.filter((b) => b.age >= 18)) {
    const institution = faith(s, b);
    if (institution && s.tick - v.founded >= DAY_TICKS * 6)
      votes[CREED_POLICY[institution.creed]] += b.id === leader.id ? 4 : 1.5;
    const early = s.tick - v.founded < DAY_TICKS * 6;
    const preference = b.person.grief.length
      ? 'memory'
      : early && (b.trait === 'kind' || (b.person.habit === 'company' && b.goal === 'belong'))
        ? 'mutual-aid'
        : b.person.guard >= 55 ||
            b.hunger > 60 ||
            b.trait === 'steadfast' ||
            b.person.habit === 'craft'
          ? 'reserve'
          : b.trait === 'kind' || caregiverRole(s, b)
            ? 'mutual-aid'
            : 'commons';
    votes[preference]++;
  }
  // Actual scarcity changes the political appetite for a buffer, not an arbitrary seed flag.
  if (v.food < 6 && residents.some((b) => b.age >= 18 && b.hunger >= 65)) votes.reserve += 2;
  return votes;
}
export function selectPolicy(
  s: GenesisState,
  v: Village,
  leader: Being,
  residents: Being[],
): Policy {
  const votes = policyVotes(s, v, leader, residents);
  return (Object.keys(votes) as Policy[]).sort(
    (a, b) => votes[b] - votes[a] || Number(b === policyOf(v)) - Number(a === policyOf(v)),
  )[0]!;
}
function caregiverRole(s: GenesisState, b: Being): boolean {
  return s.beings.some(
    (child) => alive(child) && child.age < 12 && caregiver(s, child)?.id === b.id,
  );
}
export function govern(s: GenesisState, v: Village, leader: Being, residents: Being[]): void {
  if (s.tick - v.founded < DAY_TICKS) return;
  const next = selectPolicy(s, v, leader, residents);
  // A clear early consensus can shape the first public investment. Close votes
  // remain a commons until the settlement has had time to deliberate.
  if (s.tick - v.founded < DAY_TICKS * 6) {
    const votes = policyVotes(s, v, leader, residents);
    const runnerUp = Math.max(
      ...(Object.keys(votes) as Policy[]).filter((p) => p !== next).map((p) => votes[p]),
    );
    if (votes[next] < runnerUp + 1) return;
  }
  if (policyOf(v) === next || (v.charter && s.tick - v.charter.since < DAY_TICKS * 6)) return;
  const council = s.civilization.councils.find((c) => c.village === v.id);
  const institution = s.culture.institutions.find(
    (i) =>
      CREED_POLICY[i.creed] === next &&
      residents.some((b) => b.age >= 18 && i.membership.includes(b.id)),
  );
  const causes = [
    ...new Set(
      [council?.event, institution?.origin, v.charter?.event].filter(
        (id): id is number => typeof id === 'number',
      ),
    ),
  ];
  const event = record(s, 'law', leader, null, next, causes);
  v.charter = { policy: next, since: s.tick, event: event.id };
}
function lessonPair(s: GenesisState, v: Village, residents: Being[]) {
  if (policyOf(v) !== 'memory') return null;
  const hall = v.buildings.find((b) => b.kind === 'hall' && b.status === 'complete');
  if (!hall) return null;
  const mentor = residents
    .filter((b) => b.age >= 18 && b.harvestSkill >= 8 && b.energy >= 35 && b.hunger < 60)
    .sort((a, b) => b.harvestSkill - a.harvestSkill || b.age - a.age || a.id - b.id)[0];
  if (!mentor) return null;
  const pupil = residents
    .filter(
      (b) =>
        b.age >= 12 &&
        b.age < 18 &&
        b.harvestSkill + 2 < mentor.harvestSkill &&
        b.hunger < 60 &&
        !s.history.some(
          (e) => e.kind === 'mentorship' && e.target === b.id && s.tick - e.tick < DAY_TICKS * 3,
        ),
    )
    .sort((a, b) => a.harvestSkill - b.harvestSkill || a.id - b.id)[0];
  return pupil ? { mentor, pupil, hall } : null;
}
export function lessonIntention(s: GenesisState, b: Being): Intention | null {
  if (b.age < 12 || b.hunger > 42 || b.energy < 40 || s.tick % (DAY_TICKS * 3) > DAY_TICKS)
    return null;
  const v = s.economy.villages.find((v) => v.id === b.home);
  if (!v || policyOf(v) !== 'memory') return null;
  const pair = lessonPair(
    s,
    v,
    s.beings.filter((p) => alive(p) && p.home === v.id),
  );
  if (!pair || (pair.mentor.id !== b.id && pair.pupil.id !== b.id)) return null;
  return {
    kind: 'rest',
    target: null,
    point: { x: pair.hall.x, y: pair.hall.y },
    remaining: 120,
    reason: 'lesson',
  };
}
export function transmitKnowledge(s: GenesisState, v: Village, residents: Being[]): void {
  const pair = lessonPair(s, v, residents);
  if (!pair) return;
  const { mentor, pupil, hall } = pair;
  if (distanceSquared(mentor, hall) > 25 ** 2 || distanceSquared(pupil, hall) > 25 ** 2) return;
  pupil.harvestSkill = Math.min(mentor.harvestSkill, pupil.harvestSkill + 3);
  mentor.energy = bound(mentor.energy - 12);
  const causes = [hall.event, v.charter?.event].filter(
    (id): id is number => typeof id === 'number',
  );
  const e = record(s, 'mentorship', mentor, pupil, 'harvest', causes);
  pupil.memories.push({ event: e.id, about: mentor.id, feeling: 25 });
}
