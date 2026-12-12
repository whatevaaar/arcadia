# ADR-0002: Total determinism — seeded PRNG injection and a lint-enforced ban on ambient randomness/time

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** foundation, determinism, prng, lint

## Context

The core promise of Arcadia is: **same seed → same world, bit-for-bit, on any machine.**
Every refresh produces a new world from a seed, the seed is shareable via `?seed=` in the
URL ("copy world"), and the regression test strategy depends on the world-state hash at
tick N being stable for a given seed.

This is only achievable if **all** randomness in the simulation flows through a single,
explicitly-seeded, deterministic pseudo-random number generator, and if no simulation code
ever reads ambient non-determinism (`Math.random()`, `Date.now()`, `performance.now()`,
`crypto.getRandomValues`, `new Date()`, `Math.random`-backed shuffles, iteration over
unordered structures in a time-dependent way, etc.).

JavaScript's `Math.random()` is not seedable and is implementation-defined. Floating-point
results are deterministic per the IEEE-754 contract that all mainstream JS engines honor
for the basic operations we use (`+ - * /`, comparisons), so cross-machine bit-stability is
achievable **if** we avoid engine-variant functions (notably `Math.sin`, `Math.pow`, `Math.exp`
edge cases) in any path that feeds the state hash, and prefer our own deterministic
approximations or table-driven functions where transcendental math is required.

We also need:

- A fast generator (called millions of times per second across hundreds of agents).
- Easy, cheap **sub-stream derivation**: each agent/system should be able to get an
  independent, reproducible stream from the master seed without global-state coupling, so
  that adding or reordering systems doesn't perturb unrelated streams.
- A 2^53-safe integer/float output with good statistical quality.

## Decision

### 1. PRNG algorithm: SFC32, seeded via a string→state hash

**Confirmed in Phase 0: the PRNG is SFC32**, seeded via **xmur3** string hashing, exposing a
`fork(label)` sub-stream API. This is the committed, implemented choice — not merely a
candidate. Use **SFC32** (Small Fast Counter, 32-bit) as the core generator. Rationale:

- Excellent statistical quality (passes PractRand to large byte counts), very fast, and
  implementable in a few integer ops using `Math.imul` and `>>> 0` — all of which are
  bit-exact across JS engines.
- Simple, well-understood 128-bit state (four `uint32`s); easy to serialize and clone.
- No reliance on `BigInt` (keeps it fast) and no transcendental math.

Seeding: hash the seed string with a deterministic mixing function (**xmur3**) to produce
the four 32-bit state words, then discard a fixed number of warm-up outputs. A numeric seed
is stringified first so the URL `?seed=` value (string) and any numeric seed map through the
same path.

The PRNG module exposes:

- `nextUint32()`, `nextFloat()` (in `[0,1)`), `nextRange(min, max)`, `nextInt(minIncl, maxExcl)`,
  `pick(array)`, `shuffle(array)` (deterministic Fisher–Yates), `nextGaussian()` (deterministic
  Box–Muller or Ziggurat built on `nextFloat`), and `fork(label)` to derive a labeled child
  stream.
- `fork(label)` derives a child by mixing the parent state with a hash of `label`, giving
  each system/agent a stable independent stream. Child streams are reproducible from
  `(masterSeed, label)` regardless of call order elsewhere.

The RNG instance is **injected** (dependency injection) into every system and never accessed
as a module-level singleton inside the sim. The world owns the master RNG; systems receive
forked streams.

### 2. Lint-enforced ban on ambient randomness and time in sim code

A **custom ESLint rule** (`arcadia/no-ambient-nondeterminism`) fails the build when
simulation code references any of a denylist of globals/members:

- `Math.random`
- `Date.now`, `new Date(...)` (zero-arg or now-relative), `Date` as a value
- `performance.now`
- `crypto.getRandomValues`, `crypto.randomUUID`
- `Math.sin`, `Math.cos`, `Math.tan`, `Math.pow`, `Math.exp`, `Math.log`, `Math.atan2`
  **inside state-affecting sim paths** (engine-variant transcendentals) — flagged, with an
  allowlisted deterministic math helper (`simMath.*`) as the sanctioned replacement.

**Mechanism:** a local ESLint plugin (a small rule implemented with
`no-restricted-syntax` / `no-restricted-globals` as the baseline, upgraded to a bespoke
rule when we need path-aware scoping). It is scoped by file-path glob so it applies to
`src/sim/**` and `src/engine/**` but **not** to `src/render/**` or `src/ui/**` (render/UI
may use the real clock for interpolation only — never to mutate sim state). CI runs ESLint
with `--max-warnings 0`, so a violation fails the build.

### 3. Determinism contract

- The sim advances only on fixed timesteps (ADR-0005). The real wall clock never enters the
  sim state — it only drives how many fixed ticks to run and how to interpolate for render.
- Any iteration order that affects state must be over a deterministic order (arrays or
  explicitly sorted keys), never raw `Map`/`Set` insertion order that could vary with
  non-deterministic insertion, and never `Object` key order for numeric-like keys.
- A `hashWorld(state): string` function produces a stable digest of the canonical sim state
  (and key metrics such as the population curve) for regression tests.
- **Deterministic sub-cadences (see ADR-0005):** heavy social/narrative systems (community
  detection, opinion dynamics, Director) run every K ticks on a fixed phase, i.e. the schedule
  is a pure function of the tick index. Because the cadence is tick-driven (never clock-driven),
  it preserves the "same seed → same hash at tick N" guarantee regardless of frame rate or
  speed setting.

## Consequences

**Positive**

- Shareable worlds ("copy world" / `?seed=`) are trivially correct.
- Regression tests reduce to: run seed S to tick N, assert `hashWorld === known`.
- `fork(label)` decouples streams so adding a system doesn't silently reshuffle others.
- The lint rule makes the invariant mechanically enforced, not a matter of discipline.

**Negative / costs**

- Developers (and AI agents) must route all randomness through the injected RNG; the lint
  rule will reject the "quick" `Math.random()` and force the correct path.
- Transcendental math needs deterministic helpers (`simMath`) to guarantee cross-engine
  bit-stability; this is extra code and must be covered by tests.
- Reordering system execution can change results if streams aren't forked by stable label;
  discipline around `fork(label)` is required and should be documented.

**Neutral**

- SFC32 is replaceable; because the API is behind the RNG module, swapping algorithms is an
  ADR-gated change (it would change all hashes, so it's effectively a world reset).

## Alternatives considered

- **Mulberry32** (single 32-bit state). Simpler, but shorter period and weaker than SFC32;
  the extra state in SFC32 is cheap and gives better quality. Rejected.
- **PCG32.** Excellent quality, but the canonical implementation wants 64-bit math (`BigInt`
  or split-hi/lo), which is slower or more error-prone in JS. Rejected for v1 on perf
  grounds; could revisit if quality ever proves insufficient (it won't for this use).
- **xoshiro128\*\*.** Comparable quality/speed to SFC32; SFC32 chosen for its trivially
  bit-exact `Math.imul` implementation and simple forking. Defensible either way.
- **`seedrandom` (npm).** Rejected: pulls a dependency for something we want fully under our
  control and auditable (ADR-0001 dependency policy), and its default algorithms are heavier.
- **Ban via code review / convention only.** Rejected: not mechanically enforced; the brief
  explicitly requires a lint rule that fails the build.
- **Global singleton RNG.** Rejected: hidden global state breaks sub-stream isolation and
  makes tests and Web Worker migration harder; injection is mandated instead.

## Phase 1 implementation note — `simMath` and `nextGaussian` (2026-12-11)

The `simMath.*` helpers this ADR named as the sanctioned replacement for engine-variant
transcendentals are now concretely implemented in `src/engine/sim-math.ts`: deterministic
`sqrt`, `ln`, `exp`, `pow`, `pow2i`, `sin`, `cos`, plus small utilities (`clamp`, `clamp01`,
`lerp`, `smoothstep`). They use only IEEE-754-stable basic operations (`+ - * /`,
comparisons) and bit-level `Float64`/`Uint32` reinterpretation — no `Math.sin/log/exp/pow`
in any state-affecting path. They are modest-precision approximations (pinned to `Math.*`
within a tolerance by `tests/sim-math.test.ts`), which is sufficient because the sim only
needs them to be **deterministic and identical across engines**, not correctly-rounded.

The `Rng.nextGaussian()` method deferred in Phase 0 is now implemented via Box–Muller built
on `simMath.ln`/`sqrt`/`sin`/`cos` (not `Math.*`), so mutation noise at birth is seeded and
bit-stable. This realizes — and does not change — the decisions in this ADR; it is recorded
here for traceability. (The utility-AI steering also needs an `atan2`; a deterministic
polynomial approximation lives locally in the sim rather than as a general `simMath.atan2`
helper, since it is the only consumer; it can be promoted to `simMath` if a second consumer
appears.)
