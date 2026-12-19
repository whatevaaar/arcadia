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
