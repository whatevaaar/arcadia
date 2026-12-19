import { describe, expect, it } from 'vitest';
import {
  createWorld,
  loadWorld,
  saveWorld,
  worldDigest,
  relationship,
} from '../src/sim/genesis/world.js';
import {
  advanceCivilization,
  launchExpedition,
  launchTrade,
  completeTravel,
  travelIntention,
} from '../src/sim/genesis/civilization.js';
import { record } from '../src/sim/genesis/history.js';
import { DAY_TICKS } from '../src/sim/genesis/model.js';
import { stepWorld } from '../src/sim/genesis/life.js';

describe('civilization grounded in people and cargo', () => {
  it('founding and negotiated delivery require physical travel and resource costs', () => {
    const s = createWorld('expedition', 6),
      from = s.economy.villages[0]!,
      [a, b, c, carrier] = s.beings;
    from.food = 30;
    from.wood = 10;
    const exp = launchExpedition(s, from, a!, [b!, c!], { x: 755, y: 280 })!;
    expect(from.food).toBe(22);
    expect(s.economy.villages).toHaveLength(1);
    const intent = travelIntention(s, a!)!;
    completeTravel(s, a!, intent);
    expect(s.economy.villages).toHaveLength(1);
    for (const person of [a!, b!, c!]) {
      person.x = exp.point.x;
      person.y = exp.point.y;
      completeTravel(s, person, travelIntention(s, person)!);
    }
    const dest = s.economy.villages[1]!;
    expect(dest.food).toBe(8);
    expect(exp.closed).toBe(true);
    expect(c!.home).toBe(dest.id);
    dest.food = 2;
    const agreement = launchTrade(s, from, dest, carrier!)!;
    expect(from.food).toBe(14);
    expect(dest.food).toBe(2);
    const trip = travelIntention(s, carrier!)!;
    completeTravel(s, carrier!, trip);
    expect(dest.food).toBe(2);
    carrier!.x = dest.x;
    carrier!.y = dest.y;
    completeTravel(s, carrier!, trip);
    expect(dest.food).toBe(10);
    expect(dest.wood).toBe(2);
    expect(carrier!.wood).toBe(2);
    expect(agreement.status).toBe('fulfilled');
    expect(s.history.at(-1)?.causes).toContain(agreement.event);
    expect(worldDigest(loadWorld(saveWorld(s)))).toBe(worldDigest(s));
  });
  it('a real bond can create a lineage, spending food and preserving its provenance', () => {
    const s = createWorld('lineage', 2),
      a = s.beings[0]!,
      b = s.beings[1]!,
      v = s.economy.villages[0]!;
    for (const p of [a, b])
      Object.assign(p, { x: v.x, y: v.y, hunger: 15, age: 30, lastBirth: -DAY_TICKS * 20 });
    relationship(a, b.id).affection = 70;
    relationship(b, a.id).affection = 70;
    const bond = record(s, 'bond', a, b, 'company');
    v.food = 25;
    s.tick = DAY_TICKS * 6;
    advanceCivilization(s);
    expect(v.food).toBe(20);
    const child = s.beings.find((b) => b.parents.length === 2)!;
    expect(child.parents).toEqual([a.id, b.id]);
    expect(child.age).toBe(0);
    expect(s.history.find((e) => e.kind === 'birth' && e.actor === child.id)?.causes).toContain(
      bond.id,
    );
  });
  it('checkpoint preserves macro movements and the exact future', () => {
    const a = createWorld('ogfbmuitc2hr');
    for (let i = 0; i < 9000; i++) stepWorld(a);
    const b = loadWorld(saveWorld(a));
    for (let i = 0; i < 1200; i++) {
      stepWorld(a);
      stepWorld(b);
    }
    expect(worldDigest(a)).toBe(worldDigest(b));
  });
});
