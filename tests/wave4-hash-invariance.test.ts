// Arcadia — Wave 4 Tier 0 hash-invariance: attachment & legibility is projection-only.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The HARD BOUNDARY of Wave 4 Tier 0 (proposal.md): the deterministic sim and its
// world hash stay byte-identical. The sticky PROTAGONIST is UNHASHED presentation
// state, and the new read-model fields (isProtagonist / protagonistSlot /
// protagonistSinceTick, plus the Wave 4 B ficha projections) are read-only
// derivations. These tests PROVE that exercising them never perturbs world.hash().

import { describe, it, expect } from 'vitest';
import { LivingWorld } from '../src/sim/living-world.js';
import { FIXED_DT } from '../src/engine/time.js';

/** Advance a world by N ticks. */
function run(world: LivingWorld, ticks: number): void {
  for (let i = 0; i < ticks; i++) world.update(FIXED_DT);
}

/** Exercise the Wave 4 projections across all live beings + the read-model. */
function inspectWave4(world: LivingWorld): void {
  const model = world.projectReadModel();
  // The protagonist projection fields exist and are internally consistent.
  expect(typeof model.protagonistSlot).toBe('number');
  expect(typeof model.protagonistSinceTick).toBe('number');
  const flagged = model.entities.filter((e) => e.isProtagonist);
  // At most one protagonist, and if present it matches protagonistSlot.
  expect(flagged.length).toBeLessThanOrEqual(1);
  if (model.protagonistSlot >= 0 && flagged.length === 1) {
    expect(flagged[0]?.id).toBe(model.protagonistSlot);
  }
  // The ficha identity projection (Wave 4 B) is a pure read.
  for (const e of model.entities) {
    world.subjectPanelOf(e.id);
  }
}

describe('Wave 4 Tier 0 — protagonist + ficha projections do not perturb the hash', () => {
  it('projecting (reading the protagonist state) never changes the hash at a tick', () => {
    const world = new LivingWorld('wave4-invariance');
    run(world, 500);
    const before = world.hash();
    inspectWave4(world);
    inspectWave4(world);
    const after = world.hash();
    expect(after).toBe(before);
  });

  it('two same-seed worlds stay hash-identical though one is heavily inspected', () => {
    const seed = 'wave4-parity';
    const plain = new LivingWorld(seed);
    const inspected = new LivingWorld(seed);
    for (let i = 0; i < 500; i++) {
      plain.update(FIXED_DT);
      inspected.update(FIXED_DT);
      if (i % 20 === 0) inspectWave4(inspected);
    }
    // The sticky protagonist (unhashed) does not leak into the determinism hash.
    expect(inspected.hash()).toBe(plain.hash());
  });

  it('the read-model protagonist fields are a pure read: same tick → identical', () => {
    const world = new LivingWorld('wave4-pure');
    run(world, 400);
    const a = world.projectReadModel();
    const b = world.projectReadModel();
    expect(a.protagonistSlot).toBe(b.protagonistSlot);
    expect(a.protagonistSinceTick).toBe(b.protagonistSinceTick);
    const h1 = world.hash();
    world.projectReadModel();
    expect(world.hash()).toBe(h1);
  });
});
