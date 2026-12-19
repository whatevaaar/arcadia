import { alive, DAY_TICKS } from './model.js';
import type { Being, GenesisState, HistoryEvent } from './model.js';
import { canWithdraw } from './society.js';
import { record } from './history.js';
import { relevantHungerCause } from './stories.js';

export const OBSERVER_COOLDOWN = DAY_TICKS * 6;
export type RationEligibility = {
  allowed: boolean;
  reason: string;
  remainingDays: number;
  reserves: number;
};
/** A single intervention across all villages per six days. History is the durable budget. */
export function rationEligibility(s: GenesisState, b: Being): RationEligibility {
  const v = s.economy.villages.find((v) => v.id === b.home);
  const reserves = v?.food ?? 0;
  const last = [...s.history].reverse().find((e) => e.kind === 'observer-ration');
  const remainingDays = last
    ? Math.max(0, Math.ceil((last.tick + OBSERVER_COOLDOWN - s.tick) / DAY_TICKS))
    : 0;
  const result = (reason: string, allowed = false): RationEligibility => ({
    allowed,
    reason,
    remainingDays,
    reserves,
  });
  if (!alive(b)) return result('Su historia terminó.');
  if (remainingDays > 0) return result('Podrás intervenir de nuevo en ' + remainingDays + ' días.');
  if (!v || reserves < 1) return result('No queda comida que apartar.');
  if (b.hunger < 65 || b.food > 0)
    return result('Solo puedes ayudar a quien tiene hambre y carece de comida propia.');
  const residents = s.beings.filter((other) => alive(other) && other.home === b.home);
  if (reserves > residents.length)
    return result('La comunidad tiene reservas; deja que decida por sí sola.');
  if (!canWithdraw(v, b))
    return result('La norma de reservas aún no permite retirar una ración para esta persona.');
  if (
    s.civilization.expeditions.some(
      (e) => !e.closed && e.members.includes(b.id) && !e.arrived.includes(b.id),
    )
  )
    return result('Está de viaje y no puede recibir provisiones del asentamiento.');
  return result('Apartar una ración: quedarán ' + (reserves - 1) + ' para la comunidad.', true);
}

/** Read-only options; use the same rule for alerts, choices and commitment. */
export function rationCandidates(s: GenesisState): Being[] {
  if (!s.economy.villages.some((v) => v.food > 0)) return [];
  return s.beings
    .filter((b) => alive(b) && b.hunger >= 65 && b.food === 0 && rationEligibility(s, b).allowed)
    .sort((a, b) => a.health - b.health || b.hunger - a.hunger || a.id - b.id);
}

/** Transfer an existing ration. No new food, forced emotion, healing or guarantee of survival. */
export function reserveRation(s: GenesisState, id: number): HistoryEvent | undefined {
  const b = s.beings.find((b) => b.id === id);
  if (!b || !rationEligibility(s, b).allowed) return undefined;
  const v = s.economy.villages.find((v) => v.id === b.home)!;
  v.food--;
  b.food++;
  const event = record(s, 'observer-ration', b, null, v.name, relevantHungerCause(s, b));
  b.memories.push({ event: event.id, about: null, feeling: 10 });
  return event;
}
