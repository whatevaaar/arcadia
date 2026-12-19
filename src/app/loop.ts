// Arcadia — the fixed-timestep loop driver (app layer; owns the real clock).
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// ADR-0005: this driver is the ONLY place the real clock is read. It measures
// elapsed time, folds it into the pure accumulator (engine/time), runs that many
// fixed sim ticks, and calls render with the interpolation alpha. Because this
// lives in src/app/** (not src/sim|engine/**), using performance.now and
// requestAnimationFrame here does not violate the determinism lint rule — and
// the clock never enters sim state, only how many identical ticks run.

import { accumulate } from '../engine/time.js';
import type { SpeedStep } from '../engine/time.js';

/** Hooks the loop calls each frame. */
export interface LoopHooks {
  /** Run exactly one fixed sim tick. */
  tick(): void;
  /** Render one frame, interpolating by `alpha` in [0, 1). */
  render(alpha: number): void;
  /** Called once per frame after ticking, for UI/readout refresh. */
  afterFrame?(ticksRun: number): void;
}

/**
 * Drives the fixed-timestep accumulator loop against requestAnimationFrame.
 * Supports pause, a speed multiplier, and a dev "step one tick".
 */
export class Loop {
  private readonly hooks: LoopHooks;
  private accumulatorMs = 0;
  private lastTimeMs = 0;
  private rafHandle: number | null = null;
  private running = false;
  private paused = false;
  private speed: SpeedStep = 1;
  private lastAlpha = 0;

  constructor(hooks: LoopHooks) {
    this.hooks = hooks;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimeMs = performance.now();
    this.accumulatorMs = 0;
    const frame = (now: number): void => {
      if (!this.running) return;
      this.onFrame(now);
      this.rafHandle = requestAnimationFrame(frame);
    };
    this.rafHandle = requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
    if (this.rafHandle !== null) {
      cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  isPaused(): boolean {
    return this.paused;
  }

  setSpeed(speed: SpeedStep): void {
    this.speed = speed;
  }

  getSpeed(): SpeedStep {
    return this.speed;
  }

  /** Advance exactly one tick regardless of pause (dev inspection, ADR-0005). */
  stepOnce(): void {
    this.hooks.tick();
    this.hooks.render(0);
    this.hooks.afterFrame?.(1);
  }

  private onFrame(now: number): void {
    const elapsed = now - this.lastTimeMs;
    this.lastTimeMs = now;

    let ticksRun = 0;
    if (this.paused) {
      // Keep rendering at the last interpolation so panning/inspection works,
      // but do not advance the sim (ADR-0005). Reset accumulator so resuming
      // does not suddenly burst-run accumulated real time.
      this.accumulatorMs = 0;
      this.hooks.render(this.lastAlpha);
    } else {
      const step = accumulate(this.accumulatorMs, elapsed, this.speed);
      for (let i = 0; i < step.ticks && !this.paused; i++) {
        this.hooks.tick();
        ticksRun++;
      }
      this.accumulatorMs = step.remainderMs;
      this.lastAlpha = step.alpha;
      this.hooks.render(step.alpha);
    }

    this.hooks.afterFrame?.(ticksRun);
  }
}
