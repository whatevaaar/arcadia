# ADR-0009: Community detection algorithm — Leiden, with Louvain as fallback

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** society, clans, community-detection, determinism
- **Implementation phase:** Phase 2 (this ADR is accepted now; the code lands in Phase 2)

## Context

Phase 2 ("Society") derives **clans** from individuals: it builds an **affinity graph**
(edges from proximity + gene similarity + shared memory) and runs **community detection** over
it to partition beings into clusters that become named clans (ADR-0007: clans are _derived
views_, never agents). The choice of community-detection algorithm is a hard, reproducibility-
affecting decision because:

- It directly determines clan membership, and therefore every downstream narrative structure
  (clan sagas, nations that federate clans in Phase 4, ideology/clan correlation).
- It must be **deterministic** (ADR-0002): the same seed and the same graph must always yield
  the same partition, bit-for-bit, across machines. Any stochastic step (node visiting order,
  tie-breaking) must flow through the injected seeded PRNG and a fixed iteration order.
- It runs on a **throttled cadence** (every N ticks, a sub-cadence per ADR-0005 notes), over
  hundreds of nodes — so its cost must be acceptable but is not the hot per-tick path.

The two mainstream modularity-optimizing algorithms are **Louvain** and **Leiden**. Louvain is
the classic, fast, widely-used method but has a known defect: it can produce **internally
disconnected communities** (a "community" whose members are not actually connected to each
other through the community), and its results can be unstable across runs. **Leiden** (Traag,
Waltman & van Eck, 2019) was designed specifically to fix this: it **guarantees
well-connected communities**, converges to a more stable partition, and is typically faster to
converge in practice.

## Decision

1. **Primary algorithm: Leiden.** Use the Leiden algorithm for community detection over the
   affinity graph to derive clans (and, in Phase 4, as the meta-community method over the clan
   graph to derive nations). Chosen for its **guarantee of well-connected communities** and its
   **stability**, both of which matter for coherent, persistent clan identities and sagas
   (ADR-0007 identity continuity).
2. **Determinism requirements (ADR-0002):** the implementation must be fully deterministic:
   - All node/neighbor iteration happens in a **fixed, explicit order** (sorted by stable
     entity id), never over raw `Map`/`Set` insertion order.
   - Every stochastic step (the local-moving/refinement randomness Leiden uses) draws from an
     **injected, forked seeded PRNG** stream labeled for this subsystem.
   - Tie-breaks in modularity gain resolve by a deterministic rule (lowest stable id first),
     with the PRNG used only where the algorithm genuinely requires randomness.
   - No engine-variant transcendental math in the modularity computation that would break
     cross-engine bit-exactness; use the sanctioned `simMath` helpers if any is needed.
3. **Fallback: Louvain.** If, during Phase 2 implementation and profiling, Leiden's complexity
   proves unjustified at Arcadia's scale (hundreds of beings, throttled recomputation) — or if a
   correct, auditable deterministic Leiden implementation proves disproportionately costly to
   build/maintain in-house — fall back to a **deterministic Louvain** with the same determinism
   requirements above. The fallback is a Phase-2 engineering decision recorded as a short note,
   not a new ADR, because this ADR already sanctions it.
4. **In-house, auditable implementation.** Per ADR-0001's dependency policy and ADR-0002's
   determinism-critical-core stance, the algorithm is implemented in-house (or on top of a
   small, audited, deterministic graph primitive) rather than pulling a heavy graph library
   whose internal iteration order and randomness we cannot guarantee.

## Consequences

**Positive**

- Leiden's well-connectedness guarantee avoids a class of incoherent clans (a "clan" whose
  members aren't actually affiliated), which would read as nonsense in the chronicle.
- More stable partitions reduce spurious clan churn across recomputations, helping the
  identity-continuity matching (ADR-0007) and making sagas read coherently.
- Having Louvain as a sanctioned fallback de-risks the phase: we are not blocked if Leiden's
  deterministic implementation proves too costly.

**Negative / costs**

- Leiden is more involved to implement correctly than Louvain (it adds a refinement phase);
  the in-house deterministic version is real work, landing in Phase 2.
- Any change to the algorithm (or its tie-break/seed discipline) changes clan partitions and
  therefore world hashes — so it is, like the PRNG and `FIXED_DT`, effectively a world-reset
  change and must be re-baselined deliberately.

**Neutral**

- The method is behind a `detectCommunities(graph, rng)` seam, so swapping Leiden↔Louvain (or
  a future method) is a contained change that does not touch the affinity-graph builder or the
  clan derived-view code.

## Alternatives considered

- **Louvain as primary.** Faster and simpler, but can yield internally disconnected
  communities and less stable partitions — worse for coherent, persistent clan narratives.
  Retained only as the **fallback**.
- **Label propagation.** Very fast and simple, but notoriously unstable/non-deterministic in
  spirit (order-sensitive, can oscillate) and produces lower-quality communities. Rejected for
  the reproducibility and coherence requirements.
- **Spectral clustering / modularity via eigenvectors.** Higher quality in some regimes but
  heavy (eigen-decomposition), harder to make bit-exact across engines, and overkill at this
  scale. Rejected.
- **A third-party graph/community library (e.g. graphology-communities-louvain).** Rejected
  for the determinism-critical core per ADR-0001/0002: we cannot guarantee its iteration order
  and RNG are under our deterministic control. Could be revisited only if audited.
