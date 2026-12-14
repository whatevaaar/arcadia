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
import type { Renderer, Camera, Viewport, ColorMode, RenderOverlay } from '../render/renderer.js';
import type { WorldReadModel } from '../render/read-model.js';
import { DrawKind } from '../render/read-model.js';
import { GlyphLayer } from '../render/glyph-layer.js';
import { glyphForEvent, glyphForAction, CLASH_GLYPH } from '../render/glyphs.js';
import { targetTintAmount } from '../world-cosmetic/pressure-tint.js';
import { targetDramaAmount } from '../world-cosmetic/drama-reaction.js';
import type { RenderView } from './view.js';
import { DEFAULT_VIEW } from './view.js';
import { CameraController, fitZoom } from './camera-controller.js';
import type { CameraTarget } from './camera-controller.js';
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
import { FichaPanel } from '../ui/ficha-panel.js';
import { LegendPanel } from '../ui/legend-panel.js';
import { SearchBox } from '../ui/search-box.js';
import { Minimap } from '../ui/minimap.js';
import { Tooltip } from '../ui/tooltip.js';
import { searchEntities } from '../sim/search.js';
import type { SearchHit } from '../sim/search.js';
import { UI_STRINGS, featuredArcHeadline, archetypeLabel, roleLabel } from '../ui/strings.js';
import { renderEvent, isDramatic, isFeedVisible } from '../narrative/chronicler.js';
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

/**
 * Minimum real-clock dwell (ms) before the sticky featured thread may switch to a
 * DIFFERENT arc (Wave 1, presentation-only). The Director reselects every cadence;
 * this keeps the camera/headline on one storyline long enough for tension to
 * build instead of spotlight-hopping. A clearly hotter arc still preempts it.
 */
const FEATURED_DWELL_MS = 9000;

/**
 * How long (real-clock ms) a freshly opened world auto-frames the Director's
 * featured protagonist at Detail zoom before releasing to the normal fit-world
 * view (Wave 1, presentation-only) — so the session opens INSIDE a story, not on
 * a field of 3px dots. Released early the moment the user takes manual control.
 */
const INTRO_FRAME_MS = 10000;

/** Shared empty relation-line array (avoids per-frame allocation when not following). */
const EMPTY_LINES: RenderOverlay['relationLines'] = [];

/** The utility-AI action name for a projected action id (for affect glyphs). */
const ACTION_NAMES = [
  'wander',
  'forage',
  'eat',
  'rest',
  'flee',
  'seekMate',
  'reproduce',
  'socialize',
] as const;
function actionName(id: number): string {
  return ACTION_NAMES[id] ?? 'wander';
}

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
  // --- Tanda 1 UI + render-time state ---------------------------------------
  private ficha: FichaPanel;
  private symbolKey: LegendPanel;
  private search: SearchBox;
  private minimap: Minimap;
  private tooltip: Tooltip;
  private readonly camera2: CameraController = new CameraController();
  private readonly glyphs: GlyphLayer = new GlyphLayer();
  /** The highest event id already turned into a glyph (so each spawns once). */
  private lastGlyphEventId = -1;
  /** Eased pressure-tint amount [0,1] (render clock), for a gradual shift. */
  private pressureAmount = 0;
  /** Eased drama-reaction amount [0,1] (render clock): the war/warm vignette + shake. */
  private dramaAmount = 0;
  /** Whether to draw relationship lines for the followed being (toggle). */
  private showRelationLines = true;
  /** The last screen mouse position (for hover tooltips). */
  private mouseX = 0;
  private mouseY = 0;
  private mouseInside = false;
  /** Pointer-drag pan state. */
  private panPointerId = -1;
  private panLastX = 0;
  private panLastY = 0;
  private panMoved = false;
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
  private chronicleOpts: ChronicleOptions;

  private prevModel: WorldReadModel = EMPTY_MODEL;
  private currentModel: WorldReadModel = EMPTY_MODEL;

  // --- Wave 1: featured-arc continuity + camera dwell (presentation-only) -----
  /**
   * The APP-LAYER sticky featured thread (NOT hashed sim state, ADR-0016). The
   * Director rebuilds a stateless argmax every cadence, which makes the headline/
   * camera spotlight-hop between unrelated subjects. We carry the last featured
   * (key + subject) here and prefer re-selecting the SAME thread, enforcing a
   * minimum dwell, so tension accumulates. Re-pointing the camera only happens on
   * an ACTUAL arc change. Purely presentation: it lives outside the hashed world.
   */
  private featuredKey = 'calm';
  private featuredSubjectId = -1;
  private featuredScale = 'individual';
  /** The committed thread's display names (for a non-flickering sticky headline). */
  private featuredSubjectName = '';
  private featuredOtherName = '';
  /** Real-clock ms when the current featured thread was committed (dwell timer). */
  private featuredSinceMs = 0;
  /** Real-clock ms when the current world was opened (open-on-protagonist intro). */
  private worldOpenedAtMs = 0;
  /** True while the opening "frame the protagonist" intro is still running. */
  private introActive = false;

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
      onToggleRelationLines: () => this.toggleRelationLines(),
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

    // --- Tanda 1 UI: ficha viva, legend/symbol key, search, minimap, tooltip ---
    this.ficha = new FichaPanel(
      container,
      {
        onClose: () => this.closeFicha(),
        onJumpBeing: (slot) => this.jumpToBeing(slot),
        onOpenRealm: (polityId) => this.openNation(polityId),
      },
      this.chronicleOpts,
      TICKS_PER_YEAR,
    );
    this.symbolKey = new LegendPanel(container);
    this.search = new SearchBox(container, {
      onQuery: (q) => this.runSearch(q),
      onJump: (hit) => this.jumpToSearchHit(hit),
    });
    this.minimap = new Minimap(container, {
      onJumpWorld: (x, y) => this.jumpToWorld(x, y),
    });
    this.tooltip = new Tooltip(container);

    this.loop = new Loop({
      tick: () => this.tick(),
      render: (alpha) => this.render(alpha),
      afterFrame: () => this.afterFrame(),
    });

    this.onCanvasClick = (ev: MouseEvent): void => this.handleClick(ev);
    this.container.addEventListener('click', this.onCanvasClick);
    window.addEventListener('resize', this.onResize);

    // --- Tanda 1 camera input: wheel zoom, drag/pinch pan, hover (render-layer) ---
    this.container.addEventListener('wheel', this.onWheel, { passive: false });
    this.container.addEventListener('pointerdown', this.onPointerDown);
    this.container.addEventListener('pointermove', this.onPointerMove);
    this.container.addEventListener('pointerup', this.onPointerUp);
    this.container.addEventListener('pointercancel', this.onPointerUp);
    this.container.addEventListener('pointerleave', this.onPointerLeave);

    // Open the very first world INSIDE a story too: start the protagonist intro.
    this.worldOpenedAtMs = performance.now();
    this.introActive = true;

    this.refreshControls();
  }

  // --- Tanda 1 camera input handlers (render-layer; never touch sim) ----------

  /** True when a DOM event target is part of the UI chrome (ignore for map input). */
  private isChrome(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (el === null) return false;
    return el.closest('.arcadia-canvas') === null;
  }

  private readonly onWheel = (ev: WheelEvent): void => {
    if (this.isChrome(ev.target)) return;
    ev.preventDefault();
    const rect = this.container.getBoundingClientRect();
    const sx = ev.clientX - rect.left;
    const sy = ev.clientY - rect.top;
    const vp = this.viewport();
    // Ctrl+wheel is a trackpad pinch gesture in most browsers → treat as pinch.
    if (ev.ctrlKey) {
      const scale = Math.exp(-ev.deltaY * 0.01);
      this.camera2.applyPinchZoom(scale, sx, sy, vp.width, vp.height);
    } else {
      this.camera2.applyWheelZoom(ev.deltaY, sx, sy, vp.width, vp.height);
    }
    // Taking manual camera control detaches the follow-camera (but NOT the
    // chronicle follow subject): the owner can scroll freely and "soltar" resumes.
  };

  private readonly onPointerDown = (ev: PointerEvent): void => {
    if (this.isChrome(ev.target)) return;
    if (ev.button !== 0) return;
    this.panPointerId = ev.pointerId;
    this.panLastX = ev.clientX;
    this.panLastY = ev.clientY;
    this.panMoved = false;
    this.camera2.beginPan();
  };

  private readonly onPointerMove = (ev: PointerEvent): void => {
    const rect = this.container.getBoundingClientRect();
    this.mouseX = ev.clientX - rect.left;
    this.mouseY = ev.clientY - rect.top;
    this.mouseInside = !this.isChrome(ev.target);
    if (this.panPointerId === ev.pointerId) {
      const dx = ev.clientX - this.panLastX;
      const dy = ev.clientY - this.panLastY;
      if (dx * dx + dy * dy > 9) this.panMoved = true;
      this.panLastX = ev.clientX;
      this.panLastY = ev.clientY;
      this.camera2.applyPan(dx, dy);
    }
  };

  private readonly onPointerUp = (ev: PointerEvent): void => {
    if (this.panPointerId === ev.pointerId) {
      this.panPointerId = -1;
      this.camera2.endPan();
    }
  };

  private readonly onPointerLeave = (): void => {
    this.mouseInside = false;
    this.tooltip.hide();
  };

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
    this.camera2.reset();
    this.glyphs.clear();
    this.lastGlyphEventId = -1;
    this.pressureAmount = 0;
    this.dramaAmount = 0;
    // Reset the sticky featured thread + start the open-on-protagonist intro.
    this.featuredKey = 'calm';
    this.featuredSubjectId = -1;
    this.featuredScale = 'individual';
    this.featuredSubjectName = '';
    this.featuredOtherName = '';
    this.featuredSinceMs = 0;
    this.worldOpenedAtMs = performance.now();
    this.introActive = true;
    this.chronicle.clear();
    this.biography.hide();
    this.saga.hide();
    this.ideologyDrawer.hide();
    this.nationDrawer.hide();
    this.settlementDrawer.hide();
    this.legend.clear();
    this.ficha.hide();
    this.search.clear();
    this.tooltip.hide();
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
    const camera = this.updateCamera();
    this.renderer.drawWorld(this.prevModel, this.currentModel, camera, alpha, this.buildOverlay());
  }

  /** Assemble the per-frame render overlay (glyphs + relation lines + pressure).
   * All render-time/projection-derived — never sim state (ADR-0016). */
  private buildOverlay(): RenderOverlay {
    // Spawn glyphs for any NEW events, and affect glyphs for the followed being.
    this.spawnGlyphs();
    // Relationship lines only when following a specific being + toggle on.
    let relationLines: RenderOverlay['relationLines'] = EMPTY_LINES;
    const slot = this.followedBeingSlot();
    if (this.showRelationLines && slot >= 0) {
      relationLines = this.sim.relationLinesOf(slot);
    }
    // Ease the pressure-tint amount toward its target (render clock).
    const target = targetTintAmount(this.currentModel.pressure as 'none' | 'drought' | 'abundance');
    this.pressureAmount += (target - this.pressureAmount) * 0.05;
    // Ease the drama-reaction amount toward its target the same way (render clock):
    // a war/city/realm arc fades its edge-vignette (+ shake) in and out gently.
    const dramaTarget = targetDramaAmount(this.currentModel.featuredArcKey);
    this.dramaAmount += (dramaTarget - this.dramaAmount) * 0.06;
    return {
      glyphs: this.glyphs,
      relationLines,
      pressure: this.currentModel.pressure,
      pressureAmount: this.pressureAmount,
      drama: this.currentModel.drama,
      featuredArcKey: this.currentModel.featuredArcKey,
      dramaAmount: this.dramaAmount,
    };
  }

  /** The being slot currently followed (individual/bloodline), or -1. */
  private followedBeingSlot(): number {
    const s = this.followSubject;
    if (s.mode === 'individual' || s.mode === 'bloodline') return s.id;
    return -1;
  }

  /**
   * Turn freshly-emitted sim events into ephemeral floating glyphs (pooled), and
   * add affect glyphs (flee/rest) + clash glyphs for the followed being's rivals.
   * Render-time only: positions come from the projection; the glyph layer animates
   * on the real clock. Each event spawns a glyph exactly once (id high-water mark).
   */
  private spawnGlyphs(): void {
    const nowMs = performance.now();
    const events = this.sim.eventLog.recent();
    let maxId = this.lastGlyphEventId;
    for (const e of events) {
      if (e.id <= this.lastGlyphEventId) continue;
      if (e.id > maxId) maxId = e.id;
      const spec = glyphForEvent(e.kind);
      if (spec === null) continue;
      // Anchor to the event's primary subject if it is a living being on screen.
      const subject = e.subjects.length > 0 ? (e.subjects[e.subjects.length - 1] as number) : -1;
      let pos = this.beingPos(subject);
      // Macro events (war_declared, conquest/sack, union, coronation, city-rising)
      // emit EMPTY being-subjects, so beingPos(-1) is null and the ⚔🔥♔ glyphs were
      // silently dropped. Fall back to the settlement/polity centroid carried on
      // the event's macro-id channels so the most dramatic beats still land on-map.
      if (pos === null) pos = this.macroEventPos(e);
      if (pos !== null) this.glyphs.spawn(spec, pos.x, pos.y, nowMs);
    }
    this.lastGlyphEventId = maxId;

    // Affect glyphs for the FOLLOWED being (fleeing ❗ / resting 💤) + a clash
    // glyph toward a nearby rival. Bounded to the followed being so this stays
    // cheap. We throttle by only emitting on a coarse cadence via the tick parity.
    const slot = this.followedBeingSlot();
    if (slot >= 0 && this.currentModel.tick % 20 === 0) {
      const e = this.findEntity(slot);
      if (e !== null) {
        const actionGlyph = glyphForAction(actionName(e.actionId));
        if (actionGlyph !== null) this.glyphs.spawn(actionGlyph, e.x, e.y, nowMs);
        // Clash: if any ranked relation is a rival, float a clash glyph midway.
        const panel = this.sim.subjectPanelOf(slot);
        if (panel !== null) {
          for (const r of panel.relationships) {
            if (r.kind !== 'rival') continue;
            const rp = this.beingPos(r.slot);
            if (rp !== null) {
              this.glyphs.spawn(CLASH_GLYPH, (e.x + rp.x) / 2, (e.y + rp.y) / 2, nowMs);
              break;
            }
          }
        }
      }
    }
  }

  /** The current render entity for a slot, or null. */
  private findEntity(slot: number): (typeof this.currentModel.entities)[number] | null {
    for (const e of this.currentModel.entities) {
      if (e.id === slot && e.kind === DrawKind.Being) return e;
    }
    return null;
  }

  private afterFrame(): void {
    this.applyPacing();
    this.resolveFollowSubject();
    this.pumpChronicle();
    this.refreshBiography();
    this.refreshSaga();
    this.refreshIdeology();
    this.refreshNation();
    this.refreshSettlement();
    this.legend.update(this.currentModel.ideologies);
    this.refreshFicha();
    this.minimap.update(
      this.currentModel,
      this.currentCamera,
      this.viewport().width,
      this.viewport().height,
    );
    this.refreshTooltip();
    this.refreshControls();
  }

  /** Keep the live ficha viva in sync with the followed subject (Tanda 1). The
   * panel is LIVE: it re-reads fresh projections every frame while a being is
   * followed, and closes itself when the being dies. */
  private refreshFicha(): void {
    const slot = this.followedBeingSlot();
    if (slot < 0) {
      this.ficha.hide();
      return;
    }
    const panel = this.sim.subjectPanelOf(slot);
    if (panel === null) {
      this.ficha.hide();
      return;
    }
    const nation = panel.polityId >= 0 ? this.sim.nationPageOf(panel.polityId) : null;
    const dynasty = this.sim.dynastyOf(slot);
    this.ficha.show({ panel, nation, dynasty });
  }

  /** Resolve what is under the cursor and show a hover tooltip (esp. when paused). */
  private refreshTooltip(): void {
    if (!this.mouseInside) {
      this.tooltip.hide();
      return;
    }
    const cam = this.currentCamera;
    const hit = this.renderer.pick(this.mouseX, this.mouseY, this.currentModel, cam);
    if (hit !== null) {
      const panel = this.sim.subjectPanelOf(hit.entityId);
      if (panel !== null) {
        const sub =
          `${archetypeLabel(panel.archetype.key)} · ${roleLabel(panel.role)}` +
          (panel.clanName !== '' ? ` · ${panel.clanName}` : '');
        this.tooltip.show(this.mouseX, this.mouseY, { title: panel.name, subtitle: sub });
        return;
      }
    }
    // No being: resolve a realm / settlement / clan / resource under the cursor.
    const vp = this.viewport();
    const originX = vp.width / 2 - cam.centerX * cam.zoom;
    const originY = vp.height / 2 - cam.centerY * cam.zoom;
    const worldX = (this.mouseX - originX) / cam.zoom;
    const worldY = (this.mouseY - originY) / cam.zoom;
    const settlementId = this.sim.settlementAt(worldX, worldY);
    if (settlementId >= 0) {
      const page = this.sim.settlementPageOf(settlementId);
      if (page !== null) {
        this.tooltip.show(this.mouseX, this.mouseY, { title: page.name, subtitle: '' });
        return;
      }
    }
    const polityId = this.sim.polityAt(worldX, worldY);
    if (polityId >= 0) {
      const page = this.sim.nationPageOf(polityId);
      if (page !== null) {
        this.tooltip.show(this.mouseX, this.mouseY, {
          title: page.name,
          subtitle: `${UI_STRINGS.nationPopulation}: ${page.population}`,
        });
        return;
      }
    }
    this.tooltip.hide();
  }

  // --- Tanda 1: ficha / search / jump-to -------------------------------------

  private closeFicha(): void {
    this.ficha.hide();
    this.releaseFollow();
  }

  /** Run the search query and feed ranked results back to the search box. */
  private runSearch(query: string): void {
    if (query.trim() === '') {
      this.search.setResults([]);
      return;
    }
    const hits = searchEntities(this.sim.searchIndex(), query);
    this.search.setResults(hits);
  }

  /** Jump the camera to a search hit (and follow it if it is a being/realm). */
  private jumpToSearchHit(hit: SearchHit): void {
    if (hit.kind === 'being') {
      this.jumpToBeing(hit.id);
    } else if (hit.kind === 'realm') {
      this.followRealm(hit.id);
      this.openNation(hit.id);
      this.camera2.releaseManual();
    } else {
      this.jumpToWorld(hit.x, hit.y);
    }
  }

  /** Follow + fly the camera to a specific being (from search / relationships). */
  private jumpToBeing(slot: number): void {
    const pos = this.sim.positionOf(slot);
    if (pos !== null) {
      const vp = this.viewport();
      const fit = fitZoom(
        this.currentModel.worldWidth,
        this.currentModel.worldHeight,
        vp.width,
        vp.height,
      );
      this.camera2.jumpTo({
        centerX: pos.x,
        centerY: pos.y,
        zoom: Math.min(Math.max(fit * 3.2, 1.6), 3.2),
      });
    }
    this.followBeing(slot);
    // Following re-attaches the camera to the subject (release manual override).
    this.camera2.releaseManual();
  }

  /** Center + fly the camera to a world point (minimap click / settlement jump). */
  private jumpToWorld(worldX: number, worldY: number): void {
    const cam = this.currentCamera;
    this.camera2.jumpTo({ centerX: worldX, centerY: worldY, zoom: Math.max(cam.zoom, 1) });
  }

  /** Narrative-priority rank of an arc scale (hotter = larger), for preemption. */
  private static readonly SCALE_RANK: Readonly<Record<string, number>> = {
    war: 4,
    nation: 3,
    faith: 2,
    individual: 1,
    clan: 0,
  };

  /**
   * Update the APP-LAYER sticky featured thread (Wave 1, presentation-only). The
   * Director reselects a stateless argmax every cadence; we keep the camera +
   * headline on one storyline unless (a) it is the SAME thread (just refresh
   * names), (b) the minimum dwell elapsed, or (c) a clearly HOTTER arc (higher
   * scale rank) demands attention. Returns true when the committed arc actually
   * CHANGED this frame (so the camera is re-pointed only then). Never touches sim
   * state — all fields live on the app, outside the hashed world.
   */
  private updateFeaturedThread(nowMs: number): boolean {
    const m = this.currentModel;
    const sameThread =
      m.featuredArcKey === this.featuredKey &&
      m.featuredArcSubjectId === this.featuredSubjectId &&
      m.featuredArcScale === this.featuredScale;
    if (sameThread) return false;

    const dwellElapsed = nowMs - this.featuredSinceMs >= FEATURED_DWELL_MS;
    const newRank = App.SCALE_RANK[m.featuredArcScale] ?? 0;
    const curRank = App.SCALE_RANK[this.featuredScale] ?? 0;
    const hotterArc = newRank > curRank;
    // A calm fallback never preempts a live thread before its dwell is up (a brief
    // lull between beats should not yank the camera back to the whole-world view).
    const newIsCalm = m.featuredArcKey === 'calm';
    const firstCommit = this.featuredSinceMs === 0;

    if (firstCommit || dwellElapsed || hotterArc || (!newIsCalm && curRank === 0)) {
      this.featuredKey = m.featuredArcKey;
      this.featuredSubjectId = m.featuredArcSubjectId;
      this.featuredScale = m.featuredArcScale;
      this.featuredSubjectName = m.featuredArcSubject;
      this.featuredOtherName = m.featuredArcOther;
      this.featuredSinceMs = nowMs;
      return true;
    }
    // Same committed thread, newer projection: keep names fresh without a switch.
    if (
      m.featuredArcKey === this.featuredKey &&
      m.featuredArcSubjectId === this.featuredSubjectId
    ) {
      this.featuredSubjectName = m.featuredArcSubject;
      this.featuredOtherName = m.featuredArcOther;
    }
    return false;
  }

  /**
   * Decide the effective follow subject (ADR-0015). If the user has NOT manually
   * pinned one, the DEFAULT is the Director's FEATURED ARC — the hottest
   * storyline — so the camera/chronicle auto-follow the drama. A manual click or
   * a non-Todo mode pins a specific subject until released. Wave 1: the subject is
   * the STICKY featured thread (dwell-smoothed), so the camera stops hopping.
   */
  private resolveFollowSubject(): void {
    // Advance the sticky featured thread every frame (presentation-only).
    this.updateFeaturedThread(performance.now());
    if (this.manualFollow) return;
    // Map the sticky featured thread to a follow subject: realm/war scales →
    // civilization; individual/clan/faith scales → the focused being (if any).
    const scale = this.featuredScale;
    if ((scale === 'nation' || scale === 'war') && this.featuredSubjectId >= 0) {
      this.followSubject = { mode: 'civilization', id: this.featuredSubjectId };
    } else if (this.currentModel.focusSlot >= 0) {
      this.followSubject = { mode: 'individual', id: this.currentModel.focusSlot };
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
      // Firehose: incremental append (cheap). Wave 2 — demote routine `pairing`
      // from the live scroll (it drowned the dramatic beats ~9:1); it stays in the
      // event log, biographies, and a followed being's own thread. Display-only.
      this.chronicle.setFollowing('');
      this.chronicle.append(events.filter((e) => isFeedVisible(e.kind)).map(toLine));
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
      // The headline follows the STICKY featured thread (dwell-smoothed), so it
      // reads as one unfolding storyline instead of flickering every cadence.
      headline: featuredArcHeadline(
        this.featuredKey,
        this.featuredSubjectName,
        this.featuredOtherName,
      ),
      pressure: m.pressure,
      view: this.view,
      followMode: this.followModePref,
      relationLines: this.showRelationLines,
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

  /** Toggle the on-demand relationship lines for the followed being (Tanda 1). */
  private toggleRelationLines(): void {
    this.showRelationLines = !this.showRelationLines;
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
    this.renderer.drawWorld(
      this.prevModel,
      this.currentModel,
      this.camera(),
      0,
      this.buildOverlay(),
    );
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
    // Re-attach the camera to the newly followed subject (ADR-0016): a follow
    // click overrides a prior free-scroll so the subject is framed.
    this.camera2.releaseManual();
    this.refreshControls();
  }

  /** Follow a specific realm (from a map/realm click). */
  private followRealm(polityId: number): void {
    this.followSubject = { mode: 'civilization', id: polityId };
    this.followModePref = 'civilization';
    this.manualFollow = true;
    this.camera2.releaseManual();
    this.refreshControls();
  }

  /** Release the manual follow → auto-follow the Director's featured arc again. */
  private releaseFollow(): void {
    this.manualFollow = false;
    this.followModePref = 'all';
    this.followSubject = FOLLOW_ALL;
    this.chronicle.setFollowing('');
    // Also release the camera's manual override so it resumes auto-framing.
    this.camera2.releaseManual();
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
    // Choosing a speed is a manual override: the Director's pacing should not
    // fight it. applyPacing() reinstates auto-pacing only while speed is 1×.
    if (speed !== 1) this.loop.setPacing(1);
    if (this.loop.isPaused()) this.loop.setPaused(false);
    this.refreshControls();
  }

  /**
   * Feed the Director's PRESENTATION-ONLY pacing hint into the loop (ADR-0005/
   * 0006): it fast-forwards dull stretches and slows to 1× on drama by scaling how
   * many identical fixed ticks run per frame — never the sim trajectory. It only
   * applies while the user is at the baseline 1× speed; any manual speed choice
   * (2×/4×/8×) takes precedence (pacing pinned to 1), so the speed/pause hash-
   * invariance guarantee is preserved and a manual choice is never overridden.
   */
  private applyPacing(): void {
    const pacing = this.speed === 1 ? this.currentModel.pacing : 1;
    this.loop.setPacing(pacing);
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

  /**
   * Advance the camera one step and cache it (ADR-0016). The follow logic computes
   * the TARGET frame (individual = close, civilización = framed to territory, else
   * fit-whole-world); the CameraController eases toward it UNLESS the user has
   * taken manual control (scroll/drag), which overrides until "soltar" releases.
   */
  private updateCamera(): Camera {
    const vp = this.viewport();
    const w = this.currentModel.worldWidth || 1;
    const h = this.currentModel.worldHeight || 1;
    const fit = fitZoom(w, h, vp.width, vp.height);

    // Open-on-protagonist intro (Wave 1, presentation-only): for the first ~10s of
    // a fresh world, auto-frame the Director's featured protagonist at DETAIL zoom
    // (so beings have eyes/animation/glyphs instead of being 3px macro dots). The
    // intro ends on timeout OR the instant the user takes manual camera control.
    if (this.introActive) {
      if (this.camera2.isManual) {
        this.introActive = false;
      } else if (performance.now() - this.worldOpenedAtMs >= INTRO_FRAME_MS) {
        this.introActive = false;
      } else {
        const introTarget = this.introFrameTarget(fit);
        if (introTarget !== null) {
          this.camera2.setFollowTarget(introTarget);
          this.currentCamera = this.camera2.step();
          return this.currentCamera;
        }
      }
    }

    let target: CameraTarget = { centerX: w / 2, centerY: h / 2, zoom: fit };
    const subject = this.followSubject;
    const slot = cameraTargetSlot(subject);
    if (slot >= 0) {
      const e = this.beingPos(slot);
      if (e !== null) {
        target = { centerX: e.x, centerY: e.y, zoom: Math.min(Math.max(fit * 3.2, 1.6), 3.2) };
      }
    } else if (subject.mode === 'civilization') {
      const p = this.currentModel.polities.find((q) => q.id === subject.id);
      if (p !== undefined && p.radius > 0) {
        target = {
          centerX: p.centroidX,
          centerY: p.centroidY,
          zoom: Math.min(fit * 2.4, Math.min(vp.width, vp.height) / (p.radius * 2.6)),
        };
      }
    }

    // Only feed the follow target when NOT under manual control; the controller
    // keeps its own target while the user is panning/zooming freely.
    if (!this.camera2.isManual) this.camera2.setFollowTarget(target);
    this.currentCamera = this.camera2.step();
    return this.currentCamera;
  }

  /**
   * The camera target for the open-on-protagonist intro: frame the Director's
   * featured being at DETAIL zoom (above DETAIL_MIN_ZOOM) so it reads as a living
   * creature. Prefers the focus slot; falls back to any living being so a fresh
   * world always opens on someone. Returns null when there is no being to frame
   * yet (the caller then uses the normal fit-world view). Presentation-only.
   */
  private introFrameTarget(fit: number): CameraTarget | null {
    let pos = this.currentModel.focusSlot >= 0 ? this.beingPos(this.currentModel.focusSlot) : null;
    if (pos === null) {
      for (const e of this.currentModel.entities) {
        if (e.kind === DrawKind.Being) {
          pos = { x: e.x, y: e.y };
          break;
        }
      }
    }
    if (pos === null) return null;
    // A close, legible frame: well above DETAIL_MIN_ZOOM so eyes/glyphs show, and
    // clamped into the same band the manual follow uses.
    const zoom = Math.min(Math.max(fit * 3.6, 1.8), 3.4);
    return { centerX: pos.x, centerY: pos.y, zoom };
  }

  /** The interpolated screen-agnostic world position of a being slot, or null. */
  private beingPos(slot: number): { x: number; y: number } | null {
    for (const e of this.currentModel.entities) {
      if (e.id === slot && e.kind === DrawKind.Being) return { x: e.x, y: e.y };
    }
    return null;
  }

  /**
   * The world anchor for a MACRO event with no being-subject (war/conquest/sack/
   * union/coronation/city): the settlement location if the event names one, else
   * the involved polity's territory centroid. Both come from the read-model
   * (projection-only). Returns null if neither resolves. Render-time only.
   */
  private macroEventPos(e: SimEvent): { x: number; y: number } | null {
    if (e.settlementIds.length > 0) {
      const sid = e.settlementIds[0] as number;
      const s = this.currentModel.settlements.find((q) => q.id === sid);
      if (s !== undefined) return { x: s.x, y: s.y };
    }
    if (e.polityIds.length > 0) {
      const pid = e.polityIds[0] as number;
      const p = this.currentModel.polities.find((q) => q.id === pid && q.radius > 0);
      if (p !== undefined) return { x: p.centroidX, y: p.centroidY };
    }
    return null;
  }

  private resize(): void {
    this.renderer.resize(this.viewport());
  }

  private handleClick(ev: MouseEvent): void {
    // Swallow the click that ends a drag-pan (so panning does not deselect).
    if (this.panMoved) {
      this.panMoved = false;
      return;
    }
    const target = ev.target as HTMLElement | null;
    // Ignore clicks on the top bar / chronicle / drawer / panel chrome.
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
        target.closest('.arcadia-legend') !== null ||
        target.closest('.arcadia-ficha') !== null ||
        target.closest('.arcadia-symbolkey') !== null ||
        target.closest('.arcadia-search') !== null ||
        target.closest('.arcadia-minimap') !== null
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
    this.container.removeEventListener('wheel', this.onWheel);
    this.container.removeEventListener('pointerdown', this.onPointerDown);
    this.container.removeEventListener('pointermove', this.onPointerMove);
    this.container.removeEventListener('pointerup', this.onPointerUp);
    this.container.removeEventListener('pointercancel', this.onPointerUp);
    this.container.removeEventListener('pointerleave', this.onPointerLeave);
    this.controls.dispose();
    this.chronicle.dispose();
    this.biography.dispose();
    this.saga.dispose();
    this.ideologyDrawer.dispose();
    this.nationDrawer.dispose();
    this.settlementDrawer.dispose();
    this.legend.dispose();
    this.ficha.dispose();
    this.symbolKey.dispose();
    this.search.dispose();
    this.minimap.dispose();
    this.tooltip.dispose();
    this.renderer.dispose();
    this.sim.dispose();
  }
}
