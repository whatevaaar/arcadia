// Arcadia — subject-panel (ficha viva) data assembly + role derivation (Tanda 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Pure assembly of the live ficha view model from a biography + context, and the
// role derivation. No rendering tested.

import { describe, it, expect } from 'vitest';
import { assembleSubjectPanel, deriveRole } from '../src/sim/subject-panel.js';
import type { BeingBiography, BiographyTie } from '../src/sim/biography.js';
import type { GeneKey, NeedKey } from '../src/sim/genes.js';
import type { BeliefAxis } from '../src/sim/beliefs-axes.js';

function biography(over: Partial<BeingBiography> = {}): BeingBiography {
  const genes: Record<GeneKey, number> = {
    aggression: 0.2,
    curiosity: 0.5,
    piety: 0.8,
    sociability: 0.5,
    ambition: 0.85,
    loyalty: 0.5,
  };
  const needs: Record<NeedKey, number> = {
    hunger: 0.2,
    rest: 0.2,
    safety: 0.1,
    reproduction: 0.2,
    belonging: 0.2,
    status: 0.2,
  };
  const beliefs: Record<BeliefAxis, number> = {
    communalism: 0.5,
    tradition: 0.5,
    austerity: 0.5,
    militance: 0.5,
  };
  return {
    slot: 7,
    name: 'Vael',
    cultureId: 0,
    sex: 0,
    age: 1000,
    lifespan: 5000,
    health: 1,
    mature: true,
    alive: true,
    action: 'wander',
    genes,
    needs,
    parentNames: [],
    offspringCount: 0,
    deeds: [],
    salience: 1,
    clanId: 1,
    clanName: 'Orin',
    ties: [],
    beliefs,
    conviction: 0.6,
    ideologyId: -1,
    ideologyName: '',
    faithTenetKeys: [],
    isProphet: false,
    polityId: -1,
    polityName: '',
    isRuler: false,
    isClanLeader: false,
    inSplinterFaith: false,
    ...over,
  };
}

describe('deriveRole', () => {
  const base = {
    isRuler: false,
    isProphet: false,
    isClanLeader: false,
    inSplinterFaith: false,
    health: 1,
    ageFraction: 0.3,
    salience: 1,
    aggression: 0.3,
    piety: 0.5,
  };
  it('a ruler is a ruler', () => {
    expect(deriveRole({ ...base, isRuler: true })).toBe('ruler');
  });
  it('a prophet is a prophet', () => {
    expect(deriveRole({ ...base, isProphet: true })).toBe('prophet');
  });
  it('a frail, salient, pious being is a martyr-in-potencia', () => {
    expect(deriveRole({ ...base, health: 0.2, salience: 4, piety: 0.7 })).toBe('martyrToBe');
  });
  it('a pious member of a splinter faith is a heretic', () => {
    expect(deriveRole({ ...base, inSplinterFaith: true, piety: 0.7 })).toBe('heretic');
  });
  it('a clan leader is a clan leader', () => {
    expect(deriveRole({ ...base, isClanLeader: true })).toBe('clanLeader');
  });
  it('an elder is an elder', () => {
    expect(deriveRole({ ...base, ageFraction: 0.9 })).toBe('elder');
  });
  it('a plain being is a commoner', () => {
    expect(deriveRole(base)).toBe('commoner');
  });
});

describe('assembleSubjectPanel', () => {
  it('derives archetype + role + mood and copies context fields', () => {
    const panel = assembleSubjectPanel(biography(), {
      ties: [],
      events: [],
      isClanLeader: false,
      inSplinterFaith: false,
    });
    expect(panel.slot).toBe(7);
    expect(panel.name).toBe('Vael');
    expect(panel.archetype.key).toBe('zealot'); // piety 0.8 + ambition 0.85
    expect(panel.role).toBe('commoner');
    expect(panel.mood).toBe('content');
    expect(panel.beliefs.conviction).toBe(0.6);
  });

  it('derives the clan hue via hueForClan (Wave 4 B) and -1 when unaffiliated', () => {
    const affiliated = assembleSubjectPanel(biography({ clanId: 1 }), {
      ties: [],
      events: [],
      isClanLeader: false,
      inSplinterFaith: false,
    });
    // hueForClan(1) is deterministic and in [0,360).
    expect(affiliated.clanHue).toBeGreaterThanOrEqual(0);
    expect(affiliated.clanHue).toBeLessThan(360);
    const unaffiliated = assembleSubjectPanel(biography({ clanId: -1 }), {
      ties: [],
      events: [],
      isClanLeader: false,
      inSplinterFaith: false,
    });
    expect(unaffiliated.clanHue).toBe(-1);
  });

  it('threads the faith tenet keys read-only into the belief reading (Wave 4 B)', () => {
    const tenets = ['militance_high', 'communalism_high'];
    const panel = assembleSubjectPanel(
      biography({ ideologyId: 2, ideologyName: 'Yluna', faithTenetKeys: tenets }),
      { ties: [], events: [], isClanLeader: false, inSplinterFaith: false },
    );
    expect(panel.beliefs.tenetKeys).toEqual(tenets);
    expect(panel.beliefs.faithName).toBe('Yluna');
  });

  it('ranks relationships from the provided ties', () => {
    const ties: BiographyTie[] = [
      { slot: 2, name: 'Ally', weight: 0.9, sameClan: true, isClanLeader: false, isRival: false },
      { slot: 3, name: 'Foe', weight: 0.4, sameClan: false, isClanLeader: false, isRival: true },
    ];
    const panel = assembleSubjectPanel(biography({ ties }), {
      ties: ties.map((t) => ({
        slot: t.slot,
        name: t.name,
        weight: t.weight,
        sameClan: t.sameClan,
        isClanLeader: t.isClanLeader,
        isRival: t.isRival,
      })),
      events: [],
      isClanLeader: false,
      inSplinterFaith: false,
    });
    const byName = new Map(panel.relationships.map((r) => [r.name, r.kind]));
    expect(byName.get('Ally')).toBe('kin');
    expect(byName.get('Foe')).toBe('rival');
  });

  it('is deterministic for identical inputs', () => {
    const a = assembleSubjectPanel(biography(), {
      ties: [],
      events: [],
      isClanLeader: false,
      inSplinterFaith: false,
    });
    const b = assembleSubjectPanel(biography(), {
      ties: [],
      events: [],
      isClanLeader: false,
      inSplinterFaith: false,
    });
    expect(a).toEqual(b);
  });
});
