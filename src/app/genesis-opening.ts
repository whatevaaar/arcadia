import { originForSeed } from '../sim/genesis/origin.js';
import { historyAfter } from '../sim/genesis/history.js';
import type { Being, GenesisState, HistoryEvent } from '../sim/genesis/model.js';
import { alive } from '../sim/genesis/model.js';
import { HABITS, keepsakeLabel } from '../sim/genesis/personhood.js';
import { GOAL } from '../ui/genesis-strings.js';

/** Choose two contrasting real people, without rolling or changing the simulation. */
export function openingCast(state: GenesisState): Being[] {
  const residents = state.beings.filter(alive);
  const first = residents[0];
  if (!first) return [];
  const contrast = (b: Being) =>
    Number(b.goal !== first.goal) * 2 +
    Number(b.person.habit !== first.person.habit) * 2 +
    Number(b.trait !== first.trait);
  const second = residents.slice(1).sort((a, b) => contrast(b) - contrast(a) || a.id - b.id)[0];
  return second ? [first, second] : [first];
}

export function openingProfile(b: Being): string {
  return (
    HABITS[b.person.habit] +
    '. Quiere ' +
    GOAL[b.goal].toLowerCase() +
    '. Lleva ' +
    keepsakeLabel(b).toLowerCase() +
    '.'
  );
}

export function openingTitle(state: GenesisState): string {
  return originForSeed(state.seed)?.name ?? 'Ocho vidas, un hogar';
}

export function openingPremise(state: GenesisState): string {
  const village = state.economy.villages[0]!;
  const living = state.beings.filter(alive).length;
  const origin = originForSeed(state.seed);
  const stores = origin
    ? `Tienen un fogón, ${village.food} raciones comunes y ${village.wood} de madera.`
    : `Tienen un fogón y ${village.food} raciones comunes.`;
  const stakes = origin
    ? origin.premise
    : 'Tendrán que encontrar alimento, construir un hogar y aprender a convivir.';
  return `${living} habitantes se reúnen en ${village.name}. ${stores} ${stakes}`;
}

/** First meaningful encounter is among the people introduced, not a civic headline. */
export function openingBeat(
  state: GenesisState,
  after: number,
  cast: ReadonlySet<number>,
): HistoryEvent | undefined {
  return historyAfter(state.history, after).find(
    (e) =>
      (cast.has(e.actor) || (e.target !== null && cast.has(e.target))) &&
      ['bond', 'commitment', 'argument', 'refusal', 'sacrifice', 'death'].includes(e.kind),
  );
}
