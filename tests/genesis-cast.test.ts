import { expect, it } from 'vitest';
import { castActivity, castPortraitKey } from '../src/app/genesis-cast.js';
import { beingPose, drawBeing } from '../src/render/genesis-art.js';
import { createWorld, die, worldDigest } from '../src/sim/genesis/world.js';
import type { Action } from '../src/sim/genesis/model.js';

it('shows actual habits, risk, and distinct gestures for social actions without changing the simulation', () => {
  const s = createWorld('cast', 2);
  const b = s.beings[0]!;
  const initial = castPortraitKey(b);
  const intention = (kind: Action, reason: string) => ({
    kind,
    reason,
    point: { x: b.x, y: b.y },
    target: null,
    remaining: 10,
  });
  const cases = [
    ['play', 'company-moment', 'En compañía', 'company'],
    ['rest', 'hearth-moment', 'Al fogón', 'warm'],
    ['wander', 'quiet-moment', 'A solas', 'quiet'],
    ['build', 'craft-moment', 'Talla madera', 'craft'],
    ['comfort', 'promise', 'Consuela', 'comfort'],
    ['argue', 'values', 'Discute', 'argument'],
    ['refuse', 'protect-self', 'Se protege', 'guarded'],
    ['share', 'promise', 'Comparte', 'offer'],
  ] as const;
  const art = new Set<string>();
  for (const [kind, reason, label, pose] of cases) {
    b.intention = intention(kind, reason);
    expect(castActivity(b)).toBe(label);
    expect(beingPose(b)).toBe(pose);
    expect(castPortraitKey(b)).not.toBe(initial);
    const calls: unknown[] = [];
    const ctx = {
      fillStyle: '',
      fillRect(...coords: number[]) {
        calls.push([this.fillStyle, ...coords]);
      },
    };
    const before = worldDigest(s);
    drawBeing(ctx as unknown as CanvasRenderingContext2D, b, 0, 0, 1, 1);
    expect(worldDigest(s)).toBe(before);
    art.add(JSON.stringify(calls));
  }
  expect(art.size).toBe(cases.length);
  b.hunger = 90;
  expect(castActivity(b)).toBe('En riesgo');
  b.hunger = 5;
  b.intention = null;
  expect(castActivity(b)).toBe('Observa');
  b.person.grief.push({ event: 1, about: 2, until: 100 });
  expect(castActivity(b)).toBe('De duelo');
  die(s, b, 'age');
  expect(castActivity(b)).toBe('Falleció');
});
