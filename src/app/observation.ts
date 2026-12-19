import type { GenesisState, HistoryEvent } from '../sim/genesis/model.js';
import { eventWeight } from '../sim/genesis/chronicle.js';
export const MAX_WATCHED = 3;
export function watchToggle(watched: ReadonlySet<number>, id: number): Set<number> {
  const next = new Set(watched);
  if (next.has(id)) next.delete(id);
  else if (next.size < MAX_WATCHED) next.add(id);
  return next;
}
export function majorMoment(
  events: readonly HistoryEvent[],
  after: number,
  watched: ReadonlySet<number>,
): HistoryEvent | undefined {
  return events
    .filter(
      (e) =>
        e.id > after &&
        ((['death', 'forecast', 'birth', 'settled', 'schism', 'sacrifice'].includes(e.kind) &&
          e.detail !== 'founder') ||
          ((e.kind === 'pressure' || e.kind === 'recovery' || e.kind === 'commitment') &&
            (watched.has(e.actor) || (e.target !== null && watched.has(e.target))))),
    )
    .sort((a, b) => eventWeight(b) - eventWeight(a) || a.id - b.id)[0];
}
export function eventParticipants(s: GenesisState, e: HistoryEvent): number[] {
  const related = e.context === undefined ? [] : s.history.filter((f) => e.causes.includes(f.id));
  return [
    ...new Set(
      [e.actor, e.target, ...related.flatMap((f) => [f.actor, f.target])].filter(
        (id): id is number => id !== null && s.beings.some((b) => b.id === id),
      ),
    ),
  ];
}
export function archiveEvents(
  s: GenesisState,
  watch: ReadonlySet<number>,
  filter: 'all' | 'watched' | 'important',
  limit = 24,
): HistoryEvent[] {
  return s.history
    .filter(
      (e) =>
        filter === 'all' ||
        (filter === 'important' && eventWeight(e) >= 55) ||
        (filter === 'watched' &&
          (watch.has(e.actor) || (e.target !== null && watch.has(e.target)))),
    )
    .slice(-limit)
    .reverse();
}
