// Arcadia — Tanda 1 hash-invariance: the legibility round is projection-only.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The HARD BOUNDARY of Tanda 1 (ADR-0016): the deterministic sim and its world
// hash must stay byte-identical. These tests PROVE that the new projection-only
// accessors (subject panel, dynasty, search index, relation lines, the enriched
// biography + read-model fields) only READ state — calling them never mutates the
// world, so world.hash() is unchanged before/after, and two worlds from the same
// seed stay identical even when one is heavily inspected.

import { describe, it, expect } from 'vitest';
import { LivingWorld } from '../src/sim/living-world.js';
import { FIXED_DT } from '../src/engine/time.js';

/** Advance a world by N ticks. */
function run(world: LivingWorld, ticks: number): void {
  for (let i = 0; i < ticks; i++) world.update(FIXED_DT);
}

/** Exercise every Tanda-1 projection accessor across all live beings + macros. */
function inspectEverything(world: LivingWorld): void {
  const model = world.projectReadModel();
  for (const e of model.entities) {
    world.subjectPanelOf(e.id);
    world.dynastyOf(e.id);
    world.relationLinesOf(e.id);
    world.positionOf(e.id);
    world.biographyOf(e.id);
  }
  // Search index + a few searches.
  const index = world.searchIndex();
  expect(Array.isArray(index)).toBe(true);
  // Macro accessors.
  for (const c of model.clans) world.sagaOf(c.id);
  for (const p of model.polities) world.nationPageOf(p.id);
}

describe('Tanda 1 — projections do not perturb the world hash', () => {
  it('inspecting every subject does not change the hash at a tick', () => {
    const world = new LivingWorld('tanda1-invariance');
    run(world, 400);
    const before = world.hash();
    inspectEverything(world);
    inspectEverything(world);
    const after = world.hash();
    expect(after).toBe(before);
  });

  it('two same-seed worlds stay identical even when one is heavily inspected', () => {
    const seed = 'tanda1-parity';
    const plain = new LivingWorld(seed);
    const inspected = new LivingWorld(seed);
    for (let i = 0; i < 400; i++) {
      plain.update(FIXED_DT);
      inspected.update(FIXED_DT);
      // Inspect the busy one every few ticks — it must not drift from the plain one.
      if (i % 25 === 0) inspectEverything(inspected);
    }
    expect(inspected.hash()).toBe(plain.hash());
  });

  it('the subject panel is a pure read: same tick → identical panel data', () => {
    const world = new LivingWorld('tanda1-pure');
    run(world, 300);
    const model = world.projectReadModel();
    const first = model.entities.find((e) => world.subjectPanelOf(e.id) !== null);
    expect(first).toBeDefined();
    const slot = (first as { id: number }).id;
    const a = world.subjectPanelOf(slot);
    const b = world.subjectPanelOf(slot);
    expect(a).toEqual(b);
    // And calling it did not advance the hash.
    const h1 = world.hash();
    world.subjectPanelOf(slot);
    expect(world.hash()).toBe(h1);
  });
});
