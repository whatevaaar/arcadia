# ADR-0018: Belief→behavior coupling + nation doctrines (Slice 2b — "Creencias con dientes")

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** whatevaaar
- **Tags:** sim, beliefs, behavior, conviction, doctrine, war-initiation, innovation,
  utility-ai, determinism, baselines, divergence, v2-tanda2
- **Relates to:** ADR-0002 (determinism + seed), ADR-0003 (ECS / data over types),
  ADR-0004 (sim/render seam), ADR-0005 (fixed timestep + sub-cadences), ADR-0006
  (events / narrative / Director), ADR-0007 (the individual is the only agent),
  ADR-0010 (opinion dynamics = Deffuant–Weisbuch), ADR-0013 (Phase-3 beliefs: the
  four axes + conviction), ADR-0014 (Phase-4 civilization: polities / war triggers),
  ADR-0017 (Slice-2a geography / territorial behavior)

## Context

Through v1 and Slices 2a the four **belief axes** (ADR-0013 —
`communalism↔individualism`, `tradition↔change`, `austerity↔indulgence`,
`militance↔pacifism`, each `[0,1]`, named pole high) + the per-being
**conviction/zeal** scalar **existed and spread** (Deffuant–Weisbuch, ADR-0010)
and **cross-cut clans** (ideology ≠ clan) — but they **barely changed conduct**.
War was driven by scarcity + ideological distance + feud (ADR-0014); doctrine did
not exist; a pacifist faith attacked as readily as a militant one. Every
civilization ran the same: beliefs were flavour text, not teeth.

Slice 2b ("Creencias con dientes") is the belief→behavior **keystone**: make
beliefs **drive conduct**, so a pacifist realm won't initiate war while an
expansionist nation pushes outward — each ideology yields a **distinct**
civilization. This is a real mechanics change: it **moves** the regression /
world-hash baselines (expected for Tanda 2), kept deterministic (ADR-0002), with
heavy work on sub-cadences (ADR-0005) and **individual-only agency** (ADR-0007 —
no parallel system, no macro-agent).

## Decision

### 1. Belief axes → individual behavior (one pure coupling, modulating existing systems)

A single pure module (`src/sim/belief-behavior.ts`, `deriveBehavior(belief,
conviction, cfg)`) turns a being's belief vector + conviction into a small set of
bounded **behavior modulators**. Each axis maps the same legible way: take the
axis deviation from the neutral `0.5`, scale it by a **conviction gain**
`(0.4 + 0.6·conviction)` so **zealots act decisively** and doubters barely bend,
then map it to a bounded multiplier/propensity the living world folds into a
system it **already runs** (no parallel system, ADR-0007):

- **militance ↔ pacifism** → `aggressionAppetite` (~`[0.2,1.8]`) scales how
  threatening a being reads/is read, plus its battle strike rate; and
  `initiateWillingness` (`[0,1]`) gates **offensive** acts. A convicted pacifist's
  `initiateWillingness ≈ 0` — it **refuses to initiate** violence (it still
  defends); a militant's ≈ 1. Feeds the agency threat path + war hostilities.
- **communalism ↔ individualism** → `sharePropensity` (`[0,1]`). On the affinity
  sub-cadence, a communal being with **food surplus** cedes relief to the nearest
  **needy clanmate** (`systemSharing`); an individualist (`<0.5`) hoards and gives
  nothing. Feeds crowding / clan cohesion.
- **tradition ↔ change** → `openness` (~`[0.15,1.85]`) multiplies the
  Deffuant–Weisbuch step **per being**, so a traditionalist clings to its
  inherited faith (resists conversion) and a change-seeker converts fast; plus
  `innovationDrive` (`[0,1]`) — a strongly change-oriented, convicted being
  occasionally **innovates**.
- **austerity ↔ indulgence** → `consumption` (~`[0.6,1.4]`) scales metabolism
  (hunger rate) + reproduction success — indulgent beings consume + breed more,
  austere less. Kept **mild** so homeostasis holds.

**Conviction** is the throttle on all four: it enters the conviction gain, so the
same belief value pushes conduct harder for a zealot than a doubter. The axis
values are read by fixed index (`BELIEF_INDEX`, aligned to `BELIEF_AXES`) so the
hot path stays string-free and hash-stable.

### 2. Nation doctrines — a DERIVED view over aggregate genes + beliefs (continuity, no agent)

A **doctrine** is a DERIVED label per polity (`src/sim/doctrine.ts`,
`DoctrineRegistry`), recomputed on the **polity cadence** from the **aggregate
genes + beliefs** of a realm's members (a pure projection over individuals,
ADR-0007), with **switch hysteresis** (identity continuity) so it does not
flicker. Four doctrines (data over types, ADR-0003):

- **expansionista** — ambition + indulgence + some militance: pushes territory out,
  higher land-war appetite (escalates on **territory**).
- **mercantil** — communal + peaceable + open: biases **away** from war and
  **toward** sharing across friendly borders.
- **aislacionista** — peaceable + low ambition + traditional: defensive, avoids
  expansion/war, stays within borders.
- **zelote** — militant + pious/convicted + traditional: crusade — proselytises +
  attacks across ideological distance (escalates on **ideology**).

Each doctrine emits **signals** (`DoctrineSignal`: `warInitiationBias`,
`expansionBias`, `conversionBias`, `escalateOn`) — the doctrine conditions
individual/polity behavior **through these bias knobs**, it is never a polity-agent.
A realm keeps its doctrine unless a rival doctrine beats it by
`doctrineSwitchMargin` (hysteresis). Doctrine adoption/shift emits a chronicle
event; the nation page shows a doctrine badge; the chosen doctrine id is folded
into the world hash.

### 3. War initiation gated by militance + doctrine (resolving the owner's point)

War **initiation** appetite is reworked so it is **gated** by the aggregate
**militance + doctrine** of the aggressor realm, not only scarcity/feud/ideology.
The living world computes a per-pair **initiation gate** `[0,1]` =
`max(realmWarWillingness(a), realmWarWillingness(b))`, where a realm's willingness
blends its members' aggregate **militance** belief with its **doctrine's**
`warInitiationBias` (floored so extreme pressure can still, rarely, drag a placid
realm in). The war layer (`war.ts`) uses the gate two ways:

- The per-cadence tension gain splits into a **defensive** fraction
  (`1 - warGateTensionWeight`, always accrues — a pressed border still bristles)
  and an **offensive** fraction (scaled by the gate) — so a bellicose pair's
  tension climbs much faster under the **same** scarcity/feud/ideology pressure.
- Crossing into the **offensive** phases (Raid, then open War) **requires** the
  gate to clear `warInitiationGateRaid` / `warInitiationGateWar`. Below that a pair
  builds only **border tension** (defensive friction) and **never raids/declares** —
  the pacifist/aislacionista/mercantil "defend-only" behaviour. Zealots escalate
  specifically across ideological distance, expansionists across territory/resource
  motives (the doctrine bias weights which pressure matters).

Scarcity, feud and ideological distance remain contributing pressures; belief +
doctrine **strongly weight whether that pressure becomes an actual declaration.**

### 4. Innovation events

On the belief sub-cadence, a strongly **change-oriented**, convicted being may
**innovate** (a seeded roll gated by `innovationDrive × innovationBaseChance`):
it injects a small seeded Gaussian **drift** into its own belief vector, which can
start a new attractor (and, via the existing density clustering, a new faith) as
normal transmission carries it. An `Innovation` chronicle event narrates it. No
parallel system — innovation is just a being's beliefs moving, seeded and
deterministic.

### 5. Determinism, parameters as data, baselines

All coupling spreads, doctrine thresholds, war-gate knobs, and the innovation
chance/sigma are **data-table parameters** in `WorldConfig` (ADR-0003), tunable
without code changes. Belief→behavior is pure arithmetic (`+ - * /` + clamps, no
RNG/clock) so it is bit-exact across engines (ADR-0002). The derived doctrine and
the per-pair initiation gate are **folded into the world hash**. Because this
genuinely changes conduct, the **regression baselines move** — they are re-recorded
deliberately (the tests hash fresh per run, not vs a frozen literal), exactly like
a PRNG / `FIXED_DT` change. The determinism **properties** are preserved: same
seed → same hash at tick N; speed/pause hash-invariance (ADR-0005).

## Consequences

**Positive**

- Beliefs now have teeth: across seeds some civilizations read as peaceful/insular
  and others as warlike/expansionist, **traceable to their beliefs** — divergent
  worlds, the whole point of the slice. Measured (headless):
  **war declarations** militant 5 vs pacifist **0**; **share transfers** communal
  6697 vs individualist 222 (~30×); **innovations** change 215 vs traditionalist
  **0**; doctrine emerges and varies across seeds.
- Doctrine reuses the proven **derived-view + identity-continuity** pattern (clans
  / ideologies / polities), so it gets continuity + chronicle for free and never
  becomes an agent.
- The coupling lives in **one pure, testable module**; every system reads it
  without branching logic scattered around.

**Negative / costs**

- More tunable knobs (four axis spreads, share thresholds, innovation chance,
  doctrine switch margin, three war-gate knobs) to maintain; each changes world
  hashes and is re-baselined like any determinism-affecting constant.
- `deriveBehavior` is called per-being in a few hot systems (needs, agency threat,
  war strikes); it is cheap (five column reads + arithmetic) and bounded, holding
  the 60fps budget (~1.3 ms/tick at ~250 beings headless), but it is extra per-tick
  work to watch if the population grows much larger.

**Neutral**

- A scenario-only `founderBeliefBias` config seeds a militant- vs pacifist-majority
  world for the acceptance tests to **measure** divergence; default worlds leave it
  null (unbiased, organic belief range).

## Alternatives considered

- **A separate "behavior" ECS component / parallel system.** Rejected (ADR-0007):
  belief→behavior must modulate the EXISTING utility-AI / rates, not fork a second
  decision pipeline; a pure derivation read by the current systems keeps the
  individual the only agent.
- **Doctrine as a polity-agent with its own war goals.** Forbidden by ADR-0007;
  rejected. Doctrine is a derived label emitting bias **signals** individuals read.
- **Gating war purely by a gene (aggression) instead of the militance belief +
  doctrine.** Rejected: the owner's point is that **beliefs** (transmissible,
  changeable) drive conduct — a realm can be converted to pacifism and stop
  initiating war, which a fixed gene cannot express.
- **Hard veto (a pacifist realm can NEVER be at war).** Rejected as too brittle and
  narratively flat: a floored gate lets extreme scarcity/feud rarely drag a placid
  realm in (and it always **defends**), which reads truer and keeps liveness.
