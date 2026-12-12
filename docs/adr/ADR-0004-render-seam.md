# ADR-0004: Render seam — sim/render separation behind a `Renderer` interface (Canvas 2D in v1)

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** foundation, rendering, architecture, seam

## Context

The brief requires a hard **sim/render separation** and a **`Renderer` interface seam**:

- Simulation state is **pure data** with no references to DOM or Canvas. The renderer only
  **reads** that state.
- This enables unit tests (no visual output tests), and lets us move the sim to a **Web
  Worker** later without touching render code.
- v1 renders with **Canvas 2D**, but we must be able to swap to **WebGL / PixiJS** when the
  performance budget (hundreds of beings at 60fps, scaling further) demands it — without
  rewriting the simulation or the UI.
- The sim runs on a **fixed timestep** (ADR-0005) while render runs at the display's variable
  rate, so the renderer must **interpolate** between the previous and current sim snapshots
  using an alpha factor derived from the real clock. The real clock is allowed **only** here,
  never in the sim.

## Decision

### The `Renderer` interface

Define a narrow, backend-agnostic interface that the app depends on:

```
interface Renderer {
  init(container: HTMLElement, viewport: Viewport): void;
  beginFrame(camera: Camera, alpha: number): void;   // alpha in [0,1] for interpolation
  drawWorld(readModel: WorldReadModel, prev: WorldReadModel, alpha: number): void;
  present(): void;                                    // flush/commit the frame
  resize(viewport: Viewport): void;
  dispose(): void;                                    // lifecycle (ADR aligns with init/update/render/dispose)
  // picking: map screen coords -> entity/structure id, for click-to-biography
  pick(screenX: number, screenY: number): PickResult | null;
}
```

- **v1 implementation: `Canvas2DRenderer`.** Draws beings as small shapes (hue = clan, mark =
  ideology, size = age/status) with micro-animation, draws territory/settlement overlays, and
  handles the camera transform and hit-testing (`pick`).
- The sim exposes a **`WorldReadModel`**: a read-only projection of the ECS state (positions,
  visual attributes, derived clan/ideology/nation tags) that the renderer consumes. The
  renderer never reaches into ECS component columns directly; it reads the projection. This
  keeps the coupling one-directional and the contract explicit.
- **Interpolation:** the renderer receives the previous and current sim snapshots plus
  `alpha` and interpolates positions/sizes for smooth 60fps motion while the sim ticks at a
  fixed rate (ADR-0005). The real clock drives `alpha` only.

### Lifecycle contract

Every major subsystem (sim, renderer, UI, director) implements a common lifecycle:
`init()`, `update(dt)` (sim) / `render(alpha)` (renderer), and `dispose()`. "New world"
tears down via `dispose()` and re-inits from the new seed.

### Boundary rules (enforced by lint path scoping, ADR-0002)

- `src/sim/**` and `src/engine/**`: no DOM, no Canvas, no `window`, no real clock affecting
  state. Pure data + deterministic systems.
- `src/render/**`: may use Canvas/DOM and the real clock **only** for drawing/interpolation;
  never mutates sim state.
- `src/ui/**`: DOM panels, controls, chronicle feed; reads sim/director outputs, sends only
  observer-level commands (new world, pause, speed) — no gameplay mutation (observer-only per
  non-goals).

## Consequences

**Positive**

- Swapping to WebGL/PixiJS later = implement `Renderer` once; sim and UI untouched.
- Sim is unit-testable and hashable with no rendering present (tests run in Node/Vitest).
- Moving the sim to a Web Worker is a boundary change: post the `WorldReadModel`; the renderer
  already consumes a projection, not live ECS internals.
- Interpolation keeps motion smooth at 60fps independent of the fixed sim rate.

**Negative / costs**

- The `WorldReadModel` projection is extra code and must be kept in sync as components grow;
  it is also an allocation/throughput concern each frame (mitigate by reusing buffers and
  projecting only visual fields).
- Double-buffering snapshots (prev/current) for interpolation costs memory and a copy/step
  discipline in the loop.
- `pick`/hit-testing lives in the renderer (it owns the camera transform), so some spatial
  logic is duplicated conceptually between sim neighborhood queries and render picking.

**Neutral**

- The interface is intentionally minimal; it will grow (e.g., layered draw passes, effects)
  but additions are backward-compatible for the Canvas2D backend.

## Alternatives considered

- **Render directly from ECS component columns (no read-model projection).** Faster to write,
  but couples the renderer to internal storage and leaks sim internals across the seam,
  undermining the Worker migration and testability. Rejected.
- **WebGL/PixiJS in v1.** Rejected per brief and ADR-0001: premature before the perf budget
  requires it; Canvas 2D is sufficient for hundreds of beings with spatial partitioning.
- **No interpolation (render the raw sim tick).** Simpler, but motion would judder since the
  sim ticks at a fixed rate below/above the display rate. Rejected for the 60fps smoothness
  goal.
- **A fat `Renderer` that also reads input/owns the camera as source of truth.** Rejected:
  camera and input belong to UI/app state; the renderer consumes a camera, it doesn't own
  world/UI state, keeping the seam clean.
