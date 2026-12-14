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
  /**
   * A PRESENTATION-ONLY pacing multiplier (ADR-0005/0006): the Director's
   * ticks-per-frame hint, applied ON TOP of the user speed so dull stretches fly
   * by and drama slows to 1×. It only scales how many identical fixed ticks run
   * per frame — never FIXED_DT or the per-tick trajectory — so the hash at a given
   * tick index is unchanged (the speed/pause invariance guarantee holds). The app
   * sets it to 1 whenever the user has manually chosen a speed, so it never fights
   * an explicit speed choice.
   */
  private pacingMultiplier = 1;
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

  /**
   * Set the Director's presentation-only pacing multiplier (ticks-per-frame hint).
   * Clamped to [1, 8]. Applied multiplicatively with the user speed; the app is
   * responsible for passing 1 whenever a manual speed should take precedence.
   */
  setPacing(multiplier: number): void {
    const m = Number.isFinite(multiplier) ? multiplier : 1;
    this.pacingMultiplier = m < 1 ? 1 : m > 8 ? 8 : m;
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
      // Effective pace = user speed × the Director's pacing hint. Both only scale
      // the NUMBER of identical fixed ticks run this frame (ADR-0005); the sim
      // trajectory and FIXED_DT are untouched, so a given tick index hashes the
      // same regardless of pacing (presentation-only fast-forward/slow).
      const effectiveSpeed = this.speed * this.pacingMultiplier;
      const step = accumulate(this.accumulatorMs, elapsed, effectiveSpeed);
      for (let i = 0; i < step.ticks; i++) {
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
