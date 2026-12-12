# ADR-0011: No UI framework in v1 — plain TypeScript + DOM, canvas-centric app

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** ui, architecture, dependencies, scope

## Context

Arcadia is a **canvas-centric observer app**: a full-screen Canvas 2D terrarium is the main
view, with a handful of surrounding UI surfaces — a top bar (seed, new world, pause, speed,
epoch/population/#clans counters), a live chronicle feed panel, and click-through "chronicle"
pages for beings/clans/ideologies/nations. The user is a **pure observer** (non-goal:
player intervention), so the UI issues only observer-level commands (new world, pause, speed,
select-to-inspect) and otherwise **renders read-only projections** of sim/director output.

ADR-0001 already rejected a UI framework for v1 at the stack level ("the UI is a canvas plus a
few panels; a framework adds bundle weight and a reconciler we do not need"). This ADR **locks
that decision explicitly** for the UI layer so it is unambiguous for all phases, and records
the trigger for revisiting it.

The forces:

- The dominant surface is the **canvas**, which a framework's virtual DOM/reconciler does not
  help with at all — rendering goes through the `Renderer` seam (ADR-0004), not the DOM.
- The DOM UI is **mostly append-only / read-only**: a scrolling chronicle feed and a few
  panels that reflect state. This is not complex interactive form-heavy UI where a framework
  earns its weight.
- **Bundle weight and dependency surface** matter (ADR-0001 dependency policy; ADR-0008 license
  compatibility screen). A framework is a large, long-lived dependency.
- **Determinism / separation (ADR-0002/0004):** UI lives in `src/ui/**`, may use the real clock
  for presentation only, and must never mutate sim state. A thin, explicit DOM layer keeps this
  boundary obvious and auditable; it does not require a framework.

## Decision

1. **No UI framework (React/Svelte/Solid/Vue/etc.) in v1.** Panels, the top bar, the chronicle
   feed, and the chronicle browser are built with **plain TypeScript + DOM** behind small,
   self-contained **view modules** (each owning a DOM subtree, with `init/update/dispose`
   lifecycle per ADR-0004).
2. **Canvas-centric:** the primary view is the Canvas 2D renderer (ADR-0004); DOM UI is the
   thin chrome around it. No DOM-diffing/reconciler layer is introduced.
3. **Spanish UI strings stay centralized** (ADR-0001/0006): view modules pull user-facing text
   from the grammar/strings module; no Spanish literals embedded in view code, no framework
   i18n plumbing needed.
4. **Lifecycle & separation:** UI view modules implement the common lifecycle
   (`init/update/dispose`), read sim/director projections, and send only observer-level
   commands. They never import sim/engine internals or mutate sim state (ADR-0004 boundary
   rules, lint-scoped per ADR-0002).
5. **Revisit trigger:** revisit this decision **only if the chronicle browser grows heavy** —
   i.e., if the navigable chronicle pages (being/clan/ideology/nation, with cross-links,
   filtering, and history) become complex enough that hand-written DOM update logic is a real
   maintenance/bug burden. At that point, adopting a small, targeted view library (or a
   framework scoped to the chronicle browser only) would warrant its own ADR. The canvas path
   is unaffected regardless.

## Consequences

**Positive**

- Minimal bundle and dependency surface (ADR-0001/0008); no reconciler shipped for a
  canvas-centric app that doesn't need one.
- The sim/render/UI boundary (ADR-0004) stays explicit and easy to audit; no framework
  lifecycle to reconcile with the fixed-timestep loop and the `Renderer` seam.
- Fast, predictable DOM updates for an append-mostly chronicle feed; full control over
  performance.

**Negative / costs**

- Hand-written DOM construction/update is more verbose and error-prone than declarative
  components; mitigated by small view modules and helper functions.
- If the chronicle browser becomes a rich, stateful, navigable app, plain DOM may become a
  maintenance burden — hence the explicit revisit trigger above.

**Neutral**

- View modules are self-contained behind a lifecycle contract, so introducing a library later
  (scoped to one surface) is a contained change, not a rewrite.

## Alternatives considered

- **React (or Svelte/Solid/Vue) from day one.** Rejected for v1: adds bundle weight and a
  reconciler that does nothing for the canvas (the dominant surface) and little for an
  append-mostly feed. Revisit only if the chronicle browser grows heavy (its own ADR).
- **A micro view library (lit-html, preact, van).** Lighter than a full framework and a
  reasonable middle ground; still an added dependency for v1's modest DOM needs. Deferred —
  it is the natural first thing to evaluate if the revisit trigger fires.
- **Web Components without a framework.** More ceremony than value at this scale; plain view
  modules with a lifecycle are simpler and equally separable. Rejected for v1.
