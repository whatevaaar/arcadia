import type {
  Being,
  BeingId,
  GenesisState,
  HistoryEvent,
  EventId,
  EventKind,
  SceneSubject,
} from './model.js';

function snapshot(b: Being): SceneSubject {
  const { id, appearance, hue, age, health, hunger, mood, food, wood } = b;
  return {
    id,
    appearance,
    hue,
    age,
    health,
    hunger,
    mood,
    food,
    wood,
    person: { keepsake: b.person.keepsake, grief: b.person.grief.map((g) => ({ ...g })) },
    intention: b.intention ? { kind: b.intention.kind, reason: b.intention.reason } : null,
  };
}

/** History IDs are strictly increasing (record + checkpoint validation).
 * Binary search avoids scanning old biographies on every simulation/observer tick. */
function firstAfter(events: readonly HistoryEvent[], id: number): number {
  let lo = 0,
    hi = events.length;
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (events[mid]!.id <= id) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
export function historyAfter(events: readonly HistoryEvent[], id: number): HistoryEvent[] {
  return events.slice(firstAfter(events, id));
}
export function eventById(events: readonly HistoryEvent[], id: EventId): HistoryEvent | undefined {
  const candidate = events[firstAfter(events, id - 1)];
  return candidate?.id === id ? candidate : undefined;
}

/** Store committed facts, not generated prose. A recent feed is just a projection. */
export function record(
  state: GenesisState,
  kind: EventKind,
  actor: Being,
  target: Being | null,
  detail: string,
  causes: readonly EventId[] = [],
  context: readonly EventId[] = [],
): HistoryEvent {
  if ([...causes, ...context].some((id) => !eventById(state.history, id))) {
    throw new Error('History cause must reference an existing event');
  }
  const event: HistoryEvent = {
    id: state.nextEventId++,
    tick: state.tick,
    kind,
    actor: actor.id,
    target: target?.id ?? null,
    point: { x: actor.x, y: actor.y },
    detail,
    causes: [...new Set(causes)],
    context: [...new Set(context)].filter((id) => !causes.includes(id)),
  };
  if (
    !['play', 'discovery', 'ritual', 'foundation', 'request'].includes(kind) &&
    detail !== 'founder'
  )
    event.scene = { actor: snapshot(actor), target: target ? snapshot(target) : null };
  state.history.push(event);
  return event;
}

export function biography(state: GenesisState, id: BeingId): HistoryEvent[] {
  return state.history.filter((e) => e.actor === id || e.target === id);
}

export function recentHistory(state: GenesisState, limit = 20): HistoryEvent[] {
  return state.history.slice(-Math.max(1, limit));
}

export function latestEvent(state: GenesisState, id: BeingId): EventId[] {
  for (let i = state.history.length - 1; i >= 0; i--) {
    const event = state.history[i];
    if (event && (event.actor === id || event.target === id)) return [event.id];
  }
  return [];
}
