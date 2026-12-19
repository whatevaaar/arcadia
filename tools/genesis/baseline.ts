// Run with: npm run genesis:baseline. Wall-clock timing is measurement only.
import { LivingWorld } from '../../src/sim/living-world.js';
import { FIXED_DT } from '../../src/engine/time.js';
import { performance } from 'node:perf_hooks';

const seeds = ['ogfbmuitc2hr', 'river', 'winter', 'embers', 'meadow', 'stone'];
const ticks = 600;
const rows = seeds.map((seed) => {
  const world = new LivingWorld(seed);
  const start = performance.now();
  for (let i = 0; i < ticks; i++) world.update(FIXED_DT);
  const milliseconds = performance.now() - start;
  const model = world.projectReadModel();
  const events: Record<string, number> = {};
  for (const event of world.eventLog.recent()) events[event.kind] = (events[event.kind] ?? 0) + 1;
  return {
    seed,
    ticks,
    hash: world.hash(),
    population: model.population,
    clans: model.clanCount,
    faiths: model.ideologyCount,
    realms: model.polityCount,
    recentEvents: events,
    millisecondsPerTick: Math.round((milliseconds / ticks) * 100) / 100,
  };
});
console.log(JSON.stringify({ ruleset: 'v1', rows }, null, 2));
