import { expect, it } from 'vitest';
import { createWorld } from '../src/sim/genesis/world.js';
import { record } from '../src/sim/genesis/history.js';
import {
  archiveEvents,
  eventParticipants,
  majorMoment,
  sceneMoments,
  watchToggle,
} from '../src/app/observation.js';
it('watch list is bounded, removable, and does not mutate inputs', () => {
  const old = new Set([1, 2, 3]);
  expect([...watchToggle(old, 4)]).toEqual([1, 2, 3]);
  expect([...watchToggle(old, 2)]).toEqual([1, 3]);
  expect([...old]).toEqual([1, 2, 3]);
});
it('pauses only for a new meaningful beat, and includes watched-person risk', () => {
  const s = createWorld('observe', 2);
  const [a, b] = s.beings;
  const help = record(s, 'play', a!, b!, 'company');
  const pressure = record(s, 'pressure', b!, null, 'hunger');
  expect(majorMoment(s.history, help.id, new Set())).toBeUndefined();
  expect(majorMoment(s.history, help.id, new Set([b!.id]))).toEqual(pressure);
  const forecast = record(s, 'forecast', a!, null, 'frost');
  expect(majorMoment(s.history, pressure.id, new Set())).toEqual(forecast);
  expect(majorMoment(s.history, forecast.id, new Set())).toBeUndefined();
  expect(archiveEvents(s, new Set([b!.id]), 'watched')).toContain(pressure);
  expect(eventParticipants(s, help)).toEqual([a!.id, b!.id]);
});

it('retains simultaneous deaths, prioritizes a watched death and snapshots the original subject', () => {
  const s = createWorld('simultaneous', 2);
  const [a, b] = s.beings;
  const before = s.nextEventId - 1;
  const first = record(s, 'death', a!, null, 'age');
  const second = record(s, 'death', b!, null, 'age');
  expect(sceneMoments(s.history, before, new Set([b!.id]))).toEqual([second, first]);
  const original = second.scene!.actor.age;
  b!.age += 30;
  expect(second.scene!.actor.age).toBe(original);
});

it('edits routine help, duplicate promises and mourning out of pauses, but keeps linked stakes', () => {
  const s = createWorld('editor', 2);
  const [a, b] = s.beings;
  const first = record(s, 'commitment', a!, b!, 'protect');
  record(s, 'commitment', b!, a!, 'protect');
  record(s, 'help', a!, b!, 'food');
  const risk = record(s, 'pressure', b!, null, 'hunger');
  const rescue = record(s, 'help', a!, b!, 'food', [risk.id]);
  const scenes = sceneMoments(s.history, 0, new Set([a!.id, b!.id]), true);
  expect(scenes).toEqual([risk, rescue, first]);
  expect(s.history.filter((e) => e.kind === 'help')).toHaveLength(2);
});

it('retains a shared costly-promise recovery as a milestone without a watch list', () => {
  const s = createWorld('recovery-moment', 2);
  const [a, b] = s.beings;
  const before = s.nextEventId - 1;
  const recovery = record(s, 'recovery', a!, b!, 'promise-safety');
  expect(sceneMoments(s.history, before, new Set())).toContain(recovery);
});
