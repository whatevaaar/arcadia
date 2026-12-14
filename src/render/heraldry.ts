// Arcadia — shared, pure heraldry drawing (realm shields + clan crests).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// PURE, RENDER-TIME presentation logic (ADR-0004/0016). A single source of truth
// for the heraldic SIGIL catalogue and the composed SHIELD, so both renderers
// (the `datos` Canvas2DRenderer and the active CozyPixelRenderer) draw the same
// emblem for a realm. It takes a canvas context + geometry + emblem params and
// draws; it reads NO sim state and holds NO clock/RNG — the emblem params are the
// deterministic `Banner{hue,accentHue,sigil,division}` already derived in the sim
// (bannerForPolity) and carried on the read-model (RenderPolity). The clan crest
// derivation here mirrors that pure id-hash approach with a distinct hue offset.
//
// Geometry is parameterized (position + size + colors) so call sites choose where
// and how big to draw; nothing here mutates state.

/** The minimal emblem parameters a shield/crest needs. Both the sim `Banner` and
 * the read-model `RenderPolity` satisfy this structurally, so either can be passed. */
export interface HeraldryParams {
  /** Primary (field) hue in [0,360). */
  readonly hue: number;
  /** Secondary (charge/division) hue in [0,360). */
  readonly accentHue: number;
  /** Sigil shape index (taken mod the catalogue size). */
  readonly sigil: number;
  /** Division pattern index (taken mod the division count). */
  readonly division: number;
}

/** The number of distinct sigil shapes the catalogue draws (kept small + legible). */
export const SIGIL_SHAPE_COUNT = 6;
/** The number of shield-division patterns drawn (per fess / per pale / quarterly / plain). */
export const DIVISION_PATTERN_COUNT = 4;

/**
 * Trace a star path on `ctx` (does not fill/stroke). Pure geometry; shared by the
 * star sigil and the capital-star marker. `points` is the number of star points.
 */
export function starPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  points: number,
): void {
  const inner = r * 0.45;
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? r : inner;
    const a = (Math.PI / points) * i - Math.PI / 2;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/**
 * Draw a small sigil CHARGE (a stable shape per index) centered at (x,y), radius
 * `r`, filled with `color`. The shape catalogue is the single source of truth for
 * both renderers. Pure (no clock/RNG); deterministic in the sigil index.
 */
export function drawSigil(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  sigil: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  switch (((sigil % SIGIL_SHAPE_COUNT) + SIGIL_SHAPE_COUNT) % SIGIL_SHAPE_COUNT) {
    case 0: // circle
      ctx.arc(x, y, r, 0, Math.PI * 2);
      break;
    case 1: // diamond
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
      break;
    case 2: // square
      ctx.rect(x - r, y - r, r * 2, r * 2);
      break;
    case 3: // triangle
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y + r);
      ctx.lineTo(x - r, y + r);
      ctx.closePath();
      break;
    case 4: // cross
      ctx.rect(x - r / 3, y - r, (r * 2) / 3, r * 2);
      ctx.rect(x - r, y - r / 3, r * 2, (r * 2) / 3);
      break;
    default: // star
      starPath(ctx, x, y, r, 5);
      break;
  }
  ctx.fill();
}

/**
 * Draw a composed heraldic SHIELD (field + division band + sigil charge + inked
 * border) with its top-left at (left, top) and the given width/height. The sigil
 * sits on the shield's mid-line. Pure drawing from the emblem params — the single
 * source of truth both renderers call, so a realm looks the same everywhere.
 */
export function drawShield(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  w: number,
  h: number,
  params: HeraldryParams,
): void {
  const x = left + w / 2;
  // Shield outline + field.
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(left + w, top);
  ctx.lineTo(left + w, top + h * 0.6);
  ctx.quadraticCurveTo(left + w, top + h, x, top + h);
  ctx.quadraticCurveTo(left, top + h, left, top + h * 0.6);
  ctx.closePath();
  ctx.fillStyle = `hsl(${params.hue.toFixed(0)}, 55%, 42%)`;
  ctx.fill();
  // Division: a band/pale/quarters in the accent hue, chosen by the division index.
  ctx.save();
  ctx.clip();
  ctx.fillStyle = `hsl(${params.accentHue.toFixed(0)}, 60%, 55%)`;
  const division =
    ((params.division % DIVISION_PATTERN_COUNT) + DIVISION_PATTERN_COUNT) % DIVISION_PATTERN_COUNT;
  if (division === 0) {
    ctx.fillRect(left, top + h / 2, w, h); // per fess
  } else if (division === 1) {
    ctx.fillRect(x, top, w, h); // per pale
  } else if (division === 2) {
    ctx.fillRect(left, top, w / 2, h / 2); // quarterly
    ctx.fillRect(x, top + h / 2, w / 2, h / 2);
  } // division 3 → plain field (no band)
  ctx.restore();
  // Sigil charge: a small shape keyed to the sigil index, on the mid-line.
  const chargeColor = `hsl(${params.accentHue.toFixed(0)}, 85%, 78%)`;
  drawSigil(ctx, x, top + h * 0.5, Math.max(2, w * 0.25), params.sigil, chargeColor);
  // Inked shield border.
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** Golden-angle hue step (well-spread, distinguishable), as used across the sim. */
const HUE_GOLDEN_STEP = 137.508;
/** Offset so clan crest hues do not collide with clan FILL / polity banner hues. */
const CREST_HUE_OFFSET = 211;

/**
 * A stable, deterministic heraldry emblem for a CLAN id, mirroring the sim's
 * `bannerForPolity` approach (golden-angle hue + id-hashed sigil/division) but with
 * a distinct hue offset so a clan crest reads apart from its realm's banner. Pure
 * id-hash — no RNG, no clock — so the same clan always gets the same crest (ADR-0002).
 */
export function crestForClan(id: number): HeraldryParams {
  const hue = (CREST_HUE_OFFSET + id * HUE_GOLDEN_STEP) % 360;
  const accentHue = (hue + 150 + ((id * 53) % 60)) % 360;
  const sigil = ((id * 2654435761) >>> 0) % SIGIL_SHAPE_COUNT;
  const division = ((id * 40503) >>> 0) % DIVISION_PATTERN_COUNT;
  return { hue, accentHue, sigil, division };
}
