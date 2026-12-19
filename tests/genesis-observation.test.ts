import { expect, it } from 'vitest';
import { createWorld } from '../src/sim/genesis/world.js';
import { record } from '../src/sim/genesis/history.js';
import {
  archiveEvents,
  eventParticipants,
  majorMoment,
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
