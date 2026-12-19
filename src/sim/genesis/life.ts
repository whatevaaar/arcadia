import { advancePersonhood } from './personhood.js';
import { latestEvent, record } from './history.js';
import { alive, DAY_TICKS, bound } from './model.js';
import type { GenesisState } from './model.js';
import { advanceCivilization } from './civilization.js';
import { advanceCulture } from './culture.js';
import { advanceStories } from './stories.js';
import { die } from './world.js';
import { advanceEconomy, home } from './economy.js';
import { advanceIntentions } from './agency.js';

/** World time advances independently of observer activity. */
export function stepWorld(state: GenesisState): void {
  state.tick++;
  advanceEconomy(state);
  advanceIntentions(state);
  for (const b of state.beings.filter(alive)) {
    if (state.tick % DAY_TICKS === 0) b.age++;
    if (state.tick % 30 === 0) {
      if (b.goalProgress >= 100) {
        record(state, 'goal', b, null, b.goal, [], latestEvent(state, b.id));
        b.goal = b.goal === 'belong' ? 'provide' : b.goal === 'provide' ? 'discover' : 'belong';
        b.goalProgress = 0;
      }
      b.hunger = bound(b.hunger + (b.age < 12 ? 1.2 : 2.2));
      b.energy = bound(
        b.energy -
          (home(state, b)?.buildings.some((p) => p.kind === 'shelter' && p.status === 'complete')
            ? 0.55
            : 0.8),
      );
      b.social = bound(b.social + 1.2);
      b.mood = bound(b.mood - (b.hunger > 65 ? 1 : 0.18));
      if (b.hunger < 30 && b.health < 100) b.health = bound(b.health + 0.2);
      if (b.hunger >= 100) {
        b.health = bound(b.health - 3);
        if (b.health === 0) die(state, b, 'starvation');
      }
    }
    if (alive(b)) advancePersonhood(state, b);
    if (b.age >= 110) die(state, b, 'age');
  }
  advanceStories(state);
  advanceCulture(state);
  advanceCivilization(state);
}
