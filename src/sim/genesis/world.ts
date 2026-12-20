import { applyOrigin } from './origin.js';
import { validateCheckpointValues } from './checkpoint-validation.js';
import { makePersonhood, rememberLoss } from './personhood.js';
import { Rng } from '../../engine/prng.js';
import { Hasher } from '../../engine/hash.js';
import { GENESIS_VERSION, alive, bound, distanceSquared } from './model.js';
import type {
  Being,
  BeingId,
  Cause,
  GenesisState,
  Goal,
  Point,
  Relationship,
  Trait,
} from './model.js';
import { newCivilization } from './civilization.js';
import { newCulture } from './culture.js';
import { newDirector, relevantHungerCause, consumeStoryEvents } from './stories.js';
import { newEconomy } from './economy.js';
import { record, latestEvent } from './history.js';

const NAMES = [
  'Numa',
  'Milo',
  'Uma',
  'Loto',
  'Ira',
  'Tilo',
  'Sira',
  'Kai',
  'Mora',
  'Luma',
  'Pim',
  'Boro',
  'Nilo',
  'Runa',
  'Tana',
  'Mina',
  'Ivo',
  'Ona',
  'Lio',
  'Nori',
];
const TRAITS: readonly Trait[] = ['kind', 'curious', 'steadfast', 'bold'];
const GOALS: readonly Goal[] = ['belong', 'provide', 'discover'];
export const WORLD_SIZE = { x: 960, y: 640 };

export function createWorld(seed: string, founders = 16): GenesisState {
  const state: GenesisState = {
    version: GENESIS_VERSION,
    seed,
    tick: 0,
    nextBeingId: 1,
    nextEventId: 1,
    beings: [],
    history: [],
    economy: applyOrigin(newEconomy(founders), seed),
    director: newDirector(),
    culture: newCulture(),
    civilization: newCivilization(),
  };
  for (let i = 0; i < founders; i++) {
    const rng = Rng.fromSeed(`${seed}/founder/${i}`);
    birth(state, { x: 380 + rng.nextInt(0, 200), y: 230 + rng.nextInt(0, 180) });
  }
  return state;
}

export function birth(state: GenesisState, point: Point, parents: readonly BeingId[] = []): Being {
  if (parents.some((id) => !state.beings.some((b) => b.id === id)))
    throw new Error('Unknown parent');
  const id = state.nextBeingId++;
  const rng = Rng.fromSeed(`${state.seed}/birth/${id}`);
  const parent = state.beings.find((b) => b.id === parents[0]);
  const baseName = NAMES[(id - 1) % NAMES.length] as string;
  const generation = Math.floor((id - 1) / NAMES.length);
  const being: Being = {
    id,
    name: generation ? `${baseName} ${generation + 1}` : baseName,
    born: state.tick,
    died: null,
    deathCause: null,
    parents: [...parents],
    guardian: null,
    trait: parent && rng.nextFloat() < 0.4 ? parent.trait : rng.pick(TRAITS),
    goal: rng.pick(GOALS),
    person: makePersonhood(state.seed, id, point),
    goalProgress: 0,
    appearance: parent && rng.nextFloat() < 0.7 ? parent.appearance : rng.nextInt(0, 8),
    hue: parent && rng.nextFloat() < 0.7 ? parent.hue : rng.nextInt(0, 8),
    age: parents.length ? 0 : rng.nextInt(18, 40),
    hunger: rng.nextInt(8, 35),
    energy: rng.nextInt(55, 95),
    health: 100,
    mood: 65,
    social: rng.nextInt(40, 75),
    lastSocial: -240,
    lastRitual: 0,
    lastBirth: -6000,
    harvestSkill: 0,
    explored: [],
    food: 2,
    wood: 0,
    home: parent?.home ?? 1,
    memories: [],
    relationships: [],
    intention: null,
    x: bound(point.x, 8, WORLD_SIZE.x - 8),
    y: bound(point.y, 8, WORLD_SIZE.y - 8),
  };
  state.beings.push(being);
  const bond =
    parents.length > 1
      ? [...state.history]
          .reverse()
          .find(
            (e) =>
              e.target !== null &&
              parents.includes(e.actor) &&
              parents.includes(e.target) &&
              ['bond', 'help', 'play'].includes(e.kind),
          )
      : undefined;
  record(
    state,
    'birth',
    being,
    parent ?? null,
    parents.length ? 'child' : 'founder',
    bond ? [bond.id] : [],
  );
  for (const parentId of parents) {
    const p = state.beings.find((b) => b.id === parentId);
    if (p) {
      relationship(p, id).affection = 80;
      relationship(being, p.id).affection = 80;
    }
  }
  return being;
}

export function relationship(being: Being, other: BeingId): Relationship {
  let rel = being.relationships.find((r) => r.other === other);
  if (!rel) {
    rel = { other, trust: 0, affection: 0, resentment: 0 };
    being.relationships.push(rel);
  }
  return rel;
}

export function die(state: GenesisState, being: Being, cause: Cause): void {
  if (!alive(being)) return;
  being.health = 0;
  being.died = state.tick;
  being.deathCause = cause;
  being.intention = null;
  const injury = [...state.history]
    .reverse()
    .find((e) => e.kind === 'injury' && e.target === being.id);
  const causes =
    cause === 'starvation'
      ? relevantHungerCause(state, being)
      : cause === 'injury' && injury
        ? [injury.id]
        : [];
  const event = record(state, 'death', being, null, cause, causes, latestEvent(state, being.id));
  for (const survivor of state.beings.filter(alive)) {
    const bond = survivor.relationships.find((r) => r.other === being.id);
    if (bond && bond.affection > 15) {
      survivor.memories.push({
        event: event.id,
        about: being.id,
        feeling: -Math.round(bond.affection / 2),
      });
      survivor.mood = bound(survivor.mood - bond.affection / 3);
      rememberLoss(state, survivor, being, event.id, bond.affection);
    }
  }
  consumeStoryEvents(state);
}

/** No distant damage: an actual adjacent actor is required. */
export function injure(state: GenesisState, actor: Being, target: Being, damage: number): boolean {
  if (
    !alive(actor) ||
    !alive(target) ||
    actor.id === target.id ||
    distanceSquared(actor, target) > 24 ** 2 ||
    !Number.isFinite(damage) ||
    damage <= 0
  )
    return false;
  target.health = bound(target.health - damage);
  record(state, 'injury', actor, target, 'injury', [], latestEvent(state, target.id));
  if (target.health === 0) die(state, target, 'injury');
  return true;
}

export function worldDigest(state: GenesisState): string {
  const hasher = new Hasher();
  const canonical = JSON.stringify(state);
  for (let i = 0; i < canonical.length; i++) hasher.writeUint32(canonical.charCodeAt(i));
  return hasher.digestHex();
}

/** Versioned checkpoints include every authoritative field; seed is not a save. */
export function saveWorld(state: GenesisState): string {
  return JSON.stringify(state);
}
type HistoricalReferences = { ids: ReadonlySet<number>; events: ReadonlySet<number> };

function validateCheckpointHeader(state: GenesisState): void {
  if (
    state?.version !== GENESIS_VERSION ||
    typeof state.seed !== 'string' ||
    !Number.isSafeInteger(state.tick) ||
    state.tick < 0 ||
    !Array.isArray(state.beings) ||
    !Array.isArray(state.history) ||
    !Number.isSafeInteger(state.nextBeingId) ||
    !Number.isSafeInteger(state.nextEventId)
  ) {
    throw new Error('Unsupported or corrupt world checkpoint');
  }
}

function validateHistoricalReferences(state: GenesisState): HistoricalReferences {
  const ids = new Set(state.beings.map((b) => b.id));
  const events = new Set(state.history.map((e) => e.id));
  if (
    ids.size !== state.beings.length ||
    events.size !== state.history.length ||
    state.history.some((e, i) => i > 0 && e.id <= state.history[i - 1]!.id) ||
    state.beings.some(
      (b) =>
        !Number.isSafeInteger(b.id) ||
        b.id < 1 ||
        b.id >= state.nextBeingId ||
        typeof b.name !== 'string' ||
        !Number.isFinite(b.x) ||
        !Number.isFinite(b.y) ||
        !Number.isFinite(b.health) ||
        !Array.isArray(b.parents) ||
        !Array.isArray(b.relationships) ||
        !Array.isArray(b.memories) ||
        b.parents.some((id) => !ids.has(id)) ||
        b.relationships.some((r) => !ids.has(r.other)) ||
        b.memories.some((m) => !events.has(m.event)),
    ) ||
    state.history.some(
      (e) =>
        !Number.isSafeInteger(e.id) ||
        e.id < 1 ||
        e.id >= state.nextEventId ||
        !ids.has(e.actor) ||
        (e.target !== null && !ids.has(e.target)) ||
        !Array.isArray(e.causes) ||
        e.causes.some((id) => !events.has(id) || id >= e.id) ||
        (e.context !== undefined &&
          (!Array.isArray(e.context) || e.context.some((id) => !events.has(id) || id >= e.id))),
    )
  ) {
    throw new Error('Corrupt historical references');
  }
  return { ids, events };
}

function migrateDomains(state: GenesisState): void {
  state.economy ??= newEconomy();
  if (
    state.economy.harvestScale !== undefined &&
    (!Number.isFinite(state.economy.harvestScale) ||
      state.economy.harvestScale < 0.5 ||
      state.economy.harvestScale > 1)
  )
    throw new Error('Invalid harvest scale');
  state.director ??= newDirector();
  state.culture ??= newCulture();
  state.civilization ??= newCivilization();
}

function migratePersonhood(state: GenesisState, b: Being, ids: ReadonlySet<number>): void {
  b.person ??= makePersonhood(state.seed, b.id, b);
  b.guardian ??= null;
  if (b.guardian !== null && !ids.has(b.guardian)) throw new Error('Unknown guardian');
  b.person.lastMemorial ??= -3600;
  if (!Number.isFinite(b.person.lastMemorial)) throw new Error('Invalid memorial time');
  b.person.crafted ??= 0;
  if (!Number.isSafeInteger(b.person.crafted) || b.person.crafted < 0)
    throw new Error('Invalid personal craft count');
  b.person.guard ??= 25;
  if (!Number.isFinite(b.person.guard) || b.person.guard < 0 || b.person.guard > 100)
    throw new Error('Invalid disposition');
}

function migrateBeingFields(b: Being): void {
  b.wood ??= 0;
  b.home ??= 1;
  b.lastRitual ??= 0;
  b.lastBirth ??= -6000;
  b.harvestSkill ??= 0;
  b.explored ??= [];
  b.social ??= 50;
  b.lastSocial ??= -240;
}

function validatePersonalReferences(b: Being, { ids, events }: HistoricalReferences): void {
  if (
    (b.person.attachment !== null && !ids.has(b.person.attachment)) ||
    (b.person.promise !== null && !events.has(b.person.promise)) ||
    !Array.isArray(b.person.grief) ||
    b.person.grief.some((g) => !events.has(g.event) || !ids.has(g.about))
  )
    throw new Error('Corrupt personal history');
}

function requireDomainArrays(state: GenesisState): void {
  if (
    !Array.isArray(state.economy.villages) ||
    !Array.isArray(state.economy.sites) ||
    !Array.isArray(state.culture.institutions) ||
    !Array.isArray(state.director.threads) ||
    !Array.isArray(state.civilization.expeditions) ||
    !Array.isArray(state.civilization.agreements) ||
    !Array.isArray(state.civilization.knowledge) ||
    !Array.isArray(state.civilization.snapshots)
  )
    throw new Error('Invalid domain checkpoint');
}

const validAmount = (n: number) => Number.isFinite(n) && n >= 0;

function validateDomainReferences(
  state: GenesisState,
  { ids, events }: HistoricalReferences,
): void {
  const villages = new Set(state.economy.villages.map((v) => v.id));
  if (
    state.beings.some(
      (b) => !villages.has(b.home) || !validAmount(b.food) || !validAmount(b.wood),
    ) ||
    state.economy.villages.some(
      (v) =>
        !validAmount(v.food) ||
        !validAmount(v.wood) ||
        (v.charter !== undefined &&
          (!['commons', 'mutual-aid', 'reserve', 'memory'].includes(v.charter.policy) ||
            !events.has(v.charter.event) ||
            !Number.isFinite(v.charter.since))) ||
        !Array.isArray(v.buildings) ||
        v.buildings.some(
          (b) =>
            !Array.isArray(b.builders) ||
            b.builders.some((id) => !ids.has(id)) ||
            (b.event !== null && !events.has(b.event)),
        ),
    ) ||
    state.economy.sites.some(
      (s) => !validAmount(s.amount) || !validAmount(s.capacity) || s.amount > s.capacity,
    ) ||
    state.culture.institutions.some(
      (i) =>
        !events.has(i.origin) ||
        !villages.has(i.village) ||
        i.membership.some((id) => !ids.has(id)),
    ) ||
    state.director.threads.some(
      (t) => !ids.has(t.actor) || t.events.some((id) => !events.has(id)),
    ) ||
    state.civilization.agreements.some(
      (a) =>
        !ids.has(a.actor) || !villages.has(a.from) || !villages.has(a.to) || !events.has(a.event),
    ) ||
    state.civilization.expeditions.some(
      (e) => !villages.has(e.from) || !events.has(e.event) || e.members.some((id) => !ids.has(id)),
    )
  )
    throw new Error('Invalid economic or institutional references');
}

export function loadWorld(raw: string): GenesisState {
  const state = JSON.parse(raw) as GenesisState;
  validateCheckpointHeader(state);
  const refs = validateHistoricalReferences(state);
  migrateDomains(state);
  for (const b of state.beings) {
    migratePersonhood(state, b, refs.ids);
    migrateBeingFields(b);
    validatePersonalReferences(b, refs);
  }
  requireDomainArrays(state);
  validateDomainReferences(state, refs);
  validateCheckpointValues(state);
  return state;
}
