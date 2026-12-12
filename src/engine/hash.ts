// Arcadia — deterministic hashing utilities for world-state digests.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// FNV-1a over 32-bit words. Used to produce stable `hashWorld` digests for the
// determinism regression tests (ADR-0002). Uses only bit-exact integer ops.

const FNV_OFFSET_BASIS = 2166136261;
const FNV_PRIME = 16777619;

/** A streaming FNV-1a 32-bit hasher. */
export class Hasher {
  private h = FNV_OFFSET_BASIS;

  /** Mix in a single 32-bit value. */
  writeUint32(value: number): this {
    let h = this.h;
    h ^= value & 0xff;
    h = Math.imul(h, FNV_PRIME);
    h ^= (value >>> 8) & 0xff;
    h = Math.imul(h, FNV_PRIME);
    h ^= (value >>> 16) & 0xff;
    h = Math.imul(h, FNV_PRIME);
    h ^= (value >>> 24) & 0xff;
    h = Math.imul(h, FNV_PRIME);
    this.h = h >>> 0;
    return this;
  }

  /**
   * Mix in a float by hashing its exact 64-bit IEEE-754 representation (two
   * 32-bit words). This makes the digest sensitive to every bit of the value,
   * which is what the determinism tests need.
   */
  writeFloat64(value: number): this {
    scratchFloat[0] = value;
    this.writeUint32(scratchUint[0] as number);
    this.writeUint32(scratchUint[1] as number);
    return this;
  }

  /** Mix in a 32-bit float (used for Float32Array columns). */
  writeFloat32(value: number): this {
    scratchF32[0] = value;
    return this.writeUint32(scratchU32[0] as number);
  }

  /** The current digest as an unsigned 32-bit integer. */
  digestUint32(): number {
    return this.h >>> 0;
  }

  /** The current digest as a zero-padded 8-char hex string. */
  digestHex(): string {
    return (this.h >>> 0).toString(16).padStart(8, '0');
  }
}

// Reusable scratch buffers for bit-reinterpretation. Module-scoped and only
// touched synchronously inside the methods above, so no re-entrancy concern.
const scratchFloat = new Float64Array(1);
const scratchUint = new Uint32Array(scratchFloat.buffer);
const scratchF32 = new Float32Array(1);
const scratchU32 = new Uint32Array(scratchF32.buffer);
