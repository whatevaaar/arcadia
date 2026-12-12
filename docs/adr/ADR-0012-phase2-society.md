# ADR-0012: Phase 2 society — affinity substrate, in-house deterministic Leiden, clans as derived views

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** society, clans, affinity, community-detection, determinism, phase-2
- **Relates to:** ADR-0002 (determinism), ADR-0005 (sub-cadences), ADR-0006
  (events/narrative/Director), ADR-0007 (the individual is the only agent),
  ADR-0009 (community detection = Leiden, Louvain fallback)

## Context

Phase 2 ("Sociedad") makes **clans emerge** from individual relationships and
become legible, persistent, narratively interesting social bodies — while
keeping the core law intact (ADR-0007): **clans are derived views, never agents.**
ADR-0009 already fixed the detection algorithm (Leiden, Louvain fallback). This
ADR records the concrete Phase-2 implementation decisions that were under-specified
and are costly to reverse (they change world hashes), so they are captured rather
than left implicit.

## Decision

### 1. The affinity graph is a bounded, sparse, per-individual substrate

- Each being tracks at most **K strongest ties** (`maxTiesPerBeing = 10`), each an
  affinity weight in `[0,1]` toward a specific other being. This keeps the graph
  `O(n·K)`, so building it and running community detection stays within budget at
  hundreds of beings, and the world hash stays stable (`src/sim/affinity.ts`).
- Affinity accrues from four legible factors, each weighted explicitly:
  **proximity** (co-location this cadence, discovered via the spatial hash — never
  a global `O(n²)` scan), **gene similarity** (L1 distance), **kinship** (shared
  lineage), and **shared memory** (co-witnessed events). It **decays** each
  affinity cadence (`affinityRetain = 0.985`) and prunes ties below a floor.
- Updates run on a deterministic **sub-cadence** (`affinityCadence = 30` ticks,
  ADR-0005), ascending-slot iteration, no RNG, no clock.

### 2. Community detection: in-house deterministic Leiden (ADR-0009 primary)

- `src/sim/community.ts` implements **Leiden** over an in-house graph primitive:
  Louvain-style local moving + a **refinement phase** (the well-connectedness
  guarantee) + aggregation, iterated to convergence. The Louvain fallback ADR-0009
  sanctions is realised as "skip refinement," but refinement is cheap at this scale
  so it is always on. **We did not need the fallback.**
- Determinism (ADR-0002): dense `0..n-1` node ids remapped from ascending slots;
  all iteration ascending; modularity-gain ties broken by lowest community id; the
  only stochastic step (refinement tie-breaks) draws from an injected **forked**
  seeded stream (`leiden@<tick>`). Same `(seed, graph)` → same partition at tick N.

### 3. Clans are derived views with deterministic identity continuity (ADR-0007)

- `src/sim/society.ts` (`ClanRegistry`) recomputes clans each **clan cadence**
  (`clanCadence = 150` ticks). A community of `>= clanMinSize = 5` becomes a clan.
- **Identity continuity:** each new community is matched to the previous clans by
  **Jaccard** membership overlap; above `clanContinuityJaccard = 0.3` it inherits
  that clan's **id, name (culturegen), color (golden-angle hue), and founding tick**
  — so clans don't flicker. Contested inheritance resolves to the higher overlap.
- **Births/merges/splits/dissolutions/migrations** are detected from membership
  deltas and emitted as chronicle events (ADR-0006). A merge = a new clan drawing
  significant membership from ≥2 prior clans; a split = a prior clan scattering into
  ≥2 new clans; a migration = a surviving clan's centroid shifting beyond a
  threshold. The "other" clan named in merge/split is always a **distinct** clan
  from the identity-inheriting one, so the Spanish reads coherently.
- Derived attributes: name, color, membership, centroid + **territory** radius
  (≈2× RMS member spread — a density blob), mean genes (nascent culture signature),
  age, dominant culture, notable members, bounded size history (the saga curve).

### 4. Collective behavior = individuals conditioned on derived clan signals

Per ADR-0007, no clan acts. Individuals read their **derived** clan membership and
adjust their own utility-AI / steering:

- **In-clan tolerance:** a clanmate's aggression is far less threatening
  (`clanThreatReduction = 0.6`); a **rival**-clan member's is more so, scaled by
  the live rivalry — the seed of feud tension at borders.
- **Mild spatial cohesion:** a member who strays beyond its clan's territory is
  gently steered back toward the centroid (`clanCohesion`), so clans stay legible.
- **Feuds are state, not agents:** an inter-clan **rivalry** score rises from
  cross-clan contact near territorial borders and decays over time; crossing
  `feudIgniteThreshold` / `feudCoolThreshold` emits ignite/cool events
  (edge-triggered). Organized war is Phase 4; Phase 2 stays at tension/feud level.

### 5. Hashing, Director, scheduling

- The affinity graph and clan/feud state are **folded into the world hash** (with
  weights quantised to avoid float-drift instability), so regression hashing
  captures Phase-2 social state (ADR-0002).
- `computeDrama` stays a **pure function**; Phase 2 adds social-scale terms
  (clan dominance, hottest feud, pluralism, border-caught beings) at modest weights
  so a clan-riven world reads as more dramatic without swamping individual drama.
- All heavy work (affinity build, detection, clan recompute, Director) runs on
  deterministic tick-indexed sub-cadences (ADR-0005).

## Tuned knobs and measured dynamics

Default knobs live in `src/sim/config.ts`. Measured over multi-thousand-tick
headless runs across several seeds (pop ~230-280): **7–11 distinguishable clans**
coexist at any time (avg ~8-9); **16–19 clan identities persist ≥1 minute** of sim
time, with max lifetimes of several minutes; the partition is non-trivial (largest
clan well under 90% of the population, never all singletons). Formation, split,
merge, dissolution and feud-ignite events all fire and narrate in evocative Spanish.

## Consequences

**Positive**

- Genuine emergence: clans arise from individual dynamics; micro/macro stay
  coherent (no clan state can contradict members).
- Stable, legible, named clans with territory and sagas; reproducible per seed.

**Negative / costs**

- The affinity/clan knobs and the detection algorithm are now **world-hash-affecting
  constants** — changing any of them is effectively a world reset and must be
  re-baselined deliberately (like `FIXED_DT`/PRNG).
- The merge/split narration is heuristic; it favours legibility over exhaustive
  taxonomic correctness of every membership shuffle.

**Neutral**

- Detection is behind `detectCommunities(graph, rng)`; swapping Leiden↔Louvain or a
  future method is contained (ADR-0009).
