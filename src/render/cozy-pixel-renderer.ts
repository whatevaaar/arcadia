// Arcadia — the "Mundo" cozy-pixel rendering backend (ADR-0015).
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// A second Renderer implementation (ADR-0004 seam) that draws Arcadia as a cozy,
// charismatic pixel-art terrarium (the chosen art direction, proxied by
// docs/mockups/cozy-pixel.svg). It is purely presentation:
//   - beings are little creatures with eyes and IDLE LIFE (blink + gentle bob),
//     driven by the renderer's OWN real clock (allowed in src/render/** only) —
//     never from sim state, so determinism is untouched (ADR-0002/0004);
//   - legibility language: color = clan, an emblem/ring = faith, size = age,
//     a crown = ruler, a halo = prophet — readable with hundreds on screen;
//   - PERFORMANCE: creature bodies are PRE-RENDERED to offscreen canvases per
//     (clan-hue bucket × size tier × facing) and blitted with drawImage; only
//     the cheap per-being overlays (eyes/blink, crown, ring) are drawn live.
//     This keeps the per-being cost to ~1 drawImage + a few fills → 60fps with
//     hundreds of beings (see the frame-cost note in ADR-0015).
//
// Terrain is painted from the cosmetic, seed-derived terrain map (src/world-
// cosmetic/**), which lives outside the sim and never enters the hashed state.

import type {
  Camera,
  ColorMode,
  PickResult,
  Renderer,
  RenderOverlay,
  Viewport,
} from './renderer.js';
import type { RenderEntity, WorldReadModel } from './read-model.js';
import { DrawKind, ResourceLook } from './read-model.js';
import { lodBandForZoom, LodBand, computeViewBounds, isVisible } from './lod.js';
import { drawRelationLines } from './relation-draw.js';
import { pressureTint, tintToCss } from '../world-cosmetic/pressure-tint.js';
import type { PressureKey } from '../world-cosmetic/pressure-tint.js';
import { buildTerrain } from '../world-cosmetic/terrain.js';
import type { TerrainMap } from '../world-cosmetic/terrain.js';
import { Biome } from '../world-cosmetic/terrain.js';
import {
  BIOME_COLORS,
  SHORE_INK,
  PROP_COLORS,
  CREATURE_INK,
  CREATURE_EYE,
  CREATURE_PUPIL,
  BUILDING,
  BANNER_GOLD,
  BANNER_POLE,
} from '../world-cosmetic/palette.js';
import { archetypeKeyOf } from '../sim/archetype.js';
import { archetypeIcon, needIcon } from './glyphs.js';
import { drawShield } from './heraldry.js';

/** The utility-AI action index for 'flee' (ACTIONS order) — the tremble cue. */
const FLEE_ACTION_ID = 4;

/** Number of hue buckets the creature-body sprite cache is quantised into. */
const HUE_BUCKETS = 24;
/** The pixel grid a creature sprite is authored on (before scaling). The cache
 * keys on 4 size tiers (juvenile, young adult, adult, elder) via `tierOf`. */
const SPRITE_PX = 16;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Find an entity by id in a snapshot, or undefined. */
function findEntity(model: WorldReadModel, id: number): RenderEntity | undefined {
  for (const e of model.entities) {
    if (e.id === id) return e;
  }
  return undefined;
}

/** A cached creature BODY sprite (eyes drawn live so blinking stays cheap). */
interface BodySprite {
  readonly canvas: HTMLCanvasElement;
  /** The authored pixel scale (device px per sprite px) baked into the canvas. */
  readonly px: number;
}

export class CozyPixelRenderer implements Renderer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private viewport: Viewport = { width: 0, height: 0, dpr: 1 };
  private colorMode: ColorMode = 'clan';

  /** The cosmetic terrain for the current world, painted once to an offscreen. */
  private terrain: TerrainMap | null = null;
  private terrainCanvas: HTMLCanvasElement | null = null;
  private terrainSeed = '';

  /** Body-sprite cache keyed by `${hueBucket}:${tier}:${facing}`. */
  private readonly bodyCache = new Map<string, BodySprite>();
  /** The device scale the body cache was built at (rebuild on big zoom change). */
  private cacheScale = 0;

  /** The renderer's own animation clock (real time; render-only, ADR-0004). */
  private startMs = 0;

  setColorMode(mode: ColorMode): void {
    this.colorMode = mode;
  }

  init(container: HTMLElement, viewport: Viewport): void {
    const canvas = document.createElement('canvas');
    canvas.className = 'arcadia-canvas';
    container.appendChild(canvas);
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.startMs = performance.now();
    this.resize(viewport);
  }

  resize(viewport: Viewport): void {
    this.viewport = viewport;
    const canvas = this.canvas;
    if (canvas === null) return;
    canvas.width = Math.max(1, Math.floor(viewport.width * viewport.dpr));
    canvas.height = Math.max(1, Math.floor(viewport.height * viewport.dpr));
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
  }

  drawWorld(
    prev: WorldReadModel,
    current: WorldReadModel,
    camera: Camera,
    alpha: number,
    overlay?: RenderOverlay,
  ): void {
    const ctx = this.ctx;
    if (ctx === null) return;
    const { width, height, dpr } = this.viewport;
    const nowMs = performance.now() - this.startMs;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    const originX = width / 2 - camera.centerX * camera.zoom;
    const originY = height / 2 - camera.centerY * camera.zoom;
    const band = lodBandForZoom(camera.zoom);
    // Cull to the visible world rect (+ a margin so labels/glyphs do not pop).
    const bounds = computeViewBounds(
      camera.centerX,
      camera.centerY,
      camera.zoom,
      width,
      height,
      40,
    );

    // Terrain: build/repaint the offscreen only when the world (seed/size) or the
    // zoom changed; otherwise just blit it. This is the heavy, once-per-world work.
    this.ensureTerrain(current, camera);
    this.blitTerrain(ctx, current, camera, originX, originY);

    // Director's seeded pressure: a cosmetic drought/abundance TINT over terrain.
    if (overlay !== undefined && overlay.pressure !== 'none' && overlay.pressureAmount > 0) {
      this.drawPressureTint(ctx, current, camera, originX, originY, overlay);
    }

    // Ensure the body-sprite cache matches the current device scale.
    this.ensureBodyCache(camera.zoom * dpr);

    // Realms UNDER beings: filled territory + inked banner border + heraldic shield.
    this.drawRealms(ctx, current, camera, originX, originY, band);

    // Resources: recognizable sources that deplete/regrow (culled; thinned at macro).
    if (band !== LodBand.Macro) {
      for (const e of current.entities) {
        if (e.kind !== DrawKind.Resource) continue;
        if (!isVisible(e.x, e.y, e.radius + 8, bounds)) continue;
        this.drawResource(ctx, e, camera, originX, originY, nowMs);
      }
    }

    // On-demand relationship lines UNDER beings (so beings sit on top).
    if (overlay !== undefined && overlay.relationLines.length > 0) {
      drawRelationLines(ctx, overlay.relationLines, camera, originX, originY);
    }

    // Beings: at MACRO zoom draw aggregated DOTS (cheap, legible); nearer draw the
    // cached body blit + live overlays. Sort by y so lower creatures overlap.
    const beings = current.entities.filter(
      (e) => e.kind === DrawKind.Being && isVisible(e.x, e.y, e.radius + 6, bounds),
    );
    if (band === LodBand.Macro) {
      this.drawBeingDots(ctx, beings, camera, originX, originY);
    } else {
      beings.sort((a, b) => a.y - b.y);
      for (const e of beings) {
        const before = findEntity(prev, e.id);
        const x = before === undefined ? e.x : lerp(before.x, e.x, alpha);
        const y = before === undefined ? e.y : lerp(before.y, e.y, alpha);
        this.drawCreature(ctx, e, x, y, camera, originX, originY, nowMs, band);
      }
    }

    // Settlements OVER beings: a camp→aldea→ciudad building cluster + capital flag.
    this.drawSettlements(ctx, current, camera, originX, originY);

    // Ephemeral event/affect/clash glyphs OVER everything (hidden at macro).
    if (overlay !== undefined) {
      overlay.glyphs.draw(ctx, camera, originX, originY, nowMs);
    }
  }

  /** Macro LOD: draw beings as small aggregated dots (clan hue), fast + legible. */
  private drawBeingDots(
    ctx: CanvasRenderingContext2D,
    beings: readonly RenderEntity[],
    camera: Camera,
    originX: number,
    originY: number,
  ): void {
    for (const e of beings) {
      let hue = e.hue;
      if (this.colorMode === 'ideology' && e.ideologyHue >= 0) hue = e.ideologyHue;
      else if (this.colorMode === 'nation' && e.polityHue >= 0) hue = e.polityHue;
      const sx = originX + e.x * camera.zoom;
      const sy = originY + e.y * camera.zoom;
      ctx.fillStyle = `hsl(${hue.toFixed(0)}, 60%, 58%)`;
      ctx.fillRect(sx - 1.5, sy - 1.5, 3, 3);
    }
  }

  /** Composite the cosmetic drought/abundance tint over the world rectangle. */
  private drawPressureTint(
    ctx: CanvasRenderingContext2D,
    model: WorldReadModel,
    camera: Camera,
    originX: number,
    originY: number,
    overlay: RenderOverlay,
  ): void {
    const tint = pressureTint(overlay.pressure as PressureKey, overlay.pressureAmount);
    if (tint.overlay.a <= 0) return;
    ctx.fillStyle = tintToCss(tint);
    ctx.fillRect(originX, originY, model.worldWidth * camera.zoom, model.worldHeight * camera.zoom);
  }

  // --- Terrain --------------------------------------------------------------

  private ensureTerrain(model: WorldReadModel, camera: Camera): void {
    const seed = model.terrainSeed;
    if (
      this.terrain !== null &&
      this.terrainSeed === seed &&
      this.terrain.worldWidth === model.worldWidth &&
      this.terrain.worldHeight === model.worldHeight &&
      this.terrainCanvas !== null &&
      this.terrainZoom === camera.zoom
    ) {
      return;
    }
    if (model.worldWidth <= 0 || model.worldHeight <= 0) return;
    if (this.terrain === null || this.terrainSeed !== seed) {
      this.terrain = buildTerrain(seed, model.worldWidth, model.worldHeight);
      this.terrainSeed = seed;
    }
    this.paintTerrain(camera.zoom);
    this.terrainZoom = camera.zoom;
  }

  private terrainZoom = -1;

  /** Paint the whole biome map (+ props) to an offscreen canvas, once. */
  private paintTerrain(zoom: number): void {
    const terrain = this.terrain;
    if (terrain === null) return;
    const w = Math.max(1, Math.ceil(terrain.worldWidth * zoom));
    const h = Math.max(1, Math.ceil(terrain.worldHeight * zoom));
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const c = off.getContext('2d');
    if (c === null) return;
    c.imageSmoothingEnabled = false;

    const { cols, rows, cell, biomes, elevation } = terrain;
    const cw = (cell * w) / terrain.worldWidth;
    const ch = (cell * h) / terrain.worldHeight;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const biome = biomes[r * cols + col] as Biome;
        const e = elevation[r * cols + col] as number;
        const [base, hi] = BIOME_COLORS[biome];
        // Blend base→highlight by elevation for a painted, non-flat fill.
        c.fillStyle = e > 0.55 ? hi : base;
        c.fillRect(Math.floor(col * cw), Math.floor(r * ch), Math.ceil(cw) + 1, Math.ceil(ch) + 1);
      }
    }

    // Shoreline ink: where a land cell borders water, draw a soft edge.
    c.fillStyle = SHORE_INK;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        if ((biomes[r * cols + col] as Biome) === Biome.Water) continue;
        const neighbourWater =
          (col > 0 && biomes[r * cols + col - 1] === Biome.Water) ||
          (col < cols - 1 && biomes[r * cols + col + 1] === Biome.Water) ||
          (r > 0 && biomes[(r - 1) * cols + col] === Biome.Water) ||
          (r < rows - 1 && biomes[(r + 1) * cols + col] === Biome.Water);
        if (neighbourWater) {
          c.globalAlpha = 0.5;
          c.fillRect(Math.floor(col * cw), Math.floor(r * ch), Math.ceil(cw), Math.ceil(ch));
          c.globalAlpha = 1;
        }
      }
    }

    // Props: trees, rocks, reeds, flowers — small, charming, seeded.
    for (const p of terrain.props) {
      this.paintProp(c, p.x * zoom, p.y * zoom, p.kind, p.scale * zoom);
    }

    this.terrainCanvas = off;
  }

  private paintProp(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    kind: number,
    scale: number,
  ): void {
    const s = Math.max(2, scale * 4);
    if (kind === 0) {
      // Tree: trunk + layered canopy.
      c.fillStyle = PROP_COLORS.treeTrunk;
      c.fillRect(x - s * 0.12, y - s * 0.1, s * 0.24, s * 0.5);
      c.fillStyle = PROP_COLORS.treeLeafA;
      c.fillRect(x - s * 0.5, y - s * 0.7, s, s * 0.6);
      c.fillStyle = PROP_COLORS.treeLeafB;
      c.fillRect(x - s * 0.4, y - s, s * 0.8, s * 0.42);
      c.fillStyle = PROP_COLORS.treeLeafHi;
      c.fillRect(x - s * 0.22, y - s * 0.95, s * 0.22, s * 0.18);
    } else if (kind === 1) {
      // Rock: base + highlight.
      c.fillStyle = PROP_COLORS.rockBase;
      c.fillRect(x - s * 0.4, y - s * 0.3, s * 0.8, s * 0.5);
      c.fillStyle = PROP_COLORS.rockHi;
      c.fillRect(x - s * 0.3, y - s * 0.3, s * 0.3, s * 0.2);
    } else if (kind === 2) {
      // Reed/grass tuft.
      c.fillStyle = PROP_COLORS.reed;
      c.fillRect(x - s * 0.06, y - s * 0.5, s * 0.12, s * 0.5);
      c.fillRect(x - s * 0.26, y - s * 0.38, s * 0.12, s * 0.38);
      c.fillRect(x + s * 0.14, y - s * 0.42, s * 0.12, s * 0.42);
    } else {
      // Flower: stem + blossom.
      c.fillStyle = PROP_COLORS.reed;
      c.fillRect(x - s * 0.05, y - s * 0.3, s * 0.1, s * 0.3);
      c.fillStyle = PROP_COLORS.flowerA;
      c.fillRect(x - s * 0.16, y - s * 0.44, s * 0.32, s * 0.18);
      c.fillStyle = PROP_COLORS.flowerB;
      c.fillRect(x - s * 0.06, y - s * 0.4, s * 0.12, s * 0.1);
    }
  }

  private blitTerrain(
    ctx: CanvasRenderingContext2D,
    model: WorldReadModel,
    camera: Camera,
    originX: number,
    originY: number,
  ): void {
    const off = this.terrainCanvas;
    if (off === null) {
      // No terrain yet: fill a neutral meadow so the frame is never blank.
      ctx.fillStyle = BIOME_COLORS[Biome.Meadow][0];
      ctx.fillRect(0, 0, this.viewport.width, this.viewport.height);
      return;
    }
    // Backdrop (water tone) outside the world rectangle so panning looks clean.
    ctx.fillStyle = BIOME_COLORS[Biome.Water][0];
    ctx.fillRect(0, 0, this.viewport.width, this.viewport.height);
    ctx.drawImage(
      off,
      originX,
      originY,
      model.worldWidth * camera.zoom,
      model.worldHeight * camera.zoom,
    );
  }

  // --- Creature body sprite cache -------------------------------------------

  private ensureBodyCache(deviceScale: number): void {
    // Rebuild only when the device scale moves enough to matter (keeps sprites
    // crisp without rebuilding every frame). Quantise to a step.
    const step = Math.max(1, Math.round(deviceScale * 2));
    if (step === this.cacheScale && this.bodyCache.size > 0) return;
    this.cacheScale = step;
    this.bodyCache.clear();
  }

  private bodyKey(hueBucket: number, tier: number, facing: number): string {
    return `${hueBucket}:${tier}:${facing}`;
  }

  /** Get (or lazily build) the cached body sprite for a creature's bucket. */
  private getBody(hue: number, tier: number, facing: number): BodySprite {
    const hueBucket = Math.floor(((hue % 360) / 360) * HUE_BUCKETS) % HUE_BUCKETS;
    const key = this.bodyKey(hueBucket, tier, facing);
    const cached = this.bodyCache.get(key);
    if (cached !== undefined) return cached;
    const sprite = this.buildBody(hueBucket, tier, facing);
    this.bodyCache.set(key, sprite);
    return sprite;
  }

  /** Render a creature body (no eyes) to an offscreen canvas. */
  private buildBody(hueBucket: number, tier: number, facing: number): BodySprite {
    // Device px per authored sprite px; derived from the cache scale so blits are
    // crisp. Bounded so elders are not enormous.
    const px = Math.max(1.5, this.cacheScale / 2) * (0.7 + tier * 0.14);
    const size = Math.ceil(SPRITE_PX * px);
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const c = off.getContext('2d');
    if (c === null) return { canvas: off, px };
    c.imageSmoothingEnabled = false;

    const hue = (hueBucket / HUE_BUCKETS) * 360;
    const body = `hsl(${hue.toFixed(0)}, 62%, 58%)`;
    const bodyShade = `hsl(${hue.toFixed(0)}, 55%, 46%)`;
    const bodyHi = `hsl(${hue.toFixed(0)}, 70%, 70%)`;

    // A tiny helper to fill authored-pixel rects.
    const rect = (sx: number, sy: number, sw: number, sh: number, color: string): void => {
      c.fillStyle = color;
      c.fillRect(Math.round(sx * px), Math.round(sy * px), Math.ceil(sw * px), Math.ceil(sh * px));
    };

    // Authored on a 16x16 grid (mirrors the mockup's #critter, scaled up):
    // a rounded blob body with little feet and a soft top. Facing flips X by
    // drawing feet/eyes offset; the body itself is symmetric.
    // Shadow.
    rect(3, 13, 10, 1.4, 'rgba(0,0,0,0.18)');
    // Feet.
    rect(4, 12.6, 2.4, 2.2, CREATURE_INK);
    rect(9.2, 12.6, 2.4, 2.2, CREATURE_INK);
    // Body.
    rect(3, 5, 10, 8, body);
    rect(2, 6, 1.2, 6, body);
    rect(12.8, 6, 1.2, 6, body);
    rect(4, 4, 8, 1.4, body);
    // Shade on the lower/right for volume.
    rect(3, 11, 10, 2, bodyShade);
    rect(11, 5, 2, 7, bodyShade);
    // Highlight sheen on upper-left.
    rect(4, 5, 3, 1.4, bodyHi);
    // A soft cheek on the facing side.
    const cheekX = facing < 0 ? 4 : 9;
    rect(cheekX, 9, 2, 1.4, `hsl(${hue.toFixed(0)}, 70%, 66%)`);

    return { canvas: off, px };
  }

  /** Map a being's age to a size tier (0=juvenile … 3=elder). */
  private tierOf(e: RenderEntity): number {
    if (e.juvenile) return 0;
    if (e.ageFrac < 0.4) return 1;
    if (e.ageFrac < 0.75) return 2;
    return 3;
  }

  // --- Creatures ------------------------------------------------------------

  private drawCreature(
    ctx: CanvasRenderingContext2D,
    e: RenderEntity,
    worldX: number,
    worldY: number,
    camera: Camera,
    originX: number,
    originY: number,
    nowMs: number,
    band: LodBand,
  ): void {
    const sx = originX + worldX * camera.zoom;
    const sy = originY + worldY * camera.zoom;

    // Idle life (render-only): a gentle vertical bob + breathe, keyed to a
    // per-being phase so the crowd does not pulse in unison. Uses the renderer's
    // own clock (never sim state), so determinism is untouched.
    const phase = e.id * 0.613;
    const t = nowMs * 0.004;
    const bob = Math.sin(t + phase) * 0.9;
    const breathe = 1 + Math.sin(t * 1.3 + phase) * 0.05;

    // Affect micro-animation (render-only): a FLEEING being TREMBLES (fast x
    // jitter); an aggressive being mid-conflict gets a red FLASH overlay. Read
    // from the projected action/aggression — never sim state (ADR-0016).
    const fleeing = e.actionId === FLEE_ACTION_ID;
    const tremble = fleeing ? Math.sin(nowMs * 0.05 + phase) * 2.2 : 0;

    // Fill hue follows the color-by mode (clan default; faith/realm tints).
    let hue = e.hue;
    if (this.colorMode === 'ideology' && e.ideologyHue >= 0) hue = e.ideologyHue;
    else if (this.colorMode === 'nation' && e.polityHue >= 0) hue = e.polityHue;

    const tier = this.tierOf(e);
    const body = this.getBody(hue, tier, e.facing);
    // Draw size in screen px: the authored 16px sprite scaled to the being radius.
    const drawSize = Math.max(8, e.radius * camera.zoom * 3.2 * breathe);
    const half = drawSize / 2;
    const topY = sy - half + bob;
    const bodyX = sx - half + tremble;

    // Dim unhealthy beings slightly (vitality = health).
    ctx.globalAlpha = 0.55 + e.vitality * 0.45;
    ctx.drawImage(body.canvas, bodyX, topY, drawSize, drawSize);
    ctx.globalAlpha = 1;

    // Aggression flash: a fierce being flares red on a fast cadence (conflict cue).
    if (e.aggression >= 0.72) {
      const flash = 0.5 + 0.5 * Math.sin(nowMs * 0.012 + phase);
      ctx.globalAlpha = 0.22 * flash * (e.aggression - 0.72) * 3.5;
      ctx.fillStyle = '#ff5a46';
      ctx.fillRect(bodyX, topY, drawSize, drawSize);
      ctx.globalAlpha = 1;
    }

    // Eyes + blink (live, cheap): blink closes briefly on a per-being cadence.
    const blinkCycle = (nowMs * 0.001 + phase) % 3.2;
    const blinking = blinkCycle < 0.12;
    this.drawEyes(ctx, sx + tremble, topY, drawSize, e.facing, blinking);

    // Archetype badge: a tiny faint glyph at the foot of a characterful being,
    // only when near enough to read (Detail band), so the crowd stays clean.
    if (band === LodBand.Detail && e.archetype >= 0 && drawSize >= 16) {
      this.drawArchetypeBadge(ctx, sx + tremble, topY + drawSize, drawSize, e.archetype);
    }

    // Dominant-need badge (Wave 4 Tier 0): a persistent "what this creature wants"
    // pictograph in a small pill above the head, in the Detail band only (same
    // gating spirit as the archetype badge). Reads the projected dominantNeed — a
    // read-only derivation of existing need columns, never sim state (ADR-0016).
    if (band === LodBand.Detail && e.dominantNeed >= 0 && drawSize >= 16) {
      this.drawNeedBadge(ctx, sx + tremble, topY - drawSize * 0.18, drawSize, e.dominantNeed);
    }

    // Faith emblem: a small mark above the head in the ideology hue (an emblem,
    // not just a ring — the mockup's "faith hat"). Keeps clan fill as the primary.
    if (e.ideologyHue >= 0 && this.colorMode !== 'ideology') {
      this.drawFaithMark(ctx, sx + tremble, topY + drawSize * 0.08, drawSize, e.ideologyHue);
    }

    // Prophet halo.
    if (e.isProphet) {
      ctx.beginPath();
      ctx.arc(sx, topY + drawSize * 0.12, drawSize * 0.5, Math.PI, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 236, 150, 0.9)';
      ctx.lineWidth = Math.max(1, drawSize * 0.05);
      ctx.stroke();
    }

    // Ruler crown (the mockup's little gold crown).
    if (e.isRuler) {
      this.drawCrown(ctx, sx, topY + drawSize * 0.02, drawSize);
    }

    // Sticky PROTAGONIST (Wave 4 Tier 0): a persistent, warmer, pulsing double
    // ring so the one life the camera follows is unmistakable across cadences —
    // distinct from the transient Director highlight. Presentation-only.
    if (e.isProtagonist) {
      const pulse = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(nowMs * 0.005 + phase));
      ctx.beginPath();
      ctx.arc(sx, sy + bob, half + 5, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 206, 110, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy + bob, half + 2, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 236, 180, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // A small anchoring pip above the head marks "this is your person".
      ctx.fillStyle = `rgba(255, 206, 110, ${pulse.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, topY - drawSize * 0.12, Math.max(1.5, drawSize * 0.07), 0, Math.PI * 2);
      ctx.fill();
    } else if (e.highlighted) {
      // Director focus: a soft selection ring so the featured being pops.
      ctx.beginPath();
      ctx.arc(sx, sy + bob, half + 3, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(92, 200, 255, 0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  private drawEyes(
    ctx: CanvasRenderingContext2D,
    sx: number,
    topY: number,
    size: number,
    facing: number,
    blinking: boolean,
  ): void {
    const eyeY = topY + size * 0.42;
    const dx = size * 0.16;
    const eyeW = Math.max(2, size * 0.12);
    const eyeH = Math.max(2, size * (blinking ? 0.03 : 0.14));
    const look = facing < 0 ? -eyeW * 0.18 : eyeW * 0.18;
    for (const ex of [sx - dx, sx + dx]) {
      ctx.fillStyle = CREATURE_EYE;
      ctx.fillRect(ex - eyeW / 2, eyeY - eyeH / 2, eyeW, eyeH);
      if (!blinking) {
        ctx.fillStyle = CREATURE_PUPIL;
        ctx.fillRect(ex - eyeW * 0.22 + look, eyeY - eyeH * 0.3, eyeW * 0.44, eyeH * 0.6);
      }
    }
  }

  private drawFaithMark(
    ctx: CanvasRenderingContext2D,
    sx: number,
    topY: number,
    size: number,
    ideologyHue: number,
  ): void {
    // A small banded cap in the faith hue, sitting just above the head.
    const w = size * 0.42;
    const h = size * 0.14;
    ctx.fillStyle = `hsl(${ideologyHue.toFixed(0)}, 70%, 55%)`;
    ctx.fillRect(sx - w / 2, topY - h, w, h);
    ctx.fillStyle = `hsl(${ideologyHue.toFixed(0)}, 85%, 72%)`;
    ctx.fillRect(sx - w / 2, topY - h, w, h * 0.4);
  }

  /** A tiny faint archetype glyph at the foot of a characterful being (badge). */
  private drawArchetypeBadge(
    ctx: CanvasRenderingContext2D,
    sx: number,
    footY: number,
    size: number,
    archetype: number,
  ): void {
    const icon = archetypeIcon(archetypeKeyOf(archetype));
    if (icon === '•') return; // skip the "everyperson" placeholder (keeps it clean)
    ctx.globalAlpha = 0.65;
    ctx.fillStyle = 'rgba(20, 16, 24, 0.85)';
    ctx.font = `${Math.max(7, size * 0.3).toFixed(0)}px 'Segoe UI Symbol', system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(icon, sx, footY - size * 0.08);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
  }

  /** A persistent dominant-need pictograph in a dark pill above the head, so a
   * viewer reads "what this creature wants" at a glance (Detail band only). The
   * pill gives contrast over any terrain; the icon is a universal pictograph. */
  private drawNeedBadge(
    ctx: CanvasRenderingContext2D,
    sx: number,
    topY: number,
    size: number,
    dominantNeed: number,
  ): void {
    const icon = needIcon(dominantNeed);
    if (icon === '') return;
    const fontPx = Math.max(9, size * 0.34);
    const padX = fontPx * 0.4;
    const padY = fontPx * 0.18;
    ctx.font = `${fontPx.toFixed(0)}px 'Segoe UI Symbol', 'Segoe UI Emoji', system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const halfW = fontPx * 0.5 + padX;
    const halfH = fontPx * 0.5 + padY;
    const cy = topY - halfH;
    // Pill/halo background for legibility over any terrain.
    ctx.fillStyle = 'rgba(16, 12, 20, 0.62)';
    this.roundRect(ctx, sx - halfW, cy - halfH, halfW * 2, halfH * 2, halfH);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 246, 232, 0.96)';
    ctx.fillText(icon, sx, cy);
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
  }

  /** Trace a rounded rectangle path (does not fill/stroke). */
  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  private drawCrown(ctx: CanvasRenderingContext2D, sx: number, topY: number, size: number): void {
    const w = size * 0.4;
    const h = size * 0.22;
    const left = sx - w / 2;
    const base = topY;
    ctx.fillStyle = BANNER_GOLD;
    ctx.beginPath();
    ctx.moveTo(left, base);
    ctx.lineTo(left, base - h);
    ctx.lineTo(left + w * 0.25, base - h * 0.4);
    ctx.lineTo(left + w * 0.5, base - h);
    ctx.lineTo(left + w * 0.75, base - h * 0.4);
    ctx.lineTo(left + w, base - h);
    ctx.lineTo(left + w, base);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 80, 10, 0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // --- Resources ------------------------------------------------------------

  private drawResource(
    ctx: CanvasRenderingContext2D,
    e: RenderEntity,
    camera: Camera,
    originX: number,
    originY: number,
    nowMs: number,
  ): void {
    const sx = originX + e.x * camera.zoom;
    const sy = originY + e.y * camera.zoom;
    const s = Math.max(6, e.radius * camera.zoom * 2.4);
    const fill = e.vitality; // 0 depleted → 1 full; drives how much is shown.
    const look = e.resourceLook as ResourceLook;
    if (look === ResourceLook.Water) {
      this.drawWaterSource(ctx, sx, sy, s, fill, nowMs, e.id);
    } else if (look === ResourceLook.Grain) {
      this.drawGrain(ctx, sx, sy, s, fill);
    } else {
      this.drawBerryBush(ctx, sx, sy, s, fill);
    }
  }

  /** A berry bush: leafy mound whose visible berries thin out as it depletes. */
  private drawBerryBush(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    s: number,
    fill: number,
  ): void {
    ctx.fillStyle = '#2f6e38';
    ctx.fillRect(sx - s * 0.5, sy + s * 0.18, s, s * 0.14);
    ctx.fillStyle = '#4e9b54';
    ctx.fillRect(sx - s * 0.5, sy - s * 0.2, s, s * 0.42);
    ctx.fillStyle = '#5bbd63';
    ctx.fillRect(sx - s * 0.42, sy - s * 0.34, s * 0.84, s * 0.2);
    // Berries: up to 5, revealed in proportion to fill (depletion reads clearly).
    const berries = Math.round(fill * 5);
    const spots: [number, number][] = [
      [-0.28, -0.1],
      [0.14, -0.2],
      [0.3, 0.02],
      [-0.08, 0.1],
      [0.0, -0.05],
    ];
    ctx.fillStyle = '#e23b4e';
    for (let i = 0; i < berries; i++) {
      const [bx, by] = spots[i] as [number, number];
      ctx.fillRect(sx + bx * s, sy + by * s, Math.max(1.5, s * 0.1), Math.max(1.5, s * 0.1));
    }
  }

  /** A grain patch: stalks whose height/visible count falls as it depletes. */
  private drawGrain(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    s: number,
    fill: number,
  ): void {
    const stalks = 4;
    const grown = Math.max(0.15, fill);
    for (let i = 0; i < stalks; i++) {
      const gx = sx + (i - (stalks - 1) / 2) * s * 0.22;
      const hgt = s * 0.7 * grown;
      ctx.fillStyle = '#e6b84e';
      ctx.fillRect(gx - s * 0.03, sy + s * 0.2 - hgt, Math.max(1.5, s * 0.06), hgt);
      // Head.
      ctx.fillStyle = fill > 0.3 ? '#f7dd8a' : '#c9a85a';
      ctx.fillRect(gx - s * 0.07, sy + s * 0.2 - hgt - s * 0.08, Math.max(2, s * 0.14), s * 0.1);
    }
  }

  /** A watering hole: a little pond that ripples; shrinks as it depletes. */
  private drawWaterSource(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    s: number,
    fill: number,
    nowMs: number,
    id: number,
  ): void {
    const r = s * (0.35 + fill * 0.25);
    ctx.fillStyle = '#3f86bd';
    ctx.beginPath();
    ctx.ellipse(sx, sy, r, r * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6fb6e6';
    ctx.beginPath();
    ctx.ellipse(sx, sy - r * 0.1, r * 0.72, r * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
    // A ripple glint (render-only animation).
    const glint = 0.5 + 0.5 * Math.sin(nowMs * 0.003 + id);
    ctx.fillStyle = `rgba(255,255,255,${(0.25 * glint).toFixed(2)})`;
    ctx.fillRect(sx - r * 0.3, sy - r * 0.2, r * 0.4, Math.max(1, r * 0.08));
  }

  // --- Realms (filled territory + banner border + capital) ------------------

  private drawRealms(
    ctx: CanvasRenderingContext2D,
    model: WorldReadModel,
    camera: Camera,
    originX: number,
    originY: number,
    band: LodBand,
  ): void {
    for (const p of model.polities) {
      if (p.radius <= 0) continue;
      const cx = originX + p.centroidX * camera.zoom;
      const cy = originY + p.centroidY * camera.zoom;
      const r = Math.max(16, p.radius * camera.zoom);
      // Filled region (soft banner-hued wash).
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${p.hue.toFixed(0)}, 55%, 52%, 0.12)`;
      ctx.fill();
      // Inked banner border (a bolder, hand-drawn-feeling outline; dashed at war).
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = p.atWar
        ? `hsla(${p.hue.toFixed(0)}, 80%, 48%, 0.95)`
        : `hsla(${p.hue.toFixed(0)}, 60%, 40%, 0.7)`;
      ctx.lineWidth = p.atWar ? 3.5 : 2.5;
      ctx.setLineDash(p.atWar ? [7, 5] : []);
      ctx.stroke();
      ctx.setLineDash([]);
      // Realm name, inked above the territory.
      ctx.fillStyle = `hsl(${p.hue.toFixed(0)}, 55%, 32%)`;
      ctx.font = '700 12px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(p.name.toUpperCase(), cx, cy - r - 4);
      ctx.textAlign = 'start';
      ctx.textBaseline = 'alphabetic';
      // Heraldic shield beside the realm name (Wave 4 Tier 0): the deterministic
      // Banner{hue,accentHue,sigil,division} already in the read-model, drawn via the
      // shared pure heraldry helper so it matches the `datos` view. Skipped at Macro
      // zoom so the overview stays clean; scaled mildly with zoom for legibility.
      if (band !== LodBand.Macro) {
        const w = Math.max(14, Math.min(26, 16 * camera.zoom));
        const h = w * 1.25;
        drawShield(ctx, cx - w / 2, cy - r - 6 - h, w, h, p);
      }
    }
  }

  // --- Settlements (camp → aldea → ciudad building cluster + flag) -----------

  private drawSettlements(
    ctx: CanvasRenderingContext2D,
    model: WorldReadModel,
    camera: Camera,
    originX: number,
    originY: number,
  ): void {
    for (const s of model.settlements) {
      const x = originX + s.x * camera.zoom;
      const y = originY + s.y * camera.zoom;
      const unit = Math.max(6, camera.zoom * 10);
      // Ground patch under the cluster.
      ctx.fillStyle = 'rgba(202, 168, 106, 0.4)';
      ctx.beginPath();
      ctx.ellipse(x, y, unit * (1 + s.tier), unit * 0.55 * (1 + s.tier * 0.6), 0, 0, Math.PI * 2);
      ctx.fill();

      const sacked = s.sacked;
      const count = s.tier === 0 ? 1 : s.tier === 1 ? 3 : 5;
      // Deterministic-ish building layout around the center (presentation only).
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + s.id * 0.7;
        const rad = i === 0 ? 0 : unit * (0.6 + (i % 2) * 0.5);
        const bx = x + Math.cos(ang) * rad;
        const by = y + Math.sin(ang) * rad;
        this.drawBuilding(ctx, bx, by, unit * (s.tier === 0 ? 0.8 : 1), sacked);
      }

      // Capital/city flag for aldea+ (the mockup's banner on a pole).
      if (s.tier >= 1) {
        this.drawFlag(ctx, x, y - unit * 1.1, unit);
        ctx.fillStyle = sacked ? '#e0556a' : 'rgba(40, 32, 26, 0.9)';
        ctx.font = '600 10px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(s.name, x, y + unit * 0.9);
        ctx.textAlign = 'start';
        ctx.textBaseline = 'alphabetic';
      }
    }
  }

  private drawBuilding(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    unit: number,
    sacked: boolean,
  ): void {
    const w = unit * 0.9;
    const h = unit * 0.8;
    const left = x - w / 2;
    const top = y - h;
    // Wall.
    ctx.fillStyle = sacked ? '#7a6a58' : BUILDING.wall;
    ctx.fillRect(left, top + h * 0.4, w, h * 0.6);
    ctx.fillStyle = sacked ? '#5c4f42' : BUILDING.wallShade;
    ctx.fillRect(left, top + h * 0.85, w, h * 0.15);
    // Roof.
    ctx.fillStyle = sacked ? '#3a2b22' : BUILDING.roofA;
    ctx.beginPath();
    ctx.moveTo(left - w * 0.1, top + h * 0.45);
    ctx.lineTo(x, top);
    ctx.lineTo(left + w * 1.1, top + h * 0.45);
    ctx.closePath();
    ctx.fill();
    // Door.
    ctx.fillStyle = BUILDING.door;
    ctx.fillRect(x - w * 0.12, top + h * 0.62, w * 0.24, h * 0.38);
    // A little smoke-stain / fire glow when sacked.
    if (sacked) {
      ctx.fillStyle = 'rgba(235, 120, 60, 0.5)';
      ctx.fillRect(left, top, w, h * 0.3);
    }
  }

  private drawFlag(ctx: CanvasRenderingContext2D, x: number, y: number, unit: number): void {
    const poleH = unit * 1.3;
    ctx.fillStyle = BANNER_POLE;
    ctx.fillRect(x - unit * 0.05, y - poleH, Math.max(1.5, unit * 0.1), poleH);
    ctx.fillStyle = '#d23a4e';
    ctx.beginPath();
    ctx.moveTo(x, y - poleH);
    ctx.lineTo(x + unit * 0.7, y - poleH + unit * 0.22);
    ctx.lineTo(x, y - poleH + unit * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = BANNER_GOLD;
    ctx.fillRect(x + unit * 0.12, y - poleH + unit * 0.12, unit * 0.14, unit * 0.14);
  }

  // --- Picking (same world→screen math as the body blit) --------------------

  pick(
    screenX: number,
    screenY: number,
    current: WorldReadModel,
    camera: Camera,
  ): PickResult | null {
    const { width, height } = this.viewport;
    const originX = width / 2 - camera.centerX * camera.zoom;
    const originY = height / 2 - camera.centerY * camera.zoom;
    let best: { id: number; dist2: number } | null = null;
    for (const e of current.entities) {
      if (e.kind !== DrawKind.Being) continue;
      const ex = originX + e.x * camera.zoom;
      const ey = originY + e.y * camera.zoom;
      const r = Math.max(8, e.radius * camera.zoom * 1.8);
      const dx = ex - screenX;
      const dy = ey - screenY;
      const dist2 = dx * dx + dy * dy;
      if (dist2 <= r * r && (best === null || dist2 < best.dist2)) {
        best = { id: e.id, dist2 };
      }
    }
    return best === null ? null : { entityId: best.id };
  }

  dispose(): void {
    const canvas = this.canvas;
    if (canvas !== null && canvas.parentElement !== null) {
      canvas.parentElement.removeChild(canvas);
    }
    this.canvas = null;
    this.ctx = null;
    this.terrain = null;
    this.terrainCanvas = null;
    this.bodyCache.clear();
  }
}
