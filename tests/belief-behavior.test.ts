// Arcadia — Slice 2b unit tests: the belief→behavior coupling (ADR-0018).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The four belief axes + conviction turn into bounded behavior modulators that
// MODULATE existing systems. These pure tests pin the per-axis direction +
// conviction scaling, independent of the full sim: a militant seeks conflict + a
// pacifist refuses to initiate; a communal being shares + an individualist hoards;
// a traditionalist resists conversion + a change-seeker adopts/innovates; an
// indulgent being consumes/breeds more + an austere one less. Conviction scales
// how hard the dominant axis pushes.

import { describe, it, expect } from 'vitest';
import { deriveBehavior, innovationChance, BELIEF_INDEX } from '../src/sim/belief-behavior.js';
import type { BeliefBehaviorConfig } from '../src/sim/belief-behavior.js';
import { DEFAULT_WORLD_CONFIG } from '../src/sim/config.js';
import { BELIEF_AXES } from '../src/sim/beliefs-axes.js';

const CFG: BeliefBehaviorConfig = {
  militanceAggressionSpread: DEFAULT_WORLD_CONFIG.militanceAggressionSpread,
  pacifistInitiateFloor: DEFAULT_WORLD_CONFIG.pacifistInitiateFloor,
  communalismShareSpread: DEFAULT_WORLD_CONFIG.communalismShareSpread,
  traditionOpennessSpread: DEFAULT_WORLD_CONFIG.traditionOpennessSpread,
  innovationBaseChance: DEFAULT_WORLD_CONFIG.innovationBaseChance,
  austerityConsumeSpread: DEFAULT_WORLD_CONFIG.austerityConsumeSpread,
};

/** Build a belief vector (aligned to BELIEF_AXES) from named axis values. */
function belief(partial: Partial<Record<string, number>>): number[] {
  const v = new Array(BELIEF_AXES.length).fill(0.5) as number[];
  for (const [axis, value] of Object.entries(partial)) {
    const idx = BELIEF_AXES.indexOf(axis as (typeof BELIEF_AXES)[number]);
    if (idx >= 0 && value !== undefined) v[idx] = value;
  }
  return v;
}

describe('militance ↔ pacifism → aggression appetite + initiation', () => {
  it('a convicted militant seeks conflict; a convicted pacifist shrinks from it', () => {
    const militant = deriveBehavior(belief({ militance: 1 }), 1, CFG);
    const pacifist = deriveBehavior(belief({ militance: 0 }), 1, CFG);
    expect(militant.aggressionAppetite).toBeGreaterThan(1.3);
    expect(pacifist.aggressionAppetite).toBeLessThan(0.7);
    expect(militant.aggressionAppetite).toBeGreaterThan(pacifist.aggressionAppetite);
  });

  it('a pacifist refuses to INITIATE violence (low willingness); a militant does readily', () => {
    const militant = deriveBehavior(belief({ militance: 1 }), 1, CFG);
    const pacifist = deriveBehavior(belief({ militance: 0 }), 1, CFG);
    expect(pacifist.initiateWillingness).toBeLessThan(0.2);
    expect(militant.initiateWillingness).toBeGreaterThan(0.8);
  });

  it('conviction scales the push: a zealous militant beats a doubtful one', () => {
    const zealous = deriveBehavior(belief({ militance: 1 }), 1, CFG);
    const doubter = deriveBehavior(belief({ militance: 1 }), 0, CFG);
    expect(zealous.aggressionAppetite).toBeGreaterThan(doubter.aggressionAppetite);
  });
});

describe('communalism ↔ individualism → sharing vs hoarding', () => {
  it('a communal being shares; an individualist hoards', () => {
    const communal = deriveBehavior(belief({ communalism: 1 }), 1, CFG);
    const individualist = deriveBehavior(belief({ communalism: 0 }), 1, CFG);
    expect(communal.sharePropensity).toBeGreaterThan(0.5);
    expect(individualist.sharePropensity).toBeLessThan(0.2);
  });
});

describe('tradition ↔ change → conversion openness + innovation', () => {
  it('a traditionalist resists conversion; a change-seeker adopts readily', () => {
    const traditionalist = deriveBehavior(belief({ tradition: 1 }), 1, CFG);
    const changer = deriveBehavior(belief({ tradition: 0 }), 1, CFG);
    expect(traditionalist.openness).toBeLessThan(1);
    expect(changer.openness).toBeGreaterThan(1);
    expect(changer.openness).toBeGreaterThan(traditionalist.openness);
  });

  it('only a change-oriented, convicted being has innovation drive', () => {
    const changer = deriveBehavior(belief({ tradition: 0 }), 1, CFG);
    const traditionalist = deriveBehavior(belief({ tradition: 1 }), 1, CFG);
    expect(changer.innovationDrive).toBeGreaterThan(0.5);
    expect(traditionalist.innovationDrive).toBe(0);
    // Innovation chance tracks drive.
    expect(innovationChance(changer.innovationDrive, CFG.innovationBaseChance)).toBeGreaterThan(0);
    expect(innovationChance(traditionalist.innovationDrive, CFG.innovationBaseChance)).toBe(0);
  });
});

describe('austerity ↔ indulgence → consumption + reproduction', () => {
  it('an indulgent being consumes/breeds more; an austere one less', () => {
    const indulgent = deriveBehavior(belief({ austerity: 0 }), 1, CFG);
    const austere = deriveBehavior(belief({ austerity: 1 }), 1, CFG);
    expect(indulgent.consumption).toBeGreaterThan(1);
    expect(austere.consumption).toBeLessThan(1);
    expect(indulgent.consumption).toBeGreaterThan(austere.consumption);
  });
});

describe('determinism + axis index alignment', () => {
  it('is a pure function (same inputs → same output)', () => {
    const a = deriveBehavior(belief({ militance: 0.8, communalism: 0.2 }), 0.7, CFG);
    const b = deriveBehavior(belief({ militance: 0.8, communalism: 0.2 }), 0.7, CFG);
    expect(a).toEqual(b);
  });

  it('BELIEF_INDEX matches the BELIEF_AXES layout (hash-stable)', () => {
    expect(BELIEF_AXES[BELIEF_INDEX.militance]).toBe('militance');
    expect(BELIEF_AXES[BELIEF_INDEX.communalism]).toBe('communalism');
    expect(BELIEF_AXES[BELIEF_INDEX.tradition]).toBe('tradition');
    expect(BELIEF_AXES[BELIEF_INDEX.austerity]).toBe('austerity');
  });
});
