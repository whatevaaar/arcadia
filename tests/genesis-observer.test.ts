import { expect, it } from 'vitest';
import { createWorld, die, loadWorld, saveWorld, worldDigest } from '../src/sim/genesis/world.js';
import {
  rationEligibility,
  reserveRation,
  OBSERVER_COOLDOWN,
} from '../src/sim/genesis/observer.js';
import { advanceStories } from '../src/sim/genesis/stories.js';
import { stepWorld } from '../src/sim/genesis/life.js';

it('allocates one scarce ration without creating resources, healing or forcing a decision', () => {
  const s = createWorld('choice', 2);
  const [a, b] = s.beings;
  Object.assign(a!, { hunger: 90, food: 0 });
  Object.assign(b!, { hunger: 90, food: 0 });
  s.economy.villages[0]!.food = 1;
  s.tick = 60;
  advanceStories(s);
  const pressure = s.history.find((e) => e.kind === 'pressure' && e.actor === a!.id)!;
  const before = worldDigest(s);
  expect(rationEligibility(s, a!).allowed).toBe(true);
  expect(worldDigest(s)).toBe(before);
  const event = reserveRation(s, a!.id)!;
  expect(event.causes).toContain(pressure.id);
  expect(s.economy.villages[0]!.food).toBe(0);
  expect(a!.food).toBe(1);
  expect(a!.hunger).toBe(90);
  expect(b!.food).toBe(0);
  s.economy.villages[0]!.food = 1;
  const restored = loadWorld(saveWorld(s));
  expect(reserveRation(restored, b!.id)).toBeUndefined();
  s.tick = 120;
  advanceStories(s);
  expect(s.director.threads.find((t) => t.actor === a!.id)?.events).toContain(event.id);
  restored.tick += OBSERVER_COOLDOWN;
  expect(reserveRation(restored, b!.id)).toBeDefined();
});
it('honors rationing, rejects dead people and leaves the unassisted run unchanged', () => {
  const s = createWorld('no-cheating', 2),
    control = createWorld('no-cheating', 2);
  expect(reserveRation(s, s.beings[0]!.id)).toBeUndefined();
  for (let i = 0; i < 600; i++) {
    stepWorld(s);
    stepWorld(control);
  }
  expect(worldDigest(s)).toBe(worldDigest(control));
  const b = s.beings[0]!;
  b.hunger = 70;
  b.food = 0;
  const v = s.economy.villages[0]!;
  v.food = 1;
  v.charter = { policy: 'reserve', since: 0, event: 1 };
  expect(reserveRation(s, b.id)).toBeUndefined();
  die(s, b, 'age');
  expect(reserveRation(s, b.id)).toBeUndefined();
});
