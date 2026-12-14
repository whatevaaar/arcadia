# Arcadia

A browser-based, fully client-side **procedural story generator**. A colony of named beings
live a biological cycle — grow, feed, reproduce, die — and from their individual lives
**emerge** relationships, clans, nations, settlements that grow into cities, ideologies,
sectarianism, and conflict (over resources or beliefs). You are a pure **observer** of the
terrarium.

**Every page refresh is a new world** (a new seed). Everything is **procedural and
deterministic** — no LLM, no backend. The same seed produces the same world, bit-for-bit, on
any machine, and seeds are shareable via the URL (`?seed=`). Target: hundreds of
fully-simulated, individually-named beings at a stable **60fps**.

This is a **story generator that uses a simulation as its event source**, not a simulation
that happens to narrate: most of the effort lives in the **Director** and the **chronicle**.

**▶ Live: https://arcadia-snowy.vercel.app** — open it, refresh for a new world, share the
`?seed=` URL. Deployed as a static client-side bundle on Vercel (no backend; ADR-0001).

## Status

**v1 is complete — all five phases (0–4) implemented and green**, and the app is **live on
Vercel** (link above). Opening a fresh world reliably delivers a watchable, legible dramatic
arc within a few minutes, narrated as a featured storyline. The suite stands at **352 passing
tests across 37 files** (split into a fast unit/property gate and a slow headless-sim
regression suite — see [Run it](#run-it)).

Since v1 shipped, four refinement rounds have landed on top of the five phases (all green,
each with its own ADR):

- **Visual round — cozy-pixel (ADR-0015):** a cozy-pixel renderer + a Mundo/other **view
  switcher**, cosmetic deterministic terrain, and chronicle **follow modes**.
- **Tanda 1 — legibility (ADR-0016):** camera **zoom/pan/LOD** + minimap/search, a live
  **ficha** (subject) panel, event-glyph / archetype / clash iconography, legend + tooltips,
  relationship lines, and pressure tint.
- **Slice 2a — meaningful geography (ADR-0017):** terrain the **sim reads** for passability
  (single source of truth) — **impassable water** + routing, a **home leash**,
  **crowding → migration**, and **territorial avoidance** of rival ground.
- **Slice 2b — belief→behavior coupling + nation doctrines (ADR-0018):** the keystone round —
  the four belief **axes** + **conviction** drive individual conduct, nations grow **derived
  doctrines**, war initiation is **gated by militance/doctrine**, and **innovation** events
  emerge.

- **Life (Phase 1):** named **beings** with heritable **genes**, dynamic **needs**, age,
  lifespan, health, bounded memory; a **2D world** of regenerating resources with a carrying
  capacity; **utility-AI** action selection; inheritance + seeded mutation; birth/death; a
  procedural **Spanish chronicle**; click-to-biography.
- **Society (Phase 2):** a per-individual **affinity graph** → **clans** by in-house
  **deterministic Leiden** community detection, with stable identity (name/color/territory) and
  formation/split/merge/dissolution/migration events; clan-conditioned behavior (cohesion,
  tolerance) and inter-clan **feuds**.
- **Beliefs (Phase 3):** beings carry **belief vectors** spread by **Deffuant–Weisbuch**
  bounded-confidence dynamics; **ideologies** emerge as derived belief-space clusters that
  spread, **schism**, raise **prophets**, and venerate **martyrs** — cross-cutting clans.
- **Civilization & conflict (Phase 4):** allied clans **federate into nations** (polities with a
  culturegen name + **banner/emblem**, capital, ruler, dominant faith); population density
  crystallises into **settlements that grow camp → aldea → ciudad**; neighbouring realms build
  **war** from a tunable blend of resource scarcity, ideological distance, and inherited clan
  feud, escalating border → raid → war and resolving by victory/exhaustion/peace (with deaths,
  heroes/martyrs, sacking/conquest). The **full Director** scores narrative potential across all
  scales, selects a **featured arc** (headline banner + camera focus), suggests **pacing**
  (fast-forward dull stretches, slow on spikes), and injects **seeded drought/abundance** to
  break stalemates.
- **Observer UI:** beings tinted by clan / ideology / **nation** (view toggle); clan territories,
  **realm borders + banners**, settlement/city markers, and war indicators on the map; a live
  Spanish chronicle; a top bar with seed/copy-world, population/clans/credos/**reinos** counters,
  drama, and the **featured headline**. Click a being / clan / ideology / **realm** / **city** →
  its page, all cross-linked.

Everything stays fully deterministic from the seed (clan, affinity, ideology, polity, settlement,
war, and seeded-pressure state are all folded into the world hash). Open the dev build and watch
nations rise, a city grow, and a war erupt and resolve — all in Spanish, all reproducible.

- Architecture decisions: [`docs/adr/`](docs/adr/)
- Milestone plan (Phases 0–4): [`PLAN.md`](PLAN.md)
- Full project brief: [`arcadia-prompt.md`](arcadia-prompt.md)

### Deferred to v2 (v1 non-goals; the architecture already allows them)

Fauna / multiple species (ECS is data-over-types), player intervention (pure observer in v1),
a Web Worker sim thread (not needed for the v1 perf budget), a WebGL/PixiJS renderer (behind the
`Renderer` seam), and persistence beyond the URL seed. See `PLAN.md` for the full list.

### Run it

```sh
npm install        # install toolchain (Vite, TypeScript, ESLint, Prettier, Vitest)
npm run dev        # start the dev server; open the printed localhost URL
npm run verify     # format check + lint (incl. determinism rule) + typecheck + FAST tests
npm run test       # Vitest — the whole suite (fast + slow; ~10 min)
npm run test:fast  # Vitest — unit/property suite only (< ~10s); the CI fast gate
npm run test:slow  # Vitest — heavy headless-sim regressions only (~10 min)
npm run build      # typecheck + static production bundle
```

The suite is split so the common path stays fast: the **FAST** suite (pure unit/property
tests) runs in a few seconds and gates every push/PR, while the **SLOW** suite (acceptance /
regression tests that run multi-minute headless simulations) runs nightly and on demand. The
split is a single source of truth in [`tests/suite-split.ts`](tests/suite-split.ts); see
[`.github/workflows/ci.yml`](.github/workflows/ci.yml) for the CI wiring. `npm run verify`
runs the FAST suite for a quick local check; run `npm test` (or `npm run test:slow`) before a
release to exercise the determinism regressions.

A world is identified by its seed in the URL (`?seed=`). Refresh for a new world; "copiar
mundo" copies a shareable URL that reproduces the exact same world. The **live build** is at
<https://arcadia-snowy.vercel.app>.

## Architecture at a glance

See the ADRs for the full rationale. Load-bearing invariants:

- **The individual is the only agent** — clans, nations, ideologies, settlements are
  **derived views** recomputed from individuals (ADR-0007).
- **Total determinism from a seed** — all randomness flows through an injected seeded PRNG
  (SFC32); `Math.random()` / `Date.now()` / the real clock are **banned in simulation code**
  by a build-failing lint rule (ADR-0002).
- **Sim/render separation** behind a `Renderer` interface — Canvas 2D in v1, swappable to
  WebGL later; the sim is pure data, Web-Worker-ready (ADR-0004).
- **Fixed timestep** (accumulator) for the sim; variable render with interpolation; speed
  control multiplies ticks per frame (ADR-0005).
- **ECS / data over types** — species and behaviors are data + systems, so fauna can be added
  later without rewriting the core (ADR-0003).
- Procedural narrative: structured event taxonomy → grammar-based evocative Spanish
  chronicle, culturegen for names, and a deterministic **Director** (ADR-0006).

### Index of ADRs

| ADR                                                                     | Decision                                                                                                                                                               |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [0001](docs/adr/ADR-0001-stack.md)                                      | Stack: Vite + TypeScript (strict), Canvas 2D, Vitest, no backend                                                                                                       |
| [0002](docs/adr/ADR-0002-determinism-and-seed.md)                       | Determinism: injected SFC32 PRNG + lint-enforced ban on ambient randomness/time                                                                                        |
| [0003](docs/adr/ADR-0003-ecs-architecture.md)                           | Custom data-oriented (SoA) ECS core                                                                                                                                    |
| [0004](docs/adr/ADR-0004-render-seam.md)                                | Sim/render separation behind a `Renderer` interface                                                                                                                    |
| [0005](docs/adr/ADR-0005-time-model.md)                                 | Fixed-timestep accumulator + interpolated variable render                                                                                                              |
| [0006](docs/adr/ADR-0006-procedural-narrative.md)                       | Event taxonomy, grammar-based chronicle, culturegen, Director                                                                                                          |
| [0007](docs/adr/ADR-0007-individual-is-the-only-agent.md)               | The individual is the only agent; macro structures are derived                                                                                                         |
| [0008](docs/adr/ADR-0008-copyleft-license.md)                           | License: AGPL-3.0-or-later                                                                                                                                             |
| [0009](docs/adr/ADR-0009-community-detection.md)                        | Community detection: Leiden, Louvain fallback (Phase 2)                                                                                                                |
| [0010](docs/adr/ADR-0010-opinion-dynamics.md)                           | Opinion dynamics: Deffuant–Weisbuch bounded confidence (Phase 3)                                                                                                       |
| [0011](docs/adr/ADR-0011-no-ui-framework.md)                            | No UI framework in v1; plain TypeScript + DOM                                                                                                                          |
| [0012](docs/adr/ADR-0012-phase2-society.md)                             | Phase 2 society: affinity substrate, in-house deterministic Leiden, derived clans                                                                                      |
| [0013](docs/adr/ADR-0013-phase3-beliefs.md)                             | Phase 3 beliefs: belief vectors, Deffuant–Weisbuch, ideologies as density clusters                                                                                     |
| [0014](docs/adr/ADR-0014-phase4-civilization-and-conflict.md)           | Phase 4 civilization & conflict: polities, cities, war triggers+weights, full Director                                                                                 |
| [0015](docs/adr/ADR-0015-visual-refinement-cozy-pixel.md)               | Visual round: cozy-pixel renderer + view switcher, cosmetic deterministic terrain, chronicle follow modes                                                              |
| [0016](docs/adr/ADR-0016-tanda1-legibility.md)                          | Legibility round: camera zoom/pan/LOD + minimap/search, live ficha panel, event-glyph/archetype/clash, legend/tooltips, relationship lines, pressure tint              |
| [0017](docs/adr/ADR-0017-meaningful-terrain-and-geographic-behavior.md) | Slice 2a: meaningful terrain (sim-read passability, single source of truth), impassable water + routing, home leash, crowding→migration, territorial avoidance         |
| [0018](docs/adr/ADR-0018-belief-behavior-coupling-and-doctrine.md)      | Slice 2b: belief→behavior keystone — the four axes + conviction drive conduct, derived nation doctrines, war initiation gated by militance/doctrine, innovation events |

## Language policy

- **Code** (identifiers, comments, file names, commit messages) and **technical docs**
  (ADRs, this README, the plan): **English**.
- **All user-facing UI text and in-world narrative/chronicle**: **Spanish**, centralized in a
  grammar/strings module.

## License

Licensed under **AGPL-3.0-or-later**. See [`LICENSE`](LICENSE) and ADR-0008. Copyright (C)
2026 whatevaaar.

Repository: `github.com/whatevaaar/arcadia` (public).
