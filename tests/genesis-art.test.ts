import { expect, it, vi } from 'vitest';
import { layoutBeings, landscape } from '../src/render/genesis-art.js';
import { createWorld, worldDigest } from '../src/sim/genesis/world.js';
import { distanceSquared, DAY_TICKS } from '../src/sim/genesis/model.js';
it('declutters a crowd without mutating simulation or moving selected being', () => {
  const s = createWorld('art', 8);
  s.beings.forEach((b) => Object.assign(b, { x: 480, y: 320 }));
  const before = worldDigest(s);
  const layout = layoutBeings(s.beings, 1);
  expect(layout.get(1)).toEqual({ x: 480, y: 320 });
  const points = [...layout.values()];
  expect(
    points.every((p, i) => points.slice(0, i).every((q) => distanceSquared(p, q) >= 27 ** 2)),
  ).toBe(true);
  expect(worldDigest(s)).toBe(before);
  expect(layoutBeings(s.beings, 1)).toEqual(layout);
});
it('weather changes the actual terrain palette across the year', () => {
  const s = createWorld('art', 8);
  expect(landscape(s)).toBe('spring');
  s.tick = DAY_TICKS * 6;
  expect(['summer', 'frost']).toContain(landscape(s));
  s.tick = DAY_TICKS * 21;
  expect(landscape(s)).toBe('winter');
});

it('uses different stable silhouettes and action-dependent poses without mutating a life', async () => {
  const { drawBeing, beingPose } = await import('../src/render/genesis-art.js');
  const s = createWorld('visual', 2);
  const b = s.beings[0]!;
  const art = (subject: typeof b, frame = 0) => {
    const calls: unknown[] = [];
    const ctx = {
      fillStyle: '',
      fillRect(...coords: number[]) {
        calls.push([this.fillStyle, ...coords]);
      },
    };
    drawBeing(ctx as unknown as CanvasRenderingContext2D, subject, 0, 0, 2, frame);
    return JSON.stringify(calls);
  };
  const before = worldDigest(s);
  expect(
    new Set(Array.from({ length: 8 }, (_, appearance) => art({ ...b, appearance }))).size,
  ).toBe(8);
  expect(beingPose({ ...b, hunger: 95 })).toBe('hungry');
  expect(art({ ...b, hunger: 95 })).not.toEqual(art(b));
  expect(art(b, 1)).not.toEqual(art(b, 0));
  expect(worldDigest(s)).toBe(before);
});

it('shows charter changes, prosperity, crisis and individual memorials from facts without modifying the world', async () => {
  const { settlementLook, graveLayout } = await import('../src/render/genesis-settlement-art.js');
  const { die } = await import('../src/sim/genesis/world.js');
  const s = createWorld('place', 4);
  const v = s.economy.villages[0]!;
  const looks = ['commons', 'reserve', 'mutual-aid', 'memory'].map((policy) => {
    v.charter = {
      policy: policy as 'commons' | 'reserve' | 'mutual-aid' | 'memory',
      since: 0,
      event: 1,
    };
    return settlementLook(s, v).roof;
  });
  expect(new Set(looks).size).toBe(4);
  expect(settlementLook(s, v).crisis).toBe(false);
  v.food = 0;
  s.beings.forEach((b) => {
    b.food = 0;
    b.x = 480;
    b.y = 320;
  });
  expect(settlementLook(s, v).crisis).toBe(true);
  s.beings.forEach((b) => die(s, b, 'age'));
  const before = worldDigest(s);
  const graves = graveLayout(s);
  expect(graves.size).toBe(4);
  expect(new Set([...graves.values()].map((p) => JSON.stringify(p))).size).toBe(4);
  expect(settlementLook(s, v).abandoned).toBe(true);
  expect(worldDigest(s)).toBe(before);
});

it('prioritizes non-overlapping map labels and does not move authoritative subjects', async () => {
  const { placeMapLabel } = await import('../src/render/genesis-renderer.js');
  const village = { x: 450, y: 336, w: 90, h: 18 };
  const occupied = [village];
  for (let i = 0; i < 12; i++) {
    const label = placeMapLabel({ x: 480, y: 320 }, 52, occupied);
    if (label) occupied.push(label);
  }
  expect(occupied.length).toBeGreaterThan(2);
  for (let i = 0; i < occupied.length; i++) {
    const a = occupied[i]!;
    for (const b of occupied.slice(0, i))
      expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(
        true,
      );
  }
});
it('settlement in mourning is distinguishable from a living prosperous village and recovers over time', async () => {
  const { die } = await import('../src/sim/genesis/world.js');
  const { villageCondition } = await import('../src/sim/genesis/society.js');
  const { settlementLook } = await import('../src/render/genesis-settlement-art.js');
  const s = createWorld('mourning-map', 4);
  const v = s.economy.villages[0]!;
  s.tick = DAY_TICKS;
  die(s, s.beings[0]!, 'age');
  expect(villageCondition(s, v)).toBe('Aldea en duelo');
  expect(settlementLook(s, v).mourning).toBe(true);
  die(s, s.beings[1]!, 'age');
  expect(villageCondition(s, v)).toBe('Aldea diezmada');
  s.tick += DAY_TICKS * 6;
  expect(settlementLook(s, v).mourning).toBe(false);
  expect(villageCondition(s, v)).toBe('Campamento');
});

it('keeps depopulation visually distinguishable from a prosperous village after harvest returns', async () => {
  const { settlementLook } = await import('../src/render/genesis-settlement-art.js');
  const { die } = await import('../src/sim/genesis/world.js');
  const s = createWorld('empty-square', 8);
  const v = s.economy.villages[0]!;
  for (const b of s.beings.slice(0, 7)) die(s, b, 'starvation');
  s.tick = DAY_TICKS * 14;
  v.food = 60;
  Object.assign(s.beings[7]!, { hunger: 10, food: 2 });
  const look = settlementLook(s, v);
  expect(look.crisis).toBe(false);
  expect(look.mourning).toBe(false);
  expect(look.recovering).toBe(true);
});

it('all map passes are read-only and exercise canvas drawing against a deterministic world', async () => {
  const { GenesisRenderer } = await import('../src/render/genesis-renderer.js');
  const draw = vi.fn();
  const ctx = new Proxy(
    { measureText: (text: string) => ({ width: text.length * 6 }) },
    {
      get(target, prop) {
        return Reflect.get(target, prop) ?? draw;
      },
    },
  );
  const makeCanvas = () => ({
    width: 0,
    height: 0,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ width: 960, height: 640, left: 0, top: 0 }),
  });
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  vi.stubGlobal('document', { createElement: makeCanvas });
  try {
    const state = createWorld('render-readonly', 8);
    const before = worldDigest(state);
    const renderer = new GenesisRenderer(makeCanvas() as unknown as HTMLCanvasElement);
    renderer.setZoom(2);
    renderer.render(state, 1, true);
    renderer.render(state, 2, false, state.economy.villages[0]);
    renderer.pan(18, -8);
    renderer.zoomAt(2.4, { x: 480, y: 320 });
    renderer.render(state, 2, false);
    expect(renderer.pointAt({ clientX: 480, clientY: 320 } as MouseEvent).x).toBeGreaterThan(0);
    renderer.resetView(2);
    expect(draw.mock.calls.length).toBeGreaterThan(100);
    expect(worldDigest(state)).toBe(before);
    expect(renderer.getZoom()).toBe(2);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('draws distinct historical scenes for the event families and details', async () => {
  const { drawScene } = await import('../src/render/genesis-scenes.js');
  const { record } = await import('../src/sim/genesis/history.js');
  const s = createWorld('scene-matrix', 2);
  const base = record(s, 'help', s.beings[0]!, s.beings[1]!, 'food');
  const calls: unknown[] = [];
  const context = {
    fillStyle: '',
    fillRect(this: { fillStyle: string }, ...args: number[]) {
      calls.push([this.fillStyle, ...args]);
    },
  } as unknown as CanvasRenderingContext2D;
  const cases = [
    ['birth', 'child'],
    ['death', 'age'],
    ['mourning', 'memory'],
    ['argument', 'values'],
    ['pressure', 'food'],
    ['forecast', 'frost'],
    ['departure', 'travel'],
    ['settled', 'migration'],
    ['help', 'food'],
    ['help', 'comfort'],
    ['recovery', 'promise-safety'],
    ['refusal', 'last-ration'],
    ['observer-ration', 'food'],
    ['reconciliation', 'repair'],
    ['foundation', 'farm'],
    ['construction', 'farm'],
    ['foundation', 'hall'],
    ['construction', 'hall'],
    ['faith', 'remembrance'],
    ['succession', 'coordinator'],
    ['council', 'vote'],
    ['law', 'reserve'],
    ['law', 'memory'],
    ['law', 'commons'],
  ] as const;
  const signatures = cases.map(([kind, detail]) => {
    calls.length = 0;
    drawScene(context, { ...base, kind, detail });
    expect(calls.length).toBeGreaterThan(20);
    return JSON.stringify(calls);
  });
  expect(new Set(signatures).size).toBeGreaterThan(15);
  const before = worldDigest(s);
  drawScene(context, base);
  expect(worldDigest(s)).toBe(before);
});

it('renders every building kind, ruin, construction and winter palette', async () => {
  const { paintBuilding } = await import('../src/render/genesis-art.js');
  const s = createWorld('buildings', 8);
  const village = s.economy.villages[0]!;
  const building = village.buildings[0]!;
  const calls: unknown[] = [];
  const context = {
    fillStyle: '',
    fillRect(this: { fillStyle: string }, ...args: number[]) {
      calls.push([this.fillStyle, ...args]);
    },
  } as unknown as CanvasRenderingContext2D;
  const kinds = ['hearth', 'farm', 'granary', 'shelter', 'hall', 'workshop'] as const;
  const signatures = kinds.map((kind) => {
    calls.length = 0;
    paintBuilding(context, s, village, { ...building, kind });
    return JSON.stringify(calls);
  });
  expect(new Set(signatures).size).toBe(kinds.length);
  s.tick = DAY_TICKS * 21;
  for (const kind of kinds)
    for (const status of ['complete', 'planned', 'ruined'] as const) {
      calls.length = 0;
      paintBuilding(
        context,
        s,
        village,
        { ...building, kind, status, labor: 2, required: 4 },
        { roof: '#ffeecc', trim: '#ddddcc', crisis: true, abandoned: true, recovering: true },
      );
      expect(calls.length).toBeGreaterThan(3);
    }
});

it('preserves ordered pixel commands across inherited looks, poses and animation frames', async () => {
  const { createHash } = await import('node:crypto');
  const { drawBeing } = await import('../src/render/genesis-art.js');
  const being = createWorld('pixel-contract', 2).beings[0]!;
  const poses = [
    'sleep',
    'grief',
    'hungry',
    'offer',
    'work',
    'play',
    'travel',
    'calm',
    'quiet',
    'warm',
    'craft',
  ] as const;
  const results = poses.map((pose) => {
    const hash = createHash('sha256');
    const ctx = {
      fillStyle: '',
      fillRect(...coords: number[]) {
        hash.update(JSON.stringify([this.fillStyle, ...coords]));
      },
    };
    for (let appearance = 0; appearance < 8; appearance++)
      for (let frame = 0; frame < 4; frame++)
        for (const age of [2, 8, 15, 40, 81])
          for (const mood of [20, 50, 80]) {
            const subject = {
              ...being,
              appearance,
              hue: (appearance + frame) % 8,
              age,
              mood,
              wood: frame % 2,
              intention: {
                kind:
                  frame === 0
                    ? ('eat' as const)
                    : frame === 1
                      ? ('forage' as const)
                      : ('chop' as const),
                point: being,
                target: null,
                remaining: 0,
                reason: 'fixture',
              },
              person: { ...being.person, keepsake: (appearance + frame * 2) % 8 },
            };
            drawBeing(
              ctx as unknown as CanvasRenderingContext2D,
              subject,
              3.7,
              6.4,
              1.8,
              frame,
              pose,
            );
          }
    return [pose, hash.digest('hex')];
  });
  expect(results).toMatchInlineSnapshot(`
    [
      [
        "sleep",
        "6fa3ffa95fcfcb7ee1d10614e8d7e35fd00472a4fdb7af4015d550257bec30b9",
      ],
      [
        "grief",
        "f13a26eca8373da7b59e09cb396ca64f2e90e56ca0c56d31d82824c044756dae",
      ],
      [
        "hungry",
        "df038050e36872a8bca1a4c5ee6d83cc2e1c628838f9a1efe5e443ccf6346c7f",
      ],
      [
        "offer",
        "fe5ddccd4f4a0e3792324cdf7d5fe86bd558fe6d77100d829c52e033eb0b83bf",
      ],
      [
        "work",
        "d10cd264a168b3402fb4f203979c86198e3ff3bf5762190dc08c8bcf13354d78",
      ],
      [
        "play",
        "2878ee9c5c652fea4ed7e512202edb5baadf6222efb151a8030a7d6f593e3d45",
      ],
      [
        "travel",
        "340fa9c3becbaa7ced9d9010c584654b457599afb7a1fea368a17db155c1cc14",
      ],
      [
        "calm",
        "377d42d24842d217a97b67f4df555c48057540980c52fbf82691cbe0fc808853",
      ],
      [
        "quiet",
        "b65de4003314ad21f26772f1c5d27648a7e33d3d11635f3153a8296a7cfb95de",
      ],
      [
        "warm",
        "240332201e0b667a59bd604ba8f3909fc7288020ff135038731087d05a573730",
      ],
      [
        "craft",
        "14c83c850d9bf583ae9c57a46da9d32234c1f02e30897bff7771d6210ac96d89",
      ],
    ]
  `);
});

it('relocates a settlement label when a resident occupies its preferred position', async () => {
  const { placeVillageLabel } = await import('../src/render/genesis-renderer.js');
  const pos = { x: 480, y: 320 };
  const preferred = placeVillageLabel(pos, 100, [])!;
  expect(preferred.y).toBe(268);
  const resident = { x: 460, y: 250, w: 40, h: 45 };
  const moved = placeVillageLabel(pos, 100, [resident])!;
  expect(moved).toBeDefined();
  expect(moved).not.toEqual(preferred);
  expect(
    moved.x + moved.w + 2 <= resident.x ||
      resident.x + resident.w + 2 <= moved.x ||
      moved.y + moved.h + 2 <= resident.y ||
      resident.y + resident.h + 2 <= moved.y,
  ).toBe(true);
});
