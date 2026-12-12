# ADR-0013: Phase 3 beliefs — belief vectors, Deffuant–Weisbuch transmission, ideologies as derived density clusters

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** beliefs, ideologies, opinion-dynamics, clustering, determinism, phase-3
- **Relates to:** ADR-0002 (determinism), ADR-0003 (ECS / data over types),
  ADR-0005 (sub-cadences), ADR-0006 (events/narrative/Director), ADR-0007
  (the individual is the only agent), ADR-0009 (community detection = Leiden),
  ADR-0010 (opinion dynamics = Deffuant–Weisbuch bounded confidence)

## Context

Phase 3 ("Creencias") gives beings **beliefs** that spread between them, lets
**ideologies** emerge as derived clusters in belief space, and lets them
**schism** into sects — with prophets, conversions, heresies and martyr-founded
faiths. ADR-0010 already fixed the opinion-dynamics model (Deffuant–Weisbuch,
pairwise bounded confidence). ADR-0007 fixes that ideologies are **derived
views**, never agents. This ADR records the concrete, hash-affecting Phase-3
implementation decisions that were under-specified and are costly to reverse.

Two choices were genuinely open and are decided here:

1. **How to cluster beings in belief space into ideologies.** Clans (Phase 2)
   use the affinity graph + Leiden (ADR-0009). Beliefs are different: they live
   in a **small, fixed, continuous vector space** (4 named axes), so proximity in
   that space _is_ the ideology signal. We could (a) build a belief-kNN graph and
   feed the existing Leiden, or (b) run deterministic density/threshold clustering
   directly in belief space. This is architectural because it changes world hashes
   and the whole ideology landscape.
2. **The belief axes and conviction model** — the named value dimensions and how
   genes modulate how strongly a being holds and pushes its beliefs.

## Decision

### 1. Belief vector: four named value axes + a conviction scalar (ECS component)

- Each being holds a **belief vector** over **four fixed, named value axes**, each
  in `[0,1]` where the **named pole is high** (`1`) and its opposite is low (`0`):
  - **communalism** (communalism ↔ individualism)
  - **tradition** (tradition ↔ change)
  - **austerity** (austerity ↔ indulgence)
  - **militance** (militance ↔ pacifism)

  Named so dogmas can be described in Spanish from the mean vector (an axis near
  an extreme → a stated creed). The axes are declared as an ordered tuple
  (`BELIEF_AXES`) so the ECS column layout and hashing stay fixed and
  deterministic, exactly like `GENE_KEYS`/`NEED_KEYS` (ADR-0003).

- A being also holds a **conviction** (zeal) scalar in `[0,1]`, **gene-influenced**
  at birth from **piety** and **ambition** (`conviction = clamp01(0.5·piety +
0.3·ambition + 0.2·noise)`, seeded). Conviction modulates (a) how strongly the
  being **pushes** its beliefs on others (asymmetric DW weight) and (b) how
  **resistant** it is to being moved. High-conviction + extreme belief + the right
  genes is the raw material of a **prophet**.

- Belief state is a new SoA ECS component (`belief`: 4 axis fields + `conviction`),
  set at birth. Children inherit the **mean of parents' belief vectors + seeded
  Gaussian drift** (beliefs are learned/transmitted, so inheritance is a soft
  starting prior, not a hard gene), and conviction from their own genes.

### 2. Transmission: Deffuant–Weisbuch along affinity/proximity ties (ADR-0010)

- On a deterministic **belief sub-cadence** (`beliefCadence`, ADR-0005), pairs of
  beings that are socially connected (high-affinity ties and/or co-located within
  the social radius, discovered via the affinity graph + spatial hash — never a
  global `O(n²)` scan) interact pairwise:
  - If the **belief distance** `d(a,b)` is **within the confidence threshold**
    `confidenceThreshold`, each moves **toward** the other by the convergence
    factor `mu`, weighted by the partner's conviction and the tie's affinity
    (so persuasive, well-liked neighbours pull harder). Symmetric in form,
    asymmetric in magnitude via conviction (a zealot barely moves; a doubter
    moves a lot).
  - If **beyond** the threshold, **no convergence**; and if **well beyond** a
    larger `repulsionThreshold` _and_ both beings are high-conviction, a small
    **divergence** (`repulsion`) pushes them apart — the modelled source of
    **polarization** and the seed of schism pressure.
- Fully seeded/deterministic (ADR-0002): pair iteration is ascending-slot,
  ascending-partner; the only RNG is a forked, labelled stream used for
  deterministic interaction subsampling (so not every pair interacts every
  cadence — cheaper and more organic). Vector arithmetic uses only `+ - * /`;
  distance uses the sanctioned `simMath.sqrt`.
- Transmission is **stronger within clans / high-affinity ties but can cross clan
  boundaries**: it runs off the affinity graph and raw proximity, which cross
  clans, so **ideology ≠ clan**. That cross-cutting is deliberate (seed of
  Phase-4 ideological conflict).

### 3. Ideologies: derived density clusters in belief space (NOT Leiden)

- Ideologies are recomputed on an **ideology sub-cadence** (`ideologyCadence`,
  coarser than belief transmission) by **deterministic density/threshold
  clustering directly in the 4-D belief space**, not by building a belief-kNN
  graph for Leiden. The method is a single-link / flood-fill agglomeration:
  beings within `clusterRadius` (belief distance) of an already-seeded cluster
  member join it; seeds are chosen in a deterministic order (by descending
  conviction, then ascending slot, so **high-conviction beings anchor clusters** —
  the natural attractors/prophets). Clusters below `ideologyMinSize` are dropped
  (their members are "unaffiliated", still holding beliefs).

  **Rationale over belief-kNN + Leiden:**
  - Belief space is **low-dimensional and continuous**; Euclidean proximity is
    directly meaningful, so density clustering captures ideologies more faithfully
    (and controllably, via one radius knob) than modularity over a synthesised
    graph.
  - It is **cheaper and simpler to make bit-exact**: no graph build, no modularity
    arithmetic, no refinement phase — just distances (`simMath.sqrt`) and a
    deterministic seed/flood order.
  - Leiden is retained for **clans** (ADR-0009), where the substrate genuinely
    **is** a graph (the affinity graph). Using the right tool per substrate keeps
    each derivation faithful. Belief-kNN + Leiden is kept in mind behind the
    `clusterBeliefs(...)` seam if density clustering ever proves too blunt.

- An ideology is a derived **id + membership + aggregate attributes**: name (via
  culturegen's ideology namer), **mean belief vector + Spanish dogma/tenets text**
  (derived from axes near an extreme), adherents, mean conviction, founding tick,
  **prophet/founder** (the highest-conviction, most-extreme anchor), **parent
  ideology** (for schisms), notable adherents. It is a _view_, cached per cadence,
  never an agent (ADR-0007).

### 4. Identity continuity, schism, prophets, martyrs

- **Identity continuity** like clans (ADR-0007): match this cadence's clusters to
  the previous ideologies by **membership overlap (Jaccard)**; carry id/name/
  founding/prophet forward above `ideologyContinuityJaccard`, else register a
  **birth / conversion / schism / extinction** event. Contested inheritance
  resolves by greater overlap (deterministic).
- **Schism**: when a surviving ideology's **internal belief variance** exceeds
  `schismVariance`, or a high-conviction subgroup drifts past `clusterRadius`, the
  cluster splits into a **parent faith + a sect**; the sect records its **parent
  ideology id** and a schism event names both faiths in Spanish.
- **Prophets**: emergence is deterministic — the anchor (highest conviction, most
  extreme belief, with piety/ambition genes above a bar) of a new ideology is its
  **prophet/founder** and pulls nearby believers toward its vector (the clustering
  seed order already encodes this attraction).
- **Martyr → religion**: when a notable adherent/prophet **dies** (especially amid
  a feud), their belief **crystallizes** — the ideology that remembers them (via
  the existing memory/event system) gets a **conviction/cohesion boost** and a
  **martyrdom** event, strengthening the faith. This closes the loop between
  Phase-1 death, Phase-2 feuds, and Phase-3 faith.

### 5. Parameters as data; folded into the world hash

- All thresholds (`confidenceThreshold`, `mu`, `repulsionThreshold`, `repulsion`,
  `clusterRadius`, `ideologyMinSize`, `schismVariance`, continuity Jaccard, the
  cadences, the interaction subsample rate) are **data-table parameters** in
  `WorldConfig` (ADR-0003), tunable without code changes.
- Belief state (per-being vector + conviction) and the derived ideology/feud state
  are **folded into the world hash** (quantised like clan weights) so Phase-3
  state is captured by regression hashing (ADR-0002).

## Consequences

**Positive**

- Beliefs spread as "just another thing that happens when two beings socialize"
  (ADR-0010), reusing the affinity substrate; ideologies cross-cut clans by
  construction, giving the Phase-4 tension for free.
- Density clustering in a tiny continuous space is cheap, controllable with one
  radius, and bit-exact — a good fit for a throttled sub-cadence derivation.
- The derived-view + identity-continuity pattern is shared with clans
  (ADR-0007/0012), so ideologies get sagas/continuity/schism narration with the
  same, already-proven machinery.

**Negative / costs**

- Two clustering methods now coexist (Leiden for clans, density for ideologies);
  justified because the substrates differ (graph vs continuous space), but it is
  more surface area.
- DW + density clustering are both threshold-sensitive: the demo must be tuned so
  ideologies form, spread and occasionally schism on a watchable timescale (not
  instant monoculture, not frozen noise). The knobs are data, tuned empirically.
- Any change to the axes, thresholds, cadences or the clustering rule changes
  world hashes — a world-reset change, re-baselined deliberately (like the PRNG,
  `FIXED_DT`, and the Leiden tie-break discipline).

**Neutral**

- The method sits behind `updateBeliefs(...)` and `clusterBeliefs(...)` seams, so
  switching DW↔HK or density↔(belief-kNN + Leiden) later is a contained change.

## Alternatives considered

- **Belief-kNN graph + Leiden (reuse ADR-0009).** Uniform with clans, but
  synthesises a graph from a space where Euclidean proximity is already the
  signal, adding cost and a less faithful, harder-to-tune partition. Rejected as
  primary; kept behind the seam.
- **k-means / fixed-k clustering.** Needs a chosen `k`, which contradicts
  _emergent_ ideology count (births/schisms/extinctions must change `k` over
  time). Rejected.
- **Hegselmann–Krause group averaging for transmission.** Rejected by ADR-0010
  as primary (global, synchronous, less event-native); unchanged here.
- **Belief as a gene (heritable, fixed for life).** Defeats the point — beliefs
  must be _transmitted_ and _changed_, not inherited immutably. Rejected;
  inheritance is only a soft starting prior.
