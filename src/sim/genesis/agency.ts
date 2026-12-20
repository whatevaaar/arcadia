import { debate, valuesIntention } from './values.js';
import { lessonIntention } from './society.js';
import { caregiver } from './family.js';
// Individual intentions survive multiple ticks. The action target, duration and
// reason are authoritative data; the renderer does not invent personality.
import {
  personalIntention,
  personalCompletion,
  constrainMood,
  grievance,
  learn,
} from './personhood.js';
import { Rng } from '../../engine/prng.js';
import { sqrt } from '../../engine/sim-math.js';
import { alive, bound, distanceSquared, DAY_TICKS } from './model.js';
import type { Action, Being, GenesisState, Intention, Point, Relationship } from './model.js';
import { relationship, WORLD_SIZE } from './world.js';
import { completeTravel, travelIntention } from './civilization.js';
import { culturalIntention, performRitual, faith } from './culture.js';
import { relevantHungerCause } from './stories.js';
import { latestEvent, record } from './history.js';

import { completeWork, foodIntention, workIntention, home, nearestSite } from './economy.js';

function make(
  kind: Action,
  point: Point,
  remaining: number,
  reason: string,
  target: Being | null = null,
): Intention {
  return { kind, target: target?.id ?? null, point: { x: point.x, y: point.y }, remaining, reason };
}

function nearest(b: Being, candidates: readonly Being[]): Being | undefined {
  return [...candidates].sort(
    (a, c) => distanceSquared(b, a) - distanceSquared(b, c) || a.id - c.id,
  )[0];
}

function refuses(s: GenesisState, donor: Being, recipient: Being): boolean {
  const r = donor.relationships.find((r) => r.other === recipient.id);
  const attachment = donor.person.attachment === recipient.id ? 18 : 0;
  const affinity = (r?.affection ?? 0) * 0.6 + (r?.trust ?? 0) * 0.35 - (r?.resentment ?? 0);
  const values =
    (donor.trait === 'kind' ? 28 : donor.goal === 'provide' ? 12 : 0) +
    (faith(s, donor)?.creed === 'open-hand' ? 15 : 0);
  const risk = donor.hunger * 0.45 + donor.person.guard * 0.65 + (donor.food === 1 ? 20 : 0);
  return attachment + affinity + values + recipient.hunger * 0.35 < risk;
}
function refuse(
  s: GenesisState,
  donor: Being,
  recipient: Being,
  detail: string,
  causes: number[],
  context: number[],
): void {
  const e = record(s, 'refusal', donor, recipient, detail, causes, context);
  const r = relationship(recipient, donor.id);
  r.trust = bound(r.trust - 15);
  r.resentment = bound(r.resentment + 25);
  recipient.mood = bound(recipient.mood - 12);
  recipient.memories.push({ event: e.id, about: donor.id, feeling: -35 });
  learn(s, recipient, 18, e.id);
  constrainMood(recipient);
}
export function chooseIntention(state: GenesisState, b: Being): Intention {
  const rng = Rng.fromSeed(`${state.seed}/intention/${state.tick}/${b.id}`);
  const others = state.beings.filter((a) => alive(a) && a.id !== b.id && a.home === b.home);
  if (b.age < 12) return childIntention(state, b, others);
  const care = careIntention(state, b, others);
  if (care) return care;
  const personal = personalIntention(state, b, others);
  if (personal && ['promise', 'sacrifice', 'protect-self'].includes(personal.reason))
    return personal;
  const request = requestIntention(state, b, others);
  if (request) return request;
  if (b.hunger >= 58) return foodIntention(state, b);
  if (b.energy <= 21) return make('rest', b, 130, 'tired');
  const lesson = lessonIntention(state, b);
  if (lesson) return lesson;
  const travel = b.age >= 18 ? travelIntention(state, b) : null;
  if (travel) return travel;
  const ritual = b.age >= 18 ? culturalIntention(state, b) : null;
  if (ritual) return ritual;
  const social = socialIntention(state, b, others);
  if (social) return social;
  if (b.energy < 45) {
    const shelter = home(state, b)?.buildings.find(
      (p) => p.kind === 'shelter' && p.status === 'complete',
    );
    return make('rest', shelter ?? b, 95, 'tired');
  }
  if (
    personal &&
    ['quiet-moment', 'hearth-moment', 'grief', 'refuge', 'memorial'].includes(personal.reason)
  )
    return personal;
  const task = b.age >= 12 ? workIntention(state, b) : null;
  if (task && (b.age >= 18 || !['build', 'chop'].includes(task.kind))) return task;
  if (personal && (home(state, b)?.food ?? 0) >= (others.length + 1) * 3 && b.mood < 60)
    return personal;
  return make(
    'wander',
    {
      x: bound(b.x + rng.nextInt(-100, 101), 25, WORLD_SIZE.x - 25),
      y: bound(b.y + rng.nextInt(-90, 91), 25, WORLD_SIZE.y - 25),
    },
    45,
    b.trait === 'curious' ? 'discover' : 'explore',
  );
}

function childIntention(state: GenesisState, b: Being, others: Being[]): Intention {
  const guardian = caregiver(state, b);
  if (b.hunger >= 58 && (b.food > 0 || b.age >= 4)) return foodIntention(state, b);
  if (
    guardian &&
    (b.age < 4 || b.energy < 45 || b.hunger >= 58 || distanceSquared(b, guardian) > 55 ** 2)
  )
    return make('rest', guardian, 70, 'dependent', guardian);
  const playmate = nearest(
    b,
    others.filter((a) => a.home === b.home && a.age >= 4 && a.age < 18),
  );
  if (playmate && b.age >= 4 && b.energy >= 35 && state.tick - b.lastSocial >= 180)
    return make('play', playmate, 70, 'childhood', playmate);
  return make('rest', home(state, b) ?? b, 65, 'dependent');
}

function careIntention(state: GenesisState, b: Being, others: Being[]): Intention | undefined {
  const dependent =
    b.age >= 18
      ? nearest(
          b,
          others.filter((a) => a.age < 12 && caregiver(state, a)?.id === b.id && a.hunger > 52),
        )
      : undefined;
  if (dependent && b.hunger < 75 && b.energy > 25) {
    if (b.food > 0) return make('share', dependent, 35, 'child', dependent);
    const food = nearestSite(state, b, 'food');
    if (food && b.hunger < 58)
      return { ...make('forage', food, 45, 'care-provision'), object: food.id };
  }
  return undefined;
}

function requestIntention(state: GenesisState, b: Being, others: Being[]): Intention | undefined {
  if (b.age >= 12 && b.hunger >= 65 && b.food === 0 && (home(state, b)?.food ?? 0) < 8) {
    const donor = nearest(
      b,
      others.filter(
        (a) =>
          a.age >= 18 &&
          a.food > 0 &&
          distanceSquared(b, a) <= 110 ** 2 &&
          !state.history.some(
            (e) =>
              e.kind === 'request' &&
              e.actor === b.id &&
              e.target === a.id &&
              state.tick - e.tick < DAY_TICKS * 2,
          ),
      ),
    );
    if (donor) return make('request', donor, 25, 'ask-food', donor);
  }
  return undefined;
}

function socialIntention(state: GenesisState, b: Being, others: Being[]): Intention | undefined {
  const ready = state.tick - b.lastSocial >= 180;
  const needy = nearest(
    b,
    others.filter((a) => a.hunger > 55 || a.mood < 35),
  );
  if (ready && needy && b.trait === 'kind' && b.food > 0 && b.hunger < 56) {
    return make(needy.hunger > 55 ? 'share' : 'comfort', needy, 65, 'cares', needy);
  }
  if (ready && needy && b.goal === 'provide' && b.food > 1 && b.hunger < 40) {
    return make('share', needy, 65, 'provide', needy);
  }
  const rival = nearest(
    b,
    others.filter(
      (a) =>
        (b.relationships.find((r) => r.other === a.id)?.resentment ?? 0) > 18 &&
        grievance(state, b, a) !== undefined,
    ),
  );
  if (ready && rival) {
    const r = b.relationships.find((r) => r.other === rival.id)!;
    if (r.affection > 30 && b.person.guard < 60 && b.mood > 40)
      return make('reconcile', rival, 85, 'repair', rival);
    if (b.trait === 'bold' || b.person.guard >= 60)
      return make('argue', rival, 65, 'grudge', rival);
  }
  const dispute = valuesIntention(state, b, others);
  if (dispute) return dispute;
  const friend = [...others].sort((a, c) => {
    const interest = (o: Being) => {
      const rel = b.relationships.find((r) => r.other === o.id);
      return (
        (rel?.affection ?? 0) +
        (rel?.trust ?? 0) -
        (rel?.resentment ?? 0) +
        b.memories
          .filter((m) => m.about === o.id)
          .slice(-4)
          .reduce((n, m) => n + m.feeling * 0.4, 0) -
        sqrt(distanceSquared(b, o)) * 0.2
      );
    };
    return interest(c) - interest(a) || a.id - c.id;
  })[0];
  if (
    ready &&
    friend &&
    (b.social >= (b.person.habit === 'company' ? 40 : b.person.habit === 'solitude' ? 75 : 55) ||
      b.goal === 'belong')
  ) {
    return make('play', friend, 85, 'lonely', friend);
  }
  return undefined;
}

function ageAllows(b: Being, intent: Intention): boolean {
  if (b.age < 4) return ['rest', 'eat'].includes(intent.kind);
  if (b.age < 12) return ['rest', 'eat', 'play', 'forage'].includes(intent.kind);
  if (b.age < 18)
    return !['build', 'chop', 'ritual', 'migrate', 'trade', 'refuse', 'reconcile'].includes(
      intent.kind,
    );
  return true;
}
interface SocialEncounter {
  state: GenesisState;
  b: Being;
  target: Being;
  intent: Intention;
  rel: Relationship;
  back: Relationship;
  context: number[];
}

// Returns whether the shared encounter epilogue should run. A request (accepted or refused)
// and an invalid encounter exit early exactly as they did in the original rules.
function completeRefusal({ state, b, target, context }: SocialEncounter): boolean {
  if (
    b.food !== 1 ||
    b.hunger < 48 ||
    target.hunger < 75 ||
    (b.person.lastDilemma >= 0 && state.tick - b.person.lastDilemma < DAY_TICKS * 3)
  )
    return false;
  refuse(
    state,
    b,
    target,
    'last-ration',
    [
      ...relevantHungerCause(state, target),
      ...(b.person.promise !== null && b.person.attachment === target.id ? [b.person.promise] : []),
    ],
    context,
  );
  b.person.lastDilemma = state.tick;
  return true;
}

function completeRequest({ state, b, target, context }: SocialEncounter): void {
  if (
    b.food > 0 ||
    b.hunger < 65 ||
    target.food === 0 ||
    state.history.some(
      (e) =>
        e.kind === 'request' &&
        e.actor === b.id &&
        e.target === target.id &&
        state.tick - e.tick < DAY_TICKS * 2,
    )
  )
    return;
  const request = record(
    state,
    'request',
    b,
    target,
    'food',
    relevantHungerCause(state, b),
    context,
  );
  if (refuses(state, target, b)) {
    refuse(
      state,
      target,
      b,
      target.food === 1 ? 'last-ration' : 'request',
      [
        request.id,
        ...(target.person.promise !== null && target.person.attachment === b.id
          ? [target.person.promise]
          : []),
      ],
      context,
    );
  } else {
    completeIntention(state, target, {
      kind: 'share',
      point: b,
      target: b.id,
      remaining: 0,
      reason: 'asked',
      object: request.id,
    });
  }
}

function completeShare({ state, b, target, intent, rel, back, context }: SocialEncounter): void {
  if (!(b.food > 0 && target.hunger > 35)) return;
  const costly =
    b.food === 1 && b.hunger >= 48 && ['sacrifice', 'oath', 'asked'].includes(intent.reason);
  b.food--;
  target.hunger = bound(target.hunger - 40);
  b.mood = bound(b.mood + 7);
  target.mood = bound(target.mood + 15);
  rel.affection = bound(rel.affection + 8);
  back.trust = bound(back.trust + 25);
  if (b.goal === 'provide') b.goalProgress = bound(b.goalProgress + 12);
  const e = record(
    state,
    'help',
    b,
    target,
    'food',
    [
      ...relevantHungerCause(state, target),
      ...(intent.reason === 'asked' && intent.object !== undefined ? [intent.object] : []),
    ],
    context,
  );
  if (costly && state.tick - b.person.lastDilemma >= 600) {
    const choice = record(state, 'sacrifice', b, target, 'food', [
      e.id,
      ...(b.person.promise !== null && b.person.attachment === target.id ? [b.person.promise] : []),
    ]);
    b.person.lastDilemma = state.tick;
    target.memories.push({ event: choice.id, about: b.id, feeling: 55 });
  }
  target.memories.push({ event: e.id, about: b.id, feeling: 35 });
  b.memories.push({ event: e.id, about: target.id, feeling: 12 });
  if (back.trust <= 70) learn(state, target, -5, e.id);
}

function completeComfort({ state, b, target, rel, back, context }: SocialEncounter): void {
  target.mood = bound(target.mood + 22);
  back.trust = bound(back.trust + 14);
  rel.affection = bound(rel.affection + 10);
  const e = record(state, 'help', b, target, 'comfort', [], context);
  target.memories.push({ event: e.id, about: b.id, feeling: 25 });
}

function completeReconciliation({
  state,
  b,
  target,
  rel,
  back,
  context,
}: SocialEncounter): boolean {
  const cause = grievance(state, b, target);
  if (cause === undefined || b.energy < 15) return false;
  b.energy = bound(b.energy - 10);
  rel.resentment = bound(rel.resentment - 25);
  back.resentment = bound(back.resentment - 15);
  rel.trust = bound(rel.trust + 12);
  back.trust = bound(back.trust + 8);
  const e = record(state, 'reconciliation', b, target, 'repair', [cause], context);
  learn(state, b, -12, e.id);
  learn(state, target, -6, e.id);
  return true;
}

function completeArgument({
  state,
  b,
  target,
  intent,
  rel,
  back,
  context,
}: SocialEncounter): boolean {
  if (intent.reason === 'values') return debate(state, b, target);
  const cause = grievance(state, b, target);
  if (cause === undefined) return false;
  rel.resentment = bound(rel.resentment - 12);
  back.resentment = bound(back.resentment + 18);
  back.trust = bound(back.trust - 8);
  target.mood = bound(target.mood - 16);
  const e = record(state, 'argument', b, target, 'grudge', [cause], context);
  // A confrontation cannot recursively become a new grievance in an endless loop.
  target.memories.push({ event: e.id, about: b.id, feeling: -15 });
  learn(state, target, 10, e.id);
  return true;
}

function completePlay({ state, b, target, rel, back, context }: SocialEncounter): void {
  // Different dispositions can turn an encounter into friction, but a strong
  // established friendship makes the same encounter much safer.
  if (target.trait === 'bold' && target.mood < 42 && back.trust < 20) {
    back.resentment = bound(back.resentment + 20);
    rel.resentment = bound(rel.resentment + 15);
    b.mood = bound(b.mood - 12);
    const e = record(state, 'argument', target, b, 'rejected', [], context);
    b.memories.push({ event: e.id, about: target.id, feeling: -18 });
    learn(state, b, 8, e.id);
  } else {
    const wasFriend = rel.affection >= 30;
    rel.affection = bound(rel.affection + 12);
    back.affection = bound(back.affection + 9);
    rel.trust = bound(rel.trust + 8);
    back.trust = bound(back.trust + 6);
    b.mood = bound(b.mood + 10);
    target.mood = bound(target.mood + 8);
    const e = record(
      state,
      !wasFriend && rel.affection >= 30 ? 'bond' : 'play',
      b,
      target,
      'company',
      [],
      context,
    );
    b.memories.push({ event: e.id, about: target.id, feeling: 10 });
    if (b.goal === 'belong') b.goalProgress = bound(b.goalProgress + 7);
  }
}

function applySocialAction(encounter: SocialEncounter): boolean {
  switch (encounter.intent.kind) {
    case 'refuse':
      return completeRefusal(encounter);
    case 'request':
      completeRequest(encounter);
      return false;
    case 'share':
      completeShare(encounter);
      break;
    case 'comfort':
      completeComfort(encounter);
      break;
    case 'reconcile':
      return completeReconciliation(encounter);
    case 'argue':
      return completeArgument(encounter);
    case 'play':
      completePlay(encounter);
      break;
  }
  return true;
}

function completeSocialEncounter(
  state: GenesisState,
  b: Being,
  target: Being,
  intent: Intention,
): void {
  b.lastSocial = state.tick;
  target.lastSocial = state.tick;
  const rel = relationship(b, target.id),
    back = relationship(target, b.id);
  const context = [...new Set([...latestEvent(state, b.id), ...latestEvent(state, target.id)])];
  if (!applySocialAction({ state, b, target, intent, rel, back, context })) return;
  constrainMood(b);
  constrainMood(target);
  b.social = bound(b.social - 36);
  target.social = bound(target.social - 20);
}

function completeWander(state: GenesisState, b: Being): void {
  const region = Math.floor(b.x / 120) + 8 * Math.floor(b.y / 120);
  if (!b.explored.includes(region)) {
    b.explored.push(region);
    if (b.goal === 'discover') b.goalProgress = bound(b.goalProgress + 8);
    if (b.trait === 'curious' && b.explored.length % 4 === 0)
      record(state, 'discovery', b, null, 'landmark');
  }
}

export function completeIntention(state: GenesisState, b: Being, intent: Intention): void {
  const target = state.beings.find((a) => a.id === intent.target && alive(a));
  personalCompletion(state, b, intent);
  if (!ageAllows(b, intent)) return;
  if (intent.kind === 'rest') {
    b.energy = bound(b.energy + 42);
    b.mood = bound(b.mood + 3);
    return;
  }
  if (intent.kind === 'migrate' || intent.kind === 'trade') {
    completeTravel(state, b, intent);
    return;
  }
  if (intent.kind === 'ritual') {
    performRitual(state, b, intent);
    return;
  }
  if (completeWork(state, b, intent)) return;
  if (intent.kind === 'wander') {
    completeWander(state, b);
    return;
  }
  if (!target || distanceSquared(b, target) > 32 ** 2) return;
  completeSocialEncounter(state, b, target, intent);
}

export function advanceIntentions(state: GenesisState): void {
  for (const b of state.beings.filter(alive)) {
    if (
      b.intention === null ||
      !ageAllows(b, b.intention) ||
      (b.hunger >= 90 && !['forage', 'eat', 'rest', 'request'].includes(b.intention.kind))
    )
      b.intention = chooseIntention(state, b);
    const intent = b.intention;
    const target =
      intent.target === null ? null : state.beings.find((a) => a.id === intent.target && alive(a));
    if (intent.target !== null && !target) {
      b.intention = null;
      continue;
    }
    if (target) intent.point = { x: target.x, y: target.y };
    if (distanceSquared(b, intent.point) > 14 ** 2) {
      const dx = intent.point.x - b.x,
        dy = intent.point.y - b.y;
      const distance = sqrt(dx * dx + dy * dy);
      b.x += (dx / distance) * Math.min(b.age < 4 ? 1.2 : b.age >= 80 ? 1.1 : 1.45, distance);
      b.y += (dy / distance) * Math.min(b.age < 4 ? 1.2 : b.age >= 80 ? 1.1 : 1.45, distance);
    } else {
      intent.remaining--;
      if (intent.remaining <= 0) {
        completeIntention(state, b, intent);
        b.intention = null;
      }
    }
  }
}
