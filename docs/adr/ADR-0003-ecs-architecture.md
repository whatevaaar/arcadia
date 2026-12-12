# ADR-0003: ECS architecture — custom, data-oriented, Structure-of-Arrays entity/component/system core

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** foundation, ecs, architecture, performance

## Context

The brief mandates **"ECS / data over types"**: species and behaviors must be expressed as
**data and systems**, not hardcoded class hierarchies, so that **fauna** (and other future
species) can be added later without rewriting the core. Simultaneously:

- **The individual is the only agent** (ADR-0007): all macro structures (clans, nations,
  ideologies, settlements) are **derived views** recomputed from individuals, never stored
  as independent agents. So the ECS must hold per-individual state cleanly and make
  full-population scans cheap.
- **Total determinism** (ADR-0002): entity iteration order and ID allocation must be
  deterministic; no reliance on insertion-order of non-deterministic structures.
- **Sim/render separation** (ADR-0004): components are pure data with no DOM/Canvas refs,
  and the whole sim state must be serializable/hashable and movable to a Web Worker.
- **Performance** (hundreds of beings at 60fps): we repeatedly scan all beings for needs,
  utility-AI, aging, and we build O(n²)-prone graphs (affinity/neighborhood) that need
  spatial partitioning. Data-oriented layout helps cache behavior and bulk iteration.

We do **not** need a third-party ECS with scheduler, archetype migration, or multithreading
magic in v1. We need a small, auditable, deterministic core we fully control.

## Decision

Implement a **custom, minimal, data-oriented ECS** with these properties:

### Entities

- An entity is a numeric ID (`uint32`) allocated from a deterministic monotonic counter,
  with a free-list for reuse. IDs are stable within a run and part of the hashed state.
- A generation/version counter per slot guards against stale references ("entity handle" =
  `(index, generation)`), so dead-agent references are detected rather than silently reused.

### Components — Structure of Arrays (SoA)

- Each component type is stored as a **typed-array-backed column** (or a parallel array of
  primitives) indexed by entity slot, not as objects per entity. Example: genes, needs,
  position, age, health, and memory-handles live in parallel arrays/`Float64Array`/`Int32Array`.
- Hot numeric components use `TypedArray`s for cache-friendly bulk iteration and cheap,
  stable hashing. Cold/variable-length data (memory entries, name, relationship lists) use
  structured arrays keyed by entity index.
- A component is defined by **data + a schema descriptor**, registered at startup. Adding a
  new species or trait = registering components and tuning data tables, not subclassing.

### Systems

- A system is a pure function `update(world, rng, dt)` that reads and writes component
  columns. Systems run in a **fixed, declared order** each tick (deterministic schedule).
- Systems receive an **injected forked RNG stream** (ADR-0002), never a global.
- Systems never touch render/DOM. Render reads component columns through the `Renderer`
  seam (ADR-0004).

### Queries and archetypes (lightweight)

- Queries are expressed as "entities that have components A, B, C", resolved via per-entity
  **bitmask signatures** (one bitset of component presence per entity). Iteration walks the
  active entity list and tests the mask — simple and deterministic. No archetype-graph
  migration machinery in v1 (avoid complexity we don't need at hundreds of entities).
- Spatial queries (neighborhood, affinity) are served by a **uniform grid / spatial hash**
  (see performance budget) rebuilt each tick, not by the ECS itself.

### Data-driven species/behavior

- **Species, action catalogs, trait ranges, and need parameters are data tables**
  (TS object literals / JSON-like config), consumed by generic systems. Utility-AI
  considerations and actions are registered entries, not `switch` statements over hardcoded
  species. This is what makes "add fauna later" a data task.

### Serialization & hashing

- The entire ECS state (component columns + entity table) is serializable to a plain
  structure and hashable (`hashWorld`) deterministically, enabling regression tests and a
  future Web Worker boundary (post/transfer the state).

## Consequences

**Positive**

- Adding fauna/new traits is a **data** change (register components + tables), satisfying
  the brief's core ECS requirement.
- SoA + typed arrays give cache-friendly full-population scans (needs, aging, AI) and cheap,
  stable hashing for determinism tests.
- Pure-data components with no DOM refs make the sim trivially serializable and
  Worker-ready, and keep sim/render separation structurally enforced.
- A tiny custom core (no third-party ECS) is fully auditable for determinism — critical
  given ADR-0002.

**Negative / costs**

- We write and maintain the ECS ourselves (entity table, columns, masks, scheduler). This is
  real code, but small and well-scoped for v1 entity counts.
- SoA is less ergonomic than "an object per being"; accessing a being means indexing several
  columns. Mitigated by small accessor helpers / a "being view" read-model.
- No archetype migration means very large/sparse component sets could be less optimal; not a
  concern at hundreds of entities, revisit only if counts grow by orders of magnitude.

**Neutral**

- The query model is deliberately simple (mask test per entity). Replaceable later without
  changing component storage if profiling demands it.

## Alternatives considered

- **Third-party ECS (bitecs, miniplex, becsy, etc.).**
  - *bitecs*: very fast, SoA, deterministic-friendly — but it's an external dependency in the
    determinism-critical core (ADR-0001 dependency policy) and its internals would need
    auditing for our bit-exact guarantees. We keep the core in-house for v1; bitecs remains a
    credible future migration if perf demands it.
  - *miniplex*: ergonomic, object-oriented (AoS), less suited to bulk numeric scans and
    typed-array hashing. Rejected for the hot path.
  - Rejected now; revisit via ADR only if the custom core becomes a bottleneck.
- **Classic OOP class hierarchy (`class Human extends Being`).** Rejected outright: directly
  violates "data over types" and makes adding fauna a rewrite.
- **Plain array of plain being-objects (AoS), no ECS.** Simpler to start, but worse cache
  behavior for full scans, harder to hash stably, and it re-couples species logic into object
  methods. Rejected to honor the ECS mandate and performance budget.
- **Full archetype/chunked ECS (ECS "done properly").** Overkill for hundreds of entities;
  adds migration complexity and more surface for determinism bugs. Deferred.
