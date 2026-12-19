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

it('does not ask whether a dead character will survive, even between director ticks', async () => {
  const { threadQuestion } = await import('../src/sim/genesis/chronicle.js');
  const s = createWorld('immediate-loss', 2);
  const [a, b] = s.beings;
  record(s, 'commitment', a!, b!, 'stay');
  s.tick = 60;
  advanceStories(s);
  const thread = s.director.threads.find((t) => t.kind === 'promise')!;
  s.tick = 61;
  die(s, b!, 'age');
  expect(thread.state).toBe('loss');
  expect(threadQuestion(thread)).toBeNull();
  expect(s.history.find((e) => e.id === thread.events.at(-1))?.kind).toBe('death');
  s.tick = 120;
  advanceStories(s);
  expect(thread.events).toHaveLength(2);
});

it('food does not erase a refusal, and separation remains part of the same promise', async () => {
  const { threadQuestion } = await import('../src/sim/genesis/chronicle.js');
  const s = createWorld('tension', 2);
  const [a, b] = s.beings;
  const promise = record(s, 'commitment', a!, b!, 'stay');
  const refusal = record(s, 'refusal', b!, a!, 'last-ration');
  record(s, 'pressure', a!, null, 'hunger');
  record(s, 'recovery', a!, null, 'hunger');
  s.tick = 60;
  advanceStories(s);
  const thread = s.director.threads.find((t) => t.kind === 'promise')!;
  expect(thread.events).toContain(refusal.id);
  expect(thread.outcome).toBe('refusal');
  expect(threadQuestion(thread)).toContain('confianza');
  record(s, 'reconciliation', a!, b!, 'repair', [refusal.id]);
  const separation = record(s, 'separation', b!, a!, 'distance', [promise.id]);
  s.tick = 120;
  advanceStories(s);
  expect(thread.events).toContain(separation.id);
  expect(thread.outcome).toBe('separated');
  expect(threadQuestion(thread)).toContain('distancia');
  expect(s.director.threads.filter((t) => t.kind === 'separation')).toHaveLength(0);
});

it('separated family without a prior promise gets an arc with a real loss', async () => {
  const { threadQuestion } = await import('../src/sim/genesis/chronicle.js');
  const s = createWorld('family-distance', 2);
  const [a, b] = s.beings;
  const separation = record(s, 'separation', a!, b!, 'distance');
  s.tick = 60;
  advanceStories(s);
  const thread = s.director.threads.find((t) => t.kind === 'separation')!;
  expect(thread.events).toEqual([separation.id]);
  expect(threadQuestion(thread)).toContain('encontrarse');
  die(s, a!, 'age');
  expect(thread.state).toBe('loss');
});

it('keeps the costly choice and intervention visible despite repetitive hunger beats', async () => {
  const { threadHighlights, threadTimeline } = await import('../src/sim/genesis/chronicle.js');
  const s = createWorld('editorial-milo', 2);
  const [a, b] = s.beings;
  const promise = record(s, 'commitment', a!, b!, 'stay');
  const sacrifice = record(s, 'sacrifice', a!, b!, 'food', [promise.id]);
  const ration = record(s, 'observer-ration', b!, null, 'food');
  for (let i = 0; i < 12; i++) {
    record(s, 'pressure', b!, null, 'hunger');
    record(s, 'recovery', b!, null, 'hunger');
  }
  s.tick = 60;
  advanceStories(s);
  die(s, b!, 'starvation');
  const t = s.director.threads.find((t) => t.kind === 'promise')!;
  const facts = threadTimeline(s, t);
  const key = threadHighlights(s, t);
  expect(facts.length).toBeGreaterThan(20);
  expect(key.length).toBeLessThanOrEqual(5);
  expect(key.map((e) => e.id)).toEqual(
    expect.arrayContaining([promise.id, sacrifice.id, ration.id]),
  );
  expect(key.at(-1)?.kind).toBe('death');
  expect(threadTimeline(s, t)).toEqual(facts);
});
