# Arcadia — living chronicle interface

Goal: make observation feel like discovering a living book, not operating a simulator.
Preserve the seeded simulation, event ledger, save format and original pixel sprites.

## Execution slices

1. **Identity and hierarchy:** shared ink/paper palette, editorial typography, primary milestone
   action, readable controls and status; retain existing actions.
2. **Mobile navigation:** compact transport, separate world and reading surfaces, thumb-reachable
   navigation, decluttered settlement cards, explicit camera/favorite distinction.
3. **Narrative:** prioritize the selected moment and its participants, distinct event tone,
   legible chronology and explicit disclosure state, preserve cause/consequence navigation.
4. **Map and art:** touch pan/pinch and zoom, reliable cancellation of taps while dragging,
   focus camera, more recognizable historical tableaux without changing the simulation.
5. **Regression gates:** expand browser coverage for small/large viewports, landscape, touch,
   real milestone and scarcity prompts; preserve deterministic renderer snapshots. Include a
   full-screen capture as a review attachment, not just the normalized map.

Each slice is independently reviewable. Run formatting, lint, strict TypeScript, architecture,
FAST/coverage and the desktop/mobile Playwright suite; inspect the captured UI. No widening
of existing quality thresholds to make a redesign pass. Do not merge with failing required
checks. Keep changes presentation-only except tests/docs.

## Visual review checklist

- Portrait: 320×640, 390×844, 430×932; landscape: 844×390 (touch).
- Desktop/tablet: 768×1024 and 1440×900.
- Inspect the default map, selected resident, historical moment and ration decision in the
  browser report. Check that map controls remain in view, the smallest toolbar uses one row,
  mobile navigation has 44×44 CSS-pixel targets, and there is no horizontal document overflow.
- Drag/pinch and wheel must stop following without selecting a resident. Explicit "Vista general"
  remains the normalization for the existing map snapshot, with its original tolerance.
- Selecting a resident during a ration window exposes the cost and confirmation in the same
  panel; saving confirms precisely one recorded intervention and one transferred ration.
- Keyboard focus survives rebuilding the keyed favorite, village disclosure and timeline controls.
- Browser regression uses Chromium desktop and emulated touch; a physical iOS/Safari device
  remains a separate manual check.
