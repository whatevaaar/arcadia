// Arcadia — Slice 2b unit tests: nation doctrines (derived views, ADR-0018).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// A doctrine is a DERIVED label per polity, from its members' aggregate genes +
// beliefs, with SWITCH HYSTERESIS so it does not flicker. These pure tests pin the
// doctrine each archetypal realm adopts, continuity (no flicker under tiny
// wobble), and adopt/shift events — independent of the full sim.

import { describe, it, expect } from 'vitest';
import {
  DoctrineRegistry,
  scoreDoctrines,
  doctrineId,
  DOCTRINE_SIGNALS,
} from '../src/sim/doctrine.js';
import type { RealmAggregate } from '../src/sim/doctrine.js';

/** A realm aggregate with neutral defaults, overridable per field. */
function realm(id: number, over: Partial<RealmAggregate> = {}): RealmAggregate {
  return {
    polityId: id,
    meanAggression: 0.5,
    meanAmbition: 0.5,
    meanPiety: 0.5,
    meanConviction: 0.5,
    meanMilitance: 0.5,
    meanCommunalism: 0.5,
    meanTradition: 0.5,
    meanAusterity: 0.5,
    ...over,
  };
}

const CFG = { doctrineSwitchMargin: 0.08 };

describe('doctrine derivation from aggregate belief/genes', () => {
  it('a militant, pious, traditional realm becomes zelote', () => {
    const scores = scoreDoctrines(
      realm(1, { meanMilitance: 1, meanPiety: 1, meanConviction: 1, meanTradition: 0.8 }),
    );
    const best = scores.indexOf(Math.max(...scores));
    expect(best).toBe(doctrineId('zelote'));
  });

  it('an ambitious, indulgent, somewhat militant realm becomes expansionista', () => {
    const scores = scoreDoctrines(
      realm(1, { meanAmbition: 1, meanAusterity: 0, meanMilitance: 0.7, meanTradition: 0.2 }),
    );
    const best = scores.indexOf(Math.max(...scores));
    expect(best).toBe(doctrineId('expansionista'));
  });

  it('a communal, peaceable, open realm becomes mercantil', () => {
    const scores = scoreDoctrines(
      realm(1, {
        meanCommunalism: 1,
        meanMilitance: 0.1,
        meanAggression: 0.1,
        meanTradition: 0.2,
        meanAmbition: 0.5,
      }),
    );
    const best = scores.indexOf(Math.max(...scores));
    expect(best).toBe(doctrineId('mercantil'));
  });

  it('a peaceable, low-ambition, traditional realm becomes aislacionista', () => {
    const scores = scoreDoctrines(
      realm(1, {
        meanMilitance: 0.1,
        meanAggression: 0.1,
        meanAmbition: 0.1,
        meanTradition: 0.9,
        meanCommunalism: 0.5,
      }),
    );
    const best = scores.indexOf(Math.max(...scores));
    expect(best).toBe(doctrineId('aislacionista'));
  });
});

describe('doctrine signals bias conduct in the expected direction', () => {
  it('expansionista/zelote push war; aislacionista/mercantil restrain it', () => {
    expect(DOCTRINE_SIGNALS.expansionista.warInitiationBias).toBeGreaterThan(1);
    expect(DOCTRINE_SIGNALS.zelote.warInitiationBias).toBeGreaterThan(1);
    expect(DOCTRINE_SIGNALS.aislacionista.warInitiationBias).toBeLessThan(1);
    expect(DOCTRINE_SIGNALS.mercantil.warInitiationBias).toBeLessThan(1);
  });

  it('zelote proselytises hardest; expansionista expands hardest', () => {
    expect(DOCTRINE_SIGNALS.zelote.conversionBias).toBeGreaterThan(
      DOCTRINE_SIGNALS.expansionista.conversionBias,
    );
    expect(DOCTRINE_SIGNALS.expansionista.expansionBias).toBeGreaterThan(
      DOCTRINE_SIGNALS.aislacionista.expansionBias,
    );
  });
});

describe('doctrine registry: continuity + events', () => {
  it('emits an adoption event on first derivation', () => {
    const reg = new DoctrineRegistry(CFG);
    const events = reg.recompute([realm(1, { meanMilitance: 1, meanPiety: 1 })], new Set([1]));
    expect(events.length).toBe(1);
    expect(events[0]?.kind).toBe('adopted');
    expect(reg.doctrineOf(1)).toBe('zelote');
  });

  it('does NOT flicker under a tiny wobble below the switch margin', () => {
    const reg = new DoctrineRegistry(CFG);
    reg.recompute([realm(1, { meanMilitance: 1, meanPiety: 1, meanTradition: 0.8 })], new Set([1]));
    const d0 = reg.doctrineOf(1);
    let shifts = 0;
    for (let k = 0; k < 20; k++) {
      // Wobble militance slightly around its value — not enough to beat the margin.
      const wob = 1 - (k % 2) * 0.03;
      const events = reg.recompute(
        [realm(1, { meanMilitance: wob, meanPiety: 1, meanTradition: 0.8 })],
        new Set([1]),
      );
      shifts += events.filter((e) => e.kind === 'shifted').length;
    }
    expect(shifts).toBe(0);
    expect(reg.doctrineOf(1)).toBe(d0);
  });

  it('shifts (with an event) when a rival doctrine clearly wins', () => {
    const reg = new DoctrineRegistry(CFG);
    reg.recompute([realm(1, { meanMilitance: 1, meanPiety: 1, meanTradition: 0.9 })], new Set([1]));
    expect(reg.doctrineOf(1)).toBe('zelote');
    // The realm pacifies + turns communal/mercantile over time.
    let shifted = false;
    for (let k = 0; k < 5; k++) {
      const events = reg.recompute(
        [
          realm(1, {
            meanMilitance: 0.05,
            meanPiety: 0.1,
            meanAggression: 0.05,
            meanCommunalism: 1,
            meanTradition: 0.2,
          }),
        ],
        new Set([1]),
      );
      if (events.some((e) => e.kind === 'shifted')) shifted = true;
    }
    expect(shifted).toBe(true);
    expect(reg.doctrineOf(1)).not.toBe('zelote');
  });

  it('prunes a vanished realm', () => {
    const reg = new DoctrineRegistry(CFG);
    reg.recompute([realm(1), realm(2)], new Set([1, 2]));
    reg.recompute([realm(1)], new Set([1]));
    expect(reg.doctrineOf(2)).toBe('none');
  });

  it('is deterministic (same aggregates → same doctrines + events)', () => {
    const run = (): string => {
      const reg = new DoctrineRegistry(CFG);
      const parts: string[] = [];
      for (let k = 0; k < 5; k++) {
        const ev = reg.recompute(
          [
            realm(1, { meanMilitance: 0.9 }),
            realm(2, { meanCommunalism: 0.9, meanMilitance: 0.1 }),
          ],
          new Set([1, 2]),
        );
        parts.push(ev.map((e) => `${e.polityId}:${e.doctrine}`).join(','));
      }
      return parts.join('|');
    };
    expect(run()).toBe(run());
  });
});
