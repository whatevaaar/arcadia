# ADR-0005: Time model — fixed-timestep accumulator for the sim, variable render with interpolation

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** foundation, time, loop, determinism

## Context

Determinism (ADR-0002) requires that the simulation advance in **discrete, identical steps**
independent of frame rate, machine speed, or display refresh. If the sim integrated using a
variable `dt` from the real clock, the same seed would produce different results on different
hardware and the world hash would not be reproducible.

At the same time, the brief wants **60fps** smooth motion and an observer experience with a
**speed control (1×/2×/4×/8×)** and **pause**. Render must therefore run at the display's
variable rate and look smooth even though the sim ticks at a fixed rate.

The brief explicitly mandates: **fixed timestep (accumulator pattern) for the sim; variable
render with interpolation; the speed control multiplies sim ticks per frame.**

## Decision

### Fixed-timestep accumulator loop

- Define a fixed simulation step `FIXED_DT`. **Resolved in Phase 0: the sim runs at 30 Hz, so
  `FIXED_DT = 1 / 30 s` (≈ 33.333 ms per tick).** Render is interpolated to ~60fps on top of
  the 30 Hz sim. This value is a committed constant (changing it changes all world hashes — a
  world reset — so it is ADR-gated like the PRNG choice). The sim's notion of time is
  **ticks**, not wall-clock.
- Each animation frame:
  1. Read real elapsed time since last frame, clamped to a max (spiral-of-death guard).
  2. Add it to an **accumulator**.
  3. While `accumulator >= FIXED_DT`: run **one** sim tick (`world.update(FIXED_DT, rng)`),
     subtract `FIXED_DT`, and snapshot the previous state for interpolation.
  4. Compute `alpha = accumulator / FIXED_DT` and call the renderer with
     `(prevSnapshot, currentSnapshot, alpha)` to interpolate (ADR-0004).
- The **real clock only** decides _how many_ fixed ticks to run and the interpolation
  `alpha`. It never enters sim state.

### Deterministic sub-cadences for heavy systems

- The light per-individual systems (needs, movement, utility-AI) run **every tick** at 30 Hz.
  The **heavy social/narrative systems** of later phases — affinity-graph build + community
  detection (clans, ADR-0009), belief/opinion dynamics (ADR-0010), Director recomputation
  (ADR-0006) — do **not** run every tick. They run on deterministic **sub-cadences: once every
  K ticks**, with a fixed phase, so the schedule is a pure function of the tick index and is
  reproducible per seed. These macro structures change slowly relative to the 30 Hz sim, so
  throttled recomputation is both correct narratively and essential for the performance budget
  (ADR-0007). A sub-cadence boundary is just "tick index mod K == phase"; it never reads the
  real clock.

### Speed control = ticks per frame multiplier

- Speed (1×/2×/4×/8×) multiplies how many fixed ticks are consumed per frame (equivalently,
  scales how much real time is fed into the accumulator). At 8×, up to 8× as many fixed ticks
  run per frame. Each tick is still the identical `FIXED_DT`, so **determinism is preserved**
  across speeds: the sequence of sim states is identical; only how fast we walk through it
  changes. A per-frame **max ticks** cap prevents runaway at high speed on slow frames.
- **Pause** stops feeding the accumulator (no ticks run); render continues (so the view is
  still interactive, panning/inspecting). Resuming does not skip ticks.

### Determinism guarantees

- For a given seed, running to **tick N** yields the same state regardless of frame rate,
  speed setting, pauses, or machine — because tick count, not elapsed real time, defines
  sim progress.
- The world hash (ADR-0002) is taken at a **tick index**, making regression tests
  frame-rate- and speed-independent.
- A "step one tick" debug control (dev-only) is available for deterministic inspection.

### Interaction with Web Worker (future)

- Because the sim loop is pure and tick-driven, it can later run in a Web Worker on its own
  cadence, posting snapshots to the main thread for interpolated rendering (ADR-0003/0004).
  The accumulator/interpolation split already anticipates this.

## Consequences

**Positive**

- Bit-reproducible sim regardless of hardware/frame rate/speed/pauses — the backbone of the
  "copy world" feature and the regression test strategy.
- Smooth 60fps motion via interpolation despite a coarser fixed sim rate.
- Speed control and pause fall out naturally without threatening determinism.

**Negative / costs**

- Interpolation requires keeping the previous snapshot each tick (memory + copy discipline,
  shared with ADR-0004).
- Choosing `FIXED_DT` is a trade-off: too large → coarse behavior and laggy feel at 1×; too
  small → more ticks per second of sim and higher CPU. Must be tuned against the performance
  budget.
- High speed (8×) runs many ticks per frame; the per-frame tick cap means extreme speed on a
  slow machine advances sim-time slower than requested (graceful degradation, not a stall).

**Neutral**

- `FIXED_DT` is a constant that, if changed, changes all world hashes (effectively a world
  reset) — so it is ADR-gated like the PRNG choice. **Phase-0 committed value: `1/30 s`
  (30 Hz sim), render interpolated to ~60fps.**
- Sub-cadence periods `K` for heavy systems are deterministic configuration; changing a `K`
  changes world hashes and is re-baselined deliberately like any determinism-affecting constant.

## Alternatives considered

- **Variable timestep (integrate real `dt`).** Simplest loop, but non-deterministic across
  machines/frame rates — fatal for the seed-reproducibility promise. Rejected outright.
- **Fixed timestep without interpolation.** Deterministic but visually juddery when the sim
  rate differs from the display rate. Rejected for the 60fps smoothness goal.
- **Speed control by changing `FIXED_DT`.** Would change the sim trajectory per speed setting
  (different step size → different results), breaking "same seed, same world across speeds."
  Rejected; speed must only change _how many identical ticks_ run, never the step size.
- **Decoupled real-time multithreaded sim now.** Premature; the loop is designed to allow a
  Worker later, but v1 runs on the main thread (ADR-0003/0004) for simplicity.
