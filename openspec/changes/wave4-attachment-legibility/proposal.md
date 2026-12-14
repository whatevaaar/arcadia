# Wave 4 — Attachment & Legibility quick wins (Tier 0)

- **Status:** Proposed
- **Date:** 2026-12-14
- **Author:** whatevaaar
- **Slice:** Tier 0 (presentation-only) of the "one endearing life first; macro
  weight follows" pivot. Tier 1/2 (deeper sim changes) are out of scope — see
  "Out of scope / follow-ups".
- **Relates to:** ADR-0001 (stack + i18n boundary), ADR-0002 (determinism), ADR-0004
  (sim/render seam), ADR-0007 (the individual is the only agent — macro structures are
  derived views), ADR-0015 (cozy-pixel renderer), ADR-0016 (Tanda 1 legibility / the
  render-projection lane this change extends).

## Why

The owner finds the simulation "feels flojo": beings feel interchangeable, their
identities are opaque labels, status glyphs are illegible, and there is **no one
to get attached to**. The product thesis is a legible dramatic arc in minutes — but
the camera spotlight-hops between protagonists, the ficha panel lists clan/faith/realm
as three bare text lines whose meaning is buried in click-only drawers, action glyphs
cover only two of many actions, and the deterministic realm heraldry that is already
derived and projected is drawn only in the inactive `datos` renderer.

**The key insight: almost everything needed is ALREADY COMPUTED in the sim and merely
never surfaced or coupled.** Clan hue (`hueForClan`), the one-line creed (`dogmaText` +
`beliefTendency`), realm founding year + doctrine (`NationPage`), and the full
deterministic `Banner{hue,accentHue,sigil,division}` per polity all exist today. The
drama/salience signal exists too — Wave 1–3 wired it into pacing, the renderer, and the
chronicle. What is missing is the **presentation layer that lets a viewer latch onto one
life and read its meaning at a glance.**

This Tier 0 slice surfaces and couples what already exists, with **ZERO changes to
hashed simulation state**. It is the lowest-risk, highest-attachment-per-effort step
and it unblocks the subjective "is it endearing yet" judgment on the Vercel preview
before any deeper (Tier 1/2) sim work is committed.

## The hard boundary (non-negotiable)

This change is **presentation-only / zero-hash / no golden-rebaseline**:

- **Nothing here may alter `world.hash()` / hashed sim state.** No `src/sim/**` or
  `src/engine/**` _mechanic_ changes. The determinism/liveness regression suites (the
  slow headless-sim tests) must pass **unchanged** — there is **no golden-hash
  rebaseline** in this change.
- All new data is **projection-only** read-model fields (read-only derivations of
  existing sim columns), plus **render/ui code** and **pure derivation functions**
  (hash-of-ids / table lookups — **no RNG, no clock**). This is exactly the
  ADR-0016 render-projection lane, extended.
- Determinism (ADR-0002): ambient `Math.random` / `Date.now` / `performance.now`
  remain **banned** in `src/sim` & `src/engine` (build-failing lint). The new pure
  derivations live in `src/render/**` / `src/ui/**` / projection accessors and use
  only deterministic id-hashing + lookup tables.
- ADR-0004 seam held: the renderer only reads projections; it never mutates sim state.
- ADR-0007 held: clan / faith / realm remain **derived views**, never stored agents.
  The "persistent protagonist" (workstream A) is **render/app state**, not sim state —
  it must never feed back into any sim system, or it would become a hidden macro-agent.
- ADR-0001 held: all new identifiers / comments / docs in **English**; all new
  end-user strings in **Spanish**, centralized in `src/ui/strings.ts`. Glyph
  pictographs are universal, not localized text.

If any item below turns out to require hashed state, it is marked **"DEFERRED to
Tier 1"** rather than smuggled into this change.

## What changes

Four render/ui workstreams, sequenced **A first** (lowest risk), each independently
shippable:

### A. Persistent protagonist (presentation-only, lowest risk — do first)

Today the protagonist is a per-cadence argmax (`directorStep` →
`salienceOf` + slot jitter → max → `focusSlot`), which `selectFeaturedArc` can
override toward a macro structure, and which `resolveFollowSubject` re-resolves every
update → the followed subject silently swaps and the camera spotlight-hops. There is
no one to get attached to.

Add an **UNHASHED** Director/app-layer "sticky protagonist" (`protagonistSlot` +
`protagonistSinceTick` + `protagonistSalience`): each cadence KEEP the current
protagonist unless (a) it died, or (b) a challenger's salience sustains above
`protagonist.salience × switchMargin` for `minDwellTicks`. Separate "who we follow"
(the sticky individual) from "the headline arc" (the macro `featuredArc`) so macro
events become **context around your person** instead of yanking the camera away.
Surface a persistent ring/nameplate and a pinned header: "siguiendo a X · N ticks ·
edad · ánimo (`deriveMood`) · arquetipo".

### B. Surface identity MEANING in the ficha panel (presentation-only)

The ficha shows clan / faith / realm as three bare text lines; clan & faith aren't
even clickable; the meaning exists but is buried. Enrich each line with its already-
computed meaning, in Spanish, all derived:

- **Clan** — add a projection-only `clanHue` (via `hueForClan`), render a color swatch,
  make the line clickable → clan saga drawer.
- **Faith** — append the derived one-line creed (`dogmaText(tenetKeys)` +
  `beliefTendency`); clickable → ideology drawer.
- **Realm** — append founding year + doctrine (`NationPage.foundedTick` / `doctrine`),
  optional one-line epithet.

### C. Glyph legibility (render-only)

`glyphForAction` maps only `flee→❗` and `rest→💤`; affect glyphs spawn only for the
followed being every 20th tick, are tiny (~12–15px), fade fast, and are hidden at Macro
zoom. Add an eat/forage/sleep/socialize/mate vocabulary; a **persistent dominant-need
badge** per visible being in the Detail band (reading a new projection-only
`dominantNeed`); raise the base glyph size floor, add mild zoom scaling + a halo/pill
for contrast; widen the affect-glyph throttle to nearby culled-visible beings; prefer
monochrome unicode pictographs for crispness.

### D. Port realm heraldry into the active cozy renderer (render-only)

A full deterministic `Banner{hue,accentHue,sigil,division}` is derived per polity
(`bannerForPolity`) and already in the read-model (`RenderPolity`), but is drawn only
by `Canvas2DRenderer.drawBanner/drawSigil` — the `datos` view the owner isn't using.
The active `CozyPixelRenderer.drawRealms` draws a hue circle + name, no sigil. Lift the
`drawSigil` catalogue into a shared pure `src/render/heraldry.ts` (no RNG/clock), draw
per-realm shields in the cozy renderer, and optionally a small crest in ficha/drawer
headers. Stretch: a deterministic `crestForClan(id)` mirroring `bannerForPolity`.

See `design.md` for the grounded technical approach (with concrete file refs) and
`tasks.md` for the ordered, checkable task list.

## Impact

- **Affected (new):** `openspec/changes/wave4-attachment-legibility/*`;
  `src/render/heraldry.ts` (new pure module); unit tests under `tests/`.
- **Affected (edited, render/ui/app + projection only):** `src/sim/director.ts`
  (new pure hysteresis wrapper + UNHASHED protagonist state — no change to
  `salienceOf`/`computeDrama`), `src/app/app.ts`, `src/ui/ficha-panel.ts`,
  `src/ui/strings.ts`, `src/render/glyphs.ts`, `src/render/glyph-layer.ts`,
  `src/render/lod.ts`, `src/render/cozy-pixel-renderer.ts`, `src/render/read-model.ts`
  (+ the projection pass), `src/sim/subject-panel.ts` (thread `tenetKeys` through the
  projection — read-only), `src/sim/society.ts` / `src/sim/polity.ts` (export existing
  pure helpers only; no mechanic change).
- **Not affected:** any `src/sim/**` / `src/engine/**` _mechanic_; `world.hash()`; the
  golden determinism/liveness baselines (NO rebaseline).

## Out of scope / follow-ups (Tier 1 / Tier 2)

Deeper changes that would touch hashed sim state are explicitly **out of scope** here
and tracked as later tiers:

- **Tier 1** — sim-state changes that make a protagonist _mechanically_ durable
  (e.g. storing a protagonist/affinity bias in hashed state, giving beings
  distinguishing persistent traits that alter behavior, richer need modeling). These
  require a deliberate golden-hash rebaseline.
- **Tier 2** — larger "macro weight follows" product work (life-stage arcs, legacy,
  dynasties-as-stakes) built on top of Tier 1.

Any workstream item that is discovered mid-implementation to need hashed state is to be
split off and marked **"DEFERRED to Tier 1"** rather than included here.
