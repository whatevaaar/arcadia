// Individual intentions survive multiple ticks. The action target, duration and
// reason are authoritative data; the renderer does not invent personality.
import { Rng } from '../../engine/prng.js';
import { sqrt } from '../../engine/sim-math.js';
import { alive, bound, distanceSquared } from './model.js';
import type { Action, Being, GenesisState, Intention, Point } from './model.js';
import { relationship, WORLD_SIZE } from './world.js';
import { latestEvent, record } from './history.js';

export const FOOD_SPOTS: readonly Point[] = [
  { x: 275, y: 240 },
  { x: 610, y: 200 },
  { x: 600, y: 420 },
  { x: 300, y: 440 },
];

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

export function chooseIntention(state: GenesisState, b: Being): Intention {
  const rng = Rng.fromSeed(`${state.seed}/intention/${state.tick}/${b.id}`);
  const others = state.beings.filter((a) => alive(a) && a.id !== b.id);
  if (b.hunger >= 66) {
    const spot = [...FOOD_SPOTS].sort(
      (a, c) => distanceSquared(b, a) - distanceSquared(b, c),
    )[0] as Point;
    return make('forage', spot, 75, 'hungry');
  }
  if (b.energy <= 21) return make('rest', b, 130, 'tired');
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
    others.filter((a) => (b.relationships.find((r) => r.other === a.id)?.resentment ?? 0) > 18),
  );
  if (ready && rival && b.trait === 'bold') return make('argue', rival, 65, 'grudge', rival);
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
  if (ready && friend && (b.social >= 55 || b.goal === 'belong')) {
    return make('play', friend, 85, 'lonely', friend);
  }
  if (b.energy < 45) return make('rest', b, 95, 'tired');
  if (b.hunger > 38 || (b.food < 2 && b.goal === 'provide')) {
    const spot = [...FOOD_SPOTS].sort(
      (a, c) => distanceSquared(b, a) - distanceSquared(b, c),
    )[0] as Point;
    return make('forage', spot, 75, 'gather');
  }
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

export function completeIntention(state: GenesisState, b: Being, intent: Intention): void {
  const target = state.beings.find((a) => a.id === intent.target && alive(a));
  if (intent.kind === 'rest') {
    b.energy = bound(b.energy + 42);
    b.mood = bound(b.mood + 3);
    return;
  }
  if (intent.kind === 'forage') {
    b.food = Math.min(4, b.food + 2);
    b.hunger = bound(b.hunger - 62);
    if (b.goal === 'provide') b.goalProgress = bound(b.goalProgress + 8);
    return;
  }
  if (intent.kind === 'wander') {
    if (b.trait === 'curious') b.goalProgress = bound(b.goalProgress + 3);
    return;
  }
  if (!target || distanceSquared(b, target) > 32 ** 2) return;
  b.lastSocial = state.tick;
  target.lastSocial = state.tick;
  const rel = relationship(b, target.id),
    back = relationship(target, b.id);
  const causes = [...new Set([...latestEvent(state, b.id), ...latestEvent(state, target.id)])];
  if (intent.kind === 'share' && b.food > 0 && target.hunger > 35) {
    b.food--;
    target.hunger = bound(target.hunger - 40);
    b.mood = bound(b.mood + 7);
    target.mood = bound(target.mood + 15);
    rel.affection = bound(rel.affection + 8);
    back.trust = bound(back.trust + 25);
    b.goalProgress = bound(b.goalProgress + 12);
    const e = record(state, 'help', b, target, 'food', causes);
    target.memories.push({ event: e.id, about: b.id, feeling: 35 });
    b.memories.push({ event: e.id, about: target.id, feeling: 12 });
  } else if (intent.kind === 'comfort') {
    target.mood = bound(target.mood + 22);
    back.trust = bound(back.trust + 14);
    rel.affection = bound(rel.affection + 10);
    const e = record(state, 'help', b, target, 'comfort', causes);
    target.memories.push({ event: e.id, about: b.id, feeling: 25 });
  } else if (intent.kind === 'argue') {
    rel.resentment = bound(rel.resentment + 12);
    back.resentment = bound(back.resentment + 18);
    back.trust = bound(back.trust - 8);
    target.mood = bound(target.mood - 16);
    const e = record(state, 'argument', b, target, 'grudge', causes);
    target.memories.push({ event: e.id, about: b.id, feeling: -25 });
  } else if (intent.kind === 'play') {
    // Different dispositions can turn an encounter into friction, but a strong
    // established friendship makes the same encounter much safer.
    if (target.trait === 'bold' && target.mood < 42 && back.trust < 20) {
      back.resentment = bound(back.resentment + 20);
      rel.resentment = bound(rel.resentment + 15);
      b.mood = bound(b.mood - 12);
      const e = record(state, 'argument', target, b, 'rejected', causes);
      b.memories.push({ event: e.id, about: target.id, feeling: -18 });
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
        causes,
      );
      b.memories.push({ event: e.id, about: target.id, feeling: 10 });
      b.goalProgress = bound(b.goalProgress + 7);
    }
  }
  b.social = bound(b.social - 36);
  target.social = bound(target.social - 20);
}

export function advanceIntentions(state: GenesisState): void {
  for (const b of state.beings.filter(alive)) {
    if (b.intention === null || (b.hunger >= 90 && b.intention.kind !== 'forage'))
      b.intention = chooseIntention(state, b);
    const intent = b.intention;
    const target =
      intent.target === null ? null : state.beings.find((a) => a.id === intent.target && alive(a));
    if (intent.target !== null && !target) {
      b.intention = null;
      continue;
    }
    if (target) intent.point = { x: target.x, y: target.y };
    if (intent.kind !== 'rest' && distanceSquared(b, intent.point) > 14 ** 2) {
      const dx = intent.point.x - b.x,
        dy = intent.point.y - b.y;
      const distance = sqrt(dx * dx + dy * dy);
      b.x += (dx / distance) * Math.min(1.45, distance);
      b.y += (dy / distance) * Math.min(1.45, distance);
    } else {
      intent.remaining--;
      if (intent.remaining <= 0) {
        completeIntention(state, b, intent);
        b.intention = null;
      }
    }
  }
}
