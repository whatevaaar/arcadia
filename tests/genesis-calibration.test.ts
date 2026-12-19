import { expect, it } from 'vitest';
import {
  createWorld,
  die,
  loadWorld,
  saveWorld,
  worldDigest,
  relationship,
} from '../src/sim/genesis/world.js';
import { stepWorld } from '../src/sim/genesis/life.js';
import { DAY_TICKS } from '../src/sim/genesis/model.js';
import { advancePersonhood } from '../src/sim/genesis/personhood.js';
import { advanceStories } from '../src/sim/genesis/stories.js';
import { chooseIntention, completeIntention } from '../src/sim/genesis/agency.js';
import { villageRisks } from '../src/sim/genesis/chronicle.js';
it('the actual small cast experiences both success and loss across representative seeds', () => {
  const results = ['ogfbmuitc2hr', 'winter', 'abc', 'mild', 'xj0sce1auofgy'].map((seed) => {
    const s = createWorld(seed, 8);
    let critical = false;
    for (let day = 0; day < 49; day++) {
      for (let t = 0; t < DAY_TICKS; t++) stepWorld(s);
      critical ||= villageRisks(s).some((v) => v.status === 'critical');
    }
    const living = s.beings.filter((b) => b.died === null).length;
    expect(living).toBeGreaterThan(0);
    expect(worldDigest(loadWorld(saveWorld(s)))).toBe(worldDigest(s));
    return {
      living,
      critical,
      deaths: s.history.filter((e) => e.kind === 'death').length,
      sacrifices: s.history.filter((e) => e.kind === 'sacrifice').length,
    };
  });
  // A flourishing world need not have a forced crisis; pressure must remain common across seeds.
  expect(results.filter((r) => r.critical).length).toBeGreaterThanOrEqual(4);
  expect(results.some((r) => r.deaths === 0 && r.living > 8)).toBe(true);
  expect(results.some((r) => r.deaths > 0)).toBe(true);
  expect(results.some((r) => r.sacrifices > 0)).toBe(true);
});
it('a personal commitment, actual sacrifice and loss remain one persistent story', () => {
  const s = createWorld('lived-promise', 2);
  const [a, b] = s.beings;
  Object.assign(a!, { x: 100, y: 100, hunger: 60, food: 1, energy: 80 });
  Object.assign(b!, { x: 110, y: 100, hunger: 92, food: 0 });
  relationship(a!, b!.id).affection = 80;
  s.tick = 120;
  advancePersonhood(s, a!);
  advanceStories(s);
  const t = s.director.threads.find((t) => t.kind === 'promise')!;
  expect(t.target).toBe(b!.id);
  completeIntention(s, a!, chooseIntention(s, a!));
  s.tick = 180;
  advanceStories(s);
  expect(t.outcome).toBe('sacrifice');
  die(s, b!, 'starvation');
  s.tick = 240;
  advanceStories(s);
  expect(t.state).toBe('loss');
  expect(t.events.map((id) => s.history.find((e) => e.id === id)?.kind)).toEqual([
    'commitment',
    'sacrifice',
    'death',
  ]);
});
