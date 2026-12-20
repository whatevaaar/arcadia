// Reproducible narrative diagnostics, not a substitute for a human playtest.
import { createWorld, loadWorld, saveWorld, worldDigest } from '../../src/sim/genesis/world.js';
import { stepWorld } from '../../src/sim/genesis/life.js';
import { alive, DAY_TICKS } from '../../src/sim/genesis/model.js';
import { openingBeat, openingCast } from '../../src/app/genesis-opening.js';
import { sceneMoments } from '../../src/app/observation.js';
import { originForSeed } from '../../src/sim/genesis/origin.js';

const seeds = [
  'ogfbmuitc2hr',
  'abc',
  'mild',
  'zquipk1pjryeb',
  'g2-bb8wlj1xr0lf8',
  'g2-wuxraqhnkdbw',
  'g2-y9s9hd1hrqdam',
];
const rows = seeds.map((seed) => {
  const state = createWorld(seed, 8);
  const founders = new Set(openingCast(state).map((b) => b.id));
  const first = state.nextEventId - 1;
  const village = state.economy.villages[0]!;
  const supplies = [village.food, village.wood];
  for (let tick = 0; tick < DAY_TICKS * 28; tick++) stepWorld(state);
  const personal = openingBeat(state, first, founders);
  const firstDayEnd = state.history.filter((e) => e.tick <= DAY_TICKS).at(-1)?.id ?? first;
  const opening =
    personal && personal.tick <= DAY_TICKS
      ? personal
      : openingBeat(state, firstDayEnd, new Set(state.beings.map((b) => b.id)));
  const candidates = sceneMoments(state.history, first, new Set(), true).sort(
    (a, b) => a.id - b.id,
  );
  const recent = candidates.slice(0, 6);
  const counts = Object.fromEntries(
    [...new Set(candidates.map((e) => e.kind))].map((kind) => [
      kind,
      candidates.filter((e) => e.kind === kind).length,
    ]),
  );
  const recovered = state.history.filter(
    (e) => e.kind === 'recovery' && e.detail === 'promise-safety',
  );
  const unearned = recovered.filter((relief) => {
    const cost = state.history.find(
      (e) => relief.context?.includes(e.id) && e.kind === 'sacrifice',
    );
    return (
      !cost ||
      relief.tick - cost.tick < DAY_TICKS ||
      ![cost.actor, cost.target].includes(relief.actor) ||
      ![cost.actor, cost.target].includes(relief.target) ||
      ![relief.scene?.actor, relief.scene?.target].every(
        (b) => b && b.health >= 60 && b.hunger < 45,
      )
    );
  });
  const deaths = state.history.filter((e) => e.kind === 'death');
  if (unearned.length)
    throw new Error(seed + ': promise recovery without preceding costly decision');
  if (deaths.some((e) => !candidates.includes(e)))
    throw new Error(seed + ': missing death in milestone selection');
  if (worldDigest(loadWorld(saveWorld(state))) !== worldDigest(state))
    throw new Error(seed + ': checkpoint drift');
  return {
    seed,
    origin: originForSeed(seed)?.name ?? 'Legacy',
    supplies,
    introducedPersonalDay: personal ? 1 + Math.floor(personal.tick / DAY_TICKS) : null,
    firstOpeningDay: opening ? 1 + Math.floor(opening.tick / DAY_TICKS) : null,
    firstOpeningKind: opening?.kind ?? null,
    firstSixCandidateKinds: recent.map((e) => e.kind),
    promisesInFirstSix: recent.filter((e) => e.kind === 'commitment').length,
    milestoneCounts: counts,
    living: state.beings.filter(alive).length,
    deaths: deaths.length,
    recoveredPromises: recovered.length,
    sacrificeEvents: state.history.filter((e) => e.kind === 'sacrifice').length,
  };
});
if (rows.filter((r) => r.firstOpeningDay !== null && r.firstOpeningDay <= 3).length < 5)
  throw new Error(
    'Fewer than five of seven worlds have a personal opening in the first three days',
  );
if (!rows.some((r) => r.deaths > 0)) throw new Error('Audit fixtures no longer exercise a loss');
process.stdout.write(
  JSON.stringify(
    {
      days: 28,
      note: 'Candidate facts are not a player engagement score. Repetition is a diagnostic, not an automatic failure.',
      rows,
    },
    null,
    2,
  ) + '\n',
);
