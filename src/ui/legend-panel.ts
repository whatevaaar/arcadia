// Arcadia — the legend / symbol-key panel (plain TS + DOM, ADR-0011/0016).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// A collapsible legend that explains the visual language: what the colors mean
// (clan / credo / reino), every event glyph, and the personality archetypes, plus
// a one-glance onboarding hint. Presentation only; all Spanish via strings
// (i18n boundary, ADR-0001/0006).

import type { Disposable } from '../engine/lifecycle.js';
import { UI_STRINGS } from './strings.js';
import { GLYPH_LEGEND, ARCHETYPE_LEGEND } from './legend-data.js';

export class LegendPanel implements Disposable {
  private readonly root: HTMLDivElement;
  private readonly body: HTMLDivElement;
  private open = false;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'arcadia-symbolkey';

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'arcadia-btn arcadia-symbolkey-toggle';
    toggle.textContent = UI_STRINGS.legendToggle;
    toggle.addEventListener('click', () => this.setOpen(!this.open));
    this.root.appendChild(toggle);

    this.body = document.createElement('div');
    this.body.className = 'arcadia-symbolkey-body arcadia-hidden';
    this.root.appendChild(this.body);

    this.buildBody();
    container.appendChild(this.root);

    // Show the onboarding hint once (it lives in the collapsed header).
    const hint = document.createElement('div');
    hint.className = 'arcadia-onboarding-hint';
    hint.textContent = UI_STRINGS.onboardingHint;
    this.root.appendChild(hint);
  }

  private setOpen(open: boolean): void {
    this.open = open;
    this.body.classList.toggle('arcadia-hidden', !open);
  }

  private buildBody(): void {
    // Colors section.
    this.body.appendChild(this.title(UI_STRINGS.legendColors));
    const colors = document.createElement('div');
    colors.className = 'arcadia-symbolkey-colors';
    for (const line of [
      UI_STRINGS.legendColorClan,
      UI_STRINGS.legendColorFaith,
      UI_STRINGS.legendColorRealm,
    ]) {
      const row = document.createElement('div');
      row.className = 'arcadia-symbolkey-colorrow';
      row.textContent = line;
      colors.appendChild(row);
    }
    this.body.appendChild(colors);

    // Glyphs section.
    this.body.appendChild(this.title(UI_STRINGS.legendGlyphs));
    this.body.appendChild(this.glyphGrid(GLYPH_LEGEND));

    // Archetypes section.
    this.body.appendChild(this.title(UI_STRINGS.legendArchetypes));
    this.body.appendChild(this.glyphGrid(ARCHETYPE_LEGEND));
  }

  private glyphGrid(rows: readonly { char: string; meaning: string }[]): HTMLDivElement {
    const grid = document.createElement('div');
    grid.className = 'arcadia-symbolkey-grid';
    for (const r of rows) {
      const row = document.createElement('div');
      row.className = 'arcadia-symbolkey-row';
      const g = document.createElement('span');
      g.className = 'arcadia-symbolkey-glyph';
      g.textContent = r.char;
      const m = document.createElement('span');
      m.className = 'arcadia-symbolkey-meaning';
      m.textContent = r.meaning;
      row.appendChild(g);
      row.appendChild(m);
      grid.appendChild(row);
    }
    return grid;
  }

  private title(text: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'arcadia-symbolkey-title';
    el.textContent = text;
    return el;
  }

  dispose(): void {
    if (this.root.parentElement !== null) this.root.parentElement.removeChild(this.root);
  }
}
