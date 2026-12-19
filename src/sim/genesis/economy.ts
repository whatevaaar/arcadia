import { buildingOrder, canWithdraw, policyOf, roleOf } from './society.js';
import type { Charter } from './society.js';
import { alive, bound, DAY_TICKS, distanceSquared } from './model.js';
import type { Being, GenesisState, Intention, Point } from './model.js';
import { noteHarvest } from './civilization.js';
import { onStoreWithdrawal } from './culture.js';
import { drySeason, frostActive } from './stories.js';
import { record } from './history.js';

export type Resource = 'food' | 'wood';
export type BuildingKind = 'hearth' | 'granary' | 'farm' | 'shelter' | 'hall' | 'workshop';
export interface ResourceSite extends Point {
  id: number;
  kind: Resource;
  amount: number;
  capacity: number;
  building?: number;
}
export interface Building extends Point {
  id: number;
  kind: BuildingKind;
  status: 'planned' | 'complete' | 'ruined';
  labor: number;
  required: number;
  builders: number[];
  created: number;
  completed: number | null;
  event: number | null;
}
export interface Village extends Point {
  id: number;
  name: string;
  food: number;
  wood: number;
  buildings: Building[];
  founded: number;
  abandoned: number | null;
  charter?: Charter;
}
export interface Economy {
  villages: Village[];
  sites: ResourceSite[];
  nextBuildingId: number;
  nextSiteId: number;
  harvestScale?: number;
}
const FOOD_SITES = [
  { x: 275, y: 240 },
  { x: 610, y: 200 },
  { x: 600, y: 420 },
  { x: 300, y: 440 },
];
const WOOD_SITES = [
  { x: 175, y: 175 },
  { x: 780, y: 435 },
  { x: 725, y: 120 },
];
const PROJECTS = [
  { kind: 'granary', wood: 12, labor: 10, x: 45, y: -35 },
  { kind: 'farm', wood: 16, labor: 14, x: -90, y: 50 },
  { kind: 'shelter', wood: 18, labor: 15, x: 45, y: 55 },
  { kind: 'hall', wood: 22, labor: 18, x: -55, y: -60 },
  { kind: 'workshop', wood: 19, labor: 15, x: 95, y: 12 },
] as const;

export function newEconomy(founders = 16): Economy {
  const harvestScale = founders >= 12 ? 1 : Math.max(0.6, founders / 16);
  return {
    harvestScale,
    villages: [
      {
        id: 1,
        name: 'El Claro',
        x: 480,
        y: 320,
        food: Math.ceil(18 * harvestScale),
        wood: 0,
        founded: 0,
        abandoned: null,
        buildings: [
          {
            id: 1,
            kind: 'hearth',
            x: 480,
            y: 320,
            status: 'complete',
            labor: 0,
            required: 0,
            builders: [],
            created: 0,
            completed: 0,
            event: null,
          },
        ],
      },
    ],
    sites: [
      ...FOOD_SITES.map((p, i) => ({
        ...p,
        id: i + 1,
        kind: 'food' as const,
        amount: Math.ceil(22 * harvestScale),
        capacity: Math.ceil(22 * harvestScale),
      })),
      ...WOOD_SITES.map((p, i) => ({
        ...p,
        id: i + 5,
        kind: 'wood' as const,
        amount: 36,
        capacity: 36,
      })),
    ],
    nextBuildingId: 2,
    nextSiteId: 8,
  };
}
export function home(state: GenesisState, being: Being): Village | undefined {
  return state.economy.villages.find((v) => v.id === being.home);
}
export function capacity(village: Village): number {
  return (
    20 +
    48 * village.buildings.filter((b) => b.kind === 'granary' && b.status === 'complete').length
  );
}
export function season(tick: number): 'spring' | 'summer' | 'autumn' | 'winter' {
  return (['spring', 'summer', 'autumn', 'winter'] as const)[
    Math.floor(tick / (DAY_TICKS * 6)) % 4
  ]!;
}
function work(kind: Intention['kind'], p: Point, reason: string, object?: number): Intention {
  return {
    kind,
    point: { x: p.x, y: p.y },
    target: null,
    remaining: kind === 'build' ? 95 : 55,
    reason,
    ...(object === undefined ? {} : { object }),
  };
}
export function nearestSite(
  state: GenesisState,
  b: Being,
  kind: Resource,
): ResourceSite | undefined {
  return state.economy.sites
    .filter(
      (s) =>
        s.kind === kind &&
        s.amount > 0 &&
        (s.building === undefined ||
          state.economy.villages.some((v) =>
            v.buildings.some((b) => b.id === s.building && b.status === 'complete'),
          )),
    )
    .sort((a, c) => distanceSquared(a, b) - distanceSquared(c, b) || a.id - c.id)[0];
}
function nextProject(v: Village) {
  const kind = buildingOrder(v).find(
    (kind) => !v.buildings.some((b) => b.kind === kind && b.status !== 'ruined'),
  );
  return PROJECTS.find((p) => p.kind === kind);
}
export function foodIntention(state: GenesisState, b: Being): Intention {
  const village = home(state, b);
  if (b.food > 0) return work('eat', b, 'hungry');
  if (village && village.food > 0 && canWithdraw(village, b)) return work('eat', village, 'store');
  const spot = nearestSite(state, b, 'food');
  return spot
    ? work('forage', spot, 'hungry', spot.id)
    : village && village.food > 0
      ? work('eat', village, 'store')
      : work('rest', b, 'shortage');
}
export function workIntention(state: GenesisState, b: Being): Intention | null {
  const v = home(state, b);
  if (!v) return null;
  const role = roleOf(state, b);
  if (
    b.wood > 0 ||
    (b.food >= (policyOf(v) === 'mutual-aid' && b.hunger < 42 ? 2 : 3) && v.food < capacity(v))
  )
    return work('deposit', v, 'supply');
  const project = v.buildings.find((p) => p.status === 'planned');
  if (project && b.hunger < 48 && b.energy > 35) return work('build', project, 'build', project.id);
  const pending = nextProject(v);
  if (
    pending &&
    v.wood < pending.wood &&
    b.hunger < 45 &&
    b.energy > 45 &&
    (b.trait === 'steadfast' || b.goal === 'provide' || role === 'builder')
  ) {
    const site = nearestSite(state, b, 'wood');
    if (site) return work('chop', site, 'wood', site.id);
  }
  if (
    v.food < capacity(v) - 2 &&
    b.food < 4 &&
    (b.goal === 'provide' || b.hunger > 36 || role === 'grower')
  ) {
    const site = nearestSite(state, b, 'food');
    if (site) return work('forage', site, 'gather', site.id);
  }
  return null;
}
export function completeWork(state: GenesisState, b: Being, i: Intention): boolean {
  const v = home(state, b);
  if (i.kind === 'eat') {
    if (b.food > 0) {
      b.food--;
      b.hunger = bound(b.hunger - 48);
    } else if (v && v.food > 0 && distanceSquared(b, v) <= 24 ** 2) {
      if (!canWithdraw(v, b)) {
        if (
          !state.history.some(
            (e) => e.kind === 'rationing' && e.actor === b.id && state.tick - e.tick < DAY_TICKS,
          )
        )
          record(state, 'rationing', b, null, v.name, v.charter ? [v.charter.event] : []);
        return true;
      }
      onStoreWithdrawal(state, b);
      v.food--;
      b.hunger = bound(b.hunger - 48);
    }
    return true;
  }
  if (i.kind === 'forage' || i.kind === 'chop') {
    const kind = i.kind === 'forage' ? 'food' : 'wood';
    const site = state.economy.sites.find((s) => s.id === i.object && s.kind === kind);
    if (site && distanceSquared(b, site) <= 24 ** 2) {
      const amount = Math.min(site.amount, kind === 'food' ? 4 - b.food : 4 - b.wood, 3);
      site.amount -= amount;
      b[kind] += amount;
      if (kind === 'food') noteHarvest(state, b, amount, site.building);
      if (kind === 'food' && b.hunger >= 45 && b.food > 0) {
        b.food--;
        b.hunger = bound(b.hunger - 48);
      }
      if (b.goal === 'provide') b.goalProgress = bound(b.goalProgress + amount);
    }
    return true;
  }
  if (i.kind === 'deposit') {
    if (v && distanceSquared(b, v) <= 24 ** 2) {
      const amount = Math.min(Math.max(0, capacity(v) - v.food), Math.max(0, b.food - 1));
      v.food += amount;
      b.food -= amount;
      v.wood += b.wood;
      b.wood = 0;
    }
    return true;
  }
  if (i.kind === 'build') {
    const p = v?.buildings.find((p) => p.id === i.object && p.status === 'planned');
    if (v && p && distanceSquared(b, p) <= 24 ** 2) {
      const workshop = v.buildings.some((b) => b.kind === 'workshop' && b.status === 'complete');
      p.labor = Math.min(
        p.required,
        p.labor + (workshop && roleOf(state, b) === 'builder' ? 2 : 1),
      );
      if (!p.builders.includes(b.id)) p.builders.push(b.id);
      b.energy = bound(b.energy - 8);
      if (p.labor >= p.required) {
        p.status = 'complete';
        p.completed = state.tick;
        p.event = record(
          state,
          'construction',
          b,
          null,
          p.kind,
          p.event === null ? [] : [p.event],
        ).id;
        if (p.kind === 'farm')
          state.economy.sites.push({
            id: state.economy.nextSiteId++,
            kind: 'food',
            x: p.x,
            y: p.y,
            capacity: Math.ceil(42 * (state.economy.harvestScale ?? 1)),
            amount: Math.ceil(18 * (state.economy.harvestScale ?? 1)),
            building: p.id,
          });
      }
    }
    return true;
  }
  return false;
}
export function advanceEconomy(state: GenesisState): void {
  if (state.tick % DAY_TICKS === 0) {
    const winter = season(state.tick) === 'winter';
    const dry = drySeason(state);
    for (const v of state.economy.villages)
      if (v.food > 0)
        v.food = Math.max(
          0,
          v.food -
            Math.ceil(
              v.food *
                (v.buildings.some((p) => p.kind === 'granary' && p.status === 'complete')
                  ? 0.025
                  : 0.1),
            ),
        );
    for (const site of state.economy.sites) {
      if (
        site.building !== undefined &&
        !state.economy.villages.some((v) =>
          v.buildings.some((b) => b.id === site.building && b.status === 'complete'),
        )
      )
        continue;
      if (frostActive(state) && site.kind === 'food' && !site.building) {
        site.amount = Math.max(0, site.amount - 3);
        continue;
      }
      if (dry && site.kind === 'food' && !site.building) {
        site.amount = Math.max(0, site.amount - 5);
        continue;
      }
      const village = state.economy.villages.find((v) =>
        v.buildings.some((b) => b.id === site.building),
      );
      const technology =
        site.building &&
        village &&
        state.civilization.knowledge.some((k) => k.village === village.id)
          ? winter
            ? 2
            : 4
          : 0;
      const natural =
        site.kind === 'wood'
          ? 2
          : winter
            ? site.building
              ? dry
                ? 1
                : 3
              : 0
            : site.building
              ? dry
                ? 4
                : 15
              : 5;
      const yieldScale = site.kind === 'food' ? (state.economy.harvestScale ?? 1) : 1;
      site.amount = Math.min(
        site.capacity,
        site.amount + technology + Math.round(natural * yieldScale),
      );
    }
  }
  if (state.tick % 60 !== 0) return;
  for (const v of state.economy.villages) {
    const members = state.beings.filter((b) => alive(b) && b.home === v.id);
    if (members.length === 0) {
      v.abandoned ??= state.tick;
      continue;
    }
    v.abandoned = null;
    if (v.buildings.some((b) => b.status === 'planned')) continue;
    const project = nextProject(v);
    const builder = members.find(
      (b) => b.age >= 18 && (b.goal === 'provide' || b.trait === 'steadfast'),
    );
    if (!project || !builder || v.wood < project.wood) continue;
    v.wood -= project.wood;
    const event = record(state, 'foundation', builder, null, project.kind);
    v.buildings.push({
      id: state.economy.nextBuildingId++,
      kind: project.kind,
      x: v.x + project.x,
      y: v.y + project.y,
      status: 'planned',
      labor: 0,
      required: project.labor,
      builders: [],
      created: state.tick,
      completed: null,
      event: event.id,
    });
  }
}
export function ruin(village: Village, building: Building): void {
  building.status = 'ruined';
  village.food = Math.min(village.food, capacity(village));
}
