# ADR-0006: Procedural narrative — event taxonomy, grammar-based chronicle (Spanish), culturegen, and the Director

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** narrative, director, chronicle, culturegen, i18n

## Context

The guiding principle of Arcadia is non-negotiable: **this is a story generator that uses a
simulation as an event source, not a simulation that happens to narrate.** ~60% of the effort
lives in the **Director** and the **chronicle**. When simulation fidelity and narrative
legibility conflict, **narrative wins.**

Concretely the system must:

- Emit a **taxonomy of events** (birth, death, milestone, clan formation, migration,
  conversion, schism, faith-founding, raid, war, fall, …).
- Turn events into **evocative Spanish prose** via a **rich grammar** (template system with
  variation, Tracery / *Dwarf Fortress legends* style) — not robotic strings.
- Present a **live 60fps feed** with dramatic events accentuated, click-to-focus-camera, and
  a browsable **"chronicles"** mode with pages per being (biography), clan (saga), ideology
  (dogmas/schisms), and nation.
- **Culturegen:** per-culture phonology → generated names for beings, places, gods, ideologies.
- A transversal, **deterministic Director** (function of state + PRNG): scores dramatic
  potential of threads, directs camera focus and chronicle emphasis, adjusts pacing (fast-
  forward boring stretches, slow on drama), and may inject **seeded environmental pressure**
  (drought/abundance) to break stalemates — always deterministic.

All of this must honor determinism (ADR-0002): the Director and grammar are pure functions of
`(state, seededRNG)`; no real clock, no ambient randomness. And the language rule (ADR-0001):
**all narrative text is Spanish, centralized in a grammar/strings module**; code/identifiers
stay English.

## Decision

### 1. Events are first-class, structured, deterministic facts

- Define an **`EventKind`** enum covering the taxonomy above (extensible).
- Each event is a structured record: `{ kind, tick, subjects: EntityId[], payload, salienceInputs }`.
  Events reference **entities/derived-structure ids**, not rendered strings — rendering to
  prose happens later, so the same event can be re-rendered (e.g., in a biography vs. a live
  feed) and localized.
- Events are emitted by sim systems and by the Director; they are appended to a deterministic,
  ordered **event log** that is part of hashed state for regression tests (event stream
  reproducibility per seed).

### 2. Chronicle grammar — Tracery-style, data-driven, Spanish

- A **grammar/strings module** holds Spanish templates keyed by `EventKind` (and by register:
  terse live-feed line vs. expansive chronicle paragraph). Templates support:
  - Named slots filled from the event's subjects/payload (names, places, clans, counts).
  - **Variation** (multiple phrasings per kind, chosen by the seeded RNG) so repeated event
    kinds don't read identically.
  - Grammatical helpers for Spanish: gender/number agreement, articles, verb conjugation
    helpers, and pluralization — centralized so templates stay readable.
- Implementation: a **small in-house Tracery-like expander** (not the `tracery` npm package)
  so we control determinism (seeded choice), Spanish morphology helpers, and the dependency
  surface (ADR-0001). It takes `(template, bindings, rng)` → string.
- **All Spanish lives here.** Sim/engine/director code emits structured events and ids only;
  it never contains Spanish literals. This keeps the i18n boundary clean and theming/locale
  swappable later.

### 3. Culturegen — per-culture phonology → names

- Each culture owns a **phonology profile** (seeded): syllable inventory (onsets, nuclei,
  codas), phonotactic rules, and name-shape templates. Deterministic generators produce names
  for **beings, places, gods, and ideologies** from a culture profile + seeded RNG.
- Name generation is pure and seeded, so a being's name is reproducible from `(seed, cultureId,
  lineage/context)`. Names are data attached to entities/structures, surfaced by the grammar.

### 4. The Director — deterministic drama controller

A transversal system, `director.update(state, rng)`, that is a **pure function of state +
seeded RNG**. Phased rollout:

- **Phase 1 (minimal):** compute a **salience score** per being/thread and highlight the most
  interesting one (camera hint + chronicle emphasis).
- **Phase 4 (full):** score the **dramatic potential** of threads using explicit heuristics:
  - *Rising leader*, *forbidden love across enemy clans*, *heretic/prophet*, *last survivor*,
    *war on the horizon*, *rise-and-fall* — each a weighted scoring rule over state features
    (status trajectory, cross-clan affinity, belief extremity, population of a lineage, etc.).
  - Drives **camera focus** (which thread the observer is nudged toward) and **chronicle
    emphasis** (which events get expansive prose and feed prominence).
  - **Pacing:** advances through "boring" stretches faster and slows on drama by adjusting the
    effective sim speed / tick budget *as a suggestion to the loop* — this is a presentation
    control and must not change the sim trajectory (it changes how fast we watch identical
    ticks, consistent with ADR-0005), OR it injects pressure (below) which *is* part of state.
  - **Seeded environmental pressure injection:** when a stall is detected (low event salience
    over a window), the Director may trigger **drought/abundance** events. These are *part of
    the deterministic sim* (drawn from the seeded RNG and state), so they remain fully
    reproducible — they are a sanctioned, deterministic input, not an out-of-band hack.

- **Director determinism contract:** all Director choices derive from `(state, forkedRNG)`.
  The same seed yields the same focus, emphasis, and pressure injections at the same ticks.
  Pacing-only decisions (fast-forward/slow) affect presentation, not the hashed sim state;
  pressure injections affect state and are therefore part of the hash.

### 5. "Narrative wins" rule

Where a sim detail would be unreadable or anti-dramatic, the Director's emphasis/pacing and
the grammar's framing take precedence in **what the observer sees and reads** — without
violating determinism. We never fabricate events that didn't occur in the sim; we choose
**which** true events to foreground and **how** to phrase them.

## Consequences

**Positive**

- Separating structured events from Spanish rendering gives clean i18n, re-rendering (live
  feed vs. chronicle vs. biography), and testability (assert event streams, not prose).
- A deterministic Director means dramatic arcs are reproducible per seed — shareable "good
  worlds."
- In-house grammar/culturegen keeps determinism and the dependency surface under control and
  bakes in Spanish morphology from the start.

**Negative / costs**

- The grammar + Spanish morphology helpers are substantial authoring/maintenance work (this
  is ~60% of the project by design).
- Director heuristics are hand-tuned weights; getting "reliably at least one legible dramatic
  arc per session" (Phase 4 acceptance) will take iteration.
- Keeping the event log in hashed state means event-emission changes alter hashes
  (regression tests must be re-baselined deliberately when the taxonomy changes).

**Neutral**

- The Tracery-like expander is replaceable; the template data and morphology helpers are the
  durable asset.

## Alternatives considered

- **LLM-generated narrative.** Explicitly a non-goal; non-deterministic, needs a backend, and
  breaks seed reproducibility. Rejected.
- **The `tracery` npm package.** Rejected: we need seeded (deterministic) expansion, Spanish
  morphology, and minimal dependencies; a small in-house expander is cleaner (ADR-0001).
- **Render events to Spanish strings at emission time (no structured events).** Rejected:
  loses re-rendering/registers, couples sim to i18n, and makes testing assert on prose.
- **Director as a non-deterministic "fun" layer using the real clock/`Math.random`.**
  Rejected: violates ADR-0002 and breaks shareable worlds. The Director must be a pure
  function of state + seeded RNG.
- **Director as an independent agent that can override sim outcomes.** Rejected: conflicts
  with ADR-0007 (the individual is the only agent) and with "we never fabricate events."
  The Director selects/foregrounds/paces and injects *seeded, in-sim* pressure only.
