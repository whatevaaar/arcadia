import { Rng } from '../../engine/prng.js';
import { alive, DAY_TICKS } from './model.js';
import type { Being, GenesisState, HistoryEvent } from './model.js';
import { eventById, historyAfter, record } from './history.js';

export interface StoryThread {
  id: number;
  kind:
    | 'hunger'
    | 'rivalry'
    | 'construction'
    | 'migration'
    | 'exchange'
    | 'faith'
    | 'promise'
    | 'separation';
  actor: number;
  target: number | null;
  village: number;
  opened: number;
  lastChecked: number;
  events: number[];
  state: 'pressure' | 'choice' | 'resolved' | 'loss';
  outcome: string;
}
export interface Director {
  nextId: number;
  threads: StoryThread[];
  lastEvent: number;
  weather: { year: number; dry: boolean; announced: boolean; frostAnnounced?: boolean };
}
export function newDirector(): Director {
  return {
    nextId: 1,
    threads: [],
    lastEvent: 0,
    weather: { year: -1, dry: false, announced: false },
  };
}
/** A season forecast is fixed by seed, not by a narrative outcome or drama score. */
export function drought(state: GenesisState, tick = state.tick): boolean {
  const year = Math.floor(tick / (DAY_TICKS * 24));
  return Rng.fromSeed(state.seed + '/weather/' + year).nextInt(0, 3) !== 0;
}
/** Early, recoverable crop pressure; some seeds have a mild spring. */
export function springFrost(state: GenesisState): boolean {
  return Rng.fromSeed(state.seed + '/spring-frost').nextInt(0, 4) !== 0;
}
export function frostActive(state: GenesisState): boolean {
  const day = Math.floor(state.tick / DAY_TICKS);
  return day >= 4 && day < 8 && springFrost(state);
}
export function drySeason(state: GenesisState): boolean {
  const day = Math.floor(state.tick / DAY_TICKS) % 24;
  return day >= 12 && day < 24 && drought(state);
}
export function relevantHungerCause(state: GenesisState, target: Being): number[] {
  const t = state.director.threads.find(
    (t) =>
      t.kind === 'hunger' &&
      t.actor === target.id &&
      (t.state === 'pressure' || t.state === 'choice'),
  );
  return t
    ? [
        ([...t.events].reverse().find((id) => eventById(state.history, id)?.kind === 'pressure') ??
          t.events[0])!,
      ]
    : [];
}
function open(
  state: GenesisState,
  kind: StoryThread['kind'],
  actor: Being,
  target: Being | null,
  event: HistoryEvent,
): StoryThread {
  const t: StoryThread = {
    id: state.director.nextId++,
    kind,
    actor: actor.id,
    target: target?.id ?? null,
    village: actor.home,
    opened: state.tick,
    lastChecked: state.tick,
    events: [event.id],
    state: 'pressure',
    outcome: '',
  };
  state.director.threads.push(t);
  return t;
}
export function advanceStories(state: GenesisState): void {
  const d = state.director;
  if (state.tick % 60 !== 0) return;
  const year = Math.floor(state.tick / (DAY_TICKS * 24));
  if (d.weather.year !== year) d.weather = { year, dry: drought(state), announced: false };
  const day = Math.floor(state.tick / DAY_TICKS) % 24;
  if (day >= 10 && day < 12 && d.weather.dry && !d.weather.announced) {
    const b = state.beings.find(alive);
    if (b) record(state, 'forecast', b, null, 'dry');
    d.weather.announced = true;
  }
  if (year === 0 && day >= 2 && day < 4 && springFrost(state) && !d.weather.frostAnnounced) {
    const b = state.beings.find(alive);
    if (b) record(state, 'forecast', b, null, 'frost');
    d.weather.frostAnnounced = true;
  }
  const living = state.beings.filter(alive);
  for (const b of living) {
    const active = d.threads.some(
      (t) =>
        t.kind === 'hunger' && t.actor === b.id && (t.state === 'pressure' || t.state === 'choice'),
    );
    if (
      b.hunger >= 72 &&
      !active &&
      !d.threads.some(
        (t) => t.kind === 'hunger' && t.actor === b.id && state.tick - t.lastChecked < DAY_TICKS,
      )
    ) {
      const v = state.economy.villages.find((v) => v.id === b.home);
      if (v && v.food < 8 && b.food === 0) {
        const prior = [...d.threads]
          .reverse()
          .find(
            (t) =>
              t.kind === 'hunger' &&
              t.actor === b.id &&
              t.state === 'resolved' &&
              state.tick - t.lastChecked < 8 * DAY_TICKS,
          );
        const event = record(
          state,
          'pressure',
          b,
          null,
          'hunger',
          [],
          prior ? prior.events.slice(-1) : [],
        );
        if (prior) {
          prior.events.push(event.id);
          prior.state = 'pressure';
          prior.outcome = '';
          prior.lastChecked = state.tick;
        } else open(state, 'hunger', b, null, event);
      }
    }
  }
  consumeStoryEvents(state);
  recoverHungry(state);
  recoverCostlyPromises(state);
  consumeStoryEvents(state);
}

/** Fold committed events before a milestone is presented, even between regular director ticks. */
export function consumeStoryEvents(state: GenesisState): void {
  const d = state.director;
  const events = historyAfter(state.history, d.lastEvent);
  for (const e of events) {
    d.lastEvent = e.id;
    openThreadsForEvent(state, e);
    for (const t of d.threads) {
      if (t.kind === 'faith') foldFaith(state, t, e);
      else if (t.kind === 'promise') {
        if (!settlePromiseRecovery(state, t, e)) foldPromise(state, t, e);
      } else foldActive(state, t, e);
    }
  }
}

function openThreadsForEvent(state: GenesisState, e: HistoryEvent): void {
  const d = state.director;
  openOriginThread(state, e);
  if (e.kind === 'separation' && e.target !== null) {
    const actor = state.beings.find((b) => b.id === e.actor);
    const target = state.beings.find((b) => b.id === e.target);
    const existing = d.threads.find(
      (t) =>
        ['promise', 'separation'].includes(t.kind) && t.state !== 'loss' && sameParticipants(t, e),
    );
    if (actor && target && !existing) open(state, 'separation', actor, target, e);
  }
  if (['argument', 'refusal'].includes(e.kind) && e.target !== null) {
    const actor = state.beings.find((b) => b.id === e.actor),
      target = state.beings.find((b) => b.id === e.target);
    if (
      actor &&
      target &&
      !d.threads.some(
        (t) =>
          t.kind === 'rivalry' &&
          [t.actor, t.target].includes(actor.id) &&
          [t.actor, t.target].includes(target.id) &&
          t.state === 'pressure',
      )
    )
      open(state, 'rivalry', actor, target, e);
  }
}

function openOriginThread(state: GenesisState, e: HistoryEvent): void {
  if (['foundation', 'departure', 'agreement', 'faith', 'commitment'].includes(e.kind)) {
    const b = state.beings.find((b) => b.id === e.actor);
    const target = state.beings.find((b) => b.id === e.target) ?? null;
    if (b) {
      const kind =
        e.kind === 'departure'
          ? 'migration'
          : e.kind === 'agreement'
            ? 'exchange'
            : e.kind === 'faith'
              ? 'faith'
              : e.kind === 'commitment'
                ? 'promise'
                : 'construction';
      const existing = findReciprocalPromise(state, kind, e);
      if (existing) {
        existing.events.push(e.id);
        existing.lastChecked = state.tick;
        return;
      }
      const t = open(state, kind, b, kind === 'promise' ? target : null, e);
      if (kind === 'faith' || kind === 'promise') {
        t.state = 'resolved';
        t.outcome = e.kind;
      }
    }
  }
}

function findReciprocalPromise(
  state: GenesisState,
  kind: StoryThread['kind'],
  event: HistoryEvent,
): StoryThread | undefined {
  return kind === 'promise'
    ? state.director.threads.find(
        (t) => t.kind === 'promise' && t.state !== 'loss' && sameParticipants(t, event),
      )
    : undefined;
}

function foldFaith(state: GenesisState, t: StoryThread, e: HistoryEvent): void {
  if (
    e.causes.some(
      (id) =>
        t.events.includes(id) ||
        (t.events[0] === undefined
          ? undefined
          : eventById(state.history, t.events[0])
        )?.causes.includes(id),
    ) &&
    ['conversion', 'succession', 'apostasy', 'schism'].includes(e.kind)
  ) {
    t.events.push(e.id);
    t.lastChecked = state.tick;
    t.outcome = e.kind;
  }
}

function foldPromise(state: GenesisState, t: StoryThread, e: HistoryEvent): void {
  if (t.state === 'loss') return;
  const samePair = sameParticipants(t, e);
  if (e.kind === 'separation' && samePair) {
    t.events.push(e.id);
    t.state = 'pressure';
    t.outcome = 'separated';
    t.lastChecked = state.tick;
  } else if (e.kind === 'reconciliation' && samePair) {
    t.events.push(e.id);
    t.state = 'resolved';
    t.outcome = 'reconciled';
    t.lastChecked = state.tick;
  } else if (['sacrifice', 'refusal'].includes(e.kind) && samePair) {
    t.events.push(e.id);
    t.state = 'choice';
    t.outcome = e.kind;
    t.lastChecked = state.tick;
  } else if (e.kind === 'death' && (e.actor === t.actor || e.actor === t.target)) {
    t.events.push(e.id);
    t.state = 'loss';
    t.outcome = 'death';
    t.lastChecked = state.tick;
  } else if (e.kind === 'observer-ration' && (e.actor === t.actor || e.actor === t.target)) {
    // A real observer intervention is part of this life, without implying that it saved them.
    t.events.push(e.id);
    t.lastChecked = state.tick;
  } else if (e.kind === 'pressure' && (e.actor === t.actor || e.actor === t.target)) {
    t.events.push(e.id);
    if (!['refusal', 'separated', 'sacrifice'].includes(t.outcome)) {
      t.state = 'pressure';
      t.outcome = 'hunger';
    }
    t.lastChecked = state.tick;
  } else if (
    e.kind === 'recovery' &&
    (e.actor === t.actor || e.actor === t.target) &&
    t.state !== 'resolved'
  ) {
    t.events.push(e.id);
    const togetherAndSafe = state.beings.filter((b) => b.id === t.actor || b.id === t.target);
    if (t.outcome === 'hunger' && togetherAndSafe.every((b) => alive(b) && b.hunger < 65)) {
      t.state = 'resolved';
      t.outcome = 'recovered';
    }
    t.lastChecked = state.tick;
  }
}

/** A shared safety event belongs only to its exact pair. Never erase a refusal or distance. */
function settlePromiseRecovery(state: GenesisState, t: StoryThread, e: HistoryEvent): boolean {
  if (e.kind !== 'recovery' || e.detail !== 'promise-safety') return false;
  if (sameParticipants(t, e) && t.outcome === 'sacrifice') {
    t.events.push(e.id);
    t.state = 'resolved';
    t.outcome = 'recovered';
    t.lastChecked = state.tick;
  }
  return true;
}

/** Close the cost, not the relationship; later hunger can reopen pressure.
 * The record is an observation of two actual health/food states, not a claim that
 * the earlier sacrifice caused their recovery. Keep that earlier event as context.
 */
function recoverCostlyPromises(state: GenesisState): void {
  const seen = new Set<string>();
  for (const t of state.director.threads) {
    if (t.kind !== 'promise' || t.outcome !== 'sacrifice' || t.state !== 'choice') continue;
    const cost = [...t.events]
      .reverse()
      .map((id) => eventById(state.history, id))
      .find((e) => e?.kind === 'sacrifice');
    if (!cost || state.tick - cost.tick < DAY_TICKS) continue;
    const a = state.beings.find((b) => b.id === t.actor);
    const b = state.beings.find((b) => b.id === t.target);
    if (
      !a ||
      !b ||
      ![a, b].every((person) => alive(person) && person.hunger < 45 && person.health >= 60)
    )
      continue;
    const key = [a.id, b.id].sort((x, y) => x - y).join(':');
    if (seen.has(key)) continue;
    seen.add(key);
    record(state, 'recovery', a, b, 'promise-safety', [], [cost.id]);
  }
}
function foldActive(state: GenesisState, t: StoryThread, e: HistoryEvent): void {
  if (t.state !== 'pressure' && t.state !== 'choice') return;
  if (
    t.kind === 'separation' &&
    e.kind === 'separation' &&
    sameParticipants(t, e) &&
    !t.events.includes(e.id)
  ) {
    t.events.push(e.id);
    t.lastChecked = state.tick;
  }
  if (
    ((t.kind === 'migration' && e.kind === 'settled') ||
      (t.kind === 'exchange' && ['trade', 'breach'].includes(e.kind))) &&
    e.causes.includes(t.events[0]!)
  ) {
    t.events.push(e.id);
    t.state = e.kind === 'breach' ? 'loss' : 'resolved';
    t.outcome = e.kind;
    t.lastChecked = state.tick;
  }
  if (
    t.kind === 'hunger' &&
    ((e.kind === 'refusal' && e.target === t.actor) ||
      (e.kind === 'request' && e.actor === t.actor))
  ) {
    t.events.push(e.id);
    t.state = 'choice';
    t.outcome = e.kind;
    t.lastChecked = state.tick;
  }
  if (e.kind === 'observer-ration' && e.actor === t.actor && t.kind === 'hunger') {
    t.events.push(e.id);
    t.state = 'choice';
    t.outcome = 'observer-ration';
    t.lastChecked = state.tick;
  }
  if (e.kind === 'help' && e.target === t.actor && t.kind === 'hunger') {
    t.events.push(e.id);
    t.target = e.actor;
    t.state = 'choice';
  }
  if (e.kind === 'construction' && t.kind === 'construction' && e.causes.includes(t.events[0]!)) {
    t.events.push(e.id);
    t.state = 'resolved';
    t.outcome = 'completed';
    t.lastChecked = state.tick;
  }
  if (
    t.kind === 'rivalry' &&
    e.target !== null &&
    [t.actor, t.target].includes(e.actor) &&
    [t.actor, t.target].includes(e.target)
  ) {
    if (['argument', 'refusal'].includes(e.kind) && !t.events.includes(e.id)) {
      t.events.push(e.id);
      t.lastChecked = state.tick;
    }
    if (e.kind === 'reconciliation') {
      t.events.push(e.id);
      t.state = 'resolved';
      t.outcome = 'reconciled';
    }
  }
  if (
    e.kind === 'death' &&
    (e.actor === t.actor || (t.kind !== 'hunger' && e.actor === t.target)) &&
    ['hunger', 'rivalry', 'separation'].includes(t.kind)
  ) {
    t.events.push(e.id);
    t.state = 'loss';
    t.outcome = 'death';
    t.lastChecked = state.tick;
  }
}

function sameParticipants(t: StoryThread, e: HistoryEvent): boolean {
  return (
    e.target !== null &&
    [t.actor, t.target].includes(e.actor) &&
    [t.actor, t.target].includes(e.target)
  );
}
function recoverHungry(state: GenesisState): void {
  for (const t of state.director.threads.filter(
    (t) => t.kind === 'hunger' && (t.state === 'pressure' || t.state === 'choice'),
  )) {
    const b = state.beings.find((b) => b.id === t.actor);
    if (b && alive(b) && b.hunger < 45) {
      const causes = t.events.filter((id) =>
        ['pressure', 'help'].includes(eventById(state.history, id)?.kind ?? ''),
      );
      const e = record(state, 'recovery', b, null, 'hunger', causes, t.events);
      t.events.push(e.id);
      t.state = 'resolved';
      t.outcome = 'recovered';
    }
    t.lastChecked = state.tick;
  }
}
