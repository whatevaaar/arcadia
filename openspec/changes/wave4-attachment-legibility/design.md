# Design — Wave 4 Tier 0 (Attachment & Legibility)

This is the technical "how", grounded in concrete file refs so a dev can navigate
directly. **Everything here is presentation-only.** No `src/sim/**` / `src/engine/**`
*mechanic* changes; no `world.hash()` change; no golden-hash rebaseline. New data is
projection-only read-model fields + render/ui code + pure derivations (id-hash / lookup
tables, **no RNG / no clock**). This extends the ADR-0016 projection lane.

Line numbers below are indicative (as of branch base `origin/main`, commit `719a3ae`);
treat them as navigation hints, not exact anchors.

## Guardrails that gate every workstream

- **Hash invariance:** extend `tests/tanda1-hash-invariance.test.ts` (or add a sibling)
  to assert `world.hash()` is unchanged before/after exercising the new protagonist
  state, the new projection fields, and all new pure derivations. The slow
  determinism/liveness suite must stay green **without any baseline edit**.
- **Determinism lint (ADR-0002):** none of the new code may call `Math.random`,
  `Date.now`, `performance.now`, `new Date()`, or `crypto.*`. Render-time clock reads
  (`performance.now()` for glyph animation) stay in `src/render/**` / `src/app/**`
  exactly as today (allowed there, never in the sim).
- **Projection-only:** new read-model fields are derived read-only in the projection
  pass from existing columns; they are never written back into ECS/hashed state.
- **i18n (ADR-0001):** all new user-facing strings live in `src/ui/strings.ts` in
  Spanish; glyph pictographs are universal.

---

## A. Persistent protagonist (do first — lowest risk)

### Problem (grounded)

- `src/sim/director.ts:267` `directorStep` loops beings, computes
  `salienceOf(b) (:115) + tieJitterOf(b.slot)`, takes the max → `focusSlot`
  (`:274-282`). This is a **stateless per-cadence argmax**: no continuity.
- `src/sim/director.ts:397` `selectFeaturedArc` can override the camera toward a macro
  structure (clan/faith/nation/war scale), setting `focusSlot` to `-1` for several arc
  keys (`:453,:479,:493,:505`).
- `src/app/app.ts:716` `resolveFollowSubject` re-resolves **every** `afterFrame`
  (`:568`): if the featured arc is `nation`/`war` it follows the civilization
  (`:722-723`), else the `focusSlot` (`:724-725`). So the followed subject silently
  swaps and the camera spotlight-hops.

### Change

1. **Sticky protagonist state (UNHASHED).** Add a small pure hysteresis wrapper in
   `src/sim/director.ts` — a NEW function, e.g. `stickyProtagonist(prev, candidate,
   tick, cfg)` — that takes the previous protagonist `{ slot, sinceTick, salience }`
   and the fresh `directorStep` winner, and returns the next protagonist:
   - KEEP `prev` unless (a) `prev.slot` is dead/absent, or (b) the challenger's salience
     has sustained above `prev.salience × switchMargin` (e.g. `1.5`) for at least
     `minDwellTicks` consecutive cadences.
   - Keep `salienceOf` / `computeDrama` **pure and untouched**; the hysteresis is a new
     wrapper so existing `director.test.ts` assertions don't move.
   - This state is **render/director presentation state, NOT hashed sim state.** It must
     live outside `world.hash()` and must **never** feed any sim system (ADR-0007: it is
     not a macro-agent, not an input to any being's utility-AI). Hold it on the
     app/director read-side (e.g. a field on the `LivingWorld` director facade that is
     explicitly excluded from the hash, mirroring how Tanda 1 projection state is kept
     out of the hash). **If keeping it off the hash proves impossible without touching
     hashed state → DEFERRED to Tier 1** (do not include a hash change here).

2. **Separate "who we follow" from "the headline arc."** In `src/app/app.ts`
   `resolveFollowSubject` (`:716`): when a living sticky protagonist is locked and the
   user hasn't pinned manually (`manualFollow`), default `followSubject` to that
   protagonist and **keep it**; let the featured `nation`/`war` arc drive the
   **headline / chronicle context** but **stop it overwriting the camera subject**. Macro
   events thus play out *around* your person.

3. **Surface.** Projection-only: expose the protagonist slot so the renderer can draw a
   persistent ring/nameplate on it (reuse the existing `highlighted` affordance on
   `RenderEntity` (`src/render/read-model.ts:46`) or add a projection-only
   `isProtagonist` flag — read-only). The pinned header (ficha / top bar) shows
   "siguiendo a {name} · {N} ticks · {edad} · {ánimo} · {arquetipo}" using the existing
   `subjectPanelOf` projection (name, age, `deriveMood`, archetype) — strings via
   `src/ui/strings.ts`.

### Tests

- Extend `tests/director.test.ts`: unit-test `stickyProtagonist` — holds across a
  single higher-salience blip; switches only after `minDwellTicks` sustained above
  `switchMargin`; switches immediately on death. Keep `salienceOf` / `computeDrama`
  tests unchanged.
- Hash-invariance: assert following/not-following a protagonist leaves `world.hash()`
  identical (the sticky state is not hashed).

---

## B. Surface identity MEANING in the ficha panel

### Problem (grounded)

`src/ui/ficha-panel.ts:179-192` renders clan / faith / realm as three bare `tagLine`s;
only realm is clickable (`:186-190`). Clan & faith are not clickable, and no meaning is
shown — yet it all already exists.

### Change (all derived, Spanish, zero hash)

1. **Clan — color swatch + clickable.** Add a projection-only `clanHue` to the subject
   panel via `hueForClan(id)` (`src/sim/society.ts:623`). Render the clan line
   (`ficha-panel.ts:182-183`) with a small color swatch in that hue; add
   `arcadia-clickable` + an `onOpenClan(clanId)` callback → the clan saga drawer (mirror
   the realm handler at `:188-190`).

2. **Faith — one-line creed + tendency.** Append the derived creed
   `dogmaText(tenetKeys)` (`src/ui/strings.ts:370`) and `beliefTendency(tenetKeys)`
   (`:508`) under the faith line (`ficha-panel.ts:184-185`); make it clickable → the
   ideology drawer. This requires **threading `tenetKeys` through the projection**: the
   subject-panel assembler (`src/sim/subject-panel.ts:120-175`) must carry the faith's
   `tenetKeys` into its `beliefs` reading (read-only — the tenet keys already exist on
   the ideology; this is a projection pass-through, not a mechanic). If the tenet keys
   are not reachable read-only from the biography/context without touching hashed state →
   the creed line is **DEFERRED to Tier 1** and only the swatch + clickability ship.

3. **Realm — founding year + doctrine.** Append `NationPage.foundedTick` (as a Spanish
   "fundada en el año …") and `doctrine` (`src/sim/nation-page.ts:49,:64`) to the realm
   line; optional one-line epithet. These are already on the realm page the drawer reads.

All three remain **derived views** (ADR-0007), rendered in Spanish (ADR-0001), with no
new hashed state.

### Tests

- Unit-test the new pure Spanish composers (creed line, realm-founding line) for
  gender/number agreement and stable output.
- Hash-invariance: reading these projections never changes `world.hash()`.

---

## C. Glyph legibility (render-only)

### Problem (grounded)

- `src/render/glyphs.ts:95-104` `glyphForAction` maps ONLY `flee→❗` and `rest→💤` — no
  eat/forage/sleep/socialize/mate glyph, despite `eat` being a real action.
- `src/app/app.ts:534-556` spawns affect glyphs **only for the followed being** and only
  on `tick % 20 === 0` (`:538`).
- `src/render/glyph-layer.ts:122` sizes glyphs `(dramatic ? 20 : 15) * (0.8 + 0.3 *
  (1 - t))` → ~12–15px, fading fast.
- `src/render/lod.ts:51-54` `showsFloatingGlyphs` hides glyphs at the Macro band.

### Change (all in `src/render/**` + one projection field)

1. **Glyph vocabulary.** Extend `glyphForAction` (`glyphs.ts:95`) with
   eat / forage / sleep / socialize / mate, preferring **monochrome unicode
   pictographs** (crisper than emoji at small sizes). Keep flee/rest.

2. **Persistent dominant-need badge.** Add a projection-only `dominantNeed` field to
   `RenderEntity` (`src/render/read-model.ts:31-81`) — the argmax over the being's
   existing need columns (hunger/rest/safety/reproduction/belonging/status), derived
   read-only in the projection pass (**no hash change**). In `CozyPixelRenderer`, draw a
   persistent dominant-need badge per visible being in the **Detail** band, mirroring the
   archetype-badge gating at `src/render/cozy-pixel-renderer.ts:539`
   (`band === LodBand.Detail && … && drawSize >= 16`).

3. **Legibility.** Raise the base glyph size floor (15 → ~18–20) and add mild zoom
   scaling in `glyph-layer.ts:122`; thicken the stroke and add a halo/pill background for
   contrast over any terrain (the stroke already exists at `glyph-layer.ts:~125`).

4. **Throttle.** Widen the affect-glyph throttle (`app.ts:534-556`) from "followed being
   only" to **nearby culled-visible beings** (bounded by the on-screen cull set so cost
   stays with what's drawn, per ADR-0016's culling budget), keeping a coarse cadence.

5. **Zoom.** Consider surfacing the dominant-need badge (persistent, small) at the Mid
   band too while keeping floating affect glyphs gated per `lod.ts:51-54`.

### Tests

- Extend `tests/glyphs.test.ts`: assert the new action→glyph mappings and that
  `glyphForAction` is total/deterministic over the action set.
- Unit-test the pure `dominantNeed` argmax (ties broken deterministically).
- Zero sim / hash impact.

---

## D. Port realm heraldry into the active cozy renderer (render-only)

### Problem (grounded)

- `src/sim/polity.ts:653` `bannerForPolity(id)` derives a full deterministic
  `Banner{hue,accentHue,sigil,division}` (`:34-56`); it is already in the read-model as
  `RenderPolity{hue,accentHue,sigil,division,…}` (`src/render/read-model.ts:94-105`).
- But it is drawn ONLY in `Canvas2DRenderer.drawBanner`/`drawSigil`
  (`src/render/canvas2d-renderer.ts:254,:297`) — the inactive `datos` view.
- The active `CozyPixelRenderer.drawRealms` (`src/render/cozy-pixel-renderer.ts:756-791`)
  draws a hue-washed circle + inked border + name only — **no sigil**.

### Change (render-only, deterministic, zero hash)

1. **Shared pure heraldry module.** Create `src/render/heraldry.ts`: lift the
   `drawSigil` shape catalogue out of `canvas2d-renderer.ts:297` into a shared **pure**
   module (parameterized by `sigil`, `division`, position, size, colors — **no RNG, no
   clock**). Have `Canvas2DRenderer` call the shared helper (no visual regression to the
   `datos` view) so there is a single source of truth.

2. **Cozy shields.** In `CozyPixelRenderer.drawRealms` (`:756-791`), draw a small
   per-realm shield (field in `hue`, charge in `accentHue`, shape from `sigil`,
   `division` pattern) near the realm label, gated by band/zoom so the macro view stays
   clean.

3. **Crest in headers (optional).** Draw a small crest in the ficha / realm-drawer
   header from the same pure helper.

4. **Stretch — `crestForClan(id)`.** A deterministic clan crest mirroring
   `bannerForPolity` (distinct hue offset, same pure id-hash approach — no RNG/clock),
   exported from `src/sim/society.ts` as a pure function alongside `hueForClan`, consumed
   by the renderer. Pure derivation only; **no hashed state**.

### Tests

- Pure-fn unit test for `heraldry.ts` (and `crestForClan` if included): same id → same
  shield params; deterministic, no clock/RNG.
- Zero sim / hash impact.

---

## Cross-cutting notes

- **Why no rebaseline:** every new field is a read-only projection of existing columns;
  every new function is a pure derivation; the sticky protagonist lives outside the hash.
  The determinism/liveness golden baselines are therefore untouched — this is the same
  boundary ADR-0016 held and is re-proven by the hash-invariance test.
- **Perf:** the dominant-need badge and heraldry shields are gated by the Detail/Mid LOD
  bands and the existing cull set (ADR-0016), so cost scales with what is on screen, not
  world population. Glyphs remain a fixed pool.
- **ADR-0007 risk callout:** the sticky protagonist is the one place where it would be
  tempting to let presentation state leak into the sim. It must remain an observer-side
  read concern. If it ever needs to influence a being's behavior, that is Tier 1 by
  definition and needs its own ADR + rebaseline.
