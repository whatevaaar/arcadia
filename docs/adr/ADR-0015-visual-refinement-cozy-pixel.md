# ADR-0015: Visual refinement — cozy-pixel renderer, view switcher, cosmetic deterministic terrain, and chronicle follow modes

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** rendering, art-direction, cozy-pixel, terrain, resources, realms, chronicle, follow-modes, determinism, ux, v1-polish
- **Relates to:** ADR-0002 (determinism + seed), ADR-0004 (sim/render seam),
  ADR-0005 (fixed timestep + render interpolation), ADR-0006 (events / narrative
  / Director), ADR-0007 (the individual is the only agent), ADR-0011 (no UI
  framework), ADR-0014 (Phase-4 civilization: polities/settlements/featured arc)

## Context

v1 is feature-complete (Phases 0–4, 210 tests green) but reads as a **scientific
terrarium**: beings are dots, resources are squares, terrain is a grid, realms
are faint circles. The owner wants the **first glance** to be legible and
charismatic — _"entities should be identifiable and have charisma, like
Plaything; resources must look like resources; terrain should be terrain, not a
grid; kingdoms should look like kingdoms"_ — and the chronicle needs **follow
modes** so the narrative does not drown in the firehose.

This is a **visual + UX round only**. The hard constraint: the deterministic sim
and its world hash must stay **byte-identical** (every regression/determinism
test passes unchanged). All new work lives in the **render / UI / read-model /
cosmetic** layers. The "individual is the only agent" (ADR-0007) and determinism
(ADR-0002) invariants are untouched.

The chosen art direction is **cozy pixel** (proxied by
`docs/mockups/cozy-pixel.svg`).

## Decision

### 1. A second renderer behind the seam + a view switcher (Mundo / Datos)

The ADR-0004 `Renderer` seam already allows multiple backends. We add a second
implementation and let the user pick:

- **`CozyPixelRenderer` (`src/render/cozy-pixel-renderer.ts`) — the new primary
  "Mundo" view.** Charismatic pixel-art beings, painted biomes, recognizable
  resources, realms as regions with banner borders and building clusters.
- **`Canvas2DRenderer` — preserved intact as the secondary "Datos" view**, the
  analytical lens (crisp dots, territory gradients, war lines, HUD overlays).

The app (`src/app/app.ts`) constructs both, attaches the active one, and swaps on
demand (`src/app/view.ts` defines `RenderView = 'mundo' | 'datos'`, default
`'mundo'`). Both consume the **same `WorldReadModel`** — only presentation
differs, so determinism is irrelevant to the choice. The existing
**clan/ideology/nation color modes** keep working in both: Datos as before; Mundo
reuses them as body tints (clan fill by default, with a faith emblem; faith or
realm tint under the other modes), and the tint is kept in sync across both
renderers so switching views is seamless.

### 2. Cozy creatures: legibility language + idle life (render-only)

Beings are little creatures with **eyes** and **idle life**:

- **Legibility language** (readable at a glance with hundreds on screen):
  **color = clan**, an **emblem** (a small faith cap + an optional halo for a
  prophet) **= ideology/faith**, **size = age/status** (4 tiers juvenile → young
  → adult → elder), a **crown = realm ruler**. A Director focus ring highlights
  the featured being.
- **Idle animation is render-time only**: a gentle vertical **bob + breathe** and
  a periodic **blink**, driven by the renderer's **own real clock**
  (`performance.now()` captured at `init`), with a **per-being phase** so the
  crowd does not pulse in unison. This is allowed in `src/render/**` (ADR-0004);
  it never reads or writes sim state, so determinism is untouched (ADR-0002). The
  smooth motion between ticks still uses the ADR-0005 interpolation `alpha`.

### 3. Performance: pre-rendered sprite cache + blit

To hold **60fps with hundreds of beings** on Canvas 2D:

- Creature **bodies are pre-rendered to offscreen canvases**, cached by
  **(hue bucket × size tier × facing)** — 24 hue buckets × 4 tiers × 2 facings =
  at most 192 tiny sprites, built lazily on first use and reused across frames.
  Each being is then **one `drawImage` blit** plus a few cheap fills for the live
  overlays (eyes/blink, faith emblem, crown, focus ring) that must vary
  per-being/per-frame.
- **Terrain is painted once** per world to an offscreen canvas (keyed by seed +
  size + zoom) and **blitted each frame** — the expensive biome/prop work does
  not recur.

**Measured/estimated frame cost.** Headless the sim is ~1.2 ms/tick at ~210
beings (ADR-0014), leaving the render budget free. The cozy render path per frame
is: **1 terrain blit** (one `drawImage`) + **~70 resource draws** + **N being
draws** where each being ≈ 1 `drawImage` + ~6 small fills. At N≈300 that is
~300 blits + ~1800 small fills + ~70 resources ≈ well under a 16.6 ms frame on a
laptop GPU-backed 2D context (Canvas `drawImage` of a cached bitmap is cheap). A
`y`-sort of the beings (`O(N log N)`, N≈300) is negligible. The dominant cost is
fills for overlays, bounded and constant-per-being; the sprite cache removes the
per-being body re-rasterisation that would otherwise dominate. If a far heavier
world is ever needed, the ADR-0004 seam still allows a WebGL/PixiJS backend as a
drop-in — not required for v1. **A manual `npm run dev` look is advised** to
confirm feel, since no real browser runs in this environment.

### 4. Cosmetic, deterministic terrain — explicitly NON-gameplay in v1

> **AMENDED by ADR-0017 (Slice 2a, 2026-12-12): terrain is no longer cosmetic.**
> The "terrain is cosmetic / NON-gameplay / never read by the sim / deferred to v2"
> decision below was **superseded**. Terrain is now a deterministic, **sim-readable
> single source of truth** (`src/sim/terrain.ts`): a pure function of the seed
> producing biome **and passability** (land/water) + a reachable-landmass mask. The
> simulation reads it (water is impassable; beings route around it; spawns/resources
> sit on reachable land) and `src/world-cosmetic/terrain.ts` now **re-exports** the
> sim module, so the renderer reads the _same_ map (one source of truth). Terrain
> stays unhashed (pure function of the seed), but the behaviour that reads it changes
> hashed state — an intended baseline move. The historical v1 text is kept below for
> context; see **ADR-0017** for the current decision.

Terrain lives **outside the sim** in `src/world-cosmetic/` (terrain.ts +
palette.ts), so it is **not** under the determinism lint path and is **never**
read by any sim system nor folded into the hashed state.

- It is a **deterministic function of the world seed** via a **forked PRNG**
  (`Rng.fromSeed(seed).fork('terrain-cosmetic-v1')`), so the same seed always
  paints the same map, but forking never perturbs any other seeded stream.
- A coarse **fBm value-noise** elevation + moisture field is classified into
  biomes — **water / coast / meadow / forest / rock** — with an island falloff so
  the world has a coastline. Decorative **props** (trees/rocks/reeds/flowers) are
  scattered by biome. The map is built once per world and blitted.
- The seed reaches the renderer as a **projection-only** `terrainSeed` field on
  the read-model (plain string metadata; not hashed, never read by the sim).
- **Making terrain gameplay-meaningful** (movement cost, biome-driven resource
  placement, naval/terrain tactics) is **explicitly deferred to v2.** In v1 it is
  pure scenery.

### 5. Resources that look like resources; realms that look like realms

All presentation-only, reading existing projected state:

- **Resources**: the single food-node mechanic is rendered as one of three
  **cosmetic varieties** — **berry bush / grain patch / watering hole** — chosen
  deterministically from the node's slot (a projected `resourceLook`, not sim
  state). Each **visibly depletes and regrows** by reading the existing fill
  level (`vitality`): fewer berries, shorter grain, a smaller pond as it is eaten.
- **Realms**: territory is a **filled region** with an **inked banner border**
  (dashed when at war), the **realm name inked above**, the **capital** marked,
  and settlements drawn as a **growing building cluster** (camp → aldea → ciudad,
  1 → 3 → 5 buildings) with a **banner/flag** at aldea+; a sacked settlement
  burns. All from the existing settlement/polity projections (ADR-0014).

### 6. Chronicle follow modes + default = the Director's featured arc

Following everyone at once is good for seeing the process but sinks the
narrative, so the chronicle + camera gain **follow modes** (`src/ui/follow.ts`,
pure projection logic, unit-tested in `tests/follow.test.ts`):

- **Modes:** **Todo** (the firehose), **Civilización** (a polity: its member
  clans' events, its settlements, its wars/schisms), **Linaje/bloodline** (a
  being + its ancestors & descendants, resolved transitively from `Reproduction`
  events' `[parentA, parentB, child]` subjects), **Individuo** (one being's
  personal thread).
- **Clicking any being / realm** (on the map or in the log) **sets the followed
  subject** → the log **filters** to it and the camera **glides to follow** it
  (being position, or realm centroid framed with margin). A pinned header
  **"Siguiendo a \___"** (Spanish) with a **"soltar"** button releases it.
- **Default = the Director's featured arc.** When no subject is manually pinned,
  the app auto-follows the hottest storyline: realm/war-scale arcs → the realm
  (Civilización); individual/clan/faith-scale arcs → the focused being. Todo and
  manual follows are always available.
- **Filtering/following is UI/projection logic only** — it reads the event log +
  derived structures and produces a view; it never mutates sim state. It is
  **unit-tested in isolation**: given an event list + a followed subject the
  correct subset shows, and bloodline resolves ancestors/descendants correctly
  (in-laws and unrelated lines excluded).

### Language (ADR-0001)

All new code/identifiers/comments/docs are **English**; all new end-user UI
strings (view labels, follow-mode labels, "Siguiendo a", "soltar") are **Spanish,
centralized in `src/ui/strings.ts`**. No Spanish literals leak into render/logic
code.

## Consequences

**Positive**

- First glance is charismatic and legible; the owner's goals are met without any
  sim change. The analytical Datos view is preserved for debugging/analysis.
- The sprite cache keeps Canvas 2D within the 60fps budget at hundreds of beings.
- Terrain/resources/realms read as a _place_, not a dashboard, while staying 100%
  cosmetic and reproducible per seed.
- Follow modes make the chronicle a story you can track; the Director's featured
  arc gives a sensible default focus. The follow logic is pure and tested.

**Negative / costs**

- Two renderers to keep in step as the read-model grows (both must handle new
  projection fields). Mitigated: they share the model and the color-mode state.
- The cozy renderer adds offscreen-canvas memory (terrain bitmap + sprite cache).
  Bounded (≤192 small sprites + one terrain canvas); cleared on dispose.
- The read-model grew several **projection-only** fields (ageFrac, juvenile,
  isRuler, isProphet, facing, resourceLook, terrainSeed, featuredArcScale,
  featuredArcSubjectId). These are read-only derivations of existing sim state;
  none are hashed.

**Neutral**

- Terrain is deliberately non-gameplay in v1 (v2 may promote it, ADR-gated).
- The bloodline resolver works over the bounded event ring, so it reflects the
  lineage currently legible in the chronicle — the correct scope for a live feed.

## Determinism check (the hard boundary held)

- No `src/sim/**` or `src/engine/**` mechanic changed. The projection additions
  only **read** existing columns/derived structures and allocate render fields;
  they do not mutate state, so `world.hash()` and the event digest are
  **unchanged**. Confirmed: the full pre-existing determinism/regression suite
  (Phase 0–4) passes **unchanged** (210 tests), plus 8 new follow-logic tests
  (218 total). Lint (incl. the determinism rule), typecheck, Prettier, and
  `vite build` are all green.
- The renderer's animation clock and the camera glide live in `src/render/**` /
  `src/app/**` (allowed), never in the sim. Terrain uses a forked PRNG outside
  the sim and never feeds back.

## Alternatives considered

- **Retheme the existing Canvas2DRenderer in place.** Rejected: it would lose the
  analytical view the owner finds useful ("Datos") and tangle two visual
  languages in one file. Two renderers behind the seam is cleaner (ADR-0004).
- **Gameplay terrain in v1** (biomes affect movement/resources). Rejected for
  this round: it would change the sim and the hash. Deferred to v2, ADR-gated.
- **Per-being fully-live sprite drawing (no cache).** Rejected: re-rasterising a
  detailed body per being per frame does not hold 60fps at hundreds; the
  (hue × tier × facing) cache + blit does.
- **Driving idle animation from sim tick only (no render clock).** Workable (the
  Datos breathing does this) but the cozy blink/bob read better on the real
  clock; since it is render-only it does not affect determinism.
- **A WebGL/PixiJS backend now.** Unnecessary for the v1 budget; the seam keeps
  it available later.
