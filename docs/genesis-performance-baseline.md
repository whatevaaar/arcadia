# Second Genesis long-run baseline

The active benchmark is `npm run genesis:baseline`; classic is available as
`npm run classic:baseline`. Timing is informational and host dependent; the
canonical hashes and checkpoint round trips are executable regression gates.

| Seed         | 180-day digest | Historical beings | Living | Events | Checkpoint bytes |
| ------------ | -------------- | ----------------: | -----: | -----: | ---------------: |
| ogfbmuitc2hr | 1e4d5981       |                38 |     17 |   2203 |           998473 |
| abc          | 41148625       |                11 |      0 |    241 |           105848 |
| mild         | f413836b       |                36 |     17 |   1932 |           939466 |

The pre- and post-refactor digests and sizes match. Ordered history lookups now
use binary search for IDs and for the suffix consumed by the director/observer.
The append-only chronology is validated on checkpoint load.

The active game still retains all history; at 180 days the growing worlds use
roughly 1 MB of serialized checkpoint data. Do not discard history to reduce size:
future storage changes should use a separate migration and preserve all identities
and causal references. A single local timing run does not establish a speedup.
The CI artifact records tick and restoration timings at days 30, 90 and 180.
