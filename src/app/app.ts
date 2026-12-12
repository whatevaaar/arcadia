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
import { CozyPixelRenderer } from '../render/cozy-pixel-renderer.js';
import type { Renderer, Camera, Viewport, ColorMode } from '../render/renderer.js';
import type { WorldReadModel } from '../render/read-model.js';
import { DrawKind } from '../render/read-model.js';
import type { RenderView } from './view.js';
import { DEFAULT_VIEW } from './view.js';
import { Controls } from '../ui/controls.js';
import { ChroniclePanel } from '../ui/chronicle-panel.js';
import type { ChronicleLine } from '../ui/chronicle-panel.js';
import type { FollowMode, FollowSubject } from '../ui/follow.js';
import { FOLLOW_ALL, filterEvents, resolveBloodline, cameraTargetSlot } from '../ui/follow.js';
import type { SimEvent } from '../sim/events.js';
import { BiographyDrawer } from '../ui/biography-drawer.js';
import { ClanSagaDrawer } from '../ui/clan-saga-drawer.js';
import { IdeologyDrawer } from '../ui/ideology-drawer.js';
import { IdeologyLegend } from '../ui/ideology-legend.js';
import { NationDrawer } from '../ui/nation-drawer.js';
import { SettlementDrawer } from '../ui/settlement-drawer.js';
import { featuredArcHeadline } from '../ui/strings.js';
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
  terrainSeed: '',
  entities: [],
  clans: [],
  ideologies: [],
  polities: [],
  settlements: [],
  wars: [],
  population: 0,
  clanCount: 0,
  ideologyCount: 0,
  polityCount: 0,
  dominantIdeologyName: '',
  dominantIdeologyHue: -1,
  drama: 0,
  focusSlot: -1,
  featuredArcKey: 'calm',
  featuredArcSubject: '',
  featuredArcOther: '',
  featuredArcScale: 'individual',
  featuredArcSubjectId: -1,
  pacing: 1,
  pressure: 'none',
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
  private nationDrawer: NationDrawer;
  private settlementDrawer: SettlementDrawer;
  private legend: IdeologyLegend;
  private loop: Loop;

  private seed: string;
  private speed: SpeedStep = 1;
  private selectedEntityId: number | null = null;
  /** The clan whose saga is currently open, or null. */
  private selectedClanId: number | null = null;
  /** The ideology whose page is currently open, or null. */
  private selectedIdeologyId: number | null = null;
  /** The polity whose nation page is currently open, or null. */
  private selectedPolityId: number | null = null;
  /** The settlement whose page is currently open, or null. */
  private selectedSettlementId: number | null = null;
  /** How beings are tinted (clan/ideology/nation cycle). */
  private colorMode: ColorMode = 'clan';
  /** The active primary view (Mundo cozy-pixel vs Datos analytical), ADR-0015. */
  private view: RenderView = DEFAULT_VIEW;
  /** The two renderer backends behind the ADR-0004 seam (kept so switching is
   * instant and each preserves its own cache). Only the active one is attached. */
  private readonly renderers: Record<RenderView, Renderer>;
  /**
   * The chronicle/camera follow subject (ADR-0015). When `manualFollow` is false
   * the app auto-follows the Director's FEATURED ARC (the default); a manual
   * click/mode pins a specific subject until "soltar" releases it.
   */
  private followSubject: FollowSubject = FOLLOW_ALL;
  /** The user's chosen follow MODE preference (what the mode buttons show). */
  private followModePref: FollowMode = 'all';
  /** True once the user has manually pinned a subject (click or non-Todo mode). */
  private manualFollow = false;
  /** A smoothed camera for follow (so the view glides, not snaps). */
  private camCenterX = 0;
  private camCenterY = 0;
  private camInit = false;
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
    // Both renderers are constructed; the active one (Mundo by default) is
    // attached. They sit behind the same ADR-0004 seam and read the same model.
    this.renderers = {
      mundo: new CozyPixelRenderer(),
      datos: new Canvas2DRenderer(),
    };
    this.renderer = this.renderers[this.view];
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
      onSetView: (v) => this.setView(v),
      onSetFollowMode: (m) => this.setFollowMode(m),
    });

    this.chronicle = new ChroniclePanel(container, {
      onFocusSubject: (slot) => this.followBeing(slot),
      onReleaseFollow: () => this.releaseFollow(),
    });

    this.biography = new BiographyDrawer(
      container,
      {
        onClose: () => this.closeBiography(),
        onOpenClan: (clanId) => this.openClan(clanId),
        onOpenIdeology: (ideologyId) => this.openIdeology(ideologyId),
        onOpenRealm: (polityId) => this.openNation(polityId),
      },
      this.chronicleOpts,
      TICKS_PER_YEAR,
    );

    this.saga = new ClanSagaDrawer(
      container,
      {
        onClose: () => this.closeSaga(),
        onFocusMember: (slot) => this.followBeing(slot),
        onOpenClan: (clanId) => this.openClan(clanId),
        onOpenRealm: (polityId) => this.openNation(polityId),
      },
      this.chronicleOpts,
      TICKS_PER_YEAR,
    );

    this.ideologyDrawer = new IdeologyDrawer(
      container,
      {
        onClose: () => this.closeIdeology(),
        onFocusMember: (slot) => this.followBeing(slot),
        onOpenIdeology: (ideologyId) => this.openIdeology(ideologyId),
        onOpenRealm: (polityId) => this.openNation(polityId),
      },
      this.chronicleOpts,
      TICKS_PER_YEAR,
    );

    this.nationDrawer = new NationDrawer(
      container,
      {
        onClose: () => this.closeNation(),
        onFocusMember: (slot) => this.followBeing(slot),
        onOpenClan: (clanId) => this.openClan(clanId),
        onOpenIdeology: (ideologyId) => this.openIdeology(ideologyId),
      },
      this.chronicleOpts,
      TICKS_PER_YEAR,
    );

    this.settlementDrawer = new SettlementDrawer(
      container,
      {
        onClose: () => this.closeSettlement(),
        onOpenRealm: (polityId) => this.openNation(polityId),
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
    this.selectedPolityId = null;
    this.selectedSettlementId = null;
    // Reset follow + camera so the new world opens on the fit-whole-world view.
    this.followSubject = FOLLOW_ALL;
    this.followModePref = 'all';
    this.manualFollow = false;
    this.camInit = false;
    this.chronicle.clear();
    this.biography.hide();
    this.saga.hide();
    this.ideologyDrawer.hide();
    this.nationDrawer.hide();
    this.settlementDrawer.hide();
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
    this.renderer.drawWorld(this.prevModel, this.currentModel, this.updateCamera(), alpha);
  }

  private afterFrame(): void {
    this.resolveFollowSubject();
    this.pumpChronicle();
    this.refreshBiography();
    this.refreshSaga();
    this.refreshIdeology();
    this.refreshNation();
    this.refreshSettlement();
    this.legend.update(this.currentModel.ideologies);
    this.refreshControls();
  }

  /**
   * Decide the effective follow subject (ADR-0015). If the user has NOT manually
   * pinned one, the DEFAULT is the Director's FEATURED ARC — the hottest
   * storyline — so the camera/chronicle auto-follow the drama. A manual click or
   * a non-Todo mode pins a specific subject until released.
   */
  private resolveFollowSubject(): void {
    if (this.manualFollow) return;
    const m = this.currentModel;
    // Map the featured arc to a follow subject: realm/war scales → civilization;
    // individual/clan/faith scales → the focused being (if any).
    const scale = m.featuredArcScale;
    if ((scale === 'nation' || scale === 'war') && m.featuredArcSubjectId >= 0) {
      this.followSubject = { mode: 'civilization', id: m.featuredArcSubjectId };
    } else if (m.focusSlot >= 0) {
      this.followSubject = { mode: 'individual', id: m.focusSlot };
    } else {
      this.followSubject = FOLLOW_ALL;
    }
  }

  /** Render events to Spanish and feed the chronicle (filtered by follow subject). */
  private pumpChronicle(): void {
    const events = this.sim.eventLog.recent();
    const subject = this.followSubject;
    const toLine = (e: SimEvent): ChronicleLine => ({
      id: e.id,
      text: renderEvent(e, this.chronicleOpts),
      subject: e.subjects.length > 0 ? (e.subjects[e.subjects.length - 1] as number) : -1,
      dramatic: isDramatic(e.kind),
    });

    if (subject.mode === 'all') {
      // Firehose: incremental append (cheap).
      this.chronicle.setFollowing('');
      this.chronicle.append(events.map(toLine));
      return;
    }

    // Filtered follow view: compute the visible subset and rebuild.
    const ctx = this.followContext(subject);
    const visible = filterEvents(events, subject, ctx);
    this.chronicle.setFollowing(this.followLabel(subject));
    this.chronicle.rebuildFiltered(visible.map(toLine));
  }

  /** Build the per-subject filter context (bloodline set / realm scope). */
  private followContext(subject: FollowSubject): {
    bloodline?: ReadonlySet<number>;
    realmClanIds?: ReadonlySet<number>;
    realmSettlementIds?: ReadonlySet<number>;
  } {
    const events = this.sim.eventLog.recent();
    if (subject.mode === 'bloodline') {
      return { bloodline: resolveBloodline(events, subject.id) };
    }
    if (subject.mode === 'civilization') {
      const scope = this.sim.realmScopeOf(subject.id);
      return {
        realmClanIds: new Set(scope.clanIds),
        realmSettlementIds: new Set(scope.settlementIds),
      };
    }
    return {};
  }

  /** A Spanish label for the followed subject, for the pinned header. */
  private followLabel(subject: FollowSubject): string {
    if (subject.mode === 'civilization') {
      const page = this.sim.nationPageOf(subject.id);
      return page !== null ? page.name : this.currentModel.featuredArcSubject;
    }
    // individual / bloodline → the being's name.
    const bio = this.sim.biographyOf(subject.id);
    if (bio !== null) return bio.name;
    return this.currentModel.featuredArcSubject || '—';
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
    const m = this.currentModel;
    this.controls.update({
      seed: this.seed,
      tick: m.tick,
      population: m.population,
      clanCount: m.clanCount,
      ideologyCount: m.ideologyCount,
      polityCount: m.polityCount,
      dominantIdeologyName: m.dominantIdeologyName,
      paused: this.loop.isPaused(),
      speed: this.speed,
      drama: m.drama,
      colorMode: this.colorMode,
      headline: featuredArcHeadline(m.featuredArcKey, m.featuredArcSubject, m.featuredArcOther),
      pressure: m.pressure,
      view: this.view,
      followMode: this.followModePref,
    });
  }

  /** Cycle how beings are tinted: clan → ideology → nation (brief §UI view toggle). */
  private toggleColorMode(): void {
    this.colorMode =
      this.colorMode === 'clan' ? 'ideology' : this.colorMode === 'ideology' ? 'nation' : 'clan';
    // Keep BOTH renderers' tint in sync so switching views is seamless.
    for (const r of Object.values(this.renderers)) r.setColorMode(this.colorMode);
    this.refreshControls();
  }

  // --- View switching (Mundo / Datos), ADR-0015 ------------------------------

  /** Swap the primary renderer, re-attaching the newly active backend. */
  private setView(view: RenderView): void {
    if (view === this.view) return;
    this.renderer.dispose();
    this.view = view;
    this.renderer = this.renderers[view];
    this.renderer.setColorMode(this.colorMode);
    this.renderer.init(this.container, this.viewport());
    // Draw one frame immediately so the switch is instant (even while paused).
    this.renderer.drawWorld(this.prevModel, this.currentModel, this.camera(), 0);
    this.refreshControls();
  }

  // --- Chronicle follow modes (ADR-0015) -------------------------------------

  /** Set the follow MODE from the switcher. 'all' releases to auto-follow the
   * Director's featured arc; the other modes need a subject, so until one is
   * clicked they fall back to the featured arc too (manualFollow stays false). */
  private setFollowMode(mode: FollowMode): void {
    this.followModePref = mode;
    if (mode === 'all') {
      this.releaseFollow();
      return;
    }
    // If a subject of a compatible kind is already selected, keep following it in
    // the new mode; otherwise leave auto-follow on until the user clicks a target.
    if (mode === 'civilization' && this.followSubject.mode === 'civilization') {
      this.manualFollow = true;
    } else if ((mode === 'individual' || mode === 'bloodline') && this.selectedEntityId !== null) {
      this.followSubject = { mode, id: this.selectedEntityId };
      this.manualFollow = true;
    } else {
      this.manualFollow = false;
    }
    this.refreshControls();
  }

  /** Follow a specific being (from a map/chronicle click). Honors the current
   * mode preference: bloodline if chosen, else individual. */
  private followBeing(slot: number): void {
    this.focusOn(slot);
    const mode: FollowMode = this.followModePref === 'bloodline' ? 'bloodline' : 'individual';
    this.followSubject = { mode, id: slot };
    this.followModePref = mode;
    this.manualFollow = true;
    this.refreshControls();
  }

  /** Follow a specific realm (from a map/realm click). */
  private followRealm(polityId: number): void {
    this.followSubject = { mode: 'civilization', id: polityId };
    this.followModePref = 'civilization';
    this.manualFollow = true;
    this.refreshControls();
  }

  /** Release the manual follow → auto-follow the Director's featured arc again. */
  private releaseFollow(): void {
    this.manualFollow = false;
    this.followModePref = 'all';
    this.followSubject = FOLLOW_ALL;
    this.chronicle.setFollowing('');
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

  /** Open a realm's nation page (Phase 4). */
  private openNation(polityId: number): void {
    const page = this.sim.nationPageOf(polityId);
    if (page === null) return;
    this.selectedPolityId = polityId;
    this.nationDrawer.show(page);
  }

  private closeNation(): void {
    this.selectedPolityId = null;
    this.nationDrawer.hide();
  }

  /** Keep the open nation page in sync with the (recomputed) derived realm. */
  private refreshNation(): void {
    if (this.selectedPolityId === null) return;
    const page = this.sim.nationPageOf(this.selectedPolityId);
    if (page === null) {
      this.closeNation();
      return;
    }
    this.nationDrawer.show(page);
  }

  /** Open a settlement's page (Phase 4). */
  private openSettlement(settlementId: number): void {
    const page = this.sim.settlementPageOf(settlementId);
    if (page === null) return;
    this.selectedSettlementId = settlementId;
    this.settlementDrawer.show(page);
  }

  private closeSettlement(): void {
    this.selectedSettlementId = null;
    this.settlementDrawer.hide();
  }

  /** Keep the open settlement page in sync with the derived settlement. */
  private refreshSettlement(): void {
    if (this.selectedSettlementId === null) return;
    const page = this.sim.settlementPageOf(this.selectedSettlementId);
    if (page === null) {
      this.closeSettlement();
      return;
    }
    this.settlementDrawer.show(page);
  }

  // --- Camera / viewport / picking ------------------------------------------

  private viewport(): Viewport {
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      dpr: window.devicePixelRatio || 1,
    };
  }

  /** The camera computed for the current frame (cached so picking and rendering
   * share one value and the glide advances exactly once per frame). */
  private currentCamera: Camera = { centerX: 0, centerY: 0, zoom: 1 };

  private camera(): Camera {
    return this.currentCamera;
  }

  /** Advance the smoothed follow-camera one step and cache it for this frame. */
  private updateCamera(): Camera {
    const vp = this.viewport();
    const w = this.currentModel.worldWidth || 1;
    const h = this.currentModel.worldHeight || 1;
    const fitZoom = Math.min(vp.width / w, vp.height / h) * 0.92;

    // Default: fit the whole world. When following a subject, glide toward it and
    // zoom in so it reads (the owner's "camera follows" goal, ADR-0015).
    let targetX = w / 2;
    let targetY = h / 2;
    let targetZoom = fitZoom;

    const subject = this.followSubject;
    const slot = cameraTargetSlot(subject);
    if (slot >= 0) {
      const e = this.beingPos(slot);
      if (e !== null) {
        targetX = e.x;
        targetY = e.y;
        targetZoom = Math.min(fitZoom * 3.2, 3.2);
      }
    } else if (subject.mode === 'civilization') {
      const p = this.currentModel.polities.find((q) => q.id === subject.id);
      if (p !== undefined && p.radius > 0) {
        targetX = p.centroidX;
        targetY = p.centroidY;
        // Frame the realm with some margin.
        targetZoom = Math.min(fitZoom * 2.4, Math.min(vp.width, vp.height) / (p.radius * 2.6));
      }
    }

    if (!this.camInit) {
      this.camCenterX = targetX;
      this.camCenterY = targetY;
      this.camZoom = targetZoom;
      this.camInit = true;
    } else {
      // Exponential glide (render-only smoothing; never touches sim state).
      const k = 0.12;
      this.camCenterX += (targetX - this.camCenterX) * k;
      this.camCenterY += (targetY - this.camCenterY) * k;
      this.camZoom += (targetZoom - this.camZoom) * k;
    }
    this.currentCamera = {
      centerX: this.camCenterX,
      centerY: this.camCenterY,
      zoom: this.camZoom,
    };
    return this.currentCamera;
  }

  private camZoom = 1;

  /** The interpolated screen-agnostic world position of a being slot, or null. */
  private beingPos(slot: number): { x: number; y: number } | null {
    for (const e of this.currentModel.entities) {
      if (e.id === slot && e.kind === DrawKind.Being) return { x: e.x, y: e.y };
    }
    return null;
  }

  private resize(): void {
    this.renderer.resize(this.viewport());
  }

  private handleClick(ev: MouseEvent): void {
    const target = ev.target as HTMLElement | null;
    // Ignore clicks on the top bar / chronicle / drawer chrome.
    if (target !== null) {
      if (
        target.closest('.arcadia-topbar') !== null ||
        target.closest('.arcadia-headline') !== null ||
        target.closest('.arcadia-chronicle') !== null ||
        target.closest('.arcadia-bio') !== null ||
        target.closest('.arcadia-saga') !== null ||
        target.closest('.arcadia-ideology') !== null ||
        target.closest('.arcadia-nation') !== null ||
        target.closest('.arcadia-settlement') !== null ||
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
      // Clicking a being opens its bio AND follows it (ADR-0015 follow modes).
      this.followBeing(result.entityId);
      return;
    }
    // No being hit: resolve the world-space point and try macro structures in
    // order of specificity — a settlement/city marker, then a realm territory,
    // then a clan territory (brief §click a realm/city → its page).
    const cam = this.camera();
    const vp = this.viewport();
    const originX = vp.width / 2 - cam.centerX * cam.zoom;
    const originY = vp.height / 2 - cam.centerY * cam.zoom;
    const worldX = (sx - originX) / cam.zoom;
    const worldY = (sy - originY) / cam.zoom;
    const settlementId = this.sim.settlementAt(worldX, worldY);
    if (settlementId >= 0) {
      this.openSettlement(settlementId);
      // Follow the realm the settlement sits in, if any.
      const owner = this.sim.polityAt(worldX, worldY);
      if (owner >= 0) this.followRealm(owner);
      return;
    }
    const polityId = this.sim.polityAt(worldX, worldY);
    if (polityId >= 0) {
      this.openNation(polityId);
      this.followRealm(polityId);
      return;
    }
    const clanId = this.sim.clanAt(worldX, worldY);
    if (clanId >= 0) {
      this.openClan(clanId);
      return;
    }
    // Empty space: close inspectors and release the manual follow (back to auto).
    this.closeBiography();
    this.closeSaga();
    this.closeIdeology();
    this.closeNation();
    this.closeSettlement();
    this.releaseFollow();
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
    this.nationDrawer.dispose();
    this.settlementDrawer.dispose();
    this.legend.dispose();
    this.renderer.dispose();
    this.sim.dispose();
  }
}
