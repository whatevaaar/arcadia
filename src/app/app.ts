// Arcadia — the application orchestrator: wires sim, renderer, UI, and the loop.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// Lifecycle (ADR-0004): "new world" disposes the current sim/renderer and
// re-inits from a new seed. The orchestrator keeps the previous and current
// read-model snapshots so the renderer can interpolate (ADR-0005). The app layer
// may use the real clock / DOM; the sim it drives remains pure and deterministic.

import { SmokeWorld } from '../sim/smoke-world.js';
import { Canvas2DRenderer } from '../render/canvas2d-renderer.js';
import type { Renderer, Camera, Viewport } from '../render/renderer.js';
import type { WorldReadModel } from '../render/read-model.js';
import { Controls } from '../ui/controls.js';
import { FIXED_DT } from '../engine/time.js';
import type { SpeedStep } from '../engine/time.js';
import { Loop } from './loop.js';
import {
  buildWorldUrl,
  generateSeedFromEntropy,
  parseSeedFromSearch,
  SEED_QUERY_PARAM,
} from './seed.js';

/** Entropy gathered once at bootstrap (never read inside sim/engine). */
export interface Bootstrap {
  /** A number with as much entropy as the host can provide at startup. */
  readonly entropy: number;
}

const EMPTY_MODEL: WorldReadModel = {
  tick: 0,
  worldWidth: 0,
  worldHeight: 0,
  entities: [],
};

export class App {
  private readonly container: HTMLElement;
  private readonly bootstrap: Bootstrap;

  private sim: SmokeWorld;
  private renderer: Renderer;
  private controls: Controls;
  private loop: Loop;

  private seed: string;
  private speed: SpeedStep = 1;
  private selectedEntityId: number | null = null;

  private prevModel: WorldReadModel = EMPTY_MODEL;
  private currentModel: WorldReadModel = EMPTY_MODEL;

  private readonly onResize = (): void => this.resize();
  private readonly onCanvasClick: (ev: MouseEvent) => void;

  constructor(container: HTMLElement, bootstrap: Bootstrap) {
    this.container = container;
    this.bootstrap = bootstrap;

    this.seed = this.resolveInitialSeed();

    this.sim = new SmokeWorld(this.seed);
    this.renderer = new Canvas2DRenderer();
    this.renderer.init(container, this.viewport());

    this.currentModel = this.sim.projectReadModel();
    this.prevModel = this.currentModel;

    this.controls = new Controls(container, {
      onNewWorld: () => this.newWorld(),
      onTogglePause: () => this.togglePause(),
      onSetSpeed: (s) => this.setSpeed(s),
      onStepOnce: () => this.loop.stepOnce(),
      onCopyWorld: () => void this.copyWorld(),
    });

    this.loop = new Loop({
      tick: () => this.tick(),
      render: (alpha) => this.render(alpha),
      afterFrame: () => this.refreshControls(),
    });

    this.onCanvasClick = (ev: MouseEvent): void => this.handleClick(ev);
    this.container.addEventListener('click', this.onCanvasClick);
    window.addEventListener('resize', this.onResize);

    this.refreshControls();
  }

  /** Start the render/sim loop. */
  start(): void {
    this.loop.start();
  }

  // --- Seed / world lifecycle ------------------------------------------------

  private resolveInitialSeed(): string {
    const fromUrl = parseSeedFromSearch(window.location.search);
    if (fromUrl !== null) return fromUrl;
    const seed = generateSeedFromEntropy(this.bootstrap.entropy);
    // Reflect the generated seed in the URL without reloading (so a refresh
    // keeps THIS world, and the address bar is always shareable).
    this.writeSeedToUrl(seed);
    return seed;
  }

  private writeSeedToUrl(seed: string): void {
    const url = new URL(window.location.href);
    url.searchParams.set(SEED_QUERY_PARAM, seed);
    window.history.replaceState(null, '', url.toString());
  }

  /** Tear down and re-init from a freshly generated seed (ADR-0004). */
  private newWorld(): void {
    // Derive a new seed by advancing the entropy with the current tick/time so
    // consecutive "new world" clicks differ. Still app-layer, not sim/engine.
    const freshEntropy = this.bootstrap.entropy + this.currentModel.tick + performance.now();
    const seed = generateSeedFromEntropy(freshEntropy);
    this.loadSeed(seed);
  }

  private loadSeed(seed: string): void {
    this.sim.dispose();
    this.seed = seed;
    this.writeSeedToUrl(seed);
    this.sim = new SmokeWorld(seed);
    this.currentModel = this.sim.projectReadModel();
    this.prevModel = this.currentModel;
    this.selectedEntityId = null;
    this.refreshControls();
  }

  private async copyWorld(): Promise<void> {
    const url = buildWorldUrl(window.location.origin, window.location.pathname, this.seed);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard may be unavailable (permissions/insecure context); the seed is
      // still visible in the address bar, so this is a non-fatal convenience.
    }
    this.controls.flashCopied();
  }

  // --- Loop hooks ------------------------------------------------------------

  private tick(): void {
    this.prevModel = this.currentModel;
    this.sim.update(FIXED_DT); // fixed timestep; the sim is the source of truth.
    this.currentModel = this.sim.projectReadModel();
  }

  private render(alpha: number): void {
    this.renderer.drawWorld(this.prevModel, this.currentModel, this.camera(), alpha);
  }

  private refreshControls(): void {
    this.controls.update({
      seed: this.seed,
      tick: this.currentModel.tick,
      population: this.currentModel.entities.length,
      paused: this.loop.isPaused(),
      speed: this.speed,
    });
  }

  // --- Observer controls -----------------------------------------------------

  private togglePause(): void {
    this.loop.setPaused(!this.loop.isPaused());
    this.refreshControls();
  }

  private setSpeed(speed: SpeedStep): void {
    this.speed = speed;
    this.loop.setSpeed(speed);
    if (this.loop.isPaused()) this.loop.setPaused(false);
    this.refreshControls();
  }

  // --- Camera / viewport / picking ------------------------------------------

  private viewport(): Viewport {
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      dpr: window.devicePixelRatio || 1,
    };
  }

  private camera(): Camera {
    // Fit the whole world in view, centered.
    const vp = this.viewport();
    const w = this.currentModel.worldWidth || 1;
    const h = this.currentModel.worldHeight || 1;
    const zoom = Math.min(vp.width / w, vp.height / h) * 0.9;
    return { centerX: w / 2, centerY: h / 2, zoom };
  }

  private resize(): void {
    this.renderer.resize(this.viewport());
  }

  private handleClick(ev: MouseEvent): void {
    // Ignore clicks that originated on the top bar (buttons/links).
    const target = ev.target as HTMLElement | null;
    if (target !== null && target.closest('.arcadia-topbar') !== null) return;

    const rect = this.container.getBoundingClientRect();
    const result = this.renderer.pick(
      ev.clientX - rect.left,
      ev.clientY - rect.top,
      this.currentModel,
      this.camera(),
    );
    this.selectedEntityId = result === null ? null : result.entityId;
  }

  /** The currently selected entity id (for future biography panel, Phase 1). */
  get selected(): number | null {
    return this.selectedEntityId;
  }

  dispose(): void {
    this.loop.stop();
    window.removeEventListener('resize', this.onResize);
    this.container.removeEventListener('click', this.onCanvasClick);
    this.controls.dispose();
    this.renderer.dispose();
    this.sim.dispose();
  }
}
