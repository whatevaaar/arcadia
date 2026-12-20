import { expect, it } from 'vitest';
import { advanceChapter, chapterEvents, openChapter } from '../src/app/genesis-chapters.js';
import { createWorld } from '../src/sim/genesis/world.js';
import { record } from '../src/sim/genesis/history.js';
import { stepWorld } from '../src/sim/genesis/life.js';
import { DAY_TICKS } from '../src/sim/genesis/model.js';

it('keeps only the chapter facts and critical interruptions, not unrelated events about the same person', () => {
  const s = createWorld('chapter', 3);
  const [a, b, c] = s.beings;
  const origin = record(s, 'commitment', a!, b!, 'stay');
  const unrelated = record(s, 'construction', a!, null, 'farm');
  const death = record(s, 'death', c!, null, 'age');
  const arc = {
    id: 1,
    kind: 'promise' as const,
    actor: a!.id,
    target: b!.id,
    village: a!.home,
    opened: 0,
    lastChecked: 0,
    events: [origin.id],
    state: 'pressure' as const,
    outcome: '',
  };
  s.director.threads.push(arc);
  expect(chapterEvents(s, arc.id, [origin, unrelated, death])).toEqual([origin, death]);
  expect(chapterEvents(s, 999, [origin, death])).toEqual([death]);
  expect(openChapter(s, arc.id)).toEqual(arc);
  expect(openChapter(s, null)).toBeUndefined();
  s.director.threads[0]!.state = 'resolved';
  expect(openChapter(s, arc.id)).toBeUndefined();
  const before = s.tick;
  expect(advanceChapter(s, 999, () => true).ration).toBe(true);
  expect(s.tick).toBe(before + 1);
});

it('advances a real promise without skipping the sacrifice or recovery and bounds waiting', () => {
  const s = createWorld('zquipk1pjryeb', 8);
  for (let i = 0; i < DAY_TICKS * 3; i++) stepWorld(s);
  const arc = s.director.threads.find(
    (t) => t.kind === 'promise' && t.actor === 7 && t.target === 8,
  )!;
  expect(arc).toBeDefined();
  const seen = [];
  for (let i = 0; i < 8 && openChapter(s, arc.id); i++) {
    const before = s.tick;
    const r = advanceChapter(s, arc.id, () => false);
    expect(s.tick - before).toBeLessThanOrEqual(DAY_TICKS * 3);
    seen.push(...r.events);
  }
  expect(seen.some((e) => e.kind === 'sacrifice')).toBe(true);
  expect(seen.some((e) => e.kind === 'recovery' && e.detail === 'promise-safety')).toBe(true);
  expect(arc.state).toBe('resolved');
});
