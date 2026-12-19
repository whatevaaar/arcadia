// Active Second Genesis benchmark. Wall clock is measurement only, never state.
import { performance } from 'node:perf_hooks';
import { createWorld, loadWorld, saveWorld, worldDigest } from '../../src/sim/genesis/world.js';
import { stepWorld } from '../../src/sim/genesis/life.js';
import { alive, DAY_TICKS } from '../../src/sim/genesis/model.js';

const rows = ['ogfbmuitc2hr', 'abc', 'mild'].flatMap((seed) => {
  const state = createWorld(seed, 8);
  return [30, 90, 180].map((day) => {
    const start = performance.now();
    const before = state.tick;
    while (state.tick < day * DAY_TICKS) stepWorld(state);
    const elapsed = performance.now() - start;
    const raw = saveWorld(state);
    const hash = worldDigest(state);
    const restoreStart = performance.now();
    const restored = loadWorld(raw);
    const restoreMs = performance.now() - restoreStart;
    if (worldDigest(restored) !== hash) throw new Error('Checkpoint drift: ' + seed);
    return {
      seed,
      day,
      ticks: state.tick,
      hash,
      events: state.history.length,
      population: state.beings.filter(alive).length,
      historicalPopulation: state.beings.length,
      checkpointBytes: Buffer.byteLength(raw),
      millisecondsPerTick: elapsed / (state.tick - before),
      restoreMs,
    };
  });
});
process.stdout.write(JSON.stringify({ ruleset: 'genesis-v2', rows }, null, 2) + '\n');
