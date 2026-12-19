# Arcadia — Living Chronicle

Playtest: seed ogfbmuitc2hr, day 49. Real relationships, faith and trade emerged, but
routine notifications buried meaningful changes; starvation looked identical to peace.

The player observes rather than micromanages. Design for curiosity, attachment,
anticipation, consequences. No scripted hero or forced happy ending.

| Phase | Work                | Acceptance                                                                                                                                                                 |
| ----- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 07    | Single world        | All seed URLs launch Genesis; no classic toggle or legacy client bundle. Keep old engine tests as historical reference, not a playable mode.                               |
| 08    | Narrative direction | Rank actual events, keep coherent long-term arcs, distinguish cause from chronology, surface local crisis and meaningful milestones.                                       |
| 09    | Individuality       | Small initial cast, enduring specific attachments and preferences, grief and hunger affect choices/mood, costly moral choices; deterministic checkpoints and stress tests. |
| 10    | Living diorama      | Original procedural pixel art, visible age and temperament, action poses, differentiated resources/buildings and season/scarcity, readable crowded scenes.                 |
| 11    | Observation         | Story-first lens, pin/follow, auto-pause on important changes, inspect actors and linked facts; mobile/desktop layout and end-to-end regression.                           |

Each phase: local format/lint/types/fast tests/build, PR, remote CI, merge only
when checks succeed. No deployment trigger. Review multi-seed outcomes rather
than assume event count implies engagement; production playtest is a separate step.

Old URLs deliberately open the current simulation, not historical replays.
Existing Genesis checkpoints migrate additive state; legacy v1 checkpoints are
not supported. Keep historical baselines in Git.

## Validation and playtest handoff

- Run `npm run verify` and `npm run build`. The Genesis suite checks material
  consequences, meaningful memory retention, save replay, several world seeds,
  story ranking, crowd layout and observation rules. Historical slow tests remain
  scheduled; they are not part of the fast merge gate.
- Open the canonical URL `/?seed=ogfbmuitc2hr`: eight founders, no classic mode.
- Follow three distinct inhabitants. Verify that the first seasonal warning
  pauses time; choose Continuar or turn off Pausa en hitos. Confirm that the
  archive retains significant events, their actors and actual linked facts.
- In the same run, compare the village after frost, construction, scarcity and
  loss. Look for distinct poses, resource depletion and the absence of misleading
  causal claims. Try both mobile and desktop; test save/reload after a loss.
- Subjective success still requires a production playtest: recall three
  inhabitants, retell a causal arc, feel tension before a loss, and want to
  continue watching. Test counts do not prove engagement.

## Phase 12 — calibration after integration

The eight-founder production cast had no deaths in any of eight simulated
49-day runs before resource calibration. That is not a desirable guarantee.
Scale starting harvests and natural food regrowth for smaller founding populations,
without forcing death or changing seeds with 12+ founders. Preserve the prior
resource rules in existing checkpoints. Track the actual production cast across
seeds: possibility of loss **and** sustainable growth, real sacrifice, deterministic
save/load. Keep a commitment, its paid cost and eventual loss in a shared arc.
