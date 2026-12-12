// Arcadia — ideology registry unit tests (ADR-0007/0013, Phase 3).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Ideologies are derived views with identity continuity across recomputations.
// These tests pin: formation + prophet events on first appearance; identity
// carried forward when membership barely changes (no flicker); extinction when a
// faith loses adherents; a sect born of a schism records its parent id and emits
// a schism event; martyrdom strengthens a faith; dogma tenet derivation; and
// full determinism.

import { describe, it, expect } from 'vitest';
import { Rng } from '../src/engine/prng.js';
import { IdeologyRegistry, dogmaTenetKeys } from '../src/sim/ideology.js';
import type { IdeologyConfig, IdeologyInputs } from '../src/sim/ideology.js';
import type { BeliefCluster } from '../src/sim/beliefs.js';

const CONFIG: IdeologyConfig = {
  ideologyMinSize: 3,
  ideologyContinuityJaccard: 0.3,
  schismVariance: 0.1,
  ideologySpreadDelta: 0.15,
  ideologySizeHistoryCap: 64,
  martyrFervourRetain: 0.9,
  martyrFervourGain: 0.6,
};

/** Build a BeliefCluster from member slots (with an optional centroid/variance). */
function cluster(
  members: number[],
  opts: { centroid?: number[]; anchor?: number; variance?: number; conviction?: number } = {},
): BeliefCluster {
  const sorted = members.slice().sort((a, b) => a - b);
  return {
    members: sorted,
    centroid: opts.centroid ?? [0.8, 0.5, 0.5, 0.5],
    meanConviction: opts.conviction ?? 0.6,
    anchorSlot: opts.anchor ?? (sorted[0] as number),
    variance: opts.variance ?? 0.02,
  };
}

function inputs(tick: number): IdeologyInputs {
  return {
    rng: Rng.fromSeed('ideology-test'),
    nameIdeology: (id) => `Fe${id}`,
    culture: () => 0,
    nameOf: (slot) => `Being${slot}`,
    tick,
  };
}

describe('dogmaTenetKeys', () => {
  it('emits high/low tenet keys for axes near an extreme, strongest-first', () => {
    // communalism very high, militance very low, others neutral.
    const keys = dogmaTenetKeys([0.95, 0.5, 0.5, 0.05], 0.2);
    expect(keys).toContain('communalism_high');
    expect(keys).toContain('militance_low');
    // communalism (dev 0.45) and militance (dev 0.45) are tied-ish; both present.
    expect(keys.length).toBe(2);
  });

  it('emits nothing for a centrist belief vector', () => {
    expect(dogmaTenetKeys([0.5, 0.52, 0.48, 0.5], 0.2)).toEqual([]);
  });
});

describe('IdeologyRegistry — formation + prophet', () => {
  it('emits founded + prophet events and assigns an id on first appearance', () => {
    const reg = new IdeologyRegistry(CONFIG, 100);
    const events = reg.recompute([cluster([1, 2, 3, 4], { anchor: 2 })], inputs(0));
    expect(events.filter((e) => e.kind === 'founded')).toHaveLength(1);
    expect(events.filter((e) => e.kind === 'prophet')).toHaveLength(1);
    expect(reg.all).toHaveLength(1);
    const id = reg.all[0]?.id;
    expect(reg.ideologyIdOf(2)).toBe(id);
    expect(reg.all[0]?.prophetSlot).toBe(2);
  });

  it('carries the id/name forward when membership barely changes (no flicker)', () => {
    const reg = new IdeologyRegistry(CONFIG, 100);
    reg.recompute([cluster([1, 2, 3, 4, 5])], inputs(0));
    const id0 = reg.all[0]?.id;
    const name0 = reg.all[0]?.name;
    const events = reg.recompute([cluster([2, 3, 4, 5, 6])], inputs(240));
    expect(reg.all[0]?.id).toBe(id0);
    expect(reg.all[0]?.name).toBe(name0);
    expect(events.filter((e) => e.kind === 'founded')).toHaveLength(0);
    expect(events.filter((e) => e.kind === 'extinct')).toHaveLength(0);
  });

  it('narrates extinction when a faith loses its adherents', () => {
    const reg = new IdeologyRegistry(CONFIG, 100);
    reg.recompute([cluster([1, 2, 3, 4])], inputs(0));
    // The faith shrinks below the minimum size -> no candidate -> extinct.
    const events = reg.recompute([cluster([1, 2])], inputs(240));
    expect(reg.all).toHaveLength(0);
    expect(events.filter((e) => e.kind === 'extinct')).toHaveLength(1);
  });
});

describe('IdeologyRegistry — schism (sect born of a parent faith)', () => {
  it('a sect inherits its parent id and emits a schism event', () => {
    const reg = new IdeologyRegistry(CONFIG, 100);
    // A big faith forms.
    reg.recompute([cluster([1, 2, 3, 4, 5, 6, 7, 8], { anchor: 1 })], inputs(0));
    const parentId = reg.all[0]?.id as number;
    // It splits: the parent keeps {1,2,3,4,5}; a sect {6,7,8} drifts off. The sect
    // is a brand-new cluster whose members came from the parent -> a schism.
    const events = reg.recompute(
      [cluster([1, 2, 3, 4, 5], { anchor: 1 }), cluster([6, 7, 8], { anchor: 6 })],
      inputs(240),
    );
    expect(events.some((e) => e.kind === 'schism')).toBe(true);
    // Two faiths now exist; the sect's parentId points at the original faith.
    expect(reg.all.length).toBe(2);
    const sect = reg.all.find((i) => i.id !== parentId);
    expect(sect?.parentId).toBe(parentId);
  });
});

describe('IdeologyRegistry — martyrdom', () => {
  it('strengthens a faith and venerates the martyr name', () => {
    const reg = new IdeologyRegistry(CONFIG, 100);
    reg.recompute([cluster([1, 2, 3, 4], { anchor: 1 })], inputs(0));
    const id = reg.all[0]?.id as number;
    const before = reg.ideologyById(id)?.martyrFervour ?? 0;
    const ev = reg.martyr(id, 'Vael', 1);
    expect(ev).not.toBeNull();
    expect(ev?.kind).toBe('martyr');
    const after = reg.ideologyById(id)?.martyrFervour ?? 0;
    expect(after).toBeGreaterThan(before);
    expect(reg.ideologyById(id)?.martyrs).toContain('Vael');
  });

  it('returns null for an unknown ideology', () => {
    const reg = new IdeologyRegistry(CONFIG, 100);
    expect(reg.martyr(999, 'Nadie', 1)).toBeNull();
  });
});

describe('IdeologyRegistry — determinism', () => {
  it('same clusters + seed -> same ids and events', () => {
    const run = (): { ids: number[]; kinds: string[] } => {
      const reg = new IdeologyRegistry(CONFIG, 100);
      reg.recompute([cluster([1, 2, 3, 4, 5, 6])], inputs(0));
      const ev = reg.recompute([cluster([1, 2, 3]), cluster([4, 5, 6])], inputs(240));
      return { ids: reg.all.map((i) => i.id), kinds: ev.map((e) => e.kind) };
    };
    expect(run()).toEqual(run());
  });
});
