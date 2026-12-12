// Arcadia — society/clan registry unit tests (ADR-0007, Phase 2).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Clans are derived views with identity continuity across recomputations. These
// tests pin: Jaccard overlap; identity carried forward when membership barely
// changes (no flicker); and formation/split/merge/dissolution events firing on
// the right membership deltas.

import { describe, it, expect } from 'vitest';
import { Rng } from '../src/engine/prng.js';
import { ClanRegistry, jaccard } from '../src/sim/society.js';
import type { SocietyConfig, SocietyInputs } from '../src/sim/society.js';
import type { Partition } from '../src/sim/community.js';

const CONFIG: SocietyConfig = {
  clanMinSize: 3,
  clanContinuityJaccard: 0.3,
  clanMigrationDistance: 180,
  feudIgniteThreshold: 1,
  feudCoolThreshold: 0.4,
  clanSizeHistoryCap: 64,
};

/** Build a Partition from an array of member-slot groups (community per group). */
function partitionOf(groups: number[][]): Partition {
  const slotOf: number[] = [];
  const community: number[] = [];
  groups.forEach((members, c) => {
    for (const s of members) {
      slotOf.push(s);
      community.push(c);
    }
  });
  // Dense-remap by ascending slot for a realistic detector output.
  const order = slotOf
    .map((s, i) => [s, community[i]] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  return {
    n: order.length,
    slotOf: order.map((o) => o[0]),
    community: order.map((o) => o[1]),
  };
}

function inputs(tick: number): SocietyInputs {
  return {
    slots: [],
    posX: (s) => s * 10,
    posY: () => 0,
    genes: () => [0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
    culture: () => 0,
    rng: Rng.fromSeed('society-test'),
    nameClan: (clanId) => `Clan${clanId}`,
    tick,
  };
}

describe('jaccard', () => {
  it('computes intersection-over-union on ascending arrays', () => {
    expect(jaccard([1, 2, 3], [1, 2, 3])).toBe(1);
    expect(jaccard([1, 2, 3, 4], [3, 4, 5, 6])).toBeCloseTo(2 / 6, 6);
    expect(jaccard([1, 2], [3, 4])).toBe(0);
    expect(jaccard([], [])).toBe(0);
  });
});

describe('ClanRegistry — formation + identity continuity', () => {
  it('emits a formation event and assigns a clan id on first appearance', () => {
    const reg = new ClanRegistry(CONFIG, 100);
    const events = reg.recompute(partitionOf([[1, 2, 3, 4]]), inputs(0));
    expect(events.filter((e) => e.kind === 'founded')).toHaveLength(1);
    expect(reg.all).toHaveLength(1);
    const id = reg.all[0]?.id;
    expect(reg.clanIdOf(2)).toBe(id);
  });

  it('carries the clan id/name forward when membership barely changes (no flicker)', () => {
    const reg = new ClanRegistry(CONFIG, 100);
    reg.recompute(partitionOf([[1, 2, 3, 4, 5]]), inputs(0));
    const id0 = reg.all[0]?.id;
    const name0 = reg.all[0]?.name;
    // One member leaves, one joins: high overlap -> same identity, no new events.
    const events = reg.recompute(partitionOf([[2, 3, 4, 5, 6]]), inputs(150));
    expect(reg.all[0]?.id).toBe(id0);
    expect(reg.all[0]?.name).toBe(name0);
    expect(events.filter((e) => e.kind === 'founded')).toHaveLength(0);
    expect(events.filter((e) => e.kind === 'dissolved')).toHaveLength(0);
  });

  it('drops clans below the minimum size and narrates dissolution', () => {
    const reg = new ClanRegistry(CONFIG, 100);
    reg.recompute(partitionOf([[1, 2, 3, 4]]), inputs(0));
    // The clan shrinks below clanMinSize (3) -> no candidate -> dissolved.
    const events = reg.recompute(partitionOf([[1, 2]]), inputs(150));
    expect(reg.all).toHaveLength(0);
    expect(events.filter((e) => e.kind === 'dissolved')).toHaveLength(1);
  });

  it('narrates a split when one clan scatters into two', () => {
    const reg = new ClanRegistry(CONFIG, 100);
    reg.recompute(partitionOf([[1, 2, 3, 4, 5, 6, 7, 8]]), inputs(0));
    // The eight-member clan splits into two four-member clans.
    const events = reg.recompute(
      partitionOf([
        [1, 2, 3, 4],
        [5, 6, 7, 8],
      ]),
      inputs(150),
    );
    expect(events.some((e) => e.kind === 'split')).toBe(true);
    expect(reg.all.length).toBe(2);
  });

  it('narrates a merge when two clans fuse into one', () => {
    const reg = new ClanRegistry(CONFIG, 100);
    reg.recompute(
      partitionOf([
        [1, 2, 3, 4],
        [5, 6, 7, 8],
      ]),
      inputs(0),
    );
    expect(reg.all.length).toBe(2);
    // The two clans fuse into one.
    const events = reg.recompute(partitionOf([[1, 2, 3, 4, 5, 6, 7, 8]]), inputs(150));
    expect(events.some((e) => e.kind === 'merged')).toBe(true);
    expect(reg.all.length).toBe(1);
  });

  it('is deterministic: same partitions + seed -> same ids and events', () => {
    const run = (): { ids: number[]; kinds: string[] } => {
      const reg = new ClanRegistry(CONFIG, 100);
      reg.recompute(
        partitionOf([
          [1, 2, 3, 4],
          [5, 6, 7, 8],
        ]),
        inputs(0),
      );
      const ev = reg.recompute(partitionOf([[1, 2, 3, 4, 5, 6, 7, 8]]), inputs(150));
      return { ids: reg.all.map((c) => c.id), kinds: ev.map((e) => e.kind) };
    };
    expect(run()).toEqual(run());
  });
});

describe('ClanRegistry — feuds', () => {
  it('ignites and cools a feud on threshold crossings (edge-triggered)', () => {
    const reg = new ClanRegistry(CONFIG, 100);
    reg.recompute(
      partitionOf([
        [1, 2, 3, 4],
        [5, 6, 7, 8],
      ]),
      inputs(0),
    );
    const [a, b] = reg.all;
    if (a === undefined || b === undefined) throw new Error('expected two clans');
    // Push rivalry above the ignite threshold.
    reg.reinforceRivalry(a.id, b.id, 1.2);
    const ignite = reg.decayFeuds(1); // no decay
    expect(ignite.some((e) => e.kind === 'feudIgnited')).toBe(true);
    // Rivalry already ignited -> no repeat event next pass.
    const again = reg.decayFeuds(1);
    expect(again.some((e) => e.kind === 'feudIgnited')).toBe(false);
    // Decay it below the cool threshold -> cools once.
    const cool = reg.decayFeuds(0.1);
    expect(cool.some((e) => e.kind === 'feudCooled')).toBe(true);
  });
});
