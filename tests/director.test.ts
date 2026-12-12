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
} from '../src/sim/director.js';
import type { BeingSalienceInput, WorldDramaInput } from '../src/sim/director.js';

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
