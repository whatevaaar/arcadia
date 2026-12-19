# Arcadia: Second Genesis — recovery roadmap

**Status:** Experimental implementation in progress; independent playtest gates pending. See [implementation notes](second-genesis-implementation.md).

**Scope:** Replace the v1 product roadmap, not the deployed v1 yet. This is a
design reset; no engine or gameplay changes are included in this proposal.
The v1 plan and ADR history remain useful historical records.

## Product thesis

Arcadia is a living miniature world that an observer comes to care about.
Individual lives create institutions; those institutions shape later lives.
A good session leaves the observer with a specific story worth retelling,
not just impressive statistics. The world should be legible without reading
a dashboard and should retain visible, material consequences of its history.

The player watches, follows, investigates, saves and revisits. No god powers,
mandatory quests, win condition, LLM, backend or multiplayer in this scope.

### Non-negotiable experience pillars

- **A life before a civilization:** a small cast, distinguishable individuals,
  consequential choices, everyday tenderness and humor before catastrophe.
- **Causal stories, not headlines:** desires + relationships + pressures lead
  to decisions, costs, consequences and sometimes unresolved tensions.
- **History has weight:** people, places, culture, infrastructure and knowledge
  survive or are lost; their histories remain discoverable.
- **Readability through action:** the world and animation communicate what is
  happening first. Sound, text and data clarify rather than replace action.
- **Observer curiosity:** the loop is know → care → anticipate → discover →
  remember. User agency is attention, interpretation and exploration.

## What changes in the architecture

Keep TypeScript, Vite, ECS for hot numeric state, spatial partitioning, fixed
timestep, seeded RNG streams, renderer boundary and the fast/slow test split.
Preserve deterministic replay within a version, not old outcomes across a
changed simulation.

Supersede the **derived-only / individual-only authority restriction** in
ADR-0007. Individuals retain agency; institutions may have persistent state
and collective commitments produced by decisions of members. Their assets,
laws, beliefs, offices and obligations can outlive a specific population.
Community detection may suggest candidates, not unilaterally create or erase
families, temples, cities or states. A settlement is a place, not a density blob.

The successor ADR should define authority and invariants:

- A permanent BeingId (and IDs for settlements, institutions, items and events)
  identifies historical subjects. ECS slots and generations are internal handles.
- Domain events are records of committed state changes, with actor, target,
  place, tick and causal links. The event feed is a bounded projection; an
  independent historical archive retains material events and summaries.
- Individual durable commitments (goals, promises, kinship, beliefs, injuries,
  skills, emotional memories) live outside the fleeting perception context.
- A persistent place has inventory, structures, infrastructure and membership
  history. Institutions own policies and assets; accountable members enact
  decisions and may dissent or refuse. Projections never write sim state.
- Use explicit deterministic commands and outcome events with stable ordering;
  reserve independent RNG streams for subsystems. Version simulation, save and
  narrative schemas. Keep legacy v1 runnable until the replacement is proven.
- Split living-world.ts into system modules incrementally, by behavior boundary;
  no full rewrite and no speculative generic framework.

New mechanics and intended balance changes may invalidate old golden hashes.
Record the reason for each rebaseline and test the new invariant; do not update
goldens merely to make CI green. A legacy replay remains on the legacy version,
not an implied exact replay on a different ruleset.

## Scope guard

Hide/quarantine v1 macro overlays, automatic faith/realm churn and forced macro
headlines in the new experience until their replacement gates are met. Preserve
them in the v1 mode while useful; do not keep two implementations indefinitely.
Do not build a grand technology tree, hundreds of professions, procedural
dialogue, weather encyclopedia or world-scale politics in the first slice.

Default initial target: 12–20 founders in one small geographically legible place.
Exact counts, minutes and numeric gates below are hypotheses: tune via playtests,
documenting changes rather than silently moving the target.

## Implementation sequence

Every phase is a reviewable PR (split into smaller implementation PRs if needed),
with a runnable demo, tests and a short before/after review. Do not merge a
feature merely because CI is green; the phase's experiential gate is separate.

### 0 — Guardrails and baseline

- Inventory existing systems; preserve v1 at a documented commit/tag or route.
- Make a new versioned experimental world route and a seed/scenario harness.
- Record the supplied seed ogfbmuitc2hr plus at least five contrasting seeds:
  population, event frequencies/churn, render timings, salient events and
  representative screenshots. Store benchmark tick and ruleset version.
- Add a small, configurable scenario fixture API so tests can arrange families,
  resource pressure, proximity and conflicting obligations without waiting for
  chance. Fixtures must not dictate character outcomes.
- Establish CI gates for lint, format, typecheck, fast tests and build; add
  targeted slow tests on behavior PRs and an on-demand/nightly multi-seed suite.
  Add browser smoke/visual checks for a few key screens and zoom levels.
- Draft the successor ADR and an explicit list of old assumptions being retired.

**Gate:** reproducible baseline; v1 still runnable; test scenarios run headless.
A new branch/ruleset may intentionally diverge without breaking legacy replay.

### 1 — Identity, memory and truthful causality

- Permanent BeingId; ECS handle lookup by ID; assertions against stale handles.
- Refactor event, affinity, relationships, lineage, roles, follow, search and
  biography references. Store parenthood/partnership as explicit durable edges
  rather than reconstructing it exclusively from recent events or names.
- Archive birth, death, major decisions and social/place history; preserve a
  bounded presentation feed. Historical lookups work after death and slot reuse.
- Explicit causes of injury/death and provenance. Fix war attacks damaging
  distant defenders: range, position and feasible action must be checked.
- Versioned save/load and checkpoint policy; seed alone is not a saved history.
  Add local persistence, resume and export/import in a later sub-PR if needed.
- Separate sim systems behind typed data/commands without broad ECS replacement.

**Gate:** reuse a slot 1,000 times with no identity leakage; old biographies
and family links remain intact after more than 300 events; same-version replay
and save/resume produce equal state/event digests. Starvation and injury have
distinct traceable causes. A dead entity cannot silently become somebody else.

### 2 — One endearing life (first playable vertical slice)

- A cast of 12–20 founders, short memorable names or nicknames, legible
  silhouettes, age and inherited visual traits; show a few relationships on
  entry instead of a dashboard. No initial reigns or named religions.
- Add a small action set with target and duration: help, play, console, gift,
  befriend, avoid, work, care for a dependent and rest. Existing needs remain.
- Add 3–5 contrasting personality traits, 2–3 roles and explicit long-term goals
  with progress, choice, abandonment and conflict. Keep a stable active
  intention until completed/interrupted, rather than reselecting each tick.
- Relationships include directed trust, affection, resentment and commitments
  with meaningful thresholds and changes caused by concrete shared events.
- Emotional memories have subject, effect, relevance, fading/retention; losses,
  gratitude and betrayals influence later decisions. Include positive daily life.
- Introduce expressive portrait/sprites, facial state, action-specific animation,
  restrained diegetic audio and personality cues in this phase, not after all
  simulation work. A custom art bible: silhouette, palette, scale, animation
  frames, lighting, accessibility and original asset pipeline.
- Redesign follow/pin, inspect and time controls. Explain a small number of
  relevant motivations in plain language. Keep original metrics in data mode.

**Gate:** deterministic scenario with friendship/care, conflict and a meaningful
choice. Different traits demonstrably change action/timing under the same
pressure; memories change future decisions. In a 10–15 min blind playtest most
observers can identify a character by name/appearance, explain a motivation and
describe at least one specific interaction. If not, iterate here; no more macro.

### 3 — The first village (material progression)

- Add persistent building sites, labor jobs, named homes, stores and inventories.
  Use simple gather → carry → store → consume and build → complete → use loops.
- Three resource categories maximum at first (food, wood, stone) with tradeoffs,
  transport and finite reserves; no large crafting tree.
- Farms, shelter, granary and a communal meeting place are enough. Construction
  consumes actual time/materials; people consequently change roles/behavior.
- Settlement membership/home and purpose replace density as authority; density
  is a signal for expansion. Structures remain when abandoned or destroyed;
  decay and reconstruction are visible and have economic costs.
- Seasons/shortage and uneven resource geography create forecastable danger.
  Recovery costs effort, lost opportunities and relationships; equilibrium is
  not guaranteed. Avoid constant extinction and arbitrary disaster spam.
- Add before/after map history and place inspection. Art reads the actual state:
  unfinished frames, used buildings, stored food, paths, weathering and ruins.

**Gate:** a founder settlement can grow from camp to village through observable
work and social cooperation, not population thresholds. In a paired scenario,
destroying a granary changes food capacity and later choices; emptying a village
does not erase buildings. Inspect the origin and builders of a structure.

### 4 — Story Director and observer loop

- Replace scalar-drama-as-success with a Director that detects causal
  opportunities and maintains active thread state: setup, pressure, open
  choice, aftermath, closure or unresolved. Respect individual agency.
- Use existing goals/relationships/place commitments to select threads and
  telegraph plausible pressures; budget escalation, relief and quiet time.
  Directed pressure can be seeded, but the outcome must be decided by the sim.
- First thread library: care during shortage, broken promise, rivalry,
  reconciliation and founding/migration. Each has preconditions and
  alternative outcomes, not a forced plot.
- Group events using causal IDs; summarize from actual state, not invented
  motivations. Surface an upcoming tension and the affected people.
- Pin favorites/families/places, catch up since last visit, timeline, important
  event markers, jump to next event, replay/inspect a meaningful moment.
  Keep manual camera control; auto-follow is optional.

**Gate:** several seeds produce distinct outcomes in the same scenario. In a
15-minute blind playtest, observers can retell at least one connected
cause-choice-consequence thread, express curiosity about a future outcome and
navigate to the relevant actors/place. Reject stories whose text contradicts
sim facts or whose event chain lacks a causal link.

### 5 — Culture, religion and institutional continuity

- Begin with events that provoke shared interpretations: rescue, famine,
  founding, betrayal, loss. Select from a limited data-driven grammar of
  values/practices grounded in participants, places and historical context.
- Add persistent institution membership, rules/taboos, symbols, rituals,
  roles/leadership, conversion/doubt/dissent and teach/transmit behavior.
  Concrete effects on actions, obligations, architecture and resource use.
- Beliefs can contradict personal commitments (oath vs family; rules vs
  survival), creating choices with persistent social consequences.
- Split or reform only after sustained disagreement and an observable act;
  cluster drift alone is not a new religion or a historical schism.
- Institutions inherit traditions; buildings, artifacts and memories persist
  through succession and dissolution. At least three contrasting cultures
  emerge from the rule combinations, not a cosmetic name list.

**Gate:** counterpart scenario with two cultural rule sets yields different
observable routines, buildings and tradeoffs, and players can distinguish them
without reading a creed panel. A founder's death does not erase the institution;
an actual taboo violation changes relationships or membership.

### 6 — Civilization, politics, legacy

- Scale gradually: 2–4 settlements, trade routes, negotiated relationships and
  institutions with offices, succession, stored goods and written commitments.
- Polity decisions originate in leaders/assemblies under laws and dissent;
  diplomacy uses concrete agreements and breaches, not only similarity scores.
- Knowledge and skills can be learned, shared, inherited, forgotten or lost.
  Technology is an enabling change to a real workflow, not a decorative level.
- Conflict requires motive, participants, preparation, logistics, distance and
  visible stakes. Defeat changes ownership, population, institutions, buildings
  or material capacity; peace can leave grievances and possibilities.
- Generational history view: map snapshots, lineages, founding myths,
  monuments, ruins, historical people and what later generations remember.
- Re-evaluate performance budgets before raising population; keep small worlds
  as first-class, not just a temporary stepping stone.

**Gate:** trace a micro decision across a material and institutional change to
the experience of a descendant; compare distinct historical trajectories
without relying on counters. At least one society can fail or recover for
legible causes. No phase is accepted solely on count of wars, cities or creeds.

## Engineering and review discipline

- One focused PR per slice; explicitly retire obsolete behavior rather than
  accumulating toggles. Preserve backward compatibility only where it has user
  value. Changes to authority/schema require an ADR and migration policy.
- In CI retain existing npm run verify and add build; exercise scenario tests
  for modified mechanics. Trigger relevant slow regressions before merging
  simulation changes; run a complete multi-seed suite before release. Existing
  workflow currently schedules slow regressions rather than running them on
  every PR. Do not assume a Sonar gate exists: use it if configured.
- Isolate unit/contract tests (IDs, RNG, inventory conservation, policies),
  counterfactual scenario tests (identical conditions, varied trait/belief),
  replay/hash tests, and browser tests (interaction, screenshots, LOD/layout,
  meaningful change over time). Do not snapshot away intended differences.
- Observability: an explain-action record can explain selected goal,
  alternatives, actor/target, urgency and outcome; keep debug views distinct
  from player presentation. Measure tick cost separately from render cost.
- Playtest pilots at gates 2–6: 5 independent observers where feasible, 15
  minutes without coaching. Ask who they remember, what they predicted,
  what surprised them, why it happened and what they want to see next.
  Initial target: at least 4/5 identify a character and retell a causal chain;
  at least 3/5 voluntarily want to continue. These are product gates, not
  automated measures of fun; revise based on qualitative evidence.
- No new macro systems while a critical identity or narrative gate fails.
  Stop after phase 4 for an end-to-end go/no-go before reintegrating macro.
  Review growth/risks on real play sessions rather than optimizing one seed.

## Release targets

- **R1: A life** (phases 0–2): a small cast with persistent identity and
  different conduct, recognizable presentation, a reason to care.
- **R2: A village with a story** (phases 3–4): the first genuinely compelling
  15-minute vertical slice; physical progress, tension, causal aftermath,
  player-observable history. This is the project's decisive go/no-go release.
- **R3: A civilization with memory** (phases 5–6): distinct cultures, lasting
  institutions and multi-generational cause and effect.

The priority is not to produce a bigger simulator, but a smaller world in which
something matters. Only then earn the right to scale.
