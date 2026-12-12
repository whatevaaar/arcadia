// Arcadia — minimal, data-oriented (Structure-of-Arrays) ECS core.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// Implements ADR-0003: entity handles with generations + free-list, typed-array
// component columns (SoA), bitmask queries, a deterministic system scheduler,
// and a hashable world state (ADR-0002). No DOM/Canvas references live here;
// the sim state is pure data (ADR-0004).

import { Hasher } from './hash.js';
import type { Rng } from './prng.js';

/** Maximum number of distinct component types (fits a 32-bit signature mask). */
export const MAX_COMPONENTS = 32;

/**
 * An entity handle: a slot index plus the generation that was live when the
 * handle was created. A handle is stale once its slot's generation advances
 * (i.e. the entity was destroyed), which {@link World.isAlive} detects.
 */
export interface Entity {
  readonly index: number;
  readonly generation: number;
}

/** The numeric-field kinds a component column may hold (SoA, typed arrays). */
export type FieldType = 'f64' | 'f32' | 'i32' | 'u32' | 'u8';

/** Schema for one component: a name and its numeric fields in declared order. */
export interface ComponentSchema {
  readonly name: string;
  readonly fields: readonly { readonly name: string; readonly type: FieldType }[];
}

/** A registered component: its id (bit position) plus the backing columns. */
interface ComponentStore {
  readonly id: number;
  readonly schema: ComponentSchema;
  /** One typed array per field, each indexed by entity slot. */
  readonly columns: Map<
    string,
    Float64Array | Float32Array | Int32Array | Uint32Array | Uint8Array
  >;
  readonly fieldOrder: readonly string[];
  readonly fieldTypes: ReadonlyMap<string, FieldType>;
}

/** A system is a pure function run once per tick in a fixed, declared order. */
export type System = (world: World, rng: Rng, dt: number) => void;

function makeColumn(type: FieldType, capacity: number) {
  switch (type) {
    case 'f64':
      return new Float64Array(capacity);
    case 'f32':
      return new Float32Array(capacity);
    case 'i32':
      return new Int32Array(capacity);
    case 'u32':
      return new Uint32Array(capacity);
    case 'u8':
      return new Uint8Array(capacity);
  }
}

/**
 * The ECS world. Owns entities, component columns, the entity-to-signature map,
 * the tick counter, and the ordered system schedule. All iteration that affects
 * state is in deterministic (ascending slot index) order (ADR-0002/0003).
 */
export class World {
  private readonly capacity: number;

  /** generations[slot] — bumped on destroy so stale handles are detectable. */
  private readonly generations: Uint32Array;
  /** alive[slot] — 1 if the slot currently holds a live entity. */
  private readonly alive: Uint8Array;
  /** signatures[slot] — bitmask of component ids present on the entity. */
  private readonly signatures: Uint32Array;

  /** Free slot indices available for reuse (LIFO; deterministic given order). */
  private readonly freeList: number[] = [];
  /** Highest slot index ever allocated + 1 (the active scan bound). */
  private highWater = 0;

  private readonly components = new Map<string, ComponentStore>();
  private nextComponentId = 0;

  private readonly systems: { readonly name: string; readonly fn: System }[] = [];

  private tickCount = 0;

  constructor(capacity: number) {
    if (capacity <= 0) throw new Error('World capacity must be positive');
    this.capacity = capacity;
    this.generations = new Uint32Array(capacity);
    this.alive = new Uint8Array(capacity);
    this.signatures = new Uint32Array(capacity);
  }

  /** The number of ticks advanced so far (sim time is ticks, not wall-clock). */
  get tick(): number {
    return this.tickCount;
  }

  /** The maximum number of simultaneously-live entities. */
  get maxEntities(): number {
    return this.capacity;
  }

  // --- Component registration ------------------------------------------------

  /** Register a component type. Must be called before entities use it. */
  registerComponent(schema: ComponentSchema): number {
    if (this.components.has(schema.name)) {
      throw new Error(`Component already registered: ${schema.name}`);
    }
    if (this.nextComponentId >= MAX_COMPONENTS) {
      throw new Error(`Too many components (max ${MAX_COMPONENTS})`);
    }
    const id = this.nextComponentId++;
    const columns = new Map<
      string,
      Float64Array | Float32Array | Int32Array | Uint32Array | Uint8Array
    >();
    const fieldTypes = new Map<string, FieldType>();
    for (const field of schema.fields) {
      columns.set(field.name, makeColumn(field.type, this.capacity));
      fieldTypes.set(field.name, field.type);
    }
    this.components.set(schema.name, {
      id,
      schema,
      columns,
      fieldOrder: schema.fields.map((f) => f.name),
      fieldTypes,
    });
    return id;
  }

  private store(component: string): ComponentStore {
    const store = this.components.get(component);
    if (store === undefined) throw new Error(`Unknown component: ${component}`);
    return store;
  }

  /** The bitmask for a set of component names (for queries). */
  signatureOf(...componentNames: string[]): number {
    let mask = 0;
    for (const name of componentNames) mask |= 1 << this.store(name).id;
    return mask >>> 0;
  }

  // --- Entity lifecycle ------------------------------------------------------

  /** Allocate a new entity, reusing a free slot if available. */
  createEntity(): Entity {
    let index: number;
    const reused = this.freeList.pop();
    if (reused !== undefined) {
      index = reused;
    } else {
      if (this.highWater >= this.capacity) {
        throw new Error(`World is full (capacity ${this.capacity})`);
      }
      index = this.highWater++;
    }
    this.alive[index] = 1;
    this.signatures[index] = 0;
    return { index, generation: this.generations[index] as number };
  }

  /** Destroy an entity; bumps its generation so stale handles are detected. */
  destroyEntity(entity: Entity): void {
    if (!this.isAlive(entity)) return;
    const { index } = entity;
    this.alive[index] = 0;
    this.signatures[index] = 0;
    this.generations[index] = ((this.generations[index] as number) + 1) >>> 0;
    this.freeList.push(index);
  }

  /** Whether a handle still refers to a live entity (generation matches). */
  isAlive(entity: Entity): boolean {
    const { index, generation } = entity;
    if (index < 0 || index >= this.capacity) return false;
    return this.alive[index] === 1 && this.generations[index] === generation;
  }

  /** Attach a component to an entity (sets its signature bit). */
  addComponent(entity: Entity, component: string): void {
    this.assertAlive(entity);
    const store = this.store(component);
    this.signatures[entity.index] = (this.signatures[entity.index] as number) | (1 << store.id);
  }

  /** Whether an entity currently has a component. */
  hasComponent(entity: Entity, component: string): boolean {
    if (!this.isAlive(entity)) return false;
    const store = this.store(component);
    return ((this.signatures[entity.index] as number) & (1 << store.id)) !== 0;
  }

  // --- Field access ----------------------------------------------------------

  /** Read a numeric component field for an entity. */
  get(entity: Entity, component: string, field: string): number {
    this.assertAlive(entity);
    const column = this.store(component).columns.get(field);
    if (column === undefined) throw new Error(`Unknown field ${component}.${field}`);
    return column[entity.index] as number;
  }

  /** Write a numeric component field for an entity. */
  set(entity: Entity, component: string, field: string, value: number): void {
    this.assertAlive(entity);
    const column = this.store(component).columns.get(field);
    if (column === undefined) throw new Error(`Unknown field ${component}.${field}`);
    column[entity.index] = value;
  }

  /**
   * Direct access to a component's backing column for hot bulk loops. Callers
   * must index by entity slot and respect liveness/signature themselves. This
   * is the cache-friendly SoA path (ADR-0003).
   */
  column(
    component: string,
    field: string,
  ): Float64Array | Float32Array | Int32Array | Uint32Array | Uint8Array {
    const column = this.store(component).columns.get(field);
    if (column === undefined) throw new Error(`Unknown field ${component}.${field}`);
    return column;
  }

  /**
   * Read a component field by raw slot index, skipping handle/generation checks.
   * For hot sim loops that already hold a validated slot (ADR-0003 SoA path).
   */
  getFast(component: string, field: string, slot: number): number {
    const column = this.store(component).columns.get(field);
    if (column === undefined) throw new Error(`Unknown field ${component}.${field}`);
    return column[slot] as number;
  }

  /** Write a component field by raw slot index (hot-path counterpart to set). */
  setFast(component: string, field: string, slot: number, value: number): void {
    const column = this.store(component).columns.get(field);
    if (column === undefined) throw new Error(`Unknown field ${component}.${field}`);
    column[slot] = value;
  }

  /** Whether a raw slot currently holds a live entity (no generation check). */
  isSlotAlive(slot: number): boolean {
    if (slot < 0 || slot >= this.capacity) return false;
    return this.alive[slot] === 1;
  }

  /** Whether a raw slot has a component (by name), ignoring generation. */
  slotHasComponent(slot: number, component: string): boolean {
    if (!this.isSlotAlive(slot)) return false;
    const store = this.store(component);
    return ((this.signatures[slot] as number) & (1 << store.id)) !== 0;
  }

  /**
   * Destroy an entity by raw slot (hot-path death). Bumps the generation so
   * stale handles are detected and frees the slot for reuse (deterministic).
   */
  destroySlot(slot: number): void {
    if (!this.isSlotAlive(slot)) return;
    this.alive[slot] = 0;
    this.signatures[slot] = 0;
    this.generations[slot] = ((this.generations[slot] as number) + 1) >>> 0;
    this.freeList.push(slot);
  }

  // --- Queries ---------------------------------------------------------------

  /**
   * Call `fn(entity)` for every live entity whose signature contains all of the
   * given components, in ascending slot order (deterministic, ADR-0002).
   */
  query(componentNames: string[], fn: (entity: Entity) => void): void {
    const mask = this.signatureOf(...componentNames);
    for (let index = 0; index < this.highWater; index++) {
      if (this.alive[index] !== 1) continue;
      if (((this.signatures[index] as number) & mask) !== mask) continue;
      fn({ index, generation: this.generations[index] as number });
    }
  }

  /** Collect matching entities into an array (deterministic order). */
  collect(componentNames: string[]): Entity[] {
    const out: Entity[] = [];
    this.query(componentNames, (e) => out.push(e));
    return out;
  }

  /** The current number of live entities. */
  countLive(): number {
    let n = 0;
    for (let index = 0; index < this.highWater; index++) {
      if (this.alive[index] === 1) n++;
    }
    return n;
  }

  // --- Systems & scheduling --------------------------------------------------

  /** Register a system. Systems run in registration order, every tick. */
  addSystem(name: string, fn: System): void {
    this.systems.push({ name, fn });
  }

  /**
   * Advance the world exactly one fixed tick: run every system in declared
   * order with a forked, per-system RNG sub-stream (ADR-0002), then increment
   * the tick counter. `dt` is the fixed timestep (ADR-0005).
   */
  step(rng: Rng, dt: number): void {
    for (const system of this.systems) {
      // Forking by (system name, tick) gives each system an independent,
      // reproducible stream that does not depend on how many numbers other
      // systems consumed this tick.
      const systemRng = rng.fork(`${system.name}@${this.tickCount}`);
      system.fn(this, systemRng, dt);
    }
    this.tickCount++;
  }

  /**
   * Advance the tick counter by one WITHOUT running the registered systems.
   * Used by worlds that orchestrate their own ordered systems directly (the
   * living world, which forks per-system streams itself) rather than through
   * {@link step}. Sim time is still ticks, never wall-clock (ADR-0005).
   */
  bumpTick(): void {
    this.tickCount++;
  }

  // --- Hashing ---------------------------------------------------------------

  /**
   * A stable digest of the canonical world state: tick count, then, in
   * ascending slot order, each live entity's slot/generation/signature and all
   * of its present component fields in registration order. Dead slots are
   * skipped so free-list reuse does not perturb the hash (ADR-0002).
   */
  hash(): string {
    const hasher = new Hasher();
    this.hashInto(hasher);
    return hasher.digestHex();
  }

  /**
   * Fold the canonical world state into an existing {@link Hasher} and return
   * the intermediate 32-bit digest. Lets a composite world combine the ECS
   * digest with other hashed state (e.g. an event-stream digest) in one chain
   * without double-hashing (ADR-0002).
   */
  hashInto(hasher: Hasher): number {
    hasher.writeUint32(this.tickCount >>> 0);
    hasher.writeUint32(this.countLive() >>> 0);

    // Components in ascending id order for a stable field layout.
    const orderedComponents = [...this.components.values()].sort((a, b) => a.id - b.id);

    for (let index = 0; index < this.highWater; index++) {
      if (this.alive[index] !== 1) continue;
      hasher.writeUint32(index >>> 0);
      hasher.writeUint32((this.generations[index] as number) >>> 0);
      const signature = this.signatures[index] as number;
      hasher.writeUint32(signature >>> 0);
      for (const store of orderedComponents) {
        if ((signature & (1 << store.id)) === 0) continue;
        for (const field of store.fieldOrder) {
          const column = store.columns.get(field);
          if (column === undefined) continue;
          const value = column[index] as number;
          const type = store.fieldTypes.get(field);
          if (type === 'f64') hasher.writeFloat64(value);
          else if (type === 'f32') hasher.writeFloat32(value);
          else hasher.writeUint32(value >>> 0);
        }
      }
    }
    return hasher.digestUint32();
  }

  // --- Internals -------------------------------------------------------------

  private assertAlive(entity: Entity): void {
    if (!this.isAlive(entity)) {
      throw new Error(`Stale/invalid entity handle (index ${entity.index})`);
    }
  }
}
