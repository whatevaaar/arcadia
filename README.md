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

Early design phase. The architecture is captured in the ADRs; implementation proceeds phase
by phase per the plan. No application code yet.

- Architecture decisions: [`docs/adr/`](docs/adr/)
- Milestone plan (Phases 0–4): [`PLAN.md`](PLAN.md)
- Full project brief: [`arcadia/arcadia-prompt.md`](arcadia-prompt.md)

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

| ADR | Decision |
| --- | --- |
| [0001](docs/adr/ADR-0001-stack.md) | Stack: Vite + TypeScript (strict), Canvas 2D, Vitest, no backend |
| [0002](docs/adr/ADR-0002-determinism-and-seed.md) | Determinism: injected SFC32 PRNG + lint-enforced ban on ambient randomness/time |
| [0003](docs/adr/ADR-0003-ecs-architecture.md) | Custom data-oriented (SoA) ECS core |
| [0004](docs/adr/ADR-0004-render-seam.md) | Sim/render separation behind a `Renderer` interface |
| [0005](docs/adr/ADR-0005-time-model.md) | Fixed-timestep accumulator + interpolated variable render |
| [0006](docs/adr/ADR-0006-procedural-narrative.md) | Event taxonomy, grammar-based chronicle, culturegen, Director |
| [0007](docs/adr/ADR-0007-individual-is-the-only-agent.md) | The individual is the only agent; macro structures are derived |
| [0008](docs/adr/ADR-0008-copyleft-license.md) | License: AGPL-3.0-or-later |

## Language policy

- **Code** (identifiers, comments, file names, commit messages) and **technical docs**
  (ADRs, this README, the plan): **English**.
- **All user-facing UI text and in-world narrative/chronicle**: **Spanish**, centralized in a
  grammar/strings module.

## License

Licensed under **AGPL-3.0-or-later**. See [`LICENSE`](LICENSE) and ADR-0008. Copyright (C)
2026 whatevaaar.

Repository: `github.com/whatevaaar/arcadia` (public).
