// Validation at the persistence boundary, before values enter the deterministic tick.
import type { Being, GenesisState, Point } from './model.js';

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const range = (value: unknown, min: number, max: number): boolean =>
  finite(value) && value >= min && value <= max;
const nonnegative = (value: unknown): boolean => finite(value) && value >= 0;
const positiveId = (value: unknown): boolean =>
  finite(value) && Number.isSafeInteger(value) && value > 0;
const clock = (value: unknown): boolean => finite(value) && Number.isSafeInteger(value);
const point = (value: Point): boolean => !!value && finite(value.x) && finite(value.y);
const values = (value: unknown, allowed: readonly string[]): boolean =>
  typeof value === 'string' && allowed.includes(value);
const actions = [
  'wander',
  'rest',
  'forage',
  'share',
  'play',
  'comfort',
  'argue',
  'request',
  'refuse',
  'reconcile',
  'eat',
  'chop',
  'deposit',
  'build',
  'ritual',
  'migrate',
  'trade',
];
const eventKinds = [
  'birth',
  'death',
  'injury',
  'bond',
  'help',
  'argument',
  'play',
  'discovery',
  'foundation',
  'construction',
  'forecast',
  'pressure',
  'recovery',
  'faith',
  'ritual',
  'taboo',
  'apostasy',
  'succession',
  'goal',
  'schism',
  'conversion',
  'departure',
  'settled',
  'migration',
  'agreement',
  'trade',
  'breach',
  'council',
  'commitment',
  'mourning',
  'sacrifice',
  'request',
  'refusal',
  'reconciliation',
  'change',
  'adoption',
  'coming-of-age',
  'mentorship',
  'separation',
  'law',
  'rationing',
  'observer-ration',
];

function validateBeing(b: Being, s: GenesisState, ids: ReadonlySet<number>): void {
  const stats = [b.hunger, b.energy, b.health, b.mood, b.social];
  if (
    !stats.every((n) => range(n, 0, 100)) ||
    ![b.age, b.food, b.wood, b.goalProgress, b.harvestSkill].every(nonnegative) ||
    ![b.born, b.lastSocial, b.lastBirth, b.lastRitual].every(clock) ||
    b.born < 0 ||
    b.born > s.tick ||
    (b.died !== null && (!clock(b.died) || b.died < b.born || b.died > s.tick)) ||
    (b.died === null
      ? b.deathCause !== null
      : !values(b.deathCause, ['age', 'starvation', 'injury'])) ||
    !values(b.trait, ['kind', 'curious', 'steadfast', 'bold']) ||
    !values(b.goal, ['belong', 'provide', 'discover']) ||
    !range(b.appearance, 0, 7) ||
    !range(b.hue, 0, 7) ||
    !Array.isArray(b.explored) ||
    !b.explored.every((id) => clock(id) && id >= 0)
  )
    throw new Error('Invalid being state');
  for (const r of b.relationships) {
    if (![r.trust, r.affection, r.resentment].every(finite))
      throw new Error('Invalid relationship');
  }
  for (const m of b.memories) {
    if (!finite(m.feeling) || (m.about !== null && !ids.has(m.about)))
      throw new Error('Invalid memory');
  }
  const i = b.intention;
  if (
    i !== null &&
    (!i ||
      !values(i.kind, actions) ||
      !point(i.point) ||
      !nonnegative(i.remaining) ||
      typeof i.reason !== 'string' ||
      (i.target !== null && !ids.has(i.target)) ||
      (i.object !== undefined && !positiveId(i.object)))
  )
    throw new Error('Invalid intention');
  const p = b.person;
  if (
    !values(p.habit, ['hearth', 'solitude', 'company', 'craft']) ||
    !point(p.anchor) ||
    !range(p.keepsake, 0, 7) ||
    ![p.lastVisit, p.lastMemorial, p.lastDilemma].every(clock) ||
    !p.grief.every((g) => clock(g.until))
  )
    throw new Error('Invalid personhood');
}

/** Run after legacy optional fields have been populated, and before returning the candidate. */
export function validateCheckpointValues(s: GenesisState): void {
  const ids = new Set(s.beings.map((b) => b.id));
  for (const b of s.beings) validateBeing(b, s, ids);
  for (const e of s.history) {
    if (
      !clock(e.tick) ||
      e.tick < 0 ||
      e.tick > s.tick ||
      !point(e.point) ||
      !values(e.kind, eventKinds) ||
      typeof e.detail !== 'string'
    )
      throw new Error('Invalid history event');
  }
  for (const v of s.economy.villages) {
    if (
      !positiveId(v.id) ||
      !point(v) ||
      typeof v.name !== 'string' ||
      !clock(v.founded) ||
      (v.abandoned !== null && !clock(v.abandoned))
    )
      throw new Error('Invalid village');
    for (const b of v.buildings) {
      if (
        !positiveId(b.id) ||
        !point(b) ||
        !values(b.kind, ['hearth', 'granary', 'farm', 'shelter', 'hall', 'workshop']) ||
        !values(b.status, ['planned', 'complete', 'ruined']) ||
        ![b.labor, b.required].every(nonnegative) ||
        !clock(b.created) ||
        (b.completed !== null && !clock(b.completed))
      )
        throw new Error('Invalid building');
    }
  }
  for (const site of s.economy.sites) {
    if (!positiveId(site.id) || !point(site) || !values(site.kind, ['food', 'wood']))
      throw new Error('Invalid resource site');
  }
  if (
    ![
      s.economy.nextBuildingId,
      s.economy.nextSiteId,
      s.director.nextId,
      s.culture.nextId,
      s.civilization.nextExpedition,
      s.civilization.nextAgreement,
    ].every(positiveId) ||
    ![s.director.lastEvent, s.culture.lastEvent, s.director.weather.year].every(clock) ||
    typeof s.director.weather.dry !== 'boolean' ||
    typeof s.director.weather.announced !== 'boolean' ||
    !Array.isArray(s.civilization.councils)
  )
    throw new Error('Invalid domain metadata');
  for (const e of s.civilization.expeditions) {
    if (
      !point(e.point) ||
      ![e.cargoFood, e.cargoWood].every(nonnegative) ||
      !ids.has(e.leader) ||
      !Array.isArray(e.arrived) ||
      !e.arrived.every((id) => e.members.includes(id)) ||
      typeof e.closed !== 'boolean' ||
      typeof e.founded !== 'boolean'
    )
      throw new Error('Invalid expedition');
  }
  for (const a of s.civilization.agreements) {
    if (
      ![a.food, a.price].every(nonnegative) ||
      !values(a.status, ['travel', 'fulfilled', 'failed'])
    )
      throw new Error('Invalid agreement');
  }
}
