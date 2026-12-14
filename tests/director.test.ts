// Arcadia — Director salience + drama metric tests (ADR-0006, Phase 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The drama metric is a pure function of world state (the owner's explicit
// requirement); salience ranks beings by narrative interest. Both are
// deterministic and monotone in the intended inputs.

import { describe, it, expect } from 'vitest';
import {
  salienceOf,
  computeDrama,
  directorStep,
  pickIdeologicalThread,
  selectFeaturedArc,
  pacingSuggestion,
  decidePressure,
  stickyProtagonist,
  EMPTY_PROTAGONIST,
} from '../src/sim/director.js';
import type {
  BeingSalienceInput,
  WorldDramaInput,
  FeaturedArcInput,
  PressureConfig,
  ProtagonistConfig,
} from '../src/sim/director.js';

function being(overrides: Partial<BeingSalienceInput>): BeingSalienceInput {
  return {
    slot: 0,
    age: 1000,
    lifespan: 9000,
    health: 1,
    status: 0.2,
    reproduction: 0.2,
    offspring: 0,
    geneExtremity: 0,
    memoryCount: 0,
    ...overrides,
  };
}

function world(overrides: Partial<WorldDramaInput>): WorldDramaInput {
  return {
    population: 200,
    carryingCapacity: 320,
    recentBirths: 0,
    recentDeaths: 0,
    peakSalience: 0,
    meanHealth: 1,
    ...overrides,
  };
}

describe('Director salience', () => {
  it('scores a frail, prominent elder with a dynasty above a dull youth', () => {
    const elder = being({
      age: 8600,
      lifespan: 9000,
      health: 0.2,
      status: 0.9,
      offspring: 5,
      memoryCount: 6,
    });
    const youth = being({ age: 300, health: 1, status: 0.1 });
    expect(salienceOf(elder)).toBeGreaterThan(salienceOf(youth));
  });

  it('is deterministic', () => {
    const b = being({ status: 0.5, reproduction: 0.7 });
    expect(salienceOf(b)).toBe(salienceOf(b));
  });

  it('picks the most salient being as focus (deterministic tie-break)', () => {
    const beings = [
      being({ slot: 1, status: 0.1 }),
      being({ slot: 2, status: 0.9, offspring: 4, memoryCount: 5 }),
      being({ slot: 3, status: 0.3 }),
    ];
    const state = directorStep(beings, world({}), () => 0);
    expect(state.focusSlot).toBe(2);
  });
});

describe('drama metric', () => {
  it('is in [0,1]', () => {
    const d = computeDrama(world({ recentBirths: 5, recentDeaths: 5, peakSalience: 4 }));
    expect(d).toBeGreaterThanOrEqual(0);
    expect(d).toBeLessThanOrEqual(1);
  });

  it('rises with churn (births + deaths)', () => {
    const calm = computeDrama(world({ recentBirths: 0, recentDeaths: 0 }));
    const busy = computeDrama(world({ recentBirths: 8, recentDeaths: 6 }));
    expect(busy).toBeGreaterThan(calm);
  });

  it('rises with a compelling protagonist (peak salience)', () => {
    const flat = computeDrama(world({ peakSalience: 0 }));
    const starry = computeDrama(world({ peakSalience: 5 }));
    expect(starry).toBeGreaterThan(flat);
  });

  it('rises as collective health falls (peril)', () => {
    const healthy = computeDrama(world({ meanHealth: 1 }));
    const dying = computeDrama(world({ meanHealth: 0.2 }));
    expect(dying).toBeGreaterThan(healthy);
  });

  it('is deterministic', () => {
    const w = world({ recentBirths: 3, recentDeaths: 2, peakSalience: 2.5, meanHealth: 0.7 });
    expect(computeDrama(w)).toBe(computeDrama(w));
  });

  it('rises with a recent schism (faith-scale drama, Phase 3)', () => {
    const quiet = computeDrama(world({ recentSchisms: 0 }));
    const riven = computeDrama(world({ recentSchisms: 2 }));
    expect(riven).toBeGreaterThan(quiet);
  });
});

describe('ideological thread (Phase 3 drama terms)', () => {
  const thread = (overrides: Partial<Parameters<typeof pickIdeologicalThread>[0]>) =>
    pickIdeologicalThread({
      recentSchisms: 0,
      recentProphets: 0,
      topIdeologyShare: 0,
      hottestFervour: 0,
      tornClans: 0,
      splinters: 0,
      ...overrides,
    });

  it('surfaces a schism above all else', () => {
    expect(thread({ recentSchisms: 1, recentProphets: 1, tornClans: 2 })).toBe('schism');
  });

  it('surfaces a rising prophet when there is no schism', () => {
    expect(thread({ recentProphets: 1, tornClans: 2 })).toBe('prophet');
  });

  it('surfaces a torn clan when quieter', () => {
    expect(thread({ tornClans: 1 })).toBe('tornClan');
  });

  it('surfaces a crusading faith (dominant + fervent)', () => {
    expect(thread({ topIdeologyShare: 0.6, hottestFervour: 0.6 })).toBe('crusade');
  });

  it('surfaces a lone heretic (a tiny splinter)', () => {
    expect(thread({ splinters: 1 })).toBe('heretic');
  });

  it("returns 'none' for a faithless, quiet world, deterministically", () => {
    expect(thread({})).toBe('none');
    expect(thread({})).toBe(thread({}));
  });

  it('threads through directorStep into the state readout', () => {
    const state = directorStep([], world({}), () => 0, undefined, {
      topIdeologyId: 3,
      topIdeologyShare: 0.6,
      hottestFervour: 0.7,
      thread: 'crusade',
    });
    expect(state.ideologicalThread).toBe('crusade');
    expect(state.topIdeologyId).toBe(3);
  });
});

// --- Phase 4: the full Director ---------------------------------------------

function arc(overrides: Partial<FeaturedArcInput>): FeaturedArcInput {
  return {
    peakSalience: 0,
    focusSlot: -1,
    focusName: '',
    warPhase: 0,
    warRelationId: -1,
    warAId: -1,
    warBId: -1,
    warAName: '',
    warBName: '',
    warCasualties: 0,
    risingRealmId: -1,
    risingRealmName: '',
    risingRealmShare: 0,
    realmFell: false,
    fallenRealmName: '',
    newCityId: -1,
    newCityName: '',
    recentSchisms: 0,
    crusadeShare: 0,
    crusadeFervour: 0,
    topFaithId: -1,
    topFaithName: '',
    peril: 0,
    ...overrides,
  };
}

describe('featured arc selection (Phase 4)', () => {
  it('features an open war above all else', () => {
    const a = selectFeaturedArc(
      arc({ warPhase: 3, warAName: 'Vael', warBName: 'Orin', recentSchisms: 2, realmFell: true }),
    );
    expect(a.key).toBe('warRaging');
    expect(a.scale).toBe('war');
    expect(a.subjectName).toBe('Vael');
    expect(a.otherName).toBe('Orin');
  });

  it('features a brewing war (raid) over a realm rising', () => {
    const a = selectFeaturedArc(
      arc({ warPhase: 2, warAName: 'A', warBName: 'B', risingRealmId: 1 }),
    );
    expect(a.key).toBe('warBrewing');
  });

  it('features a realm falling over a realm rising', () => {
    const a = selectFeaturedArc(
      arc({ realmFell: true, fallenRealmName: 'Suth', risingRealmId: 2 }),
    );
    expect(a.key).toBe('realmFalling');
  });

  it('features a new city when nothing hotter is happening', () => {
    const a = selectFeaturedArc(arc({ newCityId: 5, newCityName: 'Zen' }));
    expect(a.key).toBe('cityRising');
    expect(a.subjectName).toBe('Zen');
  });

  it('features a schism over a rising leader', () => {
    const a = selectFeaturedArc(arc({ recentSchisms: 1, peakSalience: 5, focusSlot: 1 }));
    expect(a.key).toBe('greatSchism');
  });

  it('falls back to calm in a quiet world', () => {
    expect(selectFeaturedArc(arc({})).key).toBe('calm');
  });

  it('is deterministic', () => {
    const input = arc({ warPhase: 3, warAName: 'A', warBName: 'B', warCasualties: 7 });
    expect(selectFeaturedArc(input)).toEqual(selectFeaturedArc(input));
  });
});

describe('pacing suggestion (Phase 4, presentation-only)', () => {
  it('pins to 1x during a war regardless of drama', () => {
    const warArc = selectFeaturedArc(arc({ warPhase: 3, warAName: 'A', warBName: 'B' }));
    expect(pacingSuggestion(0.05, warArc)).toBe(1);
  });

  it('fast-forwards a sleepy world and slows a dramatic one', () => {
    const calm = selectFeaturedArc(arc({}));
    expect(pacingSuggestion(0.1, calm)).toBe(8);
    expect(pacingSuggestion(0.3, calm)).toBe(4);
    expect(pacingSuggestion(0.6, calm)).toBe(1);
  });
});

describe('seeded environmental pressure (Phase 4, deterministic)', () => {
  const cfg: PressureConfig = { minGapTicks: 1000, stagnationDrama: 0.3, injectChance: 0.6 };

  it('does not inject before the min gap', () => {
    expect(decidePressure({ ticksSinceLast: 500, dramaAverage: 0.1, load: 0.8 }, cfg, 0.1)).toBe(
      'none',
    );
  });

  it('does not inject when drama is healthy', () => {
    expect(decidePressure({ ticksSinceLast: 2000, dramaAverage: 0.5, load: 0.8 }, cfg, 0.1)).toBe(
      'none',
    );
  });

  it('injects a DROUGHT in a crowded, stagnant world', () => {
    expect(decidePressure({ ticksSinceLast: 2000, dramaAverage: 0.1, load: 0.8 }, cfg, 0.1)).toBe(
      'drought',
    );
  });

  it('injects ABUNDANCE in a sparse, stagnant world', () => {
    expect(decidePressure({ ticksSinceLast: 2000, dramaAverage: 0.1, load: 0.3 }, cfg, 0.1)).toBe(
      'abundance',
    );
  });

  it('respects the seeded roll (above injectChance -> none)', () => {
    expect(decidePressure({ ticksSinceLast: 2000, dramaAverage: 0.1, load: 0.8 }, cfg, 0.9)).toBe(
      'none',
    );
  });
});

// --- Wave 4 Tier 0: the sticky protagonist (presentation-only hysteresis) -----

describe('sticky protagonist (Wave 4 Tier 0)', () => {
  const cfg: ProtagonistConfig = { switchMargin: 1.5, minDwellTicks: 4 };

  it('adopts a challenger immediately when nothing is locked', () => {
    const next = stickyProtagonist(
      EMPTY_PROTAGONIST,
      { slot: 7, salience: 3 },
      false, // prevAlive — irrelevant with an empty lock
      0,
      100,
      cfg,
    );
    expect(next.slot).toBe(7);
    expect(next.sinceTick).toBe(100);
    expect(next.salience).toBe(3);
  });

  it('holds across a single higher-salience blip (no switch on one cadence)', () => {
    const locked = { slot: 7, sinceTick: 100, salience: 2, challengeStreak: 0 };
    // A challenger well above the margin, but only for ONE cadence.
    const next = stickyProtagonist(locked, { slot: 9, salience: 10 }, true, 2, 115, cfg);
    expect(next.slot).toBe(7); // held
    expect(next.challengeStreak).toBe(1);
  });

  it('switches only after the challenger sustains the margin for minDwellTicks', () => {
    let st = { slot: 7, sinceTick: 100, salience: 2, challengeStreak: 0 };
    // The protagonist's live salience stays 2; the challenger stays at 10 (> 2×1.5=3).
    for (let i = 0; i < 3; i++) {
      st = stickyProtagonist(st, { slot: 9, salience: 10 }, true, 2, 115 + i, cfg);
      expect(st.slot).toBe(7); // still held through 3 cadences
    }
    // The 4th sustained cadence crosses minDwellTicks → the switch happens.
    st = stickyProtagonist(st, { slot: 9, salience: 10 }, true, 2, 120, cfg);
    expect(st.slot).toBe(9);
    expect(st.sinceTick).toBe(120);
    expect(st.challengeStreak).toBe(0);
  });

  it('resets the streak when the challenge lapses (a blip never accumulates)', () => {
    let st = { slot: 7, sinceTick: 100, salience: 2, challengeStreak: 0 };
    st = stickyProtagonist(st, { slot: 9, salience: 10 }, true, 2, 115, cfg); // streak 1
    expect(st.challengeStreak).toBe(1);
    // Challenger drops back under the margin → streak resets.
    st = stickyProtagonist(st, { slot: 9, salience: 2.5 }, true, 2, 116, cfg);
    expect(st.slot).toBe(7);
    expect(st.challengeStreak).toBe(0);
  });

  it('does not switch for a challenger below the switch margin', () => {
    let st = { slot: 7, sinceTick: 100, salience: 2, challengeStreak: 0 };
    // 2.9 is below 2×1.5 = 3, so even sustained it never dethrones.
    for (let i = 0; i < 8; i++) {
      st = stickyProtagonist(st, { slot: 9, salience: 2.9 }, true, 2, 115 + i, cfg);
    }
    expect(st.slot).toBe(7);
  });

  it('switches immediately when the protagonist dies', () => {
    const locked = { slot: 7, sinceTick: 100, salience: 5, challengeStreak: 2 };
    const next = stickyProtagonist(locked, { slot: 9, salience: 1 }, false, 0, 130, cfg);
    expect(next.slot).toBe(9); // adopts whatever challenger exists, no margin gate
    expect(next.sinceTick).toBe(130);
  });

  it('clears to empty when the protagonist dies and there is no challenger', () => {
    const locked = { slot: 7, sinceTick: 100, salience: 5, challengeStreak: 0 };
    const next = stickyProtagonist(locked, { slot: -1, salience: -1 }, false, 0, 130, cfg);
    expect(next.slot).toBe(-1);
  });

  it('refreshes salience (and clears streak) when the top candidate is itself', () => {
    const locked = { slot: 7, sinceTick: 100, salience: 2, challengeStreak: 1 };
    const next = stickyProtagonist(locked, { slot: 7, salience: 4 }, true, 4, 140, cfg);
    expect(next.slot).toBe(7);
    expect(next.salience).toBe(4);
    expect(next.challengeStreak).toBe(0);
    expect(next.sinceTick).toBe(100); // the lock is not reset — same life
  });

  it('is deterministic over its inputs', () => {
    const locked = { slot: 7, sinceTick: 100, salience: 2, challengeStreak: 1 };
    const a = stickyProtagonist(locked, { slot: 9, salience: 10 }, true, 2, 115, cfg);
    const b = stickyProtagonist(locked, { slot: 9, salience: 10 }, true, 2, 115, cfg);
    expect(a).toEqual(b);
  });
});
