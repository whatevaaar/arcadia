# Second Genesis — experimental implementation

**Entry:** fresh root URLs launch Second Genesis; existing seed-only URLs retain
the classic ruleset. Explicit test world:
`/?ruleset=genesis-v2&seed=ogfbmuitc2hr`.

Second Genesis uses a small deterministic domain model, separate from the legacy
ECS. Its permanent identities, chronological facts, material places and culture
are authoritative; the renderer reads them. Existing legacy simulation and
golden regression tests were not rewritten. Earlier experimental checkpoints
receive defaults for new fields; a seed-only link is not a checkpoint and
cross-revision replay is not guaranteed to be identical.

## What to try

- Select someone by portrait, follow their movement, inspect a goal and the
  people they care about. Pause, speed up, or advance to the next milestone.
- Watch harvesting, carrying, consuming, building and the changing village
  skyline. Inspect a building to see the people who built it and its history.
- Read a hunger thread from shortage to response/recovery or loss.
- Compare the open hand, reserve keepers and remembrance traditions. Their
  origin, costs, vows, membership, succession and dissent live in world state.
- Watch a migration, new settlement, family lineage, irrigation discovery and a
  courier delivering goods; inspect the settlement timeline to compare epochs.

## Verification

Each phase has focused deterministic tests; the fast gate includes format,
lint, typecheck, tests and production build. Phase 6 extends the multi-seed
48-day test: some founders die, some survive, population can grow via actual
births, and multiple seeds show distinct settlement counts and successful
material exchanges. This supersedes the phase-4 expectation that every seed
must suffer a founder death because survival strategies now exist.

The attached playtest gates in the roadmap remain unvalidated by independent
observers. No local browser executable was available in the implementation
environment, so desktop/mobile visual smoke and accessibility review remain
required. The new art is original programmatic pixel sprites and terrain,
not a final commissioned asset set. Audio, elaborate character commitments,
large-scale warfare/territorial ownership, full knowledge forgetting and
historical map replay are not complete. Current macro politics are small-scale
councils, migration approvals and bilateral material agreements rather than a
complete political simulation. This is a candidate playable recovery, not a
claim that the game is already compelling.

## Next gate

Play 10–15 minutes without coaching: name a memorable being, describe one
connected cause/decision/consequence, and say whether you want to see what
happens next. If not, revise the micro loop and expressive visuals, not the
number of systems.
