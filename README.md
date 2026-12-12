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

## Status

**Phase 2 ("Sociedad") implemented.** On the Phase-0 foundations and the Phase-1 living world,
**clans now emerge** from individual relationships as derived, named, persistent social bodies:

- A per-individual **affinity graph** (the social substrate): each being tracks its strongest
  ties, accrued from proximity (co-location via the spatial hash), gene similarity, kinship and
  shared memory, decaying over time — bounded and sparse so it scales to hundreds of beings.
- **Clans = community detection** over that graph: an in-house **deterministic Leiden**
  (Louvain fallback per ADR-0009) partitions beings into clans on a sub-cadence. A
  deterministic **identity-matching** step (Jaccard overlap) keeps each clan's id, **name**
  (culturegen), color and founding stable across recomputations — so clans don't flicker — and
  emits chronicle events for **formation / split / merge / dissolution / migration**.
- **Clan-conditioned behavior** (individuals read derived clan signals, never a clan-agent):
  in-clan tolerance, mild spatial **cohesion** toward territory, and the seeds of **feud** —
  an inter-clan rivalry that rises at territorial borders and ignites/cools narratively.
- Beings are colored by **clan**; clan **territories** are drawn as tinted blobs with labels at
  the centroid. Click a clan label/territory → its **saga** (founding, territory, size over
  time, notable members, rivalries, chronicle); click a being → its biography (now with clan +
  ties). The top bar shows a **clan count**; the Director's drama gained social-scale terms.

Everything stays fully deterministic from the seed (clan + affinity state is folded into the
world hash). The Phase-0/1 world beneath is unchanged:

- **Beings** with heritable **genes**, dynamic **needs**, age, lifespan, health, bounded memory
  and a procedurally-generated name; a **2D world** of regenerating resources with a carrying
  capacity; **utility-AI** action selection; inheritance + seeded mutation; a procedural
  **Spanish chronicle**; click-to-biography; and a deterministic **Director** + drama metric.

Open the dev build and watch beings coalesce into distinguishable, named clans with territory
that cooperate internally, drift, feud, merge and dissolve — all narrated in Spanish, all
reproducible from the seed. Implementation continues phase by phase (beliefs next) per the plan.

- Architecture decisions: [`docs/adr/`](docs/adr/)
- Milestone plan (Phases 0–4): [`PLAN.md`](PLAN.md)
- Full project brief: [`arcadia-prompt.md`](arcadia-prompt.md)

### Run it

```sh
npm install      # install toolchain (Vite, TypeScript, ESLint, Prettier, Vitest)
npm run dev      # start the dev server; open the printed localhost URL
npm run verify   # format check + lint (incl. determinism rule) + typecheck + tests
npm run test     # Vitest only
npm run build    # typecheck + static production bundle
```

A world is identified by its seed in the URL (`?seed=`). Refresh for a new world; "copiar
mundo" copies a shareable URL that reproduces the exact same world.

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

| ADR                                                       | Decision                                                                          |
| --------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [0001](docs/adr/ADR-0001-stack.md)                        | Stack: Vite + TypeScript (strict), Canvas 2D, Vitest, no backend                  |
| [0002](docs/adr/ADR-0002-determinism-and-seed.md)         | Determinism: injected SFC32 PRNG + lint-enforced ban on ambient randomness/time   |
| [0003](docs/adr/ADR-0003-ecs-architecture.md)             | Custom data-oriented (SoA) ECS core                                               |
| [0004](docs/adr/ADR-0004-render-seam.md)                  | Sim/render separation behind a `Renderer` interface                               |
| [0005](docs/adr/ADR-0005-time-model.md)                   | Fixed-timestep accumulator + interpolated variable render                         |
| [0006](docs/adr/ADR-0006-procedural-narrative.md)         | Event taxonomy, grammar-based chronicle, culturegen, Director                     |
| [0007](docs/adr/ADR-0007-individual-is-the-only-agent.md) | The individual is the only agent; macro structures are derived                    |
| [0008](docs/adr/ADR-0008-copyleft-license.md)             | License: AGPL-3.0-or-later                                                        |
| [0009](docs/adr/ADR-0009-community-detection.md)          | Community detection: Leiden, Louvain fallback (Phase 2)                           |
| [0010](docs/adr/ADR-0010-opinion-dynamics.md)             | Opinion dynamics: Deffuant–Weisbuch bounded confidence (Phase 3)                  |
| [0011](docs/adr/ADR-0011-no-ui-framework.md)              | No UI framework in v1; plain TypeScript + DOM                                     |
| [0012](docs/adr/ADR-0012-phase2-society.md)               | Phase 2 society: affinity substrate, in-house deterministic Leiden, derived clans |

## Language policy

- **Code** (identifiers, comments, file names, commit messages) and **technical docs**
  (ADRs, this README, the plan): **English**.
- **All user-facing UI text and in-world narrative/chronicle**: **Spanish**, centralized in a
  grammar/strings module.

## License

Licensed under **AGPL-3.0-or-later**. See [`LICENSE`](LICENSE) and ADR-0008. Copyright (C)
2026 whatevaaar.

Repository: `github.com/whatevaaar/arcadia` (public).
