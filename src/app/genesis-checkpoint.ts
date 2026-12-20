// Storage is a browser boundary, not a simulation responsibility.
import { loadWorld, saveWorld } from '../sim/genesis/world.js';
import type { BeingId, GenesisState } from '../sim/genesis/model.js';
import { MAX_WATCHED } from './observation.js';

export const SAVE_KEY = 'arcadia-genesis-checkpoint-v2';
type CheckpointStorage = Pick<Storage, 'getItem' | 'setItem'>;
export interface ObserverCheckpoint {
  state: GenesisState;
  favorites: Set<BeingId>;
  trackedThread: number | null;
}

export function writeCheckpoint(storage: CheckpointStorage, checkpoint: ObserverCheckpoint): void {
  storage.setItem(SAVE_KEY, saveWorld(checkpoint.state));
  storage.setItem(SAVE_KEY + '-watch', JSON.stringify([...checkpoint.favorites]));
  storage.setItem(SAVE_KEY + '-thread', String(checkpoint.trackedThread ?? ''));
}

/** Load into a candidate before the UI commits it. Invalid preferences do not invalidate the world. */
export function readCheckpoint(storage: CheckpointStorage): ObserverCheckpoint {
  const raw = storage.getItem(SAVE_KEY);
  if (!raw) throw new Error('No checkpoint');
  const state = loadWorld(raw);
  const favorites = new Set<BeingId>();
  let trackedThread: number | null = null;
  try {
    const watched: unknown = JSON.parse(storage.getItem(SAVE_KEY + '-watch') ?? '[]');
    if (Array.isArray(watched))
      for (const id of watched) {
        if (favorites.size === MAX_WATCHED) break;
        if (typeof id === 'number' && state.beings.some((b) => b.id === id)) favorites.add(id);
      }
  } catch {
    // A damaged preference is independent of the authoritative checkpoint.
  }
  try {
    const tracked = Number(storage.getItem(SAVE_KEY + '-thread'));
    if (state.director.threads.some((t) => t.id === tracked)) trackedThread = tracked;
  } catch {
    // Storage implementations can fail on an individual preference read.
  }
  return { state, favorites, trackedThread };
}
