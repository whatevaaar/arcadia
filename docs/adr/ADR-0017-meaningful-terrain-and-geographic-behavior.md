# ADR-0017: Meaningful terrain + geographic/territorial behavior (Slice 2a — "Geografía y territorio con sentido")

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** whatevaaar
- **Tags:** sim, terrain, passability, geography, territory, movement, utility-ai,
  crowding, migration, carrying-capacity, determinism, baselines, v2-tanda2
- **Relates to:** ADR-0002 (determinism + seed), ADR-0003 (ECS / data over types),
  ADR-0004 (sim/render seam), ADR-0005 (fixed timestep + sub-cadences), ADR-0006
  (events / narrative / Director), ADR-0007 (the individual is the only agent),
  ADR-0014 (Phase-4 civilization: clans/polities/settlements/feuds), ADR-0015
  (cozy-pixel renderer + **cosmetic** terrain — amended below), ADR-0016 (Tanda-1
  legibility)

## Context

Through v1 (ADR-0015) terrain was **purely cosmetic**: a seed-derived biome map the
renderer blitted, never read by the sim, and beings free-roamed through everything —
walking over water, ignoring where they were born, piling into cities with no cost,
and wandering freely into rival ground. The owner made four observations that this
slice turns into real mechanics:

1. **Water is impassable** — beings must route/steer around it.
2. **Home attachment** — a homebody stays near home; the curious/ambitious roam far.
3. **Crowding stresses resources** — cities must have a cost, not only benefits, so
   dense clusters strain their surroundings and shed migrants.
4. **Territorial avoidance** — a being rarely enters a rival clan/realm's territory,
   except the aggressive/loyal or during war/raids.

This is a **real mechanics change** (unlike ADR-0015/0016, which were render-only).
It is expected to **move the regression/world-hash baselines** — that is correct for
Tanda 2. The invariants that must hold are the determinism **properties** (same seed
→ identical hash at tick N; speed/pause hash-invariance), individual-only agency
(ADR-0007), and homeostasis + liveness (no extinction/explosion, nobody permanently
stuck or starved by geometry).

## Decision

### 1. Terrain becomes a deterministic, sim-readable single source of truth

Terrain is promoted from cosmetic to a module the **simulation reads**:
**`src/sim/terrain.ts`**. It is a **pure function of the world seed** producing, at a
tunable cell size (`config.terrainCellSize = 40`):

- a coarse **biome grid** (water / coast / meadow / forest / rock) + elevation, and
- a **passability grid** (1 = land, 0 = water), plus
- a **habitability grid**: 1 only for land cells in the **single largest connected
  land component** (see §2), 0 for water or isolated islets.

It lives under `src/sim/**`, so it is covered by the ADR-0002 determinism lint and
uses **only** the injected seeded `Rng` (forked `'terrain-v2'`) and the deterministic
`simMath` helpers (no `Math.random` / `Date.now` / engine-variant transcendentals;
`Math.hypot` → `simMath.sqrt`). A `TerrainField` wrapper offers allocation-free
world-space queries used on the hot path: `isWater` / `isLand` / `isHabitable`,
`avoidanceVector` (a 3×3 water-gradient for shoreline steering), and
`nearestHabitable` (ring search snapping a point to reachable land).

**The renderer reads the SAME terrain.** `src/world-cosmetic/terrain.ts` is now a thin
re-export shim of `src/sim/terrain.ts`, so the cozy "Mundo" renderer and the
simulation share one generator — the painted map and the simulated map can never
diverge. The seed still reaches the renderer as the projection-only `terrainSeed`
field (ADR-0015); the renderer builds the map at the same cell size the sim uses.

**Hashing.** Because the terrain is a pure function of the seed (same seed → same map
by construction), it is **not folded into the world hash** — but the behaviour that
**reads** it (movement, spawns, leash, crowding, avoidance) **does** change hashed
state. That is the expected, intended baseline move for Tanda 2.

### 2. Reachability / liveness guarantee

Generation is constrained so nobody is trapped by water with no reachable food:

- **Water is capped.** The sea level + an **outer-rim-only** island falloff keep land
  dominant (measured ~80–90% habitable, ~10–19% water across seeds), guaranteeing a
  broad walkable interior rather than a thin atoll.
- **One connected landmass.** A deterministic 4-connected flood fill labels land
  components; only the **largest** is marked habitable. Small ponds/islets are still
  drawn but are never used for placement.
- **Placement on reachable land.** Initial beings, resource nodes, and newborns are
  snapped to the nearest **habitable** cell (`nearestHabitable`). Food is therefore
  always reachable, and no being spawns stranded.
- **The movement invariant** (§3) guarantees a being only ever _stands_ on land, so
  "stay put" is always a safe fallback and nobody walks into an inescapable pocket.

### 3. Passability in movement (route around water; anti-stuck)

Water is impassable: a being never ends a tick on a water cell. The routing is a
**cheap, deterministic, bounded local steering** — no per-being A\* — that holds
hundreds of beings at 60fps:

1. Before stepping, if the being's 3×3 cell neighbourhood contains water, bend the
   heading toward open land by the terrain **avoidance vector** (`waterAvoidStrength`).
2. Integrate the step. If it lands on land, take it.
3. Otherwise try **wall-slides** along X then Y (hug the shoreline).
4. If still blocked, **stay put** and snap the heading to the avoidance direction, so
   next tick the being walks _away_ from the shore — a deterministic anti-stuck /
   anti-oscillation guard that never jitters back into the water.

### 4. Home anchor + temperament-scaled leash

Each being gets a **home anchor = its birthplace** (chosen for being the most local,
individual, lineage-free signal; stored as `homeX`/`homeY` on the `LIFE` component, so
it is part of hashed state and inherited by nobody — purely personal). A utility/
steering term pulls a being toward home when it strays past a **temperament-scaled
leash radius**, reusing existing genes/needs (no parallel system, ADR-0007):

- **Genes dominate** the temperament baseline: low `curiosity`+`ambition` → tight
  leash (**hogareño**); high `curiosity`+`ambition` → the leash barely engages
  (**roamer**). The `belonging` **need** modulates it (feeling unanchored tightens it).
- The leash blends into the `wander`/`socialize` heading only _past_ the (temperament-
  widened) radius, strength rising with how far the being has strayed (clamped). It
  coexists with the Phase-2 clan-cohesion pull (social anchor) — home is the _personal_
  anchor. Measured: homebodies keep a clearly smaller roaming radius than wanderers
  across seeds.

A being that migrates out of a crowded city (§5) **re-anchors** its home outward, so
the leash then draws it to the new, less-crowded ground.

### 5. Crowding → resource stress → migration (local carrying capacity)

A new per-tick system `systemCrowdingAndTerritory` makes dense clusters strain their
land (a local carrying-capacity effect that gives cities a cost):

- **Local density** (neighbours within `crowdingRadius`, via the spatial hash — bounded)
  is compared to a comfort cap `crowdingComfort`. Over-comfort beings:
  - **deplete nearby food nodes extra** (`crowdingDepletion` per over-comfort
    neighbour) — the crowd eats the land faster → scarcity, and
  - take a **safety-need penalty** (`crowdingSafetyPenalty`) — overpacked ground feels
    unsafe.
- A being past `crowdingMigrateThreshold` **re-anchors its home outward** (away from
  the local crowd centroid, snapped to reachable land) on a **seeded** per-being roll
  (a trickle, not a stampede), so the home leash then pulls it away — a legible
  outward migration from a strained city. The outward drift shifts clan centroids,
  which organically fires the existing clan-scoped `ClanMigration` chronicle event
  (the correct narrative grain — no per-being event spam).

Tuned mild so cities still **form and persist** (the Phase-4 settlement/ciudad
acceptance still holds) while visibly straining and shedding migrants.

### 6. Territorial avoidance (legible borders)

A being standing **deep in a rival's territory** is steered out and penalised:

- **"Deep in rival ground"** is a Voronoi-style test (robust to overlapping territory
  blobs): inside a rival clan's radius **and** closer to that rival's heartland than to
  its own clan's. "Rival" = a clan ≠ its own with live feud rivalry; an unaffiliated
  being treats any clan heartland as foreign.
- Such a being is **steered away** from the nearest rival centroid (and toward home)
  during moving actions, and takes a **safety-need penalty** (`territorialSafetyPenalty`)
  so enemy ground reads as unwelcoming.
- **Exceptions:** the **bold** (`aggression`+`loyalty` ≥ `territorialBraveThreshold`)
  and anyone whose realm is in an **active war** ignore the border — they cross for
  raids. Measured: timid beings sit deep in rival ground markedly less often than bold
  ones, and the avoidance roughly halves the rival-incursion rate vs. no avoidance.

### Determinism, cadences, language (ADR-0002/0005/0001)

All new logic is fully seeded/deterministic: ascending-slot iteration, seeded forked
RNG per system (`crowding@<tick>`), `simMath`-only math, no clock. The heavy work is
bounded by the spatial hash and runs each tick at ~1–2 ms for hundreds of beings (the
crowding scan reuses the per-tick grid). Terrain is built once at construction. All
new code/identifiers/comments are **English**; no new user-facing strings were needed
(the outward drift surfaces through the existing Spanish `ClanMigration` grammar).

## Consequences

**Positive**

- The four owner observations are now real, legible mechanics: water is impassable and
  beings visibly route around it; homebodies cluster near home while wanderers range;
  crowded cities strain their land and shed migrants; rival borders are shunned by all
  but the bold. The world reads as a _place with geography_, not a free-roam grid.
- One terrain source of truth: the painted map and the simulated map are identical.
- Liveness is guaranteed by construction (connected landmass + reachable placement +
  the stay-on-land movement invariant), so no permanent stuck/starving beings.

**Negative / costs**

- **Baselines moved** (world hashes, population curves, clan/civilization snapshots) —
  expected. The regression suite asserts determinism _properties_ (same seed → same
  hash; speed/pause invariance) rather than golden constants, so it was regenerated by
  re-running, not by weakening. Behavioural-bound tests (homeostasis, headline arc)
  were re-verified against the new dynamics.
- Terrain is now on the sim hot path (passability queries, crowding scan). Mitigated:
  O(1) grid lookups, bounded 3×3 neighbourhoods, and reuse of the existing per-tick
  spatial hash keep per-tick cost within the 60fps budget.
- Two more things to keep deterministic (home anchor on `LIFE`, seeded migration roll).

**Neutral**

- Terrain is intentionally **not hashed** (pure function of the seed). If a future
  change ever makes terrain depend on sim state, it would need folding into the hash
  (ADR-gated).
- The leash uses the birthplace, not the clan centroid or settlement; those remain the
  _social_ anchors (clan cohesion, settlement density). Re-anchoring on migration keeps
  the personal anchor live.

## Determinism check (the properties held)

- Same seed → **identical** world hash at tick N; **different** seeds diverge; the
  population/realm-count curves are reproducible by seed; **speed/pause hash-invariance**
  holds (1×/2×/4×/8× reach the same hash at the same tick index). Verified by the
  existing property-based regression suite plus the new Slice-2a acceptance tests.
- Headless measurements (multi-thousand-tick runs across seeds): **water occupancy = 0**
  (thousands of samples), homebody roaming radius < wanderer radius, crowded cities
  deplete faster and shed migrants, deep-in-rival-territory presence is rare (~10–20%,
  roughly half the no-avoidance rate) and rarer for the timid than the bold, and
  population stays bounded (no extinction/explosion).

## Alternatives considered

- **Keep terrain cosmetic (status quo).** Rejected: the owner explicitly wants terrain
  and territory to shape behaviour; ADR-0015's "cosmetic" note is amended to point here.
- **Per-being A\* / a full navgrid.** Rejected for v1 budget: local steering + wall-
  slide + anti-stuck is deterministic, O(1) per being, and sufficient on a land-dominant
  island where water is sparse and connected land is guaranteed. A coarse flow field is
  the natural upgrade if far heavier water worlds ever arrive (ADR-gated).
- **Home = clan centroid or settlement.** Rejected as the _primary_ anchor: those are
  social/derived and move; the birthplace is the most individual, stable leash point
  (ADR-0007). Clan cohesion still provides the social pull alongside it.
- **Crowding as a hard cap (block births/kills in dense cells).** Rejected: too blunt
  and collapses cities. A soft local carrying-capacity (extra depletion + safety erosion
  - seeded outward re-anchoring) creates pressure/migration without erasing cities.
- **Territorial avoidance as a hard "cannot enter" wall.** Rejected: unnatural and it
  would freeze borders. A Voronoi-depth penalty + steering (with bold/war exceptions)
  makes borders legible while keeping agency individual and soft.
- **Folding terrain into the world hash.** Unnecessary (pure function of the seed) and
  it would bloat the digest; the behaviour that reads terrain is already hashed.
