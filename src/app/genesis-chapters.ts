import { historyAfter } from '../sim/genesis/history.js';
import { stepWorld } from '../sim/genesis/life.js';
import { DAY_TICKS } from '../sim/genesis/model.js';
import type { GenesisState, HistoryEvent } from '../sim/genesis/model.js';
import { threadQuestion } from '../sim/genesis/chronicle.js';

export function openChapter(s: GenesisState, id: number | null) {
  const thread = s.director.threads.find((t) => t.id === id);
  return thread && threadQuestion(thread) ? thread : undefined;
}

/** Follow facts explicitly assigned by the director, not any activity of a cast member.
 * Death is always an interruption, and unrelated facts remain in the archive.
 */
export function chapterEvents(
  s: GenesisState,
  threadId: number,
  events: readonly HistoryEvent[],
): HistoryEvent[] {
  const ids = new Set(s.director.threads.find((t) => t.id === threadId)?.events ?? []);
  return events.filter((e) => e.kind === 'death' || ids.has(e.id));
}

export function advanceChapter(
  s: GenesisState,
  threadId: number,
  opportunity: () => boolean,
): { events: HistoryEvent[]; ration: boolean } {
  const start = s.nextEventId - 1;
  let ration = false;
  for (let n = 0; n < DAY_TICKS * 3; n++) {
    const previous = s.nextEventId;
    stepWorld(s);
    ration = opportunity();
    // Thread assignment can lag the recorded event until the next director tick.
    if (ration || s.nextEventId !== previous || s.tick % 60 === 0) {
      const events = chapterEvents(s, threadId, historyAfter(s.history, start));
      if (ration || events.length) return { events, ration };
    }
  }
  return { events: [], ration };
}
