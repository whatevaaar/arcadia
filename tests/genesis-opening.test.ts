import { expect, it } from 'vitest';
import { openingCast, openingPremise, openingProfile } from '../src/app/genesis-opening.js';
import { createWorld, worldDigest } from '../src/sim/genesis/world.js';

it('introduces two living unique, contrasting real residents without mutating any state', () => {
  for (const seed of ['abc', 'mild', 'ogfbmuitc2hr']) {
    const state = createWorld(seed, 8);
    const digest = worldDigest(state);
    const cast = openingCast(state);
    expect(cast).toHaveLength(2);
    expect(cast[0]).toBe(state.beings[0]);
    expect(cast[1]!.id).not.toBe(cast[0]!.id);
    expect(cast.map(openingProfile)).not.toEqual(['', '']);
    expect(openingPremise(state)).toContain('11 raciones');
    expect(worldDigest(state)).toBe(digest);
    state.beings.slice(1).forEach((b) => (b.died = 0));
    expect(openingCast(state)).toEqual([state.beings[0]]);
    state.beings[0]!.died = 0;
    expect(openingCast(state)).toEqual([]);
  }
});

it('skips civic milestones and only selects a real personal beat with an introduced resident', async () => {
  const { openingBeat } = await import('../src/app/genesis-opening.js');
  const { record } = await import('../src/sim/genesis/history.js');
  const state = createWorld('abc', 8);
  const [a, b, c] = state.beings;
  const after = state.nextEventId - 1;
  const cast = new Set([a!.id]);
  record(state, 'law', a!, null, 'reserve');
  record(state, 'bond', b!, c!, '');
  expect(openingBeat(state, after, cast)).toBeUndefined();
  const event = record(state, 'bond', b!, a!, '');
  expect(openingBeat(state, after, cast)).toBe(event);
});
