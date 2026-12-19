import { describe, expect, it } from 'vitest';
import { createWorld, die } from '../src/sim/genesis/world.js';
import {
  foundInstitution,
  culturalIntention,
  advanceCulture,
  onStoreWithdrawal,
  performRitual,
} from '../src/sim/genesis/culture.js';
import { record } from '../src/sim/genesis/history.js';

describe('culture from lived history', () => {
  it('counterpart vows produce different material decisions and survive a founder', () => {
    function setup(creed: 'open-hand' | 'keepers') {
      const s = createWorld('counterpart', 3);
      const [a, b, c] = s.beings;
      Object.assign(a!, {
        x: 480,
        y: 320,
        trait: 'bold',
        goal: 'discover',
        hunger: 20,
        food: 2,
        energy: 95,
      });
      Object.assign(b!, {
        x: 490,
        y: 320,
        trait: creed === 'open-hand' ? 'kind' : 'steadfast',
        hunger: 85,
      });
      Object.assign(c!, {
        x: 495,
        y: 320,
        trait: creed === 'open-hand' ? 'kind' : 'steadfast',
        hunger: 30,
      });
      s.economy.villages[0]!.food = 2;
      const e = record(s, 'help', a!, b!, 'food');
      const i = foundInstitution(s, a!, creed, e)!;
      return { s, i, a: a!, b: b!, c: c! };
    }
    const open = setup('open-hand'),
      keep = setup('keepers');
    expect(culturalIntention(open.s, open.a)?.kind).toBe('share');
    expect(culturalIntention(keep.s, keep.a)?.kind).toBe('deposit');
    keep.c.hunger = 65;
    onStoreWithdrawal(keep.s, keep.c);
    expect(keep.i.dissent).toContain(keep.c.id);
    expect(keep.a.relationships.find((r) => r.other === keep.c.id)?.resentment).toBeGreaterThan(0);
    die(open.s, open.a, 'age');
    open.s.tick = 120;
    advanceCulture(open.s);
    expect(open.i.leader).not.toBe(open.a.id);
    expect(open.i.origin).toBeGreaterThan(0);
  });
  it('a remembrance ritual uses time/energy and preserves a historical reference', () => {
    const s = createWorld('memory', 2),
      a = s.beings[0]!,
      b = s.beings[1]!;
    a.goal = 'belong';
    b.goal = 'belong';
    a.x = b.x = 480;
    a.y = b.y = 320;
    const e = record(s, 'bond', a, b, 'company');
    const i = foundInstitution(s, a, 'remembrance', e)!;
    Object.assign(a, { x: i.marker.x, y: i.marker.y, energy: 90, hunger: 10 });
    s.tick = 1200;
    const intent = culturalIntention(s, a)!;
    expect(intent.kind).toBe('ritual');
    performRitual(s, a, intent);
    expect(a.energy).toBe(78);
    expect(s.history.at(-1)?.causes).toContain(e.id);
  });
});

it('a schism requires repeated observable dissent, then creates a different rule', () => {
  const s = createWorld('schism', 3),
    a = s.beings[0]!,
    b = s.beings[1]!,
    c = s.beings[2]!;
  for (const p of [a, b, c]) Object.assign(p, { x: 480, y: 320, trait: 'steadfast', hunger: 65 });
  const event = record(s, 'construction', a, null, 'granary');
  const i = foundInstitution(s, a, 'keepers', event)!;
  s.economy.villages[0]!.food = 2;
  onStoreWithdrawal(s, b);
  onStoreWithdrawal(s, c);
  expect(s.culture.institutions).toHaveLength(1);
  onStoreWithdrawal(s, b);
  onStoreWithdrawal(s, c);
  const reform = s.culture.institutions.find((f) => f.parent === i.id)!;
  expect(reform.creed).toBe('open-hand');
  expect(reform.membership).toEqual([b.id, c.id]);
  expect(i.membership).toEqual([a.id]);
  expect(s.history.at(-1)?.kind).toBe('schism');
});
