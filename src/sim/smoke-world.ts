// Arcadia — the Phase-0 "smoke world": a tiny deterministic sim to exercise the
// whole pipeline (loop + ECS + renderer + determinism) before real life systems.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// ADR-0002/0003/0005: pure data, injected seeded RNG, fixed-timestep ticks, no
// wall clock. A handful of entities drift and bounce off the world bounds; the
// motion is fully determined by the seed.

import { World } from '../engine/ecs.js';
import type { Entity } from '../engine/ecs.js';
import { Rng } from '../engine/prng.js';
import type { SimLifecycle } from '../engine/lifecycle.js';
import type { WorldReadModel, RenderEntity } from '../render/read-model.js';
import { DrawKind } from '../render/read-model.js';
import { POSITION, VELOCITY, VISUAL } from './components.js';

/** Configuration for the smoke world (data-driven, ADR-0003). */
export interface SmokeWorldConfig {
  readonly entityCount: number;
  readonly worldWidth: number;
  readonly worldHeight: number;
  /** Max initial speed magnitude per axis, in world units per second. */
  readonly maxSpeed: number;
  readonly minRadius: number;
  readonly maxRadius: number;
}

export const DEFAULT_SMOKE_CONFIG: SmokeWorldConfig = {
  entityCount: 24,
  worldWidth: 800,
  worldHeight: 600,
  maxSpeed: 40,
  minRadius: 3,
  maxRadius: 7,
};

/**
 * The movement system: deterministic Euler integration with reflection off the
 * world bounds. Uses only +,-,*,/ and comparisons (bit-exact across engines).
 */
function makeMovementSystem(config: SmokeWorldConfig) {
  return function movement(world: World, _rng: Rng, dt: number): void {
    const px = world.column('position', 'x') as Float64Array;
    const py = world.column('position', 'y') as Float64Array;
    const vx = world.column('velocity', 'vx') as Float64Array;
    const vy = world.column('velocity', 'vy') as Float64Array;

    world.query(['position', 'velocity'], (entity: Entity) => {
      const i = entity.index;
      let x = (px[i] as number) + (vx[i] as number) * dt;
      let y = (py[i] as number) + (vy[i] as number) * dt;

      if (x < 0) {
        x = -x;
        vx[i] = -(vx[i] as number);
      } else if (x > config.worldWidth) {
        x = 2 * config.worldWidth - x;
        vx[i] = -(vx[i] as number);
      }
      if (y < 0) {
        y = -y;
        vy[i] = -(vy[i] as number);
      } else if (y > config.worldHeight) {
        y = 2 * config.worldHeight - y;
        vy[i] = -(vy[i] as number);
      }

      px[i] = x;
      py[i] = y;
    });
  };
}

/**
 * The Phase-0 smoke world. Owns an ECS World and the master RNG, seeds a handful
 * of drifting entities, and advances them one fixed tick at a time.
 */
export class SmokeWorld implements SimLifecycle {
  private readonly world: World;
  private readonly masterRng: Rng;
  private readonly config: SmokeWorldConfig;
  private readonly entities: Entity[] = [];

  constructor(seed: string, config: SmokeWorldConfig = DEFAULT_SMOKE_CONFIG) {
    this.config = config;
    this.masterRng = Rng.fromSeed(seed);
    this.world = new World(Math.max(config.entityCount, 1));

    this.world.registerComponent(POSITION);
    this.world.registerComponent(VELOCITY);
    this.world.registerComponent(VISUAL);

    this.spawn();

    this.world.addSystem('movement', makeMovementSystem(config));
  }

  /** Deterministically create the initial population from a forked RNG stream. */
  private spawn(): void {
    const spawnRng = this.masterRng.fork('smoke:spawn');
    for (let n = 0; n < this.config.entityCount; n++) {
      const entity = this.world.createEntity();
      this.world.addComponent(entity, 'position');
      this.world.addComponent(entity, 'velocity');
      this.world.addComponent(entity, 'visual');

      this.world.set(entity, 'position', 'x', spawnRng.nextRange(0, this.config.worldWidth));
      this.world.set(entity, 'position', 'y', spawnRng.nextRange(0, this.config.worldHeight));
      this.world.set(
        entity,
        'velocity',
        'vx',
        spawnRng.nextRange(-this.config.maxSpeed, this.config.maxSpeed),
      );
      this.world.set(
        entity,
        'velocity',
        'vy',
        spawnRng.nextRange(-this.config.maxSpeed, this.config.maxSpeed),
      );
      this.world.set(
        entity,
        'visual',
        'radius',
        spawnRng.nextRange(this.config.minRadius, this.config.maxRadius),
      );
      this.world.set(entity, 'visual', 'hue', spawnRng.nextRange(0, 360));
      this.world.set(entity, 'visual', 'kind', DrawKind.Being);

      this.entities.push(entity);
    }
  }

  /** Advance exactly one fixed tick (ADR-0005). */
  update(dt: number): void {
    this.world.step(this.masterRng, dt);
  }

  /** The current sim tick. */
  get tick(): number {
    return this.world.tick;
  }

  /** A stable digest of world state at the current tick (ADR-0002). */
  hash(): string {
    return this.world.hash();
  }

  /** Project the sim state into the renderer's read model (ADR-0004). */
  projectReadModel(): WorldReadModel {
    const px = this.world.column('position', 'x') as Float64Array;
    const py = this.world.column('position', 'y') as Float64Array;
    const radius = this.world.column('visual', 'radius') as Float64Array;
    const hue = this.world.column('visual', 'hue') as Float64Array;

    const entities: RenderEntity[] = [];
    this.world.query(['position', 'visual'], (entity: Entity) => {
      const i = entity.index;
      entities.push({
        id: i,
        x: px[i] as number,
        y: py[i] as number,
        radius: radius[i] as number,
        hue: hue[i] as number,
        kind: DrawKind.Being,
        vitality: 1,
        highlighted: false,
        isProtagonist: false,
        clanId: -1,
        ideologyId: -1,
        ideologyHue: -1,
        polityId: -1,
        polityHue: -1,
        ageFrac: 0,
        juvenile: false,
        isRuler: false,
        isProphet: false,
        facing: 1,
        resourceLook: 0,
        actionId: -1,
        archetype: -1,
        aggression: 0,
        dominantNeed: -1,
      });
    });

    return {
      tick: this.world.tick,
      worldWidth: this.config.worldWidth,
      worldHeight: this.config.worldHeight,
      terrainSeed: '',
      entities,
      clans: [],
      ideologies: [],
      polities: [],
      settlements: [],
      wars: [],
      population: entities.length,
      clanCount: 0,
      ideologyCount: 0,
      polityCount: 0,
      dominantIdeologyName: '',
      dominantIdeologyHue: -1,
      drama: 0,
      focusSlot: -1,
      protagonistSlot: -1,
      protagonistSinceTick: 0,
      featuredArcKey: 'calm',
      featuredArcSubject: '',
      featuredArcOther: '',
      featuredArcScale: 'individual',
      featuredArcSubjectId: -1,
      pacing: 1,
      pressure: 'none',
    };
  }

  dispose(): void {
    this.entities.length = 0;
  }
}
