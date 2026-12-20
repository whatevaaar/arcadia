# Arcadia

A browser-based, fully client-side **procedural story generator**. Named beings
grow, relate, make costly decisions, build societies and leave memories behind.
You observe the world, occasionally choosing whom to help during genuine scarcity.

Opening a fresh unseeded URL creates a world. Seeds are shareable via `?seed=`.
Everything is procedural — no LLM, no backend. Seeded unassisted runs are deterministic.

This is a **story generator that uses a simulation as its event source**, not a simulation
that happens to narrate: most of the effort lives in the **Director** and the **chronicle**.

**▶ Live: https://arcadia-snowy.vercel.app** — open it, use Nuevo mundo for a new world, share the
`?seed=` URL. Deployed as a static client-side bundle on Vercel (no backend; ADR-0001).

## Quality gates

- `npm run test:genesis` — active Second Genesis and shared deterministic primitives.
- `npm run test:classic` — fast historical/classic regressions; `npm run test:slow` — heavy classic suite.
- `npm run test:coverage` — active source only (LCOV, JSON summary and enforced floors).
- `npm run test:e2e` — real desktop/mobile browser and fixed-canvas visual snapshots (build first).
- `npm run test:mutation` — three targeted behavioral mutants, not a full mutation score.
- `npm run check:architecture` — no active import of classic modules; measured complexity debt may not increase.
- `npm run genesis:baseline` — current engine's 30/90/180-day report; `npm run classic:baseline` — original benchmark.

See [the hardening plan](docs/technical-hardening-plan.md) for the Sonar setup, required
checks and coverage baseline. Legacy stays under regression tests, not in active coverage.

## Current game — Second Genesis

The active browser experience follows eight named founders and their descendants.
Watch their promises, family ties, decisions under real scarcity, traditions, political
rules, settlement growth and losses. Pin up to three lives, inspect moments and their
causes, and consult the history of each settlement.

The observer may optionally allocate one existing communal ration during scarcity
once every six simulated days, subject to the village's withdrawal rules. There is
no guarantee of survival. Unassisted worlds remain deterministic; with interventions,
the same seed and time-stamped choices reproduce the same history. A checkpoint
retains the choices.

The earlier v1 engine and tests remain in the repository for historical regression
coverage; the classic UI is no longer an active mode.

- Architecture decisions: [docs/adr](docs/adr/)
- Second Genesis roadmap: [docs/second-genesis-roadmap.md](docs/second-genesis-roadmap.md)
- Post-deploy playtest: [docs/phase-22-playtest.md](docs/phase-22-playtest.md)
- Original milestone plan: [PLAN.md](PLAN.md)

### Run it

```sh
npm install        # install toolchain (Vite, TypeScript, ESLint, Prettier, Vitest)
npm run dev        # start the dev server; open the printed localhost URL
npm run verify     # format, lint, strict TS, suite partition, architecture, coverage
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

A world is identified by its seed in the URL (`?seed=`). Reloading a seeded URL restarts that
world; **Nuevo mundo** generates another seed. **Guardar** preserves the current checkpoint,
including choices, locally.

## Architecture at a glance

See the ADRs for the full rationale of the original engine. The current Second Genesis
simulation lives in `src/sim/genesis` with its own persistent state and event ledger. Its
renderer is read-only; the legacy engine below remains for historical regression coverage:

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
