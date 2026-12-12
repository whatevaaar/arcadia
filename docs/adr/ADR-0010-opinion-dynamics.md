# ADR-0010: Opinion dynamics model — Deffuant–Weisbuch (bounded confidence)

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** beliefs, ideologies, opinion-dynamics, determinism
- **Implementation phase:** Phase 3 (this ADR is accepted now; the code lands in Phase 3)

## Context

Phase 3 ("Beliefs") models beliefs as **vectors** that spread between individuals and that can
**schism** when belief distance within a group exceeds a threshold. Ideologies are _derived
views_ over individuals who share a region of belief space (ADR-0007), not agents. We must
choose a concrete **opinion-dynamics model** for how an individual's belief vector updates as a
function of whom it interacts with.

The two canonical **bounded-confidence** models are:

- **Deffuant–Weisbuch (DW):** a **pairwise** model. At each interaction step two agents meet
  (here: along an affinity/interaction edge); if their opinions are within a confidence
  threshold `d`, they move toward each other by a convergence factor `µ`; otherwise nothing
  happens. Updates are **local, pairwise, event-driven, and incremental**.
- **Hegselmann–Krause (HK):** a **group-averaging** model. Each agent simultaneously moves
  toward the **average** opinion of _all_ other agents currently within its confidence
  threshold. Updates are synchronous and require, per agent per step, a neighborhood scan and
  an average.

Both must be **deterministic** (ADR-0002): any stochastic element (interaction partner
selection, update order) flows through the injected seeded PRNG with a fixed iteration order.

Arcadia's structure favors the pairwise model: beliefs already spread **along affinity /
interaction edges** between individuals (ADR-0007: the individual is the only agent, acting on
derived signals), social contact is inherently pairwise and event-driven, and we want cheap
**incremental** updates folded into the existing interaction/socialize events rather than a
separate global averaging pass.

## Decision

1. **Adopt Deffuant–Weisbuch (bounded-confidence, pairwise).** When two beings interact along
   an affinity/interaction edge, compare their belief vectors; if the distance is within the
   confidence threshold `d`, each moves toward the other by convergence factor `µ`
   (symmetric by default); if beyond `d`, no convergence (and, past a larger distance, this
   contributes to **schism** pressure, ADR referenced in Phase 3).
2. **Rationale over Hegselmann–Krause:**
   - **Agent-pairwise and event-driven:** DW maps directly onto individual-to-individual
     transmission on the affinity graph, consistent with "the individual is the only agent"
     (ADR-0007). HK's simultaneous group-averaging is a more global, less event-native
     operation.
   - **Cheaper incremental updates:** DW folds into the per-interaction path (O(1) per
     interaction), reusing the socialize/affinity events we already compute. HK requires a
     within-threshold neighborhood scan and average per agent per step — more work and a
     separate pass.
   - **Richer emergent structure for narrative:** DW's stochastic pairwise meetings naturally
     yield fragmentation into multiple opinion clusters (fertile ground for ideologies and
     schisms), which serves the story-generation goal.
3. **Determinism (ADR-0002):** interaction partner order and any pairwise selection draw from
   an **injected, forked seeded PRNG** labeled for this subsystem; belief updates iterate in a
   fixed order (by stable entity id / deterministic edge order). Vector arithmetic uses only
   bit-exact operations (`+ - * /`); any transcendental need routes through `simMath`.
4. **Parameters as data (ADR-0003):** confidence threshold `d`, convergence factor `µ`, and the
   schism distance threshold are **data-table parameters**, tunable without code changes and
   part of the deterministic configuration.

## Consequences

**Positive**

- Natural fit with the individual-agent, edge-based interaction model (ADR-0007); belief spread
  is just another thing that happens when two beings socialize.
- Incremental, cheap updates keep the belief system within the performance budget and off a
  separate global pass.
- Produces multi-cluster fragmentation and schisms readily, feeding Phase 3's ideology/schism
  acceptance criteria.

**Negative / costs**

- DW outcomes depend on interaction scheduling; we must fix interaction order deterministically
  (seeded) so results are reproducible — discipline required, but already mandated by ADR-0002.
- Pairwise stochastic dynamics can be noisier run-to-run _conceptually_, but determinism makes
  each seed's trajectory exact and reproducible.

**Neutral**

- The update rule sits behind a small `updateBeliefs(interactions, rng)` seam, so switching to
  Hegselmann–Krause (or a hybrid) later is a contained change if the narrative ever calls for
  group-averaging behavior.

## Alternatives considered

- **Hegselmann–Krause (group averaging).** A reasonable bounded-confidence alternative, but a
  more global, synchronous, per-agent-average operation that fits the individual-agent/edge
  model less naturally and costs more per step. Rejected as primary; kept in mind as a possible
  future variant behind the same seam.
- **Unbounded/linear consensus (DeGroot-style).** Everyone converges to a single consensus;
  produces no lasting disagreement, ideologies, or schisms. Rejected — it defeats the entire
  point of Phase 3.
- **Discrete/binary opinion models (voter model, majority rule).** Too coarse for the
  vector-valued belief space and the nuanced ideology clustering we want. Rejected.
- **LLM/semantic belief modeling.** Non-goal and non-deterministic (ADR-0006). Rejected.
