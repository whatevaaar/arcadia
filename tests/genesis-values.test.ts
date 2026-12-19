import { expect, it } from 'vitest';
import { createWorld, relationship } from '../src/sim/genesis/world.js';
import { foundInstitution } from '../src/sim/genesis/culture.js';
import { DAY_TICKS } from '../src/sim/genesis/model.js';
import { record } from '../src/sim/genesis/history.js';
import { debate, valuesIntention } from '../src/sim/genesis/values.js';
import { grievance } from '../src/sim/genesis/personhood.js';
import { consumeStoryEvents } from '../src/sim/genesis/stories.js';

it('a prosperous village can generate a real friendship conflict about incompatible values', () => {
  const s = createWorld('peaceful-disagreement', 4);
  const [a, b, c, d] = s.beings;
  for (const p of s.beings)
    Object.assign(p, { x: 480, y: 320, hunger: 10, energy: 90, lastSocial: -600 });
  a!.trait = b!.trait = 'kind';
  c!.trait = d!.trait = 'steadfast';
  c!.goal = d!.goal = 'discover';
  const help = record(s, 'help', a!, b!, 'food');
  const granary = record(s, 'construction', c!, null, 'granary');
  foundInstitution(s, a!, 'open-hand', help);
  foundInstitution(s, c!, 'keepers', granary);
  const law = record(s, 'law', c!, null, 'reserve');
  s.economy.villages[0]!.charter = { policy: 'reserve', event: law.id, since: 0 };
  s.economy.villages[0]!.food = 40;
  relationship(a!, c!.id).affection = 45;
  relationship(c!, a!.id).affection = 45;
  s.tick = DAY_TICKS * 27;
  expect(valuesIntention(s, a!, [b!, c!, d!])?.target).toBe(c!.id);
  expect(debate(s, a!, c!)).toBe(true);
  expect(debate(s, a!, c!)).toBe(false);
  const argument = s.history.at(-1)!;
  expect(argument.causes).toEqual(expect.arrayContaining([help.id, granary.id, law.id]));
  expect(relationship(a!, c!.id).resentment).toBeGreaterThan(0);
  consumeStoryEvents(s);
  expect(
    s.director.threads.some((t) => t.kind === 'rivalry' && t.events.includes(argument.id)),
  ).toBe(true);
  s.tick += DAY_TICKS;
  expect(grievance(s, a!, c!)).toBe(argument.id);
});

it('produces value disputes and repairs in a real prosperous eight-founder run', async () => {
  const { stepWorld } = await import('../src/sim/genesis/life.js');
  const s = createWorld('ogfbmuitc2hr', 8);
  for (let i = 0; i < DAY_TICKS * 48; i++) stepWorld(s);
  const debates = s.history.filter((e) => e.kind === 'argument' && e.detail === 'values');
  expect(s.beings.filter((b) => b.died !== null)).toHaveLength(0);
  expect(debates.length).toBeGreaterThanOrEqual(3);
  expect(
    s.history.some(
      (e) => e.kind === 'reconciliation' && e.causes.some((id) => debates.some((d) => d.id === id)),
    ),
  ).toBe(true);
});
