// Arcadia — utility-AI selection unit tests (ADR-0003, Phase 1 acceptance).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Given a constructed being + perception context, the expected action wins, and
// selection is deterministic (ADR-0002).

import { describe, it, expect } from 'vitest';
import { selectAction, scoreActions } from '../src/sim/utility-ai.js';
import type { PerceptionContext } from '../src/sim/utility-ai.js';
import { GENE_KEYS, NEED_KEYS } from '../src/sim/genes.js';
import type { GeneKey, NeedKey } from '../src/sim/genes.js';

function genes(overrides: Partial<Record<GeneKey, number>> = {}): Record<GeneKey, number> {
  const g: Record<GeneKey, number> = {} as Record<GeneKey, number>;
  for (const k of GENE_KEYS) g[k] = 0.5;
  return { ...g, ...overrides };
}

function needs(overrides: Partial<Record<NeedKey, number>> = {}): Record<NeedKey, number> {
  const n: Record<NeedKey, number> = {} as Record<NeedKey, number>;
  for (const k of NEED_KEYS) n[k] = 0.1;
  return { ...n, ...overrides };
}

function ctx(partial: Partial<PerceptionContext>): PerceptionContext {
  return {
    needs: needs(),
    genes: genes(),
    health: 1,
    age: 2000,
    mature: true,
    nearestFoodDist: Infinity,
    foodAdjacent: false,
    neighborCount: 0,
    nearestMateDist: Infinity,
    mateAdjacent: false,
    onReproCooldown: false,
    threat: 0,
    perceptionRadius: 60,
    ...partial,
  };
}

describe('utility-AI action selection', () => {
  it('eats when hungry and food is adjacent', () => {
    const c = ctx({ needs: needs({ hunger: 0.8 }), foodAdjacent: true });
    expect(selectAction(c, 0.3).kind).toBe('eat');
  });

  it('forages when hungry and food is perceived but not adjacent', () => {
    const c = ctx({ needs: needs({ hunger: 0.85 }), nearestFoodDist: 40, foodAdjacent: false });
    expect(selectAction(c, 0.3).kind).toBe('forage');
  });

  it('rests when fatigued and otherwise safe/fed', () => {
    const c = ctx({ needs: needs({ rest: 0.95, hunger: 0.05 }) });
    expect(selectAction(c, 0.3).kind).toBe('rest');
  });

  it('flees when threatened', () => {
    const c = ctx({ threat: 0.9, genes: genes({ aggression: 0.1 }) });
    expect(selectAction(c, 0.3).kind).toBe('flee');
  });

  it('reproduces when ready, mature, healthy, mate adjacent, off cooldown', () => {
    const c = ctx({
      needs: needs({ reproduction: 0.95, hunger: 0.05 }),
      mateAdjacent: true,
      health: 1,
    });
    expect(selectAction(c, 0.3).kind).toBe('reproduce');
  });

  it('does not reproduce while on cooldown', () => {
    const c = ctx({
      needs: needs({ reproduction: 0.95, hunger: 0.05 }),
      mateAdjacent: true,
      onReproCooldown: true,
    });
    expect(selectAction(c, 0.3).kind).not.toBe('reproduce');
  });

  it('wanders when idle (low needs, nothing perceived)', () => {
    const c = ctx({});
    expect(selectAction(c, 0.3).kind).toBe('wander');
  });

  it('is deterministic for the same context + jitter', () => {
    const c = ctx({ needs: needs({ hunger: 0.8 }), foodAdjacent: true });
    expect(selectAction(c, 0.42).kind).toBe(selectAction(c, 0.42).kind);
    const a = scoreActions(c);
    const b = scoreActions(c);
    expect(a).toEqual(b);
  });
});
