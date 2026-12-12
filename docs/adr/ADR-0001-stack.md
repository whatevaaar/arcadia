# ADR-0001: Technology stack — Vite + TypeScript (strict), Canvas 2D, Vitest, no backend

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** foundation, tooling, build

## Context

Arcadia is a browser-based, fully client-side procedural story generator: hundreds of
deeply-simulated beings rendered at a stable 60fps, with **every page refresh producing a
new deterministic world from a seed**. There is no server, no LLM, no persistence beyond
the seed in the URL. The simulation must be reproducible bit-for-bit across machines, and
the whole thing must ship as a static bundle.

These constraints shape the stack:

- We need a fast dev loop and a modern build that outputs a static, deployable bundle.
- We need a type system strong enough to encode the sim/render separation and the ECS
  data contracts, and to catch errors in a large, long-lived codebase written mostly by
  AI agents over many phases.
- We need a test runner that shares config with the build (no second toolchain) so the
  determinism regression tests (seed → state hash at tick N) are cheap to run in CI.
- We must avoid heavy dependencies that would bloat the bundle, pull in non-deterministic
  behavior, or lock us into a rendering paradigm before we have measured that we need it.
- Documentation and code are in **English**; only end-user UI text and in-world narrative
  are **Spanish**, centralized in a grammar/strings module (see ADR-0006). This rule is a
  stack-level constraint because it governs where the i18n boundary lives.

## Decision

Adopt the following stack for v1:

1. **Build/dev server: Vite.** Fast HMR, first-class TypeScript, zero-config static output
   via `vite build`. Deployable to any static host (GitHub Pages, Netlify, etc.).
2. **Language: TypeScript in strict mode.** `tsconfig` enables `strict`, plus
   `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, and
   `noFallthroughCasesInSwitch`. The build fails on type errors (`tsc --noEmit` in CI).
3. **Rendering: Canvas 2D behind a `Renderer` interface.** No WebGL/PixiJS in v1. The seam
   is mandated by ADR-0004 so a future WebGL backend is a drop-in.
4. **Tests: Vitest.** Shares the Vite config/transform pipeline, runs in Node, fast watch
   mode. Used for PRNG, utility-AI, opinion dynamics, community detection, and the
   deterministic world-hash regression tests. **No visual-output tests.**
5. **Lint/format: ESLint + Prettier, with CI gating.** CI fails if lint or format checks
   fail. ESLint also hosts the custom determinism ban rule (see ADR-0002).
6. **No backend. No runtime dependencies that require a server.** 100% client-side.
7. **Dependency policy:** no heavy/large dependencies without a dedicated ADR. Small,
   well-audited, deterministic utility libraries are allowed case-by-case. Anything that
   touches time, randomness, or the network in the sim path is forbidden.
8. **i18n boundary:** all user-facing and in-world Spanish text lives behind a
   grammar/strings module. The sim core and engine code never embed Spanish literals.

### Tooling versions (pinned at kickoff, revisited only via ADR)

- Node LTS (toolchain only; the app ships static, no Node runtime).
- Vite 5+, TypeScript 5+, Vitest 1+, ESLint 9 (flat config), Prettier 3+.
- Package manager: **npm** (lockfile committed) for the lowest-friction, most-reproducible
  default; no feature we need requires pnpm/yarn.

## Consequences

**Positive**

- Single toolchain (Vite) powers dev, build, and test transforms — less config drift.
- Strict TS makes the sim/render and ECS contracts enforceable at compile time.
- Static output means trivial, free hosting and no server-side non-determinism.
- CI gating on type/lint/format/test keeps a large AI-authored codebase honest.

**Negative / costs**

- Canvas 2D will eventually bottleneck at very high entity counts; mitigated by the
  `Renderer` seam (ADR-0004) and the performance budget (spatial partitioning).
- Strict TS adds friction for quick prototypes; accepted deliberately for longevity.
- The custom ESLint determinism rule (ADR-0002) is extra maintenance surface.

**Neutral**

- Choosing npm over pnpm/yarn is reversible; the lockfile format is the only migration.

## Alternatives considered

- **Framework (React/Svelte/Solid) for UI.** Rejected for v1: the UI is a canvas plus a
  few panels; a framework adds bundle weight and a reconciler we do not need. The chronicle
  feed and panels can be plain TS + DOM behind small view modules. Revisit if UI complexity
  grows (would warrant its own ADR).
- **Plain JS or loose TS.** Rejected: the determinism and ECS invariants need the type
  system; loose typing would let non-deterministic or shape-breaking code slip through.
- **esbuild/Webpack/Parcel instead of Vite.** Rejected: Vite gives the best dev loop and
  integrates natively with Vitest, avoiding a second test toolchain.
- **Jest instead of Vitest.** Rejected: Jest needs separate transform config and is slower
  with TS/ESM; Vitest reuses Vite's pipeline.
- **WebGL/PixiJS from day one.** Rejected for v1 per the brief; deferred behind the
  `Renderer` seam until the performance budget actually demands it (ADR-0004).
