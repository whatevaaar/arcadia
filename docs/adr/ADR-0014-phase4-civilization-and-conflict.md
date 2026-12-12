# ADR-0014: Phase 4 civilization & conflict — polities, settlements/cities, war triggers+weights, and the full Director

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** civilization, polities, settlements, cities, war, director, pacing, pressure, determinism, phase-4
- **Relates to:** ADR-0002 (determinism), ADR-0003 (ECS / data over types),
  ADR-0004 (sim/render seam), ADR-0005 (fixed timestep + sub-cadences),
  ADR-0006 (events/narrative/Director), ADR-0007 (the individual is the only
  agent), ADR-0009 (community detection = Leiden), ADR-0012 (Phase-2 society),
  ADR-0013 (Phase-3 beliefs)

## Context

Phase 4 ("Civilización y conflicto") closes the macro loop and completes v1.
Clans must **federate into nations (polities)**, population density must
crystallise into **settlements that grow into cities**, and **war** must break
out from resource scarcity and/or ideological distance and/or inherited clan
feud — while the **full Director** makes each session reliably tell at least one
legible dramatic arc. Everything must stay deterministic (ADR-0002), nations/
cities/wars must remain **derived views over individuals** (ADR-0007, never
independent agents), heavy systems must run on sub-cadences (ADR-0005), and the
sim/render seam (ADR-0004) must hold. This ADR records the concrete Phase-4
decisions.

## Decision

### 1. Polities (nations) — a derived federation of allied clans

- A polity is a **DERIVED view**, recomputed each `polityCadence` (450 ticks) by
  a deterministic **union-find over clan→clan alliances** above a threshold.
  Connected components of allied clans with `>= polityMinClans` (2) become named
  realms. Clans are the nodes; the alliance strength is the edge.
- **Alliance strength** between two _neighbouring_ clans (centroids within
  `clanNeighbourDistance`) is a weighted blend, each weight tunable — proximity,
  faith closeness, inter-clan affinity, and common rival, scaled by
  `allianceProximityWeight` / `allianceFaithWeight` / `allianceAffinityWeight` /
  `allianceCommonRivalWeight` respectively.
  Faith closeness is belief-space proximity of the clans' dominant faiths (shared
  ideology → allies); affinity is cross-clan social tie weight (kinship/bonds);
  common rival is "my enemy's enemy" (both clans feud an ignited third clan).
- A polity derives from its member clans: name + **banner/emblem** (culturegen
  name + deterministic sigil params: field/accent hue, sigil shape, division
  pattern), member clans, territory centroid+radius, population, **dominant
  faith** (the ideology holding the most realm population — this is what the
  ideology page means by "which realms carry the faith"), **ruler** (the most
  prominent member being by Director salience), and **capital** (the densest/
  most-enduring settlement in the realm's territory).
- **Identity continuity** (ADR-0007): new federations are matched to prior
  realms by **Jaccard over member clans**; a low bar (`polityContinuityJaccard`
  = 0.25) makes realms _stickier than clans_ so a declared war can run to
  resolution instead of the realm re-forming under a new id mid-war. Formation /
  clan-join / clan-leave / union / fracture / collapse / crowned events feed the
  chronicle.
- **Polity-conditioned individual behavior** (NOT polity-as-agent): allegiance
  is read by individuals — it biases war participation (realm members fight for
  their realm) and the biography/saga show allegiance. The realm is a signal,
  never an actor.

### 2. Settlements → cities — derived density blobs with growth tiers

- A settlement is a **DERIVED view** over a persistent population-density blob,
  recomputed each `settlementCadence` (300 ticks). Detection reuses the being
  positions over a **coarse grid** (`settlementCellSize`): a cell that is a
  **local density maximum** in its 3×3 neighbourhood and meets a density floor
  (`settlementMinDensity`) seeds a blob — a bounded, O(n) scan, never O(n²).
- **Tiers (Spanish in UI):** `campamento → aldea → ciudad`, promoted by
  **size + longevity** (`aldeaMin{Age,Population}`, `ciudadMin{Age,Population}`).
  Identity continuity is by **spatial proximity** (`settlementMatchRadius`);
  founded / grew-to-aldea / grew-to-ciudad / abandoned / sacked events narrate.
- A polity's **capital** = the densest/most-enduring settlement in its territory
  (ciudad ≻ aldea ≻ camp, then population, then longevity, then id).

### 3. War — a derived per-polity-pair relation with three tunable triggers

- A war is a **DERIVED relation** per polity-pair, tracked in a `WarRegistry` and
  recomputed each `warCadence` (150 ticks). War is NEVER an agent: the registry
  only tracks pair-state and escalation; the **killing is done by individuals**
  (hostilities run every tick — realm members strike nearby enemies under their
  **aggression gene** + war intensity, damaging health via the normal death path).
- **TENSION** is a weighted blend of the three owner-confirmed triggers, all read,
  each weight tunable: the sum of scarcity×`warScarcityWeight`,
  faithDist×`warIdeologyWeight`, and feud×`warFeudWeight`, accrued only for
  **neighbouring** realms (`polityNeighbourDistance`). Scarcity = Malthusian
  border pressure (mean hunger of the two realms' members, sharpened by an active
  drought); faithDist = belief-space distance of dominant faiths; feud = the
  hottest inherited Phase-2 clan rivalry across the realms.
- **Escalation ladder:** `peace → borderTension → raid → war`, each at a tension
  threshold. A declared war accrues **war effort** (attrition) and **resolves**
  by **victory** (decisive effort imbalance), **exhaustion** (both sides spent),
  or **peace** (tension cooled), after a `warMinPhaseTicks` floor. A war whose
  realm vanishes still emits a `warEnded` (exhaustion) rather than silently
  disappearing, so every declared war resolves on-screen.
- **Consequences:** deaths (via the existing death path), **heroes/martyrs** (a
  salient fallen combatant feeds the Phase-3 martyr→faith loop), **sacking/
  conquest** (an open war's stronger side razes a defender settlement), territory
  shift, and nation-page war history.

### 4. The full Director — featured arc, pacing, and seeded pressure

- **Featured arc selection** (`selectFeaturedArc`): scores the narrative potential
  of every scale (individual / clan / faith / nation / war) and selects the single
  **leading storyline**, with a stable English key driving a Spanish **headline
  banner** and a camera-focus nudge. Priority encodes "narrative wins" (ADR-0006):
  open war ≻ brewing war ≻ realm falling ≻ realm rising ≻ new city ≻ schism ≻
  crusade ≻ rising leader ≻ last days ≻ calm.
- **Pacing** (`pacingSuggestion`): a **presentation-only** ticks-per-frame hint —
  fast-forward dull stretches (low drama → up to 8×), pin to 1× on a spike (war/
  fall/schism). Per ADR-0005 it NEVER changes the fixed step or the sim
  trajectory; it only changes how fast identical ticks are shown.
- **Seeded environmental pressure** (`decidePressure`): when the world flatlines
  (low trailing-window drama) and enough time has passed since the last shock, the
  Director may inject a **drought** (crowded world → scarcity → conflict) or
  **abundance** (sparse world → growth). The roll is drawn from the **seeded sim
  RNG** and the decision is **part of hashed state** — a sanctioned, deterministic,
  in-sim input (not an out-of-band hack). An active drought/abundance scales
  resource regen for `pressureDurationTicks`, then expires on schedule.

### 5. Determinism & performance

- All Phase-4 state (polities, settlements, wars, the active pressure + its end
  tick) is **folded into the world hash** (ADR-0002); heavy systems run on
  sub-cadences (ADR-0005); the sim/render seam (ADR-0004) carries new read-model
  fields (polity borders/banners, settlement markers, war indicators, the featured
  headline, realm count, pacing, pressure). Density detection is grid-bounded;
  alliance/war pair scans are over the (few) derived macro structures, not
  individuals, so the per-tick cost stays well within the 60fps budget.

## Consequences

**Positive**

- The macro loop closes: clans → nations, density → cities, scarcity/faith/feud →
  war, all as derived views that remain micro/macro coherent (ADR-0007).
- A single session reliably tells a legible arc (a realm forms, a city rises, a
  war erupts and resolves), surfaced as a featured headline — the Phase-4 bar.
- Fully reproducible per seed: shareable "good worlds", including nations, cities,
  wars, Director focus, and seeded pressure.

**Negative / costs**

- More tunable knobs (federation/settlement/war thresholds + weights, Director
  pacing + pressure) to maintain; the war-vs-realm-identity interaction needed
  care (sticky realms + a resolve-on-vanish rule) so wars never silently drop.
- The event taxonomy grew (19 new kinds); regression baselines that hash the event
  stream are re-based deliberately (the tests hash fresh per run, not vs a frozen
  literal).

**Neutral**

- Weights/thresholds are configuration; changing one changes world hashes and is
  re-baselined like any determinism-affecting constant (ADR-0005).

## Alternatives considered

- **Nation/war as agents with their own goals.** Forbidden by ADR-0007; rejected.
  Collective behavior is individuals conditioned on derived allegiance signals.
- **Community detection (Leiden) over the clan graph for federations.** Overkill
  and less legible than a thresholded union-find over an explicit, tunable
  alliance strength; rejected in favour of the union-find (clear, cheap, tunable).
- **War as an abstract army token with HP.** Rejected — war must be
  individual-grounded (many beings acting under allegiance + aggression); the
  registry only tracks/narrates the emergent pattern.
- **Non-deterministic Director "fun" layer (real clock / Math.random).** Rejected
  (ADR-0002/0006): the featured arc, pacing, and seeded pressure are pure
  functions of `(state, seededRNG)`; pacing is presentation-only, pressure is
  hashed state.
