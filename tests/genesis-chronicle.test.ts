import { describe, it, expect } from 'vitest';
import { createWorld, die } from '../src/sim/genesis/world.js';
import { record } from '../src/sim/genesis/history.js';
import {
  rankedHistory,
  rankedThreads,
  verifiedCauses,
  villageRisks,
  isMilestone,
} from '../src/sim/genesis/chronicle.js';
import { advanceStories } from '../src/sim/genesis/stories.js';
import { completeIntention } from '../src/sim/genesis/agency.js';
describe('the living chronicle', () => {
  it('keeps an important loss visible amid routine actions and does not mistake chronology for cause', () => {
    const s = createWorld('chronicle', 2);
    const [a, b] = s.beings;
    const activity = record(s, 'discovery', a!, null, 'landmark');
    const help = record(s, 'help', a!, b!, 'food', [], [activity.id]);
    expect(verifiedCauses(s, help)).toEqual([]);
    expect(isMilestone(help)).toBe(false);
    die(s, b!, 'age');
    const death = s.history.at(-1)!;
    for (let i = 0; i < 200; i++) record(s, 'play', a!, a!, 'company');
    expect(rankedHistory(s)).toContain(death);
    expect(rankedHistory(s)).not.toContain(help);
  });
  it('keeps a rescue and subsequent relapse and loss in one arc', () => {
    const s = createWorld('relapse', 2);
    const [a, b] = s.beings;
    Object.assign(a!, { x: 100, y: 100, food: 2 });
    Object.assign(b!, { x: 110, y: 100, hunger: 90, food: 0 });
    s.economy.villages[0]!.food = 0;
    s.tick = 60;
    advanceStories(s);
    completeIntention(s, a!, {
      kind: 'share',
      target: b!.id,
      point: b!,
      remaining: 0,
      reason: 'cares',
    });
    b!.hunger = 35;
    s.tick = 120;
    advanceStories(s);
    expect(s.director.threads[0]?.state).toBe('resolved');
    b!.hunger = 90;
    s.tick = 780;
    advanceStories(s);
    expect(s.director.threads[0]?.state).toBe('pressure');
    die(s, b!, 'starvation');
    s.tick = 840;
    advanceStories(s);
    const t = rankedThreads(s)[0]!;
    expect(t.state).toBe('loss');
    expect(t.events.map((id) => s.history.find((e) => e.id === id)?.kind)).toEqual([
      'pressure',
      'help',
      'recovery',
      'pressure',
      'death',
    ]);
    expect(
      verifiedCauses(
        s,
        s.history.find((e) => e.kind === 'death')!,
      )[0]?.id,
    ).toBe(t.events[3]);
  });
  it('distinguishes empty, depleted and secure villages', () => {
    const s = createWorld('risk', 2);
    expect(villageRisks(s)[0]?.status).toBe('safe');
    s.economy.villages[0]!.food = 0;
    s.beings.forEach((b) => (b.food = 0));
    expect(villageRisks(s)[0]?.status).toBe('critical');
    s.beings.forEach((b) => die(s, b, 'age'));
    expect(villageRisks(s)[0]?.status).toBe('abandoned');
  });
});

it('keeps reconciliation in a promise rather than hiding it in a separate rivalry', () => {
  const s = createWorld('editor', 2);
  const [a, b] = s.beings;
  const promise = record(s, 'commitment', a!, b!, 'protect');
  const refusal = record(s, 'refusal', a!, b!, 'food', [promise.id]);
  const reconciliation = record(s, 'reconciliation', b!, a!, 'food', [refusal.id]);
  s.tick = 60;
  advanceStories(s);
  const t = s.director.threads.find((t) => t.kind === 'promise')!;
  expect(t.events).toEqual([promise.id, refusal.id, reconciliation.id]);
  expect(t.outcome).toBe('reconciled');
});
