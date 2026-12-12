// Arcadia — the top-bar observer controls (plain TypeScript + DOM, ADR-0011).
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// Observer-only (non-goal: player intervention): the bar issues new-world,
// pause, speed, step, and copy-world commands, and shows seed/tick/population.
// User-facing text comes from the centralized Spanish strings module.

import type { Disposable } from '../engine/lifecycle.js';
import { SPEED_STEPS } from '../engine/time.js';
import type { SpeedStep } from '../engine/time.js';
import { UI_STRINGS, formatSpeed, formatPercent } from './strings.js';

/** Callbacks the controls invoke in response to observer actions. */
export interface ControlCallbacks {
  onNewWorld(): void;
  onTogglePause(): void;
  onSetSpeed(speed: SpeedStep): void;
  onStepOnce(): void;
  onCopyWorld(): void;
}

/** The live values the bar displays. */
export interface ControlState {
  readonly seed: string;
  readonly tick: number;
  readonly population: number;
  /** Number of distinguishable clans (Phase 2). */
  readonly clanCount: number;
  readonly paused: boolean;
  readonly speed: SpeedStep;
  /** The Director's drama score in [0,1] (ADR-0006 readout). */
  readonly drama: number;
}

function button(label: string, className: string): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = className;
  el.textContent = label;
  return el;
}

export class Controls implements Disposable {
  private readonly root: HTMLDivElement;
  private readonly seedValue: HTMLSpanElement;
  private readonly tickValue: HTMLSpanElement;
  private readonly popValue: HTMLSpanElement;
  private readonly clansValue: HTMLSpanElement;
  private readonly dramaValue: HTMLSpanElement;
  private readonly pauseButton: HTMLButtonElement;
  private readonly speedButtons: Map<SpeedStep, HTMLButtonElement> = new Map();
  private readonly copyButton: HTMLButtonElement;
  private copyResetHandle: number | null = null;

  constructor(container: HTMLElement, callbacks: ControlCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'arcadia-topbar';

    const title = document.createElement('span');
    title.className = 'arcadia-title';
    title.textContent = UI_STRINGS.appTitle;
    this.root.appendChild(title);

    const newWorld = button(UI_STRINGS.newWorld, 'arcadia-btn');
    newWorld.addEventListener('click', () => callbacks.onNewWorld());
    this.root.appendChild(newWorld);

    this.pauseButton = button(UI_STRINGS.pause, 'arcadia-btn');
    this.pauseButton.addEventListener('click', () => callbacks.onTogglePause());
    this.root.appendChild(this.pauseButton);

    const stepButton = button(UI_STRINGS.stepOnce, 'arcadia-btn');
    stepButton.addEventListener('click', () => callbacks.onStepOnce());
    this.root.appendChild(stepButton);

    const speedGroup = document.createElement('span');
    speedGroup.className = 'arcadia-speed-group';
    const speedLabel = document.createElement('span');
    speedLabel.className = 'arcadia-label';
    speedLabel.textContent = `${UI_STRINGS.speed}:`;
    speedGroup.appendChild(speedLabel);
    for (const step of SPEED_STEPS) {
      const b = button(formatSpeed(step), 'arcadia-btn arcadia-speed');
      b.addEventListener('click', () => callbacks.onSetSpeed(step));
      this.speedButtons.set(step, b);
      speedGroup.appendChild(b);
    }
    this.root.appendChild(speedGroup);

    this.seedValue = this.appendReadout(`${UI_STRINGS.seedLabel}:`, 'arcadia-seed');
    this.tickValue = this.appendReadout(`${UI_STRINGS.tickLabel}:`, 'arcadia-tick');
    this.popValue = this.appendReadout(`${UI_STRINGS.populationLabel}:`, 'arcadia-pop');
    this.clansValue = this.appendReadout(`${UI_STRINGS.clansLabel}:`, 'arcadia-clans');
    this.dramaValue = this.appendReadout(`${UI_STRINGS.dramaLabel}:`, 'arcadia-drama');

    this.copyButton = button(UI_STRINGS.copyWorld, 'arcadia-btn');
    this.copyButton.addEventListener('click', () => callbacks.onCopyWorld());
    this.root.appendChild(this.copyButton);

    const source = document.createElement('a');
    source.className = 'arcadia-source';
    source.href = 'https://github.com/whatevaaar/arcadia';
    source.target = '_blank';
    source.rel = 'noopener';
    source.textContent = UI_STRINGS.sourceLink; // AGPL §13 source link (ADR-0008).
    this.root.appendChild(source);

    container.appendChild(this.root);
  }

  private appendReadout(label: string, valueClass: string): HTMLSpanElement {
    const wrap = document.createElement('span');
    wrap.className = 'arcadia-readout';
    const l = document.createElement('span');
    l.className = 'arcadia-label';
    l.textContent = label;
    const v = document.createElement('span');
    v.className = valueClass;
    wrap.appendChild(l);
    wrap.appendChild(v);
    this.root.appendChild(wrap);
    return v;
  }

  /** Reflect the current app state into the bar. */
  update(state: ControlState): void {
    this.seedValue.textContent = state.seed;
    this.tickValue.textContent = String(state.tick);
    this.popValue.textContent = String(state.population);
    this.clansValue.textContent = String(state.clanCount);
    this.dramaValue.textContent = formatPercent(state.drama);
    this.pauseButton.textContent = state.paused ? UI_STRINGS.resume : UI_STRINGS.pause;
    for (const [step, b] of this.speedButtons) {
      b.classList.toggle('arcadia-active', step === state.speed && !state.paused);
    }
  }

  /** Briefly show the "copied!" confirmation on the copy button. */
  flashCopied(): void {
    this.copyButton.textContent = UI_STRINGS.copied;
    if (this.copyResetHandle !== null) window.clearTimeout(this.copyResetHandle);
    this.copyResetHandle = window.setTimeout(() => {
      this.copyButton.textContent = UI_STRINGS.copyWorld;
      this.copyResetHandle = null;
    }, 1200);
  }

  dispose(): void {
    if (this.copyResetHandle !== null) {
      window.clearTimeout(this.copyResetHandle);
      this.copyResetHandle = null;
    }
    if (this.root.parentElement !== null) {
      this.root.parentElement.removeChild(this.root);
    }
  }
}
