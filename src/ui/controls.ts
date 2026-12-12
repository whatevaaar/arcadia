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
import type { ColorMode } from '../render/renderer.js';
import type { RenderView } from '../app/view.js';
import type { FollowMode } from './follow.js';
import { UI_STRINGS, formatSpeed, formatPercent, pressureLabel } from './strings.js';

/** Callbacks the controls invoke in response to observer actions. */
export interface ControlCallbacks {
  onNewWorld(): void;
  onTogglePause(): void;
  onSetSpeed(speed: SpeedStep): void;
  onStepOnce(): void;
  onCopyWorld(): void;
  /** Toggle how beings are tinted (clan hue vs ideology hue), Phase 3. */
  onToggleColorMode(): void;
  /** Switch the primary view: Mundo (cozy pixel) vs Datos (analytical), ADR-0015. */
  onSetView(view: RenderView): void;
  /** Set the chronicle follow mode (and clear any manual subject), ADR-0015. */
  onSetFollowMode(mode: FollowMode): void;
  /** Toggle the on-demand relationship lines for the followed being (Tanda 1). */
  onToggleRelationLines(): void;
}

/** The live values the bar displays. */
export interface ControlState {
  readonly seed: string;
  readonly tick: number;
  readonly population: number;
  /** Number of distinguishable clans (Phase 2). */
  readonly clanCount: number;
  /** Number of distinguishable ideologies (Phase 3). */
  readonly ideologyCount: number;
  /** Number of realms/polities (Phase 4). */
  readonly polityCount: number;
  /** The dominant faith's name (Phase 3), or '' if none. */
  readonly dominantIdeologyName: string;
  readonly paused: boolean;
  readonly speed: SpeedStep;
  /** The Director's drama score in [0,1] (ADR-0006 readout). */
  readonly drama: number;
  /** The current being-tint mode (clan/ideology/nation toggle). */
  readonly colorMode: ColorMode;
  /** The Director's featured-arc headline (Spanish), for the top bar banner. */
  readonly headline: string;
  /** The active seeded environmental pressure key ('none'/'drought'/'abundance'). */
  readonly pressure: string;
  /** The active primary view (Mundo/Datos), ADR-0015. */
  readonly view: RenderView;
  /** The active chronicle follow mode, ADR-0015. */
  readonly followMode: FollowMode;
  /** Whether relationship lines are enabled for the followed being (Tanda 1). */
  readonly relationLines: boolean;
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
  private readonly ideologiesValue: HTMLSpanElement;
  private readonly realmsValue: HTMLSpanElement;
  private readonly faithValue: HTMLSpanElement;
  private readonly dramaValue: HTMLSpanElement;
  private readonly pressureValue: HTMLSpanElement;
  private readonly headlineValue: HTMLSpanElement;
  private readonly pauseButton: HTMLButtonElement;
  private readonly colorModeButton: HTMLButtonElement;
  private readonly relationLinesButton: HTMLButtonElement;
  private readonly speedButtons: Map<SpeedStep, HTMLButtonElement> = new Map();
  private readonly viewButtons: Map<RenderView, HTMLButtonElement> = new Map();
  private readonly followButtons: Map<FollowMode, HTMLButtonElement> = new Map();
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

    // Color-by toggle (Phase 3): clan hue <-> ideology hue.
    this.colorModeButton = button(UI_STRINGS.colorByClan, 'arcadia-btn arcadia-colormode');
    this.colorModeButton.addEventListener('click', () => callbacks.onToggleColorMode());
    this.root.appendChild(this.colorModeButton);

    // Relationship-lines toggle (Tanda 1): draw lines to a followed being's kin.
    this.relationLinesButton = button(UI_STRINGS.relationLinesOn, 'arcadia-btn arcadia-colormode');
    this.relationLinesButton.addEventListener('click', () => callbacks.onToggleRelationLines());
    this.root.appendChild(this.relationLinesButton);

    // View switcher (ADR-0015): Mundo (cozy pixel) vs Datos (analytical).
    const viewGroup = document.createElement('span');
    viewGroup.className = 'arcadia-view-group';
    const viewLabel = document.createElement('span');
    viewLabel.className = 'arcadia-label';
    viewLabel.textContent = `${UI_STRINGS.viewLabel}:`;
    viewGroup.appendChild(viewLabel);
    const views: [RenderView, string][] = [
      ['mundo', UI_STRINGS.viewMundo],
      ['datos', UI_STRINGS.viewDatos],
    ];
    for (const [view, label] of views) {
      const b = button(label, 'arcadia-btn arcadia-view');
      b.addEventListener('click', () => callbacks.onSetView(view));
      this.viewButtons.set(view, b);
      viewGroup.appendChild(b);
    }
    this.root.appendChild(viewGroup);

    // Chronicle follow-mode switcher (ADR-0015): Todo / Civilización / Linaje /
    // Individuo. Picking a mode clears any manual subject and lets the app
    // resolve the subject (e.g. the Director's featured arc for Todo's default).
    const followGroup = document.createElement('span');
    followGroup.className = 'arcadia-follow-group';
    const followLabel = document.createElement('span');
    followLabel.className = 'arcadia-label';
    followLabel.textContent = `${UI_STRINGS.followingLabel}:`;
    followGroup.appendChild(followLabel);
    const modes: [FollowMode, string][] = [
      ['all', UI_STRINGS.followAll],
      ['civilization', UI_STRINGS.followCivilization],
      ['bloodline', UI_STRINGS.followBloodline],
      ['individual', UI_STRINGS.followIndividual],
    ];
    for (const [mode, label] of modes) {
      const b = button(label, 'arcadia-btn arcadia-follow');
      b.addEventListener('click', () => callbacks.onSetFollowMode(mode));
      this.followButtons.set(mode, b);
      followGroup.appendChild(b);
    }
    this.root.appendChild(followGroup);

    this.seedValue = this.appendReadout(`${UI_STRINGS.seedLabel}:`, 'arcadia-seed');
    this.tickValue = this.appendReadout(`${UI_STRINGS.tickLabel}:`, 'arcadia-tick');
    this.popValue = this.appendReadout(`${UI_STRINGS.populationLabel}:`, 'arcadia-pop');
    this.clansValue = this.appendReadout(`${UI_STRINGS.clansLabel}:`, 'arcadia-clans');
    this.ideologiesValue = this.appendReadout(
      `${UI_STRINGS.ideologiesLabel}:`,
      'arcadia-ideologies',
    );
    this.realmsValue = this.appendReadout(`${UI_STRINGS.realmsLabel}:`, 'arcadia-realms');
    this.faithValue = this.appendReadout(`${UI_STRINGS.faithLabel}:`, 'arcadia-faith');
    this.dramaValue = this.appendReadout(`${UI_STRINGS.dramaLabel}:`, 'arcadia-drama');
    this.pressureValue = this.appendReadout('', 'arcadia-pressure');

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

    // The featured-arc headline: a prominent banner below the top bar so the
    // session reads as a story (brief §Director: "featured storyline" element).
    const headline = document.createElement('div');
    headline.className = 'arcadia-headline';
    const headLabel = document.createElement('span');
    headLabel.className = 'arcadia-headline-label';
    headLabel.textContent = `${UI_STRINGS.headlineLabel}:`;
    this.headlineValue = document.createElement('span');
    this.headlineValue.className = 'arcadia-headline-text';
    headline.appendChild(headLabel);
    headline.appendChild(this.headlineValue);
    container.appendChild(headline);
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
    this.ideologiesValue.textContent = String(state.ideologyCount);
    this.realmsValue.textContent = String(state.polityCount);
    this.faithValue.textContent =
      state.dominantIdeologyName !== '' ? state.dominantIdeologyName : UI_STRINGS.none;
    this.dramaValue.textContent = formatPercent(state.drama);
    // Seeded environmental pressure badge (drought/abundance), hidden when none.
    const pressure = pressureLabel(state.pressure);
    this.pressureValue.textContent = pressure;
    this.pressureValue.parentElement?.classList.toggle('arcadia-hidden', pressure === '');
    this.headlineValue.textContent = state.headline;
    this.pauseButton.textContent = state.paused ? UI_STRINGS.resume : UI_STRINGS.pause;
    this.colorModeButton.textContent =
      state.colorMode === 'ideology'
        ? UI_STRINGS.colorByIdeology
        : state.colorMode === 'nation'
          ? UI_STRINGS.colorByNation
          : UI_STRINGS.colorByClan;
    for (const [step, b] of this.speedButtons) {
      b.classList.toggle('arcadia-active', step === state.speed && !state.paused);
    }
    for (const [view, b] of this.viewButtons) {
      b.classList.toggle('arcadia-active', view === state.view);
    }
    for (const [mode, b] of this.followButtons) {
      b.classList.toggle('arcadia-active', mode === state.followMode);
    }
    this.relationLinesButton.textContent = state.relationLines
      ? UI_STRINGS.relationLinesOn
      : UI_STRINGS.relationLinesOff;
    this.relationLinesButton.classList.toggle('arcadia-active', state.relationLines);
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
