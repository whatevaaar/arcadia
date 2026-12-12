// Arcadia — Phase 4 unit tests: war trigger / escalation / resolution.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// A war is a DERIVED per-polity-pair relation whose tension is a weighted blend
// of the three owner-confirmed triggers — resource scarcity, ideological distance,
// and inherited clan feud (ADR-0014) — escalating peace -> border -> raid -> war
// and resolving by victory/exhaustion/peace. These tests pin that ladder on
// synthetic pair pressures, independent of the full sim.

import { describe, it, expect } from 'vitest';
import { WarRegistry, WarPhase, WarOutcome } from '../src/sim/war.js';
import type { WarConfig, WarInputs, PairPressure } from '../src/sim/war.js';

const CONFIG: WarConfig = {
  warScarcityWeight: 0.5,
  warIdeologyWeight: 0.6,
  warFeudWeight: 0.7,
  warTensionGain: 0.6,
  warTensionRetain: 0.9,
  borderTensionThreshold: 0.5,
  raidThreshold: 1.1,
  warThreshold: 1.8,
  warMinPhaseTicks: 300,
  warEffortPerCadence: 1,
  warExhaustionEffort: 10,
  warVictoryRatio: 1.7,
  warPeaceThreshold: 0.4,
  // Slice 2b (ADR-0018): initiation gating. These synthetic pairs use a bellicose
  // default gate (hotPressure below) so the escalation ladder still reaches war.
  warInitiationGateRaid: 0.4,
  warInitiationGateWar: 0.55,
  warGateTensionWeight: 0.7,
};

function inputs(pressures: PairPressure[], tick: number, live = [1, 2]): WarInputs {
  return {
    pressures,
    livePolities: new Set(live),
    polityName: (id) => `Realm${id}`,
    tick,
  };
}

function hotPressure(overrides: Partial<PairPressure> = {}): PairPressure {
  return {
    a: 1,
    b: 2,
    neighbouring: true,
    scarcity: 1,
    ideologicalDistance: 1,
    feud: 1,
    // A fully bellicose pair (militant/expansionista/zelote) — escalates readily.
    initiationGate: 1,
    ...overrides,
  };
}

describe('war triggers (Phase 4): all three weights are read', () => {
  it('scarcity alone builds tension', () => {
    const reg = new WarRegistry(CONFIG);
    reg.recompute(inputs([hotPressure({ ideologicalDistance: 0, feud: 0 })], 0));
    expect(reg.all[0]?.tension ?? 0).toBeGreaterThan(0);
  });

  it('ideological distance alone builds tension', () => {
    const reg = new WarRegistry(CONFIG);
    reg.recompute(inputs([hotPressure({ scarcity: 0, feud: 0 })], 0));
    expect(reg.all[0]?.tension ?? 0).toBeGreaterThan(0);
  });

  it('inherited feud alone builds tension', () => {
    const reg = new WarRegistry(CONFIG);
    reg.recompute(inputs([hotPressure({ scarcity: 0, ideologicalDistance: 0 })], 0));
    expect(reg.all[0]?.tension ?? 0).toBeGreaterThan(0);
  });

  it('non-neighbouring realms do not build tension (they decay)', () => {
    const reg = new WarRegistry(CONFIG);
    reg.recompute(inputs([hotPressure({ neighbouring: false })], 0));
    expect(reg.all[0]?.tension ?? 0).toBe(0);
  });
});

describe('war escalation ladder (Phase 4)', () => {
  it('climbs peace -> border -> raid -> war under sustained pressure', () => {
    const reg = new WarRegistry(CONFIG);
    const phases: WarPhase[] = [];
    for (let t = 0; t <= 20; t++) {
      reg.recompute(inputs([hotPressure()], t * 150));
      phases.push(reg.all[0]?.phase ?? WarPhase.Peace);
    }
    expect(phases).toContain(WarPhase.BorderTension);
    expect(phases).toContain(WarPhase.Raid);
    expect(phases).toContain(WarPhase.War);
  });

  it('emits borderTension, raid, and warDeclared events in order', () => {
    const reg = new WarRegistry(CONFIG);
    const kinds: string[] = [];
    for (let t = 0; t <= 20; t++) {
      for (const e of reg.recompute(inputs([hotPressure()], t * 150))) kinds.push(e.kind);
    }
    const iBorder = kinds.indexOf('borderTension');
    const iRaid = kinds.indexOf('raid');
    const iWar = kinds.indexOf('warDeclared');
    expect(iBorder).toBeGreaterThanOrEqual(0);
    expect(iRaid).toBeGreaterThan(iBorder);
    expect(iWar).toBeGreaterThan(iRaid);
  });
});

describe('war initiation gating (Slice 2b, ADR-0018)', () => {
  it('a pacifist pair (low initiation gate) builds border tension but NEVER raids/declares', () => {
    const reg = new WarRegistry(CONFIG);
    const phases: WarPhase[] = [];
    for (let t = 0; t <= 40; t++) {
      // Same maximal scarcity/ideology/feud pressure, but a placid pair (gate 0.1).
      reg.recompute(inputs([hotPressure({ initiationGate: 0.1 })], t * 150));
      phases.push(reg.all[0]?.phase ?? WarPhase.Peace);
    }
    // It bristles at the border (defensive friction still accrues)...
    expect(phases).toContain(WarPhase.BorderTension);
    // ...but it NEVER escalates to an offensive raid or open war.
    expect(phases).not.toContain(WarPhase.Raid);
    expect(phases).not.toContain(WarPhase.War);
  });

  it('a militant pair (high gate) reaches war far sooner than a pacifist pair', () => {
    const firstWarTick = (gate: number): number => {
      const reg = new WarRegistry(CONFIG);
      for (let t = 0; t <= 80; t++) {
        reg.recompute(inputs([hotPressure({ initiationGate: gate })], t * 150));
        if (reg.all.some((r) => r.phase === WarPhase.War)) return t;
      }
      return Infinity; // never
    };
    const militant = firstWarTick(1);
    const pacifist = firstWarTick(0.1);
    expect(militant).toBeLessThan(Infinity); // the militant pair goes to war
    expect(pacifist).toBe(Infinity); // the pacifist pair never does
  });
});

describe('war resolution (Phase 4)', () => {
  it('a declared war resolves (an end event with an outcome) within a bounded span', () => {
    const reg = new WarRegistry(CONFIG);
    let sawWar = false;
    let sawEnd = false;
    let sawOutcome = false;
    // Sample the war phase right after each recompute so we observe War before it
    // resolves (the relation is pruned once peace + tension cools).
    for (let t = 0; t <= 60 && !sawEnd; t++) {
      const events = reg.recompute(inputs([hotPressure()], t * 150));
      if (reg.all.some((r) => r.phase === WarPhase.War)) sawWar = true;
      for (const e of events) {
        if (e.kind === 'warDeclared') sawWar = true;
        if (e.kind === 'warEnded') {
          sawEnd = true;
          // The end event carries the outcome key as its subjectName.
          if (
            e.subjectName === 'victory' ||
            e.subjectName === 'exhaustion' ||
            e.subjectName === 'peace'
          ) {
            sawOutcome = true;
          }
        }
      }
    }
    expect(sawWar).toBe(true);
    expect(sawEnd).toBe(true);
    expect(sawOutcome).toBe(true);
    void WarOutcome;
  });

  it('a war whose realm vanishes still resolves (no silent drop)', () => {
    const reg = new WarRegistry(CONFIG);
    // Escalate to war and stop the moment we first observe War (before it resolves).
    let reachedWar = false;
    for (let t = 0; t <= 20 && !reachedWar; t++) {
      reg.recompute(inputs([hotPressure()], t * 150));
      if (reg.all.some((r) => r.phase === WarPhase.War)) reachedWar = true;
    }
    expect(reachedWar).toBe(true);
    // Realm 2 vanishes: the relation must end, not disappear silently.
    const events = reg.recompute(inputs([], 21 * 150, [1]));
    expect(events.some((e) => e.kind === 'warEnded')).toBe(true);
    expect(reg.all.length).toBe(0);
  });

  it('is deterministic (same pressures -> same ladder + events)', () => {
    const run = (): string => {
      const reg = new WarRegistry(CONFIG);
      const parts: string[] = [];
      for (let t = 0; t <= 30; t++) {
        const e = reg.recompute(inputs([hotPressure()], t * 150));
        parts.push(e.map((x) => x.kind).join(','));
      }
      return parts.join('|');
    };
    expect(run()).toBe(run());
  });
});
