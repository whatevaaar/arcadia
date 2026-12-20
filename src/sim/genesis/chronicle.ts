// A read-only narrative projection. The director privileges changes, never invents a fact.
import { alive, DAY_TICKS } from './model.js';
import type { GenesisState, HistoryEvent, BeingId } from './model.js';
import type { StoryThread } from './stories.js';
import { drought, springFrost } from './stories.js';

export function eventWeight(e: HistoryEvent): number {
  switch (e.kind) {
    case 'law':
    case 'rationing':
    case 'adoption':
    case 'coming-of-age':
    case 'mentorship':
    case 'separation':
    case 'refusal':
    case 'reconciliation':
    case 'change':
    case 'mourning':
      return 85;
    case 'sacrifice':
    case 'observer-ration':
      return 95;
    case 'death':
    case 'schism':
    case 'settled':
      return 100;
    case 'forecast':
    case 'pressure':
    case 'birth':
      return e.detail === 'founder' ? 0 : 85;
    case 'faith':
    case 'departure':
    case 'apostasy':
    case 'breach':
      return 80;
    case 'recovery':
    case 'trade':
    case 'construction':
    case 'argument':
      return 70;
    case 'commitment':
    case 'conversion':
    case 'bond':
    case 'taboo':
    case 'succession':
      return 55;
    case 'discovery':
      return e.detail === 'irrigation' ? 75 : 15;
    case 'help':
      return e.causes.length && e.context !== undefined ? 65 : 20;
    case 'injury':
      return 80;
    default:
      return 10;
  }
}
export const isMilestone = (e: HistoryEvent): boolean => eventWeight(e) >= 70;

export function rankedHistory(
  s: GenesisState,
  focus: ReadonlySet<BeingId> = new Set(),
  limit = 16,
): HistoryEvent[] {
  const score = (e: HistoryEvent) =>
    eventWeight(e) +
    (focus.has(e.actor) || (e.target !== null && focus.has(e.target)) ? 22 : 0) -
    Math.min(35, ((s.tick - e.tick) / DAY_TICKS) * 2);
  const recent = new Set<string>();
  return [...s.history]
    .reverse()
    .filter((e) => {
      if (eventWeight(e) < 50) return false;
      if (e.kind !== 'argument' && e.kind !== 'commitment') return true;
      const key = [e.kind, ...[e.actor, e.target ?? -1].sort((a, b) => a - b), e.detail].join(':');
      if (recent.has(key)) return false;
      recent.add(key);
      return true;
    })
    .sort((a, b) => score(b) - score(a) || b.id - a.id)
    .slice(0, limit)
    .sort((a, b) => b.id - a.id);
}

export function rankedThreads(
  s: GenesisState,
  focus: ReadonlySet<BeingId> = new Set(),
  limit = 4,
): StoryThread[] {
  const score = (t: StoryThread) =>
    storyPriority(t) +
    (focus.has(t.actor) || (t.target !== null && focus.has(t.target)) ? 30 : 0) -
    Math.min(55, ((s.tick - t.lastChecked) / DAY_TICKS) * 4);
  const threads = [...s.director.threads].sort((a, b) => score(b) - score(a) || b.id - a.id);
  const actors = new Set<number>();
  const pairs = new Set<string>();
  const result: StoryThread[] = [];
  for (const t of threads) {
    const pair = [t.kind, ...[t.actor, t.target ?? -1].sort((a, b) => a - b)].join(':');
    if (actors.has(t.actor) || pairs.has(pair)) continue;
    pairs.add(pair);
    result.push(t);
    actors.add(t.actor);
    if (result.length >= limit) break;
  }
  return result;
}

function storyPriority(t: StoryThread): number {
  const base = t.state === 'loss' ? 95 : t.state === 'pressure' || t.state === 'choice' ? 85 : 35;
  if (t.kind === 'hunger') return base + 20;
  if (
    t.kind === 'promise' &&
    ['sacrifice', 'refusal', 'separated', 'death', 'reconciled', 'recovered'].includes(t.outcome)
  )
    return Math.max(base, 70) + 25;
  if (t.outcome === 'schism') return base + 25;
  return base;
}

export interface VillageRisk {
  village: number;
  population: number;
  food: number;
  status: 'safe' | 'watch' | 'critical' | 'abandoned';
  forecastDays: number | null;
  hazard: 'helada' | 'sequía' | null;
}
export function villageRisks(s: GenesisState): VillageRisk[] {
  const day = Math.floor(s.tick / DAY_TICKS) % 24;
  const frost = s.tick < DAY_TICKS * 4 && day >= 2 && springFrost(s);
  const impending = frost ? 4 - day : drought(s) && day >= 7 && day < 12 ? 12 - day : null;
  return s.economy.villages.map((v) => {
    const members = s.beings.filter((b) => alive(b) && b.home === v.id);
    const food = v.food + members.reduce((n, b) => n + b.food, 0);
    const hungry = members.filter((b) => b.hunger >= 72).length;
    return {
      village: v.id,
      population: members.length,
      food,
      forecastDays: impending,
      hazard: impending === null ? null : frost ? 'helada' : 'sequía',
      status:
        members.length === 0
          ? 'abandoned'
          : food < members.length || hungry > members.length / 3
            ? 'critical'
            : food < 2 * members.length || impending !== null
              ? 'watch'
              : 'safe',
    };
  });
}

/** Events with a grounded link to a previous fact. Legacy links are only historical context. */
export function verifiedCauses(s: GenesisState, event: HistoryEvent): HistoryEvent[] {
  if (event.context === undefined) return [];
  return s.history.filter((e) => event.causes.includes(e.id));
}

/** Editorial chronology combines explicitly linked facts with an arc, without inventing causality. */
export function threadTimeline(s: GenesisState, t: StoryThread): HistoryEvent[] {
  const events = s.history.filter((e) => t.events.includes(e.id));
  const origin = events[0];
  const ids = new Set(t.events);
  for (const event of events) for (const id of event.causes) ids.add(id);
  if (origin && t.kind === 'promise') {
    const bond = [...s.history]
      .reverse()
      .find(
        (e) =>
          e.kind === 'bond' &&
          e.id < origin.id &&
          [t.actor, t.target].includes(e.actor) &&
          [t.actor, t.target].includes(e.target),
      );
    if (bond) ids.add(bond.id);
  }
  return s.history.filter((e) => ids.has(e.id)).sort((a, b) => a.id - b.id);
}
/** A compact arc preserves choices and endings before routine status updates.
 * The full timeline stays available; this projection never alters history.
 */
export function threadHighlights(s: GenesisState, t: StoryThread, limit = 5): HistoryEvent[] {
  const timeline = threadTimeline(s, t);
  if (timeline.length <= limit) return timeline;
  const selected = new Set([timeline[0]!.id, timeline.at(-1)!.id]);
  const significance = (e: HistoryEvent) =>
    ['sacrifice', 'refusal', 'reconciliation', 'observer-ration', 'death', 'separation'].includes(
      e.kind,
    )
      ? 200
      : ['pressure', 'recovery', 'request'].includes(e.kind)
        ? 0
        : eventWeight(e);
  const candidates = [...timeline].sort((a, b) => significance(b) - significance(a) || b.id - a.id);
  for (const e of candidates) {
    if (selected.size >= limit) break;
    if (
      ['pressure', 'recovery'].includes(e.kind) &&
      timeline.some(
        (other) => selected.has(other.id) && other.kind === e.kind && other.actor === e.actor,
      )
    )
      continue;
    selected.add(e.id);
  }
  return timeline.filter((e) => selected.has(e.id));
}
export function threadQuestion(t: StoryThread): string | null {
  if (
    t.state === 'loss' ||
    (t.state === 'resolved' && !(t.kind === 'promise' && t.outcome === 'commitment'))
  )
    return null;
  switch (t.kind) {
    case 'separation':
      return '¿Volverán a encontrarse quienes quedaron separados?';
    case 'promise':
      if (t.outcome === 'refusal') return '¿Podrán recuperar la confianza después de la negativa?';
      if (t.outcome === 'separated') return '¿Resistirá su promesa la distancia?';
      if (t.outcome === 'sacrifice') return '¿Podrán sobrevivir al costo de esa decisión?';
      return '¿Podrán cumplir su promesa cuando más importe?';
    case 'hunger':
      return '¿Encontrará alimento antes de perder la salud?';
    case 'rivalry':
      return '¿Podrán reparar su relación?';
    case 'migration':
      return '¿Encontrarán un hogar sin romper sus vínculos?';
    case 'construction':
      return '¿Lograrán terminar la obra?';
    case 'exchange':
      return '¿Llegarán las provisiones?';
    default:
      return null;
  }
}

/** An editorial label for an observed beat. It never claims a stage that did not occur. */
export function beatLabel(event: HistoryEvent, index: number): string {
  if (index === 0) return 'Comienzo';
  if (
    ['death', 'recovery', 'reconciliation', 'construction', 'settled', 'trade', 'breach'].includes(
      event.kind,
    )
  )
    return 'Consecuencia';
  if (
    ['sacrifice', 'refusal', 'observer-ration', 'commitment', 'departure', 'faith'].includes(
      event.kind,
    )
  )
    return 'Decisión';
  if (['pressure', 'argument', 'separation', 'rationing', 'forecast'].includes(event.kind))
    return 'Tensión';
  return 'Cambio';
}
