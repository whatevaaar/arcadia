// Arcadia — Phase 1 ("Vida") component schemas (data-oriented SoA, ADR-0003).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Beings and resource nodes are both ECS entities distinguished by their
// components. All hot numeric state lives in typed-array columns so full-
// population scans (needs, utility-AI, aging) and the world hash stay cheap and
// deterministic (ADR-0002/0003). Variable-length per-being data (name, memory,
// lineage) is kept in side tables keyed by entity slot in world.ts, not here,
// because the ECS columns are purely numeric.

import type { ComponentSchema } from '../engine/ecs.js';
import { GENE_KEYS, NEED_KEYS } from './genes.js';
import { BELIEF_AXES } from './beliefs-axes.js';

/** World-space position (hot numeric data -> Float64Array columns). */
export const POSITION: ComponentSchema = {
  name: 'position',
  fields: [
    { name: 'x', type: 'f64' },
    { name: 'y', type: 'f64' },
  ],
};

/** World-space velocity (world units per second). */
export const VELOCITY: ComponentSchema = {
  name: 'velocity',
  fields: [
    { name: 'vx', type: 'f64' },
    { name: 'vy', type: 'f64' },
  ],
};

/**
 * The gene vector, one f64 field per gene in GENE_KEYS order. Genes are
 * heritable and constant for a being's life (set at birth from parents +
 * seeded mutation).
 */
export const GENES: ComponentSchema = {
  name: 'genes',
  fields: GENE_KEYS.map((name) => ({ name, type: 'f64' as const })),
};

/**
 * The need/drive vector, one f64 field per need in NEED_KEYS order. Needs rise
 * and fall each tick and drive the utility-AI action selection.
 */
export const NEEDS: ComponentSchema = {
  name: 'needs',
  fields: NEED_KEYS.map((name) => ({ name, type: 'f64' as const })),
};

/**
 * Per-being life state: age and lifespan (in ticks), health [0,1], the current
 * action id (for render/debug + chronicle), a heading (radians) for smooth
 * wander, a reproduction cooldown timer, the culture id, and the being's HOME
 * anchor (homeX/homeY) — its birthplace (Slice 2a, ADR-0017). The home anchor is
 * a leash point: a utility term pulls a being toward it, scaled by temperament
 * (high belonging + low curiosity → hogareño; high curiosity/ambition → roamer).
 * It is updated when a being settles into a new clan territory far from home.
 */
export const LIFE: ComponentSchema = {
  name: 'life',
  fields: [
    { name: 'age', type: 'f64' },
    { name: 'lifespan', type: 'f64' },
    { name: 'health', type: 'f64' },
    { name: 'action', type: 'u32' },
    { name: 'heading', type: 'f64' },
    { name: 'reproCooldown', type: 'f64' },
    { name: 'culture', type: 'u32' },
    { name: 'sex', type: 'u32' },
    { name: 'homeX', type: 'f64' },
    { name: 'homeY', type: 'f64' },
  ],
};

/**
 * The belief vector (Phase 3, ADR-0013): one f64 field per axis in BELIEF_AXES
 * order, each in [0,1] where the named pole is high, plus a `conviction` (zeal)
 * scalar in [0,1]. Beliefs are LEARNED/TRANSMITTED (not immutable like genes):
 * they are set at birth from a soft parental prior + drift and then drift via
 * Deffuant–Weisbuch transmission. Conviction is gene-influenced (piety/ambition)
 * and modulates how strongly a being holds and pushes its beliefs.
 */
export const BELIEF: ComponentSchema = {
  name: 'belief',
  fields: [
    ...BELIEF_AXES.map((name) => ({ name, type: 'f64' as const })),
    { name: 'conviction', type: 'f64' as const },
  ],
};

/**
 * A food resource node: current stored food and its maximum (so nodes of
 * different richness are possible). Resources deplete when eaten and regrow
 * logistically toward their max each tick.
 */
export const RESOURCE: ComponentSchema = {
  name: 'resource',
  fields: [
    { name: 'food', type: 'f64' },
    { name: 'max', type: 'f64' },
  ],
};

/**
 * Minimal visual attributes for the renderer projection. `kind` distinguishes a
 * being (0) from a resource node (1) so the read-model can tag drawables.
 */
export const VISUAL: ComponentSchema = {
  name: 'visual',
  fields: [
    { name: 'radius', type: 'f64' },
    { name: 'hue', type: 'f64' },
    { name: 'kind', type: 'u32' },
  ],
};
