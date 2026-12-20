import { historyAfter, eventById } from '../sim/genesis/history.js';
import { DAY_TICKS } from '../sim/genesis/model.js';
import type { GenesisState, HistoryEvent } from '../sim/genesis/model.js';
import { eventWeight, isMilestone } from '../sim/genesis/chronicle.js';
export const MAX_WATCHED = 3;
export function watchToggle(watched: ReadonlySet<number>, id: number): Set<number> {
  const next = new Set(watched);
  if (next.has(id)) next.delete(id);
  else if (next.size < MAX_WATCHED) next.add(id);
  return next;
}
export function isWatched(e: HistoryEvent, watched: ReadonlySet<number>): boolean {
  return watched.has(e.actor) || (e.target !== null && watched.has(e.target));
}

/** All beats from a frame, not just the highest score. Never discard simultaneous losses. */
export function sceneMoments(
  events: readonly HistoryEvent[],
  after: number,
  watched: ReadonlySet<number>,
  manual = false,
): HistoryEvent[] {
  const score = (e: HistoryEvent) =>
    eventWeight(e) +
    (isWatched(e, watched) ? 35 : 0) +
    (e.kind === 'death' && isWatched(e, watched) ? 100 : 0);
  const selected: HistoryEvent[] = [];
  const pair = (e: HistoryEvent) => [e.actor, e.target ?? -1].sort((a, b) => a - b).join(':');
  for (const e of historyAfter(events, after)) {
    if (e.detail === 'founder') continue;
    const watchedBeat = isWatched(e, watched);
    const major = isCoreMoment(e);
    const sacrifice =
      e.kind === 'sacrifice' &&
      ((e.scene?.actor.hunger ?? 0) >= 72 || (e.scene?.target?.hunger ?? 0) >= 35);
    // Routine sharing belongs in the archive, even for followed lives.
    const help =
      e.kind === 'help' &&
      watchedBeat &&
      e.causes.some((id) => ['pressure', 'request'].includes(eventById(events, id)?.kind ?? ''));
    const supporting =
      watchedBeat &&
      [
        'pressure',
        'recovery',
        'goal',
        'argument',
        'change',
        'coming-of-age',
        'adoption',
        'mentorship',
        'separation',
      ].includes(e.kind);
    const civic =
      manual &&
      isMilestone(e) &&
      [
        'construction',
        'discovery',
        'trade',
        'breach',
        'apostasy',
        'injury',
        'coming-of-age',
      ].includes(e.kind);
    if (!(
      major ||
      sacrifice ||
      help ||
      supporting ||
      civic ||
      (e.kind === 'argument' && e.detail === 'values')
    ))
      continue;
    // Reciprocal promises and recurring refusals are readable once; every loss survives.
    if (
      ['commitment', 'refusal', 'sacrifice'].includes(e.kind) &&
      events.some(
        (previous) =>
          previous.id < e.id &&
          previous.kind === e.kind &&
          pair(previous) === pair(e) &&
          e.tick - previous.tick < DAY_TICKS * (e.kind === 'commitment' ? 3 : 1),
      )
    )
      continue;
    // A recorded cause must be shown before its dependent beat.
    selected.push(e);
  }
  const ordered: HistoryEvent[] = [];
  const remaining = selected.sort((a, b) => score(b) - score(a) || a.id - b.id);
  while (remaining.length) {
    const index = remaining.findIndex(
      (e) => !e.causes.some((id) => remaining.some((other) => other.id === id)),
    );
    ordered.push(remaining.splice(Math.max(0, index), 1)[0]!);
  }
  return ordered;
}
export function majorMoment(
  events: readonly HistoryEvent[],
  after: number,
  watched: ReadonlySet<number>,
): HistoryEvent | undefined {
  return sceneMoments(events, after, watched)[0];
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

function isSharedRecovery(e: HistoryEvent): boolean {
  return e.kind === 'recovery' && e.detail === 'promise-safety';
}

function isCoreMoment(e: HistoryEvent): boolean {
  return (
    [
      'death',
      'forecast',
      'birth',
      'settled',
      'schism',
      'faith',
      'departure',
      'law',
      'commitment',
      'reconciliation',
      'refusal',
    ].includes(e.kind) || isSharedRecovery(e)
  );
}
