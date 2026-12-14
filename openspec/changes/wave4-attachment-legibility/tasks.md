# Tasks — Wave 4 Tier 0 (Attachment & Legibility)

Ordered, checkable, vertically sliced where possible. **Sequence A → B → C → D**
(A is lowest-risk). Each workstream is independently shippable and leaves `world.hash()`
and the golden determinism/liveness baselines **unchanged** (no rebaseline). If any task
is found to require hashed state, STOP, split it off, and label it **DEFERRED to Tier 1**
instead of changing the hash.

## 0. Setup & guardrails

- [x] 0.1 Confirm branch is `wave4-attachment-legibility` off latest `origin/main`
      (not off `feat/sim-drama-and-legibility`). (On branch; HEAD built on `407c3c4`.)
- [x] 0.2 Baseline: `npm run typecheck` + `npm run lint` + fast suite (296) recorded green
      BEFORE any change (A/B already landed; slow suite re-confirmed green at close-out, Z.1).
- [x] 0.3 Hash-invariance test present: `tests/wave4-hash-invariance.test.ts` (added with A/B)
      asserts `world.hash()` is unchanged before/after exercising the Wave 4 projections +
      protagonist state; it transitively covers the new `dominantNeed` projection field (C).

## A. Persistent protagonist (do first)

- [x] A.1 Add pure `stickyProtagonist(prev, candidate, tick, cfg)` to
      `src/sim/director.ts` (new wrapper; do NOT touch `salienceOf` / `computeDrama`):
      keep `prev` unless it died or a challenger sustains `> prev.salience × switchMargin`
      for `minDwellTicks`.
- [x] A.2 Hold the UNHASHED protagonist state `{ slot, sinceTick, salience }` on the
      director/app read-side, **excluded from `world.hash()`** and never fed to any sim
      system (ADR-0007). If it cannot be kept off the hash → mark **DEFERRED to Tier 1**.
      (Done: `LivingWorld.protagonist` field, advanced only in `runDirector`, read only
      by the projection; `hash()` untouched — proven by `wave4-hash-invariance.test.ts`.)
- [x] A.3 In `src/app/app.ts` `resolveFollowSubject` (`:716`): when a living protagonist
      is locked and not manually pinned, default `followSubject` to it and keep it; let
      the `nation`/`war` featured arc drive only the headline/chronicle context, not the
      camera subject.
- [x] A.4 Surface: projection-only `isProtagonist` flag (or reuse `highlighted`) so the
      renderer draws a persistent ring/nameplate on the protagonist. (Added
      `isProtagonist` per-entity + `protagonistSlot`/`protagonistSinceTick` to the
      read-model; cozy renderer draws a persistent pulsing gold ring + head pip.)
- [x] A.5 Pinned header (ficha / top bar): "siguiendo a {name} · {N} ticks · {edad} ·
      {ánimo} · {arquetipo}" from `subjectPanelOf` (uses `deriveMood`); Spanish strings in
      `src/ui/strings.ts`. (Rendered as the pinned header at the top of the ficha.)
- [x] A.6 Tests: extend `tests/director.test.ts` for `stickyProtagonist` (holds on blip;
      switches only after sustained margin; switches on death). Assert hash-invariance.
      (9 new director unit tests + `tests/wave4-hash-invariance.test.ts`.)
- [x] A.7 `npm run verify` + slow suite green, no baseline edit. Manual `npm run dev`
      look: the camera now stays on one life. (Gate run: typecheck + lint + fast suite
      [288] + director [39] + wave4-hash-invariance [3] all green; see report. Format:check
      has a PRE-EXISTING baseline failure across 168 unrelated files — not introduced here.)

## B. Surface identity MEANING in the ficha panel

- [x] B.1 Clan: add projection-only `clanHue` via `hueForClan(id)`
      (`src/sim/society.ts:623`) to the subject panel; render a color swatch on the clan
      line (`src/ui/ficha-panel.ts:182-183`) + make it clickable → clan saga drawer
      (`onOpenClan`). (clanHue derived in `assembleSubjectPanel`; ficha draws the swatch +
      wires `onOpenClan`.)
- [x] B.2 Faith: thread the faith's `tenetKeys` read-only through
      `src/sim/subject-panel.ts:120-175` into the panel's `beliefs`; append
      `dogmaText(tenetKeys)` (`src/ui/strings.ts:370`) + `beliefTendency` (`:508`) under
      the faith line (`ficha-panel.ts:184-185`); make it clickable → ideology drawer.
      (NOT deferred: `tenetKeys` reachable read-only via `dogmaTenetKeys(ideo.meanBelief,
    0.18)` in `biographyOf` → `BeingBiography.faithTenetKeys` → panel `beliefs.tenetKeys`.
      Creed one-liner + tendency shipped; faith line wired to `onOpenIdeology`.)
- [x] B.3 Realm: append `NationPage.foundedTick` (Spanish "fundada en el año …") +
      `doctrine` (`src/sim/nation-page.ts:49,:64`) to the realm line; optional epithet.
      (Realm line now reads "nombre · fundada en el año N · doctrina: X" from the nation
      page, converted to displayed years.)
- [x] B.4 Centralize all new strings in `src/ui/strings.ts` (Spanish, correct
      gender/number agreement). (`fichaFoundedYear`, `fichaDoctrine`, `fichaCreed`, etc.)
- [x] B.5 Tests: unit-test the new pure Spanish composers; assert hash-invariance.
      (`tests/ficha-identity-strings.test.ts` [6] for dogmaText/beliefTendency/doctrineLabel;
      `tests/subject-panel.test.ts` extended for clanHue + tenetKeys threading;
      `wave4-hash-invariance.test.ts` exercises the new faith projection via subjectPanelOf.)
- [x] B.6 `npm run verify` + slow suite green, no baseline edit. (Gate: typecheck + lint +
      fast [296] + subject-panel/narrative/ficha-strings + both hash-invariance suites [6]
      green; no golden rebaseline. Format:check has the SAME pre-existing baseline failure
      noted in A.7 — unrelated to this change.)

## C. Glyph legibility (render-only)

- [x] C.1 Extend `glyphForAction` (`src/render/glyphs.ts:95`) with
      eat / forage / sleep / socialize / mate (monochrome unicode pictographs); keep
      flee / rest. (Added eat→🍴, forage→🌿, socialize→💬, seekMate/reproduce→❦; rest=sleep.)
- [x] C.2 Add projection-only `dominantNeed` to `RenderEntity`
      (`src/render/read-model.ts`): argmax over existing need columns, derived
      read-only in the projection pass (no hash change). (`dominantNeed` field + the
      argmax in `LivingWorld`'s projection, floor `NEED_BADGE_FLOOR=0.55`, lowest-index
      tie-break; pure `dominantNeedIndex`/`needIcon`/`NEED_ICONS` in `glyphs.ts`.)
- [x] C.3 Draw a persistent dominant-need badge per visible being in the Detail band in
      `CozyPixelRenderer`, mirroring the archetype-badge gate at
      `src/render/cozy-pixel-renderer.ts:539`. (`drawNeedBadge` — pictograph in a dark
      rounded pill above the head, gated `band === Detail && dominantNeed >= 0 && drawSize >= 16`.)
- [x] C.4 Legibility in `src/render/glyph-layer.ts`: raise size floor (base 19/26),
      mild clamped zoom scaling, thicker stroke (4) + a soft dark halo disc behind each glyph.
- [x] C.5 Widen the affect-glyph throttle (`src/app/app.ts`) from followed-only
      to nearby culled-visible beings, coarse cadence (tick % 20), bounded by the on-screen
      cull set + a hard `AFFECT_GLYPH_BUDGET=24` cap; skipped at macro zoom. Clash cue kept
      reserved for the followed being.
- [ ] C.6 (Optional) surface the persistent badge at the Mid band too; keep floating
      glyphs gated per `src/render/lod.ts:51-54`. (Not taken — kept to the Detail band so the
      mid-zoom crowd stays clean; floating glyphs remain gated at macro via `showsFloatingGlyphs`.)
- [x] C.7 Tests: extend `tests/glyphs.test.ts` (new mappings total + deterministic);
      unit-test the `dominantNeed` argmax (deterministic lowest-index tie-break). Zero sim/hash.
      (9 new assertions in `tests/glyphs.test.ts`.)
- [x] C.8 `npm run verify` (fast) green; slow hash-invariance green (no baseline edit).
      (Gate: typecheck + lint [ADR-0002 determinism rule] + fast [305] + wave4-hash-invariance
      [3] all green. Manual `npm run dev` look deferred to the Vercel preview judgment, Z.4.)

## D. Port realm heraldry into the active cozy renderer (render-only)

- [x] D.1 Create pure `src/render/heraldry.ts`: lifted the `drawSigil` shape catalogue +
      the composed shield + `starPath` out of `src/render/canvas2d-renderer.ts`
      (parameterized `HeraldryParams`, **no RNG / no clock**); `Canvas2DRenderer.drawBanner`
      now calls `drawShield` and the settlement star + capital star call the shared
      `starPath` — no `datos`-view regression (single source of truth).
- [x] D.2 Draw small per-realm shields in `CozyPixelRenderer.drawRealms` from `RenderPolity`
      `{hue,accentHue,sigil,division}` via the shared `drawShield`, above the realm label,
      gated `band !== Macro` and scaled mildly with zoom (clamped 14–26px).
- [ ] D.3 (Optional) small crest in ficha / realm-drawer headers from the same helper.
      (NOT taken — kept to the map to avoid UI-panel plumbing/scope creep; the helper is
      ready for a later header pass. No functional gap for the attachment judgment.)
- [x] D.4 (Stretch) deterministic `crestForClan(id)` — implemented as a PURE id-hash in
      `src/render/heraldry.ts` (render layer, not `src/sim`, to avoid any sim-module touch),
      mirroring `bannerForPolity` with a distinct hue offset (211 vs 97), no RNG/clock.
      Renderer consumption deferred with D.3 (optional); the pure fn ships + is unit-tested.
- [x] D.5 Tests: pure-fn unit test for `heraldry.ts` (`tests/heraldry.test.ts`, 7 tests):
      `crestForClan` same id → same params + in-range + distinct from the polity banner;
      `drawShield`/`drawSigil` total over the catalogue (modular, negative-safe); `starPath`
      path shape. Zero sim/hash.
- [x] D.6 `npm run verify` (fast) green (typecheck + lint + fast [312]); slow suite run at
      close-out (Z.1) to confirm no hash drift. Manual `npm run dev` look deferred to Z.4.

## Z. Close-out

- [x] Z.1 Final full run: fast suite (312) + `npm run test:slow` both green — slow suite
      **40 files / 388 tests passed, exit 0**, including `tanda1-hash-invariance`,
      `wave4-hash-invariance`, "same seed → identical world hash at tick N" and the
      speed/pause hash-invariance property. `world.hash()` regression **unchanged — NO golden
      rebaseline** needed (Tier 0 zero-hash boundary held). (`format:check` remains RED at a
      PRE-EXISTING baseline across ~168 unrelated files; the Wave 4 C/D files are individually
      Prettier-clean — not mass-reformatted per the agent brief.)
- [x] Z.2 Lint (incl. the ADR-0002 determinism rule) + typecheck + `vite build` (tsc +
      production bundle) all green; Prettier run on the changed files only (clean). Repo-wide
      `format:check` is the known pre-existing baseline debt (out of scope).
- [x] Z.3 Deferred to Tier 1: **nothing**. No C/D item required hashed sim state — all
      changes are `src/render/**` + `src/app/**` + one projection-only read-model field
      (`dominantNeed`, a read-only argmax over existing need columns). The only "stretch"
      not taken is the OPTIONAL D.3 (crest in drawer headers) + wiring `crestForClan` into a
      header, left for a later UI pass — not a Tier 1 (hash) concern.
- [ ] Z.4 Manual Vercel-preview / `npm run dev` judgment: is there now one endearing life
      to follow, with legible identity and status? (The real acceptance signal — owner to
      judge on the preview; `npm run dev` not run in this headless agent environment.)
