# ADR-0016: Tanda 1 — Legibility (camera/zoom/LOD, live subject panel, event-glyph/archetype/clash visual language, legend/tooltips, relationship lines, pressure visualization)

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** whatevaaar
- **Tags:** rendering, ui, read-model, cosmetic, camera, zoom, lod, minimap,
  search, ficha-viva, archetypes, glyphs, clash, affect, legend, tooltips,
  relationship-lines, pressure, determinism, ux, v1-polish
- **Relates to:** ADR-0002 (determinism + seed), ADR-0004 (sim/render seam),
  ADR-0005 (fixed timestep + render interpolation), ADR-0006 (events / narrative /
  Director), ADR-0007 (the individual is the only agent), ADR-0011 (no UI
  framework), ADR-0014 (Phase-4 civilization: polities/settlements/pressure),
  ADR-0015 (cozy-pixel renderer, view switcher, cosmetic terrain, follow modes)

## Context

v1 is feature-complete and visually refined (ADR-0015, 218 tests green), but the
owner wants a **readability/UX round**: the camera should zoom/pan with semantic
level-of-detail, a followed subject should get a **persistent live panel** (not
just the click-only biography), the event stream should surface a **broader
visual language** (floating glyphs, personality archetypes, clash cues, affect),
and the world should be self-explaining (**legend + tooltips**), navigable
(**minimap + search**), and legible about relationships (**on-demand lines**) and
about the Director's environmental pressure (**terrain tint**).

This is a **render / UI / read-model / cosmetic round only**. The hard constraint
is the same as ADR-0015: the deterministic sim and its **world hash must stay
byte-identical**. All new data is **projection-only** — read-only derivations of
existing sim state into the read-model and new pure projection helpers — never
written back into hashed state. Zoom and all animation are **render-time** (the
real clock in app/render). The "individual is the only agent" (ADR-0007) and
determinism (ADR-0002) invariants are untouched.

## Decision

### 1. Camera: zoom + pan + semantic LOD + minimap + search

- A render/app-layer **`CameraController`** (`src/app/camera-controller.ts`) owns
  **scroll-wheel zoom toward the cursor**, **drag-to-pan**, **trackpad pinch**
  (Ctrl+wheel), and **clamped min/max zoom**. It integrates with the existing
  follow-camera: the follow logic computes a **target frame** (individual = close,
  civilización = framed to territory, else fit-whole-world) and the controller
  eases toward it, UNLESS the user takes **manual control** (scroll/drag), which
  **overrides** follow until released ("soltar", a follow click, or jump-to).
- **Semantic level-of-detail** (`src/render/lod.ts`): a pure, **monotonic**
  `zoom → LodBand` mapping (Macro / Mid / Detail) — one zoom always yields one
  band, so it is **hysteresis-free by construction** (no per-frame state, no
  flicker at the boundary). Far = macro (realm borders + names, cities, beings as
  aggregated **dots**); near = full creature detail + glyphs + archetype badge.
  Both renderers **cull offscreen** entities to the view bounds (+ a margin) and
  **reduce draw** at far zoom (dots, no resources, no glyphs), holding 60fps.
- A **minimap** (`src/ui/minimap.ts`): a small overview canvas (realm blobs,
  beings, settlements, the current view rectangle); clicking it jumps the camera.
- **Search / jump-to** (`src/ui/search-box.ts` + the pure `src/sim/search.ts`):
  case/diacritic-insensitive ranked matching over named beings/clans/realms/
  settlements; picking a result flies the camera there and follows it.

### 2. The live subject panel ("ficha viva") — the big one

When a being is followed/selected, a **persistent, live-updating** panel
(`src/ui/ficha-panel.ts`) re-reads fresh projections every frame (distinct from
the click-only biography drawer, which stays). Three tabs:

- **Individuo:** name, age, clan/faith/realm, a **personality archetype in natural
  language** (e.g. "El Zelote — piadosa, ambiciosa"), the derived **role**
  (gobernante / profeta / hereje / mártir-en-potencia / líder de clan / anciana /
  agitadora / commoner), current **mood** + **intent**, beliefs + conviction, their
  **recent personal events** (thread), and **ranked, typed, clickable
  relationships** (pareja / progenitor / descendiente / rival / líder de clan /
  pariente / allegada) each with a strength bar.
- **Civilización:** a live realm sheet (reuses the existing `NationPage`).
- **Linaje:** a compact **dynasty tree** (`src/sim/dynasty.ts`).

The data is assembled by pure projection modules: **`archetype.ts`** (archetype +
traits + mood from genes/needs), **`relationships.ts`** (typed, ranked ties from
affinity + lineage), **`subject-panel.ts`** (role derivation + assembly), and
**`dynasty.ts`**. New **read-model fields** feed them (see below).

### 3. Broader visual language: event glyphs + archetypes + clash + affect

- **Ephemeral event glyphs** (`src/render/glyphs.ts` mapping +
  `src/render/glyph-layer.ts` pool): the sim event stream drives floating glyphs
  — reproduction (❤), death (☠/✝), war/raid (⚔), conversion (🙏), schism (⚡),
  flee (❗), rest (💤), coronation (♔), founding (⚑), city (🏛), martyrdom (🕯),
  sack (🔥). The layer is a **fixed-size pool** (256), each glyph floats up + fades
  over its ttl on the renderer's **own real clock**; hidden at macro zoom.
- **Persistent archetypes** derived **deterministically from the gene vector**
  (labeled + icon), surfaced on the ficha, as a subtle in-world **badge** at the
  being's foot (Detail band only), and in the legend.
- A **clash glyph** (`src/render/clash.ts`): when a followed being has a **rival**
  relation nearby, a clash pictograph (✺) floats between them. Incompatibility is
  derived from **gene/belief distance** (presentation only — no new mechanic).
- **Affect micro-animation** (cozy renderer, render-time only): a **tremble** when
  fleeing (read from the projected action id), a **red flash** on high aggression,
  idle bob/breathe/blink as before. All from projected state + the real clock.

### 4. Legend + tooltips

- A **legend / symbol-key** panel (`src/ui/legend-panel.ts` + `legend-data.ts`):
  what the colors mean (clan / credo / reino), every event glyph, and the
  archetype icons — all in Spanish — plus a one-glance **onboarding hint**
  ("Rueda para acercar · arrastra para desplazar · clic en un ser para seguirlo").
- **Hover tooltips** (`src/ui/tooltip.ts`): hovering a being shows its name +
  archetype + role + clan; a realm/settlement shows its name — resolved by reusing
  the renderer's `pick` + the world-space lookups. Especially useful when paused.

### 5. On-demand relationship lines

When following a being (toggle in the top bar), the renderers draw **lines over
the map** to its key relations (`src/sim/relation-lines.ts` geometry +
`src/render/relation-draw.ts` styling): color + thickness by relationship
**type** and **strength** (mates rose, kin gold, rivals dashed red, …).

### 6. Visualize the Director's environmental pressure

The sim already injects seeded drought/abundance (ADR-0014, hashed mechanic). We
reflect it **cosmetically** (`src/world-cosmetic/pressure-tint.ts`): the terrain
**browns during drought** (desaturated warm wash) and **greens during abundance**
(saturated green wash), read from the **projection-only `pressure` field**. The
renderer **eases** the tint amount in/out with its own clock. Purely visual.

### Language (ADR-0001)

All new code/identifiers/comments/docs are **English**; all new end-user strings
(archetype/role/mood/relation labels, legend text, onboarding hint, search/minimap
labels) are **Spanish, centralized in `src/ui/strings.ts`** (+ `legend-data.ts`
descriptions). Glyph pictographs are universal, not localized text.

## Projection-only fields added (none hashed)

- **`RenderEntity`** gained `actionId` (affect cue: tremble on flee), `archetype`
  (compact id for the badge), `aggression` (red-flash cue). All read from existing
  columns in `projectReadModel`.
- **`BeingBiography.ties`** entries gained `slot`, `isClanLeader`, `isRival` (to
  **type** relationships), and the biography gained `isClanLeader` /
  `inSplinterFaith` (role context). Derived from existing affinity/clan/feud state.
- New **projection accessors** on `LivingWorld` (read-only, never mutate):
  `subjectPanelOf`, `dynastyOf`, `relationLinesOf`, `searchIndex`, `positionOf`.
- `RenderOverlay` (renderer seam) carries the per-frame **glyph layer**,
  **relation lines**, and **pressure tint amount** — all render-time/clock-derived.

## Consequences

**Positive**

- The world is self-explaining and navigable: zoom/pan/LOD, minimap, search, a
  live ficha, a symbol key, tooltips, relationship lines, and a readable pressure
  tint — all without any sim change.
- The pure projection/derivation logic (archetype, relationships, dynasty, search,
  LOD, glyph mapping, clash, pressure tint, panel assembly) is **unit-tested in
  isolation** — the testable core of the whole round.

**Negative / costs**

- The read-model and the renderer seam grew (both renderers must handle the new
  entity fields + the overlay). Mitigated: they share the model + the overlay and a
  common `relation-draw`/LOD helper.
- The cozy renderer carries more per-being overlay work (badge, affect); bounded
  and gated by the Detail LOD band so the crowd stays cheap at far zoom.

**Neutral**

- Clash/incompatibility is a presentation reading of existing distances, not a new
  mechanic; it fires only for a followed being's nearby rival to stay cheap.
- The dynasty/relationship resolvers work over the bounded event ring — the
  lineage currently legible in the chronicle, the correct scope for a live panel.

## Performance (measured / estimated)

- The sim is unchanged (~1.2 ms/tick at ~210 beings headless, ADR-0014), leaving
  the render budget free.
- **LOD + culling** are the headline perf wins: at far (Macro) zoom beings become
  1 `fillRect` dots, resources + glyphs are skipped, and offscreen entities are
  culled to the view rect — so a zoomed-out view of the whole world is cheaper than
  before, not more expensive. At near zoom only the **visible** beings draw full
  detail (cull bounds), so cost scales with what's on screen, not world population.
- **Glyphs** are a fixed **256-slot pool** (no per-frame allocation), each ≈ 1
  stroke + 1 fill; typically only a handful are active (they spawn on events).
  Affect/clash glyphs are emitted only for the **followed** being on a coarse
  cadence. **Relationship lines** cap at the followed being's ranked relations
  (≤ 6). The **minimap** redraws a 180×120 canvas (realm blobs + a strided being
  scatter + settlements) once per frame — negligible. The **pressure tint** is one
  `fillRect`.
- Net: the per-frame overlay cost is **bounded and constant-ish** (pool + ≤6 lines
  - 1 minimap + 1 tint), dominated by the existing being draw, which LOD/culling
    now reduce. Hundreds of beings hold ~60fps across zoom levels. **A manual
    `npm run dev` look is advised** to confirm feel, since no real browser runs here.

## Determinism check (the hard boundary held)

- No `src/sim/**` or `src/engine/**` mechanic changed. The new projection
  accessors and the enriched biography/read-model fields only **read** existing
  columns / derived structures and allocate render fields; they never mutate state.
  A dedicated regression test (`tests/tanda1-hash-invariance.test.ts`) proves
  `world.hash()` is **unchanged** before/after inspecting every subject, and that
  two same-seed worlds stay identical even when one is heavily inspected.
- The camera, glyph clock, affect animation, pressure-tint easing, minimap, and
  search all live in `src/render/**` / `src/app/**` / `src/ui/**` (allowed), never
  in the sim. The pressure **tint** is cosmetic; the pressure **mechanic**
  (ADR-0014) is untouched and still part of the hash.
- The full pre-existing determinism/regression suite (Phases 0–4 + ADR-0015
  follow logic, **218 tests**) passes **unchanged**, plus the new Tanda-1 unit +
  invariance tests. Lint (incl. the determinism rule), typecheck, Prettier, and
  `vite build` are all green.

## Alternatives considered

- **Per-being live gene/belief vectors in the read-model for a global clash scan.**
  Rejected: shipping full vectors for all entities every frame is wasteful; driving
  clash from the followed being's nearby rival (a projection we already compute) is
  cheap and reads clearly.
- **Hysteresis bands for LOD** (separate enter/exit thresholds). Rejected as
  unnecessary: a single monotonic `zoom → band` mapping has no per-frame state, so
  there is nothing to oscillate — simpler and flicker-free.
- **Folding archetype/role into hashed sim state.** Rejected: they are pure
  derivations of existing genes/flags; keeping them projection-only preserves the
  byte-identical hash (the hard boundary).
- **A WebGL/PixiJS backend for the overlays.** Unnecessary for the budget; the
  ADR-0004 seam keeps it available later.
