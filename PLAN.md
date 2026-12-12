# Arcadia — Milestone Plan (v1, Phases 0–4)

> Scope: this plan covers v1 as defined in `arcadia-prompt.md` — Phases 0 through 4,
> including the civilizational/conflict layer and the Director. It is the executable
> roadmap for the implementation runs that follow the approved ADRs.
>
> **Governing rules (apply to every phase):**
> - **Determinism is law** (ADR-0002): all randomness via the injected seeded PRNG; the
>   ESLint determinism ban must pass. No `Math.random()` / `Date.now()` / real clock in
>   `src/sim/**` or `src/engine/**`.
> - **Sim/render separation** (ADR-0004) and **fixed timestep** (ADR-0005) are never
>   violated.
> - **The individual is the only agent** (ADR-0007): macro structures are derived views.
> - **ECS / data over types** (ADR-0003).
> - **Language** (ADR-0001): code + technical docs (ADR/README/PLAN) in **English**; all
>   user-facing/in-world text in **Spanish**, centralized in the grammar/strings module.
> - **Narrative wins** (guiding principle): when sim fidelity and narrative legibility
>   conflict, narrative wins. ~60% of effort is Director + chronicle.
> - **Process** (brief §Proceso): implement **phase by phase**; at the end of each phase
>   regression tests green + lint green, then **stop for review**. **Never commit
>   autonomously.** Create a new ADR for any new architectural decision; never violate an
>   ADR silently.
> - **Tests**: given a seed, the world-state hash (and metrics like the population curve)
>   at tick N is stable. Unit tests on PRNG, utility-AI, opinion dynamics, community
>   detection. **No visual-output tests.**
>
> **Definition of Done (every phase):**
> 1. All phase tasks complete. 2. `tsc --noEmit` clean. 3. ESLint (incl. determinism rule)
> clean with `--max-warnings 0`. 4. Prettier check clean. 5. Vitest green, including the
> seed→hash regression test(s) for this phase. 6. No ADR violated; any new decision has an
> ADR. 7. Stop and request human review.

---

## Phase 0 · Foundations

**Goal:** a deterministic, testable skeleton: Vite/TS project, lint+test gating, seeded
PRNG, fixed-timestep loop decoupled from render (Canvas 2D behind `Renderer`), minimal ECS,
lifecycle contract, seed in URL, observer controls.

### Tasks
0.1 Scaffold Vite + TypeScript (strict) project per ADR-0001 (`tsconfig` strict flags,
    `package.json` with `"license": "AGPL-3.0-or-later"`). Commit layout: `src/sim/`,
    `src/engine/`, `src/render/`, `src/ui/`, `src/narrative/`, `tests/`.
0.2 Set up ESLint (flat config) + Prettier with CI gating; wire `tsc --noEmit`, `eslint
    --max-warnings 0`, `prettier --check`, `vitest run` into a single CI workflow (and
    `npm run verify` locally). No GitHub remote operations in planning runs; CI config file
    is committed but pushing is a later, human-approved step.
0.3 Implement the **determinism ESLint rule** (ADR-0002): ban `Math.random`, `Date.now`,
    `new Date()`, `performance.now`, `crypto.getRandomValues`, engine-variant transcendentals
    in `src/sim/**` and `src/engine/**`; allow in `src/render/**` and `src/ui/**`. Add a
    failing-fixture test proving the rule fires.
0.4 Implement the **PRNG module** (ADR-0002): SFC32 core, xmur3 seeding, `nextFloat/nextInt/
    nextRange/pick/shuffle/nextGaussian/fork(label)`. Inject, never singleton.
0.5 Implement the **minimal ECS** (ADR-0003): entity table with generations + free-list,
    SoA component columns (typed arrays for hot numeric data), bitmask query, deterministic
    system scheduler, `hashWorld(state)` stable digest.
0.6 Implement the **fixed-timestep accumulator loop** (ADR-0005): `FIXED_DT` constant,
    accumulator, prev/current snapshot for interpolation, spiral-of-death clamp, per-frame
    max-ticks cap, speed multiplier (1×/2×/4×/8×), pause, dev "step one tick".
0.7 Implement the **`Renderer` interface + `Canvas2DRenderer`** (ADR-0004): full-screen
    canvas, camera transform, draw placeholder entities with interpolation, `pick()`
    hit-testing, `resize`, `dispose`. Define the `WorldReadModel` projection.
0.8 Implement the **lifecycle contract** (`init/update/render/dispose`) across sim, renderer,
    UI, and app orchestrator; "new world" tears down and re-inits from a new seed.
0.9 **Seed in URL** (`?seed=`): parse on load; default to a seeded-random seed string if
    absent; "copy world" copies the URL; "new world" generates a new seed and re-inits.
0.10 **Top bar / controls (stub)**: new-world, pause, speed, and a seed display. Minimal
    styling ("scientific terrarium": dark bg, clean type). Spanish UI strings via the
    strings module stub.

### Acceptance criteria
- **Same seed → same state hash at tick N** (the canonical Phase 0 regression test).
- Loop runs decoupled from render; changing speed/pausing/frame-rate does **not** change the
  state hash at a given tick index (ADR-0005 guarantee), verified by test.
- CI gating works: a deliberate `Math.random()` in `src/sim` fails lint; a type error fails
  build; a formatting error fails `prettier --check`.
- PRNG unit tests pass (known-vector reproducibility, `fork` stream independence).
- `?seed=` round-trips: loading a copied URL reproduces the same world.

---

## Phase 1 · Life — **IMPLEMENTED** ✅

**Goal:** living beings with genes, needs, aging, health, memory, and generated names;
a 2D world with regenerating resources and carrying capacity; utility-AI action selection;
birth/death; click-to-biography; basic Spanish chronicle; the Director in minimal form.

> **Status (2026-12-11):** all Phase-1 tasks (1.1–1.10) done; acceptance criteria met.
> `npm run verify` green (format + lint incl. determinism rule + typecheck + 90 Vitest tests,
> up from 35). The default scene is now `LivingWorld` (`src/sim/living-world.ts`); the
> Phase-0 `SmokeWorld` is retained only for its loop/ECS/speed-invariance regression tests.
> Key new modules: `src/engine/sim-math.ts` (deterministic transcendentals + `nextGaussian`),
> `src/sim/{config,genes,components,spatial-hash,events,culturegen,utility-ai,director,
> biography,living-world}.ts`, `src/narrative/{grammar,templates,morphology,chronicler}.ts`,
> `src/ui/{chronicle-panel,biography-drawer}.ts`. ADR-0002 gained a Phase-1 note on `simMath`.
> Tuned demo knobs (see `src/sim/config.ts`): 120 initial beings, 1200×800 world, 70 food
> nodes, carrying capacity 320 — population oscillates ~230–320 over 24k ticks headless.

### Tasks
1.1 **Being components** (ECS data): genes (aggression, curiosity, piety, sociability,
    ambition, loyalty); needs (hunger, rest, safety, reproduction, belonging, status);
    age/lifespan, health, memory store, name, culture id, position/velocity.
1.2 **World & resources**: 2D space, resource field that regenerates, carrying capacity;
    spatial grid/hash for neighborhood queries (performance budget).
1.3 **Utility-AI** (ADR-0003 data-driven): registered considerations + actions (forage, eat,
    rest, flee, seek mate, reproduce with inheritance+mutation, socialize, wander). Action
    chosen by scoring; all stochastic tie-breaks via injected RNG. Unit-tested.
1.4 **Life cycle**: birth (inheritance + seeded mutation of genes), death (age/health/
    starvation/predation-ready hooks), need dynamics over time.
1.5 **Culturegen v1** (ADR-0006): per-culture phonology → being names (deterministic from
    seed/lineage).
1.6 **Event taxonomy v1 + event log** (ADR-0006): birth, death, milestone events as
    structured records in the hashed, ordered log.
1.7 **Chronicle grammar v1** (ADR-0006): in-house Tracery-like expander + Spanish templates
    for Phase-1 event kinds, with variation and basic Spanish morphology helpers. Live feed
    panel (scrolling) in Spanish.
1.8 **Click → biography**: `pick()` selects a being; show its biography (birth, lineage,
    genes, needs, deeds) in Spanish.
1.9 **Director (minimal)** (ADR-0006): salience scoring; highlight the most interesting
    being/thread (camera hint + chronicle emphasis).
1.10 **Rendering**: beings as small shapes with micro-animation (breathe/move); size =
    age/status; resource field visualized.

### Acceptance criteria
- The world runs for **minutes without going extinct or exploding**; population **oscillates**.
- **Population curve is reproducible by seed** (regression test on the curve/metrics at tick N,
  in addition to the state hash).
- Utility-AI unit tests pass (given state X, action scores/choice are as expected and
  deterministic).
- Clicking a being shows a coherent Spanish biography; the live chronicle reads as evocative
  Spanish (not robotic) for births/deaths/milestones.
- Determinism preserved end-to-end (same seed → same hash at tick N with life systems active).

---

## Phase 2 · Society — **IMPLEMENTED** ✅

**Goal:** affinity graph → community detection → named clans (derived views) with color and
territory; clan behaviors; clan pages in chronicles.

> **Status (2026-12-11):** all Phase-2 tasks (2.1–2.6) done; acceptance criteria met.
> `npm run verify` green (format + lint incl. determinism rule + typecheck + **121** Vitest
> tests, up from 90). New modules: `src/sim/{affinity,community,society,clan-saga}.ts`,
> `src/ui/clan-saga-drawer.ts`; extended `events`, `config`, `director`, `living-world`,
> `culturegen` (clan names), `read-model`, the Canvas2D renderer (clan territories/labels),
> `biography(-drawer)` (clan + ties), `controls`/`strings` (clan count), and the chronicle
> grammar (Spanish clan/feud events). New ADR-0012 records the concrete Phase-2 decisions.
> **Algorithm:** in-house **deterministic Leiden** (Louvain fallback not needed, ADR-0009).
> **Measured dynamics** (headless, several seeds, pop ~230-280): **7–11 clans** coexist
> (avg ~8-9); **16–19 clan identities persist ≥1 min**, max lifetimes several minutes; the
> partition is non-trivial (largest clan < 90% of pop, never all singletons). **Tuned knobs**
> (`src/sim/config.ts`): affinityCadence 30, clanCadence 150, maxTiesPerBeing 10, socialRadius
> 90, clanResolution 1.25, clanMinSize 5, clanContinuityJaccard 0.3, affinityRetain 0.985.
> Determinism, sim/render separation and speed/pause hash-invariance all preserved; clan +
> affinity state folded into the world hash.

### Tasks
2.1 **Affinity graph**: edges from proximity + gene similarity + shared memory; built over
    the spatial grid to bound O(n²) cost; deterministic edge ordering.
2.2 **Community detection** → clans. **Decision (to be fixed in a Phase-2 ADR):** use the
    **Leiden algorithm** (improves on Louvain: guarantees well-connected communities, more
    stable) with a deterministic, seeded tie-break and fixed iteration order. If Leiden's
    complexity proves unjustified at this scale, fall back to deterministic **Louvain**. This
    choice is ADR-gated because it affects reproducibility and must be justified.
2.3 **Clan as derived view** (ADR-0007): id + membership + aggregate attributes (name via
    culturegen, color, territory/centroid, aggregate stance). Recomputed on a throttled
    cadence (every N ticks).
2.4 **Identity continuity** (ADR-0007): match clans across recomputation by membership
    overlap (Jaccard threshold); carry id/name/color forward; emit clan birth/merge/split/
    dissolution events.
2.5 **Clan behaviors**: individual utility-AI conditioned on clan membership → cooperation,
    resource sharing (still individual actions reading derived signals, ADR-0007).
2.6 **Chronicle: clan pages (saga)** and clan-formation grammar; clan tag clickable →
    clan page; beings colored by clan hue in render.

### Acceptance criteria
- **Distinguishable clans emerge, persist, and dissolve** over time.
- A clan's **saga reads coherently** (formation, notable members, growth/decline, dissolution).
- **Community detection unit tests** pass (on fixed synthetic graphs, deterministic
  membership output).
- Clan identity continuity is stable across recomputation (no spurious churn of ids; events
  fire on real births/merges/splits/dissolutions).
- Determinism preserved (same seed → same clans at tick N).

---

## Phase 3 · Beliefs — **IMPLEMENTED** ✅

**Goal:** beliefs as vectors spread by bounded-confidence dynamics; schisms past a distance
threshold; prophets/heretics from gene extremes + events; ideology pages.

> **Status (2026-12-11):** all Phase-3 tasks (3.1–3.6) done; acceptance criteria met.
> `npm run verify` green (format + lint incl. determinism rule + typecheck + **162** Vitest
> tests, up from 121). **New ADR-0013** records the concrete Phase-3 decisions (belief axes,
> Deffuant–Weisbuch transmission, ideologies as DERIVED density clusters — NOT Leiden; Leiden
> stays for clans). **Belief axes (4):** communalism↔individualism, tradition↔change,
> austerity↔indulgence, militance↔pacifism, each [0,1] (named pole high), + a gene-influenced
> `conviction`/zeal scalar. New modules: `src/sim/{beliefs-axes,beliefs,ideology,ideology-page}.ts`,
> `src/ui/{ideology-drawer,ideology-legend}.ts`; extended `components` (BELIEF), `config`,
> `events`, `culturegen` (ideology names), `director` (faith drama + `pickIdeologicalThread`),
> `living-world` (DW transmission + ideology recompute + martyrdom), `read-model`, the Canvas2D
> renderer (ideology ring + color-by toggle), `biography(-drawer)`, `controls`/`strings`, the
> chronicle grammar (Spanish faith events + derived dogma tenets), and `app` (drawer/legend/
> toggle wiring).
> **Transmission:** in-house deterministic **Deffuant–Weisbuch** (ADR-0010) on a sub-cadence,
> pairwise along affinity/proximity ties (crosses clans → ideology ≠ clan), with optional
> high-conviction divergence (polarization). **Clustering:** deterministic single-link density
> clustering in 4-D belief space (ADR-0013), high-conviction beings anchor clusters (prophets).
> **Tuned knobs** (`src/sim/config.ts`): beliefCadence 45, ideologyCadence 240,
> beliefInteractionRate 0.22, confidenceThreshold 0.34, beliefMu 0.12, repulsionThreshold 0.95,
> beliefRepulsion 0.015, ideologyClusterRadius 0.33, ideologyMinSize 7,
> ideologyContinuityJaccard 0.28, schismVariance 0.1, martyrSalienceThreshold 4.2.
> **Measured dynamics** (headless, several seeds, ~12k ticks, pop ~240-280): **~6-9 ideologies**
> coexist on average (range 1-17 transiently), **8-15 faith identities persist ≥2k ticks**,
> dominant-faith share swings 0.6-1.0 (not permanent monoculture), schisms + prophets fire
> regularly (dozens per run), martyrs occur on notable deaths. **Cross-cutting is pervasive:**
> nearly every clan is religiously mixed (clans span 2+ faiths). Determinism, sim/render
> separation and speed/pause hash-invariance all preserved; belief + ideology state folded into
> the world hash.

### Tasks
3.1 **Belief object**: a belief is a vector; beings hold belief state. **Decision (fix in a
    Phase-3 ADR):** opinion dynamics model = **Deffuant–Weisbuch** for pairwise interactions
    (natural fit for individual-to-individual transmission on the affinity graph) with a
    bounded-confidence threshold; **Hegselmann–Krause** considered as the group-averaging
    alternative. Choice justified in the ADR (Deffuant preferred for its agent-pairwise,
    event-driven nature and cheaper incremental updates).
3.2 **Transmission**: beliefs spread along affinity/interaction edges via bounded-confidence
    updates (only converge when within threshold), all seeded/deterministic.
3.3 **Schism**: when intra-group belief distance exceeds a threshold, split the belief
    cluster; emit schism events.
3.4 **Ideology as derived view** (ADR-0007): clusters in belief space → named ideologies
    (culturegen for ideology/god names), aggregate dogma = member belief summary.
3.5 **Prophets/heretics**: emerge from gene extremes (piety/ambition) + triggering events;
    martyr memory → religion formation (faith-founding event).
3.6 **Chronicle: ideology pages** (dogmas, schisms) + grammar for conversion, schism,
    faith-founding; ideology mark on beings in render.

### Acceptance criteria
- **Ideologies form, spread, and schism on an observable time scale.**
- **Opinion-dynamics unit tests** pass (convergence within threshold, no convergence outside
  it, schism triggers at the configured distance; deterministic).
- Prophets/heretics and martyr→religion arcs appear and are narrated coherently in Spanish.
- Determinism preserved (same seed → same belief landscape at tick N).

---

## Phase 4 · Civilization & conflict (+ full Director) — **IMPLEMENTED** ✅ (v1 complete)

**Goal:** clans federate into nations; settlements/cities by density; conflict from resource
scarcity or ideological distance between neighboring polities → raids/war; deaths/heroes/
martyrs feed the chronicle; the full Director reliably surfaces a dramatic arc per session.

> **Status (2026-12-11):** all Phase-4 tasks (4.1–4.8) done; acceptance criteria met. v1 is
> COMPLETE. `npm run verify` green (format + lint incl. determinism rule + typecheck + **210**
> Vitest tests, up from 162). **New ADR-0014** records the concrete Phase-4 decisions
> (federation = thresholded union-find over tunable clan alliances; settlements = local-maximum
> density blobs with camp→aldea→ciudad tiers; war triggers = scarcity + faith distance + feud
> with tunable weights; full Director = featured-arc selection + presentation-only pacing +
> seeded drought/abundance pressure). **New modules:** `src/sim/{polity,settlement,war,nation-page,
> settlement-page}.ts`; `src/ui/{nation-drawer,settlement-drawer}.ts`; extended `director`
> (`selectFeaturedArc`/`pacingSuggestion`/`decidePressure`), `config`, `events`, `culturegen`
> (polity/settlement names), `living-world` (polity/settlement/war systems + war hostilities +
> seeded pressure + pages), `read-model`, the Canvas2D renderer (realm borders+banners,
> settlement/city markers, war indicators, color-by-nation), `controls`/`strings` (realm count +
> featured headline + pressure badge), `biography`/`clan-saga`/`ideology-page` (+ realm links),
> and the chronicle grammar (Spanish polity/settlement/war events). **New tests:**
> `tests/{polity,settlement,war,civilization-regression}.test.ts` + Director Phase-4 units.
> **Tuned knobs** (`src/sim/config.ts`): polityCadence 450, polityAllianceThreshold 0.5,
> polityMinClans 2, polityContinuityJaccard 0.25, alliance weights (faith 0.5 / affinity 0.35 /
> rival 0.3 / proximity 0.45), clanNeighbourDistance 340; settlementCadence 300,
> settlementMinDensity 8, aldea 4/13, ciudad 10/20; warCadence 150, war weights (scarcity 0.55 /
> ideology 0.7 / feud 0.85), tension gain 0.7, thresholds border 0.5 / raid 1.1 / war 1.8,
> exhaustion 16, victory ratio 1.7, polityNeighbourDistance 680, warSackChance 0.35; Director
> pressure gap 2400 / stagnation 0.26 / chance 0.6 / duration 1500 (drought ×0.35, abundance ×2.2).
> **Measured macro dynamics** (headless, 7+ seeds, ~13–18k ticks, pop ~250–290): every seed
> federates **≥1 realm within ~450 ticks**, grows **≥1 ciudad within ~3–4k ticks**, and declares
> **≥1 war that resolves** (victory/exhaustion/peace), with raids, heroes, and sackings. Example
> arc (seed "demo-4"): the realm **Hasaehaern** goes to war with **Trokmialfek** (@t1650) and wins
> by exhaustion then victory, sacking settlements, while cities **Feshzio** and **Rindti** rise.
> Determinism, sim/render separation, and speed/pause hash-invariance all preserved; polity/
> settlement/war state + seeded pressure folded into the world hash. Headless perf ~1.2 ms/tick at
> ~210 beings — ample 60fps headroom.

### Tasks
4.1 **Settlements/cities** (derived by density, ADR-0007): spatial clustering of individuals →
    settlements; densest = city/capital.
4.2 **Nations** (derived federation of clans, ADR-0007): meta-community over the clan graph;
    nation = name/banner/capital; identity continuity like clans.
4.3 **Conflict system**: neighboring polities; trigger on **resource scarcity** OR
    **ideological distance** beyond thresholds → raids/war, modeled as individual hostile
    actions reading derived signals (ADR-0007). Produce deaths, heroes, martyrs.
4.4 **Full Director** (ADR-0006): dramatic-potential scoring of threads (rising leader,
    cross-clan forbidden love, heretic, last survivor, impending war, rise-and-fall); camera
    focus + chronicle emphasis; **pacing** (fast-forward boring stretches, slow on drama —
    presentation only); **seeded environmental pressure injection** (drought/abundance) to
    break stalemates (in-sim, deterministic, part of hashed state).
4.5 **Chronicle: nation pages**, war/raid/fall grammar; cross-link beings↔clans↔ideologies↔
    nations; dramatic events accentuated in the live feed; click event → camera to subject.
4.6 **"Chronicles" browse mode**: navigable pages for being / clan / ideology / nation.
4.7 **Full UI** (brief §UI): top bar with shareable seed/copy-world, new world, pause,
    speed, epoch/population/#clans counters; chronicle scroll panel; clickable tags.
4.8 **Performance pass**: hold **hundreds of beings at stable 60fps** on a laptop; verify
    spatial partitioning for affinity/neighborhood; confirm the sim is Worker-ready
    (projection boundary clean). Move sim to a Web Worker **only if** needed to hit budget
    (ADR if done).

### Acceptance criteria
- A **single session reliably produces at least one legible dramatic arc** (a war, a
  schism-war, or a rise-and-fall) in a few minutes.
- Nations/settlements emerge as coherent derived structures with stable identity + sagas.
- Director is deterministic: same seed → same focus/emphasis/pressure injections at the same
  ticks (hash of pressure-injection events stable; pacing is presentation-only).
- **Performance budget met**: hundreds of beings at stable 60fps.
- Full determinism regression suite green across all phases (seed → hash + metrics at tick N).

---

## Cross-cutting backlog (track throughout, not a separate phase)
- Grammar/strings coverage keeps pace with each new `EventKind` (Spanish, evocative).
- Director heuristics tuned continuously toward the Phase-4 "reliable dramatic arc" bar.
- Regression baselines re-recorded deliberately (with review) whenever the event taxonomy or
  a determinism-affecting constant (`FIXED_DT`, PRNG) changes — never silently.
- AGPL per-file headers + in-app source link added during Phase 0 scaffold (ADR-0008).

## Open risks (carried into implementation)
- **Perf of per-cycle graph build + community detection** at hundreds of beings — mitigated by
  spatial partitioning + throttled recomputation; validated in Phase 2 and the Phase 4 perf
  pass.
- **Director reliability** (guaranteeing a legible arc per session) is the hardest, least
  deterministic-to-tune target; most project risk concentrates here.
- **Cross-engine bit-exactness** if any transcendental math leaks into the sim path — guarded
  by the lint rule + `simMath` helpers, but needs vigilance.
- **Spanish morphology quality** in templates (agreement/conjugation) — ongoing authoring cost.

---

## v1 status — **COMPLETE** (Phases 0–4) ✅

All five v1 phases are implemented, green (210 Vitest tests, lint incl. the determinism rule,
typecheck, Prettier — `npm run verify`), and left uncommitted for human review. The full stack
runs: a seeded, deterministic, 60fps-capable browser terrarium where beings live, bond into
clans, carry beliefs that cluster into ideologies, federate into nations, build cities, and go
to war — all narrated in evocative Spanish and surfaced by a deterministic Director as a
featured storyline.

### Deferred to v2 (explicit non-goals of v1, architecture already allows them)
- **Fauna / multiple species.** The ECS is data-over-types (ADR-0003) so species and behaviors
  are data + systems; adding non-human agents does not require rewriting the core.
- **Player intervention.** v1 is a pure observer (terrario); the sim/render seam (ADR-0004) and
  deterministic loop keep an interaction layer additive.
- **Web Worker sim thread.** Not needed for the v1 perf budget (headless ~1.2 ms/tick at ~210
  beings); the pure, tick-driven, projection-only boundary is Worker-ready if a future heavier
  world needs it (ADR-0005 anticipates this; would be ADR-gated).
- **WebGL/PixiJS renderer.** Canvas 2D meets the v1 budget; the `Renderer` seam (ADR-0004)
  allows a drop-in GPU backend later.
- **Persistence beyond the seed.** Worlds are reproducible from the URL seed; no save/load.
- **Richer heraldry / deeper diplomacy** (alliances between realms as first-class, trade,
  vassalage), **naval/terrain**, and **LLM-free deeper grammar** are natural v2 narrative
  expansions on top of the derived-view foundation.
