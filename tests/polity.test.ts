// Arcadia — Phase 4 unit tests: polity federation + identity continuity.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Polities are DERIVED federations of allied clans (ADR-0007/0014): a union-find
// over clan alliances above a threshold, matched to prior realms for identity
// continuity. These tests pin the federation logic on synthetic clan graphs so
// the behaviour is deterministic and legible, independent of the full sim.

import { describe, it, expect } from 'vitest';
import { PolityRegistry, bannerForPolity } from '../src/sim/polity.js';
import type { PolityInputs, ClanAlliance, PolityConfig } from '../src/sim/polity.js';
import { Rng } from '../src/engine/prng.js';

const CONFIG: PolityConfig = {
  polityAllianceThreshold: 0.5,
  polityMinClans: 2,
  polityContinuityJaccard: 0.3,
  polityHistoryCap: 16,
};

/** Build inputs where clans sit at given centroids, with the given alliances. */
function inputs(
  clanIds: number[],
  alliances: ClanAlliance[],
  tick: number,
  centroids: Record<number, [number, number]> = {},
): PolityInputs {
  return {
    clanIds,
    clanSize: () => 10,
    clanCentroidX: (id) => centroids[id]?.[0] ?? id * 100,
    clanCentroidY: (id) => centroids[id]?.[1] ?? 0,
    clanRadius: () => 20,
    clanCulture: () => 0,
    clanFaith: () => -1,
    faithName: () => '',
    alliances,
    rulerOf: (cids) => ({ slot: (cids[0] ?? 0) * 1000, name: `Ruler${cids[0] ?? 0}` }),
    capitalOf: () => ({ id: -1, name: '' }),
    rng: Rng.fromSeed(`polity:${tick}`),
    namePolity: (id) => `Realm${id}`,
    tick,
  };
}

describe('polity federation (Phase 4)', () => {
  it('federates clans allied above the threshold into one realm', () => {
    const reg = new PolityRegistry(CONFIG);
    const events = reg.recompute(
      inputs(
        [1, 2, 3],
        [
          { a: 1, b: 2, strength: 0.8 },
          { a: 2, b: 3, strength: 0.7 },
        ],
        100,
      ),
    );
    expect(reg.all.length).toBe(1);
    expect(reg.all[0]?.memberClans).toEqual([1, 2, 3]);
    expect(events.some((e) => e.kind === 'founded')).toBe(true);
  });

  it('does NOT federate clans whose alliance is below the threshold', () => {
    const reg = new PolityRegistry(CONFIG);
    reg.recompute(inputs([1, 2], [{ a: 1, b: 2, strength: 0.3 }], 100));
    expect(reg.all.length).toBe(0);
  });

  it('keeps separate realms for separate federated groups', () => {
    const reg = new PolityRegistry(CONFIG);
    reg.recompute(
      inputs(
        [1, 2, 3, 4],
        [
          { a: 1, b: 2, strength: 0.9 },
          { a: 3, b: 4, strength: 0.9 },
        ],
        100,
      ),
    );
    expect(reg.all.length).toBe(2);
  });

  it('a lone clan is not a polity (needs >= polityMinClans)', () => {
    const reg = new PolityRegistry(CONFIG);
    reg.recompute(inputs([1, 2, 3], [{ a: 1, b: 2, strength: 0.9 }], 100));
    // clans 1+2 federate; clan 3 is alone -> one realm only.
    expect(reg.all.length).toBe(1);
    expect(reg.all[0]?.memberClans).toEqual([1, 2]);
  });
});

describe('polity identity continuity (Phase 4)', () => {
  it('keeps the same id/name/banner when membership barely changes', () => {
    const reg = new PolityRegistry(CONFIG);
    reg.recompute(
      inputs(
        [1, 2, 3],
        [
          { a: 1, b: 2, strength: 0.9 },
          { a: 2, b: 3, strength: 0.9 },
        ],
        100,
      ),
    );
    const id0 = reg.all[0]?.id;
    const name0 = reg.all[0]?.name;
    // Next cadence: clan 3 drifts out, clan 4 joins (overlap {1,2} stays high).
    reg.recompute(
      inputs(
        [1, 2, 4],
        [
          { a: 1, b: 2, strength: 0.9 },
          { a: 2, b: 4, strength: 0.9 },
        ],
        550,
      ),
    );
    expect(reg.all[0]?.id).toBe(id0);
    expect(reg.all[0]?.name).toBe(name0);
  });

  it('emits a collapse event when a realm loses cohesion', () => {
    const reg = new PolityRegistry(CONFIG);
    reg.recompute(inputs([1, 2], [{ a: 1, b: 2, strength: 0.9 }], 100));
    const events = reg.recompute(inputs([1, 2], [{ a: 1, b: 2, strength: 0.2 }], 550));
    expect(events.some((e) => e.kind === 'collapsed')).toBe(true);
    expect(reg.all.length).toBe(0);
  });

  it('is fully deterministic (same inputs -> same realms + events)', () => {
    const run = (): string => {
      const reg = new PolityRegistry(CONFIG);
      const a = reg.recompute(
        inputs(
          [1, 2, 3],
          [
            { a: 1, b: 2, strength: 0.8 },
            { a: 2, b: 3, strength: 0.7 },
          ],
          100,
        ),
      );
      return JSON.stringify([reg.all.map((p) => [p.id, p.memberClans]), a.map((e) => e.kind)]);
    };
    expect(run()).toBe(run());
  });
});

describe('banner generation (Phase 4)', () => {
  it('is deterministic + distinguishable per id', () => {
    const b1 = bannerForPolity(1);
    const b2 = bannerForPolity(2);
    expect(bannerForPolity(1)).toEqual(b1);
    expect(b1.hue).not.toBe(b2.hue);
    expect(b1.sigil).toBeGreaterThanOrEqual(0);
    expect(b1.sigil).toBeLessThan(6);
  });
});
