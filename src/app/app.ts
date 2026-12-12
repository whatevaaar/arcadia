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
//
// Phase 1: the default scene is the LivingWorld. The app also drives the live
// chronicle feed (rendering sim events to Spanish via the chronicler) and the
// click-to-biography drawer, and surfaces the Director's drama readout.

import { LivingWorld } from '../sim/living-world.js';
import { Canvas2DRenderer } from '../render/canvas2d-renderer.js';
import type { Renderer, Camera, Viewport, ColorMode } from '../render/renderer.js';
import type { WorldReadModel } from '../render/read-model.js';
import { Controls } from '../ui/controls.js';
import { ChroniclePanel } from '../ui/chronicle-panel.js';
import type { ChronicleLine } from '../ui/chronicle-panel.js';
import { BiographyDrawer } from '../ui/biography-drawer.js';
import { ClanSagaDrawer } from '../ui/clan-saga-drawer.js';
import { IdeologyDrawer } from '../ui/ideology-drawer.js';
import { IdeologyLegend } from '../ui/ideology-legend.js';
import { renderEvent, isDramatic } from '../narrative/chronicler.js';
import type { ChronicleOptions } from '../narrative/chronicler.js';
import { FIXED_DT, SIM_HZ } from '../engine/time.js';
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
  clans: [],
  ideologies: [],
  population: 0,
  clanCount: 0,
  ideologyCount: 0,
  dominantIdeologyName: '',
  dominantIdeologyHue: -1,
  drama: 0,
  focusSlot: -1,
};

/** Presentation scaling: how many ticks map to one displayed "año". The sim runs
 * at 30 Hz; we show ages in in-world years where ~1 year is a readable span. */
const TICKS_PER_YEAR = SIM_HZ * 12; // 12 real seconds of sim per displayed year

export class App {
  private readonly container: HTMLElement;
  private readonly bootstrap: Bootstrap;

  private sim: LivingWorld;
  private renderer: Renderer;
  private controls: Controls;
  private chronicle: ChroniclePanel;
  private biography: BiographyDrawer;
  private saga: ClanSagaDrawer;
  private ideologyDrawer: IdeologyDrawer;
  private legend: IdeologyLegend;
  private loop: Loop;

  private seed: string;
  private speed: SpeedStep = 1;
  private selectedEntityId: number | null = null;
  /** The clan whose saga is currently open, or null. */
  private selectedClanId: number | null = null;
  /** The ideology whose page is currently open, or null. */
  private selectedIdeologyId: number | null = null;
  /** How beings are tinted (clan hue vs ideology hue), Phase 3. */
  private colorMode: ColorMode = 'clan';
  private chronicleOpts: ChronicleOptions;

  private prevModel: WorldReadModel = EMPTY_MODEL;
  private currentModel: WorldReadModel = EMPTY_MODEL;

  private readonly onResize = (): void => this.resize();
  private readonly onCanvasClick: (ev: MouseEvent) => void;

  constructor(container: HTMLElement, bootstrap: Bootstrap) {
    this.container = container;
    this.bootstrap = bootstrap;

    this.seed = this.resolveInitialSeed();
    this.chronicleOpts = { ticksPerYear: TICKS_PER_YEAR, worldSalt: this.seed };

    this.sim = new LivingWorld(this.seed);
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
      onToggleColorMode: () => this.toggleColorMode(),
    });

    this.chronicle = new ChroniclePanel(container, {
      onFocusSubject: (slot) => this.focusOn(slot),
    });

    this.biography = new BiographyDrawer(
      container,
      {
        onClose: () => this.closeBiography(),
        onOpenClan: (clanId) => this.openClan(clanId),
        onOpenIdeology: (ideologyId) => this.openIdeology(ideologyId),
      },
      this.chronicleOpts,
      TICKS_PER_YEAR,
    );

    this.saga = new ClanSagaDrawer(
      container,
      {
        onClose: () => this.closeSaga(),
        onFocusMember: (slot) => this.focusOn(slot),
        onOpenClan: (clanId) => this.openClan(clanId),
      },
      this.chronicleOpts,
      TICKS_PER_YEAR,
    );

    this.ideologyDrawer = new IdeologyDrawer(
      container,
      {
        onClose: () => this.closeIdeology(),
        onFocusMember: (slot) => this.focusOn(slot),
        onOpenIdeology: (ideologyId) => this.openIdeology(ideologyId),
      },
      this.chronicleOpts,
      TICKS_PER_YEAR,
    );

    this.legend = new IdeologyLegend(container, {
      onOpenIdeology: (ideologyId) => this.openIdeology(ideologyId),
    });

    this.loop = new Loop({
      tick: () => this.tick(),
      render: (alpha) => this.render(alpha),
      afterFrame: () => this.afterFrame(),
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
    const freshEntropy = this.bootstrap.entropy + this.currentModel.tick + performance.now();
    const seed = generateSeedFromEntropy(freshEntropy);
    this.loadSeed(seed);
  }

  private loadSeed(seed: string): void {
    this.sim.dispose();
    this.seed = seed;
    this.chronicleOpts = { ticksPerYear: TICKS_PER_YEAR, worldSalt: seed };
    this.writeSeedToUrl(seed);
    this.sim = new LivingWorld(seed);
    this.currentModel = this.sim.projectReadModel();
    this.prevModel = this.currentModel;
    this.selectedEntityId = null;
    this.selectedClanId = null;
    this.selectedIdeologyId = null;
    this.chronicle.clear();
    this.biography.hide();
    this.saga.hide();
    this.ideologyDrawer.hide();
    this.legend.clear();
    this.refreshControls();
  }

  private async copyWorld(): Promise<void> {
    const url = buildWorldUrl(window.location.origin, window.location.pathname, this.seed);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard may be unavailable; the seed is still in the address bar.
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

  private afterFrame(): void {
    this.pumpChronicle();
    this.refreshBiography();
    this.refreshSaga();
    this.refreshIdeology();
    this.legend.update(this.currentModel.ideologies);
    this.refreshControls();
  }

  /** Render any new events to Spanish and append them to the live feed. */
  private pumpChronicle(): void {
    const events = this.sim.eventLog.recent();
    const lines: ChronicleLine[] = [];
    for (const e of events) {
      lines.push({
        id: e.id,
        text: renderEvent(e, this.chronicleOpts),
        subject: e.subjects.length > 0 ? (e.subjects[e.subjects.length - 1] as number) : -1,
        dramatic: isDramatic(e.kind),
      });
    }
    this.chronicle.append(lines);
  }

  /** Keep the open biography drawer in sync with the living being. */
  private refreshBiography(): void {
    if (this.selectedEntityId === null) return;
    const bio = this.sim.biographyOf(this.selectedEntityId);
    if (bio === null) {
      // The being died; close the drawer.
      this.closeBiography();
      return;
    }
    this.biography.show(bio);
  }

  private refreshControls(): void {
    this.controls.update({
      seed: this.seed,
      tick: this.currentModel.tick,
      population: this.currentModel.population,
      clanCount: this.currentModel.clanCount,
      ideologyCount: this.currentModel.ideologyCount,
      dominantIdeologyName: this.currentModel.dominantIdeologyName,
      paused: this.loop.isPaused(),
      speed: this.speed,
      drama: this.currentModel.drama,
      colorMode: this.colorMode,
    });
  }

  /** Toggle how beings are tinted: clan hue <-> ideology hue (Phase 3). */
  private toggleColorMode(): void {
    this.colorMode = this.colorMode === 'clan' ? 'ideology' : 'clan';
    this.renderer.setColorMode(this.colorMode);
    this.refreshControls();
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

  // --- Selection / biography -------------------------------------------------

  private focusOn(slot: number): void {
    const bio = this.sim.biographyOf(slot);
    if (bio === null) return;
    this.selectedEntityId = slot;
    this.biography.show(bio);
  }

  private closeBiography(): void {
    this.selectedEntityId = null;
    this.biography.hide();
  }

  /** Open a clan's saga (Phase 2). */
  private openClan(clanId: number): void {
    const saga = this.sim.sagaOf(clanId);
    if (saga === null) return;
    this.selectedClanId = clanId;
    this.saga.show(saga);
  }

  private closeSaga(): void {
    this.selectedClanId = null;
    this.saga.hide();
  }

  /** Keep the open saga in sync with the (recomputed) derived clan. */
  private refreshSaga(): void {
    if (this.selectedClanId === null) return;
    const saga = this.sim.sagaOf(this.selectedClanId);
    if (saga === null) {
      // The clan dissolved; close the drawer.
      this.closeSaga();
      return;
    }
    this.saga.show(saga);
  }

  /** Open an ideology's page (Phase 3). */
  private openIdeology(ideologyId: number): void {
    const page = this.sim.ideologyPageOf(ideologyId);
    if (page === null) return;
    this.selectedIdeologyId = ideologyId;
    this.ideologyDrawer.show(page);
  }

  private closeIdeology(): void {
    this.selectedIdeologyId = null;
    this.ideologyDrawer.hide();
  }

  /** Keep the open ideology page in sync with the (recomputed) derived faith. */
  private refreshIdeology(): void {
    if (this.selectedIdeologyId === null) return;
    const page = this.sim.ideologyPageOf(this.selectedIdeologyId);
    if (page === null) {
      // The ideology went extinct; close the drawer.
      this.closeIdeology();
      return;
    }
    this.ideologyDrawer.show(page);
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
    const zoom = Math.min(vp.width / w, vp.height / h) * 0.92;
    return { centerX: w / 2, centerY: h / 2, zoom };
  }

  private resize(): void {
    this.renderer.resize(this.viewport());
  }

  private handleClick(ev: MouseEvent): void {
    const target = ev.target as HTMLElement | null;
    // Ignore clicks on the top bar / chronicle / biography chrome.
    if (target !== null) {
      if (
        target.closest('.arcadia-topbar') !== null ||
        target.closest('.arcadia-chronicle') !== null ||
        target.closest('.arcadia-bio') !== null ||
        target.closest('.arcadia-saga') !== null ||
        target.closest('.arcadia-ideology') !== null ||
        target.closest('.arcadia-legend') !== null
      ) {
        return;
      }
    }

    const rect = this.container.getBoundingClientRect();
    const sx = ev.clientX - rect.left;
    const sy = ev.clientY - rect.top;
    const result = this.renderer.pick(sx, sy, this.currentModel, this.camera());
    if (result !== null) {
      this.focusOn(result.entityId);
      return;
    }
    // No being hit: did the click land in a clan's territory? If so, open its
    // saga (clicking a clan label/territory, brief §clan saga). Convert the
    // screen point back to world space using the inverse camera transform.
    const cam = this.camera();
    const vp = this.viewport();
    const originX = vp.width / 2 - cam.centerX * cam.zoom;
    const originY = vp.height / 2 - cam.centerY * cam.zoom;
    const worldX = (sx - originX) / cam.zoom;
    const worldY = (sy - originY) / cam.zoom;
    const clanId = this.sim.clanAt(worldX, worldY);
    if (clanId >= 0) {
      this.openClan(clanId);
      return;
    }
    this.closeBiography();
    this.closeSaga();
    this.closeIdeology();
  }

  /** The currently selected entity id (for tests / debugging). */
  get selected(): number | null {
    return this.selectedEntityId;
  }

  dispose(): void {
    this.loop.stop();
    window.removeEventListener('resize', this.onResize);
    this.container.removeEventListener('click', this.onCanvasClick);
    this.controls.dispose();
    this.chronicle.dispose();
    this.biography.dispose();
    this.saga.dispose();
    this.ideologyDrawer.dispose();
    this.legend.dispose();
    this.renderer.dispose();
    this.sim.dispose();
  }
}
