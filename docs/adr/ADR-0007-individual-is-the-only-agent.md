# ADR-0007: The individual is the only agent — macro structures are derived views

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** architecture, invariant, emergence, clans, nations, ideologies

## Context

The brief's first and non-negotiable architecture law: **the individual is the only agent.**
Clans, nations, cities, ideologies, and sects are **derived views recomputed from
individuals** — never independent agents. This is what keeps micro and macro **always
coherent**: there is no way for a "nation object" to hold a belief or take an action that
contradicts its members, because the nation has no independent state or will.

The system still needs to _name_, _color_, _track_, and _narrate_ these macro structures, and
to make decisions that look collective (clan cooperation, nation going to war). The challenge
is to express all of that **without** creating autonomous macro-agents, while keeping it
deterministic (ADR-0002) and performant (recomputation can be O(n²) if naive).

The downstream phases depend on this:

- Phase 2: affinity graph → community detection → **clans** (derived).
- Phase 3: beliefs as vectors spread by bounded-confidence dynamics → **ideologies/schisms**
  (derived from individuals' belief states).
- Phase 4: clans federate → **nations**; density → **settlements/cities**; conflict from
  resource scarcity or ideological distance (derived relations between derived polities).

## Decision

### 1. Only individuals have agency and authoritative state

- The ECS stores state and runs decisions (**utility-AI**, movement, needs, beliefs, memory)
  **only at the individual level**. A being chooses actions; a clan does not.
- There is **no** component or system that gives a macro structure its own goals, utility
  function, memory, or belief independent of its members.

### 2. Macro structures are derived read-models, recomputed from individuals

- **Clans** = output of community detection over the affinity graph (ADR to be referenced in
  Phase 2). A clan is an **id + membership set + aggregated attributes** (name, color,
  territory, centroid, aggregate stance) computed from its members. It is a _view_, cached per
  tick (or per N ticks) for performance, not an agent.
- **Ideologies** = clusters in belief-vector space (bounded-confidence dynamics). An ideology
  is a derived label over individuals who share a belief region, with aggregate dogma =
  summary of members' belief vectors.
- **Settlements/cities** = density structures derived from spatial clustering of individuals.
- **Nations** = derived federations of clans (meta-community over the clan graph), with
  capital = densest settlement.

- All of these are recomputed deterministically from individual state each cycle. Their
  attributes (names, colors, territories, stances) are **functions of their members**.

### 3. "Collective behavior" is modeled as individual behavior conditioned on derived views

- When the narrative needs "the clan shares resources" or "the nation goes to war," that is
  implemented as **individuals acting**, where each individual's utility-AI is **conditioned
  on the derived view** it belongs to (its clan membership, its nation's relations, its
  ideology's distance to a neighbor). The derived view is an **input/signal** to individual
  decisions, never an actor.
- Example: a "war" is an emergent pattern of many individuals' hostile actions toward members
  of an out-group, triggered by individual-level thresholds that read derived signals
  (resource scarcity in my territory, large ideological distance to the neighboring polity).
  The chronicle (ADR-0006) _names_ this pattern "war," but no war-agent exists.

### 4. Identity continuity of derived structures

- Because clans/ideologies/nations are recomputed, we must keep **stable identities** across
  recomputation (so a clan's saga persists even as membership shifts). Use a deterministic
  **matching step**: match this cycle's communities to the previous cycle's by membership
  overlap (e.g., Jaccard over members), carrying forward id, name, and color when overlap
  exceeds a threshold; otherwise register a birth/merge/split/dissolution **event** (feeding
  the chronicle). This keeps derived views as views while giving narrative continuity.

### 5. Determinism and performance

- Recomputation uses the seeded RNG where any tie-breaking/stochastic step is needed, and
  deterministic iteration orders (ADR-0002/0003).
- Spatial partitioning (grid/hash) bounds the cost of building affinity/neighborhood graphs
  (performance budget); recomputation cadence can be throttled (every N ticks) since macro
  structure changes slowly relative to the sim tick.

## Consequences

**Positive**

- Micro/macro coherence is **structural**: a clan can never believe or do something its
  members don't, because it has no independent state. This eliminates a whole class of
  "the nation decided X but its people want Y" bugs.
- Emergence is genuine: clans/ideologies/nations _arise from_ individual dynamics, which is
  exactly the story-generation goal.
- Clean fit with ECS (ADR-0003): individuals are entities; macro views are derived projections.

**Negative / costs**

- **Recomputation cost**: building graphs and running community detection each cycle is the
  main performance risk; must be partitioned and throttled.
- **Identity continuity** across recomputation needs a careful, deterministic matching step;
  getting birth/merge/split/dissolution events right is non-trivial and is load-bearing for
  the chronicle.
- Expressing collective behavior purely through conditioned individual decisions is more
  subtle than coding a "clan agent"; requires careful design of how derived signals feed
  utility-AI.

**Neutral**

- Derived views are cached for performance; the cache is an optimization, not a source of
  truth — the individuals remain authoritative.

## Alternatives considered

- **Macro-agents with their own state/goals (a `Clan`/`Nation` that decides).** The
  conventional approach, but explicitly forbidden by the brief and prone to micro/macro
  incoherence (the headline problem this law prevents). Rejected.
- **Hybrid: derived views that accumulate their own persistent mutable state over time.**
  Tempting for continuity, but it reintroduces independent macro state that can drift from
  members. Rejected; continuity is handled by deterministic identity _matching_ over views,
  with persistent **narrative** records (chronicle) rather than persistent **agent** state.
- **Recompute everything every tick with no throttling/caching.** Correct but wasteful;
  rejected on performance grounds in favor of throttled recomputation with stable ids.
