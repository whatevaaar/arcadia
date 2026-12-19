# ADR-0019 — Versioned histories and persistent institutions

- Status: Accepted for Second Genesis; ADR-0007 remains the v1 contract.
- Context: the previous derived-only architecture cannot retain accumulated labor,
  commitments, culture or institutions independently of current spatial clusters.
- Decision: preserve the v1 ruleset; create a separately versioned simulation.
  Individuals keep decision authority. Places, artifacts, beliefs, offices and
  institutions hold durable authoritative state created or changed by committed
  actions. Read models and community detection are projections, not authority.
  Persistent domain IDs must be independent of storage handles. Historical events
  include explicit causal references. Versioned checkpoints include all future-
  affecting state, not just a seed.
- Consequences: new events and behavior change hashes intentionally; replay
  remains deterministic within the ruleset. Tests cover identity reuse, causal
  consequences, inventory conservation and projections that do not mutate state.
  Do not migrate old saves implicitly or delete the old ruleset before the new
  observer loop is proven.
- Implementation order: identity/archive, intimate life, material village,
  storyteller, culture, civilization. See ../second-genesis-roadmap.md.
