// Arcadia — the ideology legend (plain TS + DOM, ADR-0011). Phase 3.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// A compact, clickable legend of the world's current ideologies: a colour swatch
// (the faith's mark hue) + name + adherent count per faith. Clicking a legend
// entry opens that ideology's page (brief §"Click an ideology … legend entry →
// ideology page"). It reads the RenderIdeology projection only (ADR-0004) and
// issues observer-level commands. All its text is faith names (culturegen) +
// a count, so no Spanish literals are needed beyond the shared strings module.

import type { Disposable } from '../engine/lifecycle.js';
import type { RenderIdeology } from '../render/read-model.js';
import { UI_STRINGS } from './strings.js';

/** Callbacks the legend invokes. */
export interface IdeologyLegendCallbacks {
  /** Open an ideology's page. */
  onOpenIdeology(ideologyId: number): void;
}

const MAX_ENTRIES = 8;

export class IdeologyLegend implements Disposable {
  private readonly root: HTMLDivElement;
  private readonly list: HTMLDivElement;
  private readonly callbacks: IdeologyLegendCallbacks;
  /** A signature of the last render so we only rebuild the DOM when it changes. */
  private lastSignature = '';

  constructor(container: HTMLElement, callbacks: IdeologyLegendCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'arcadia-legend';

    const header = document.createElement('div');
    header.className = 'arcadia-legend-header';
    header.textContent = UI_STRINGS.ideologiesLabel;
    this.root.appendChild(header);

    this.list = document.createElement('div');
    this.list.className = 'arcadia-legend-list';
    this.root.appendChild(this.list);

    container.appendChild(this.root);
  }

  /** Refresh the legend from the current ideologies (largest-first). */
  update(ideologies: readonly RenderIdeology[]): void {
    const sorted = ideologies
      .slice()
      .sort((a, b) => (b.size !== a.size ? b.size - a.size : a.id - b.id));
    const top = sorted.slice(0, MAX_ENTRIES);
    const signature = top.map((i) => `${i.id}:${i.name}:${i.size}`).join('|');
    if (signature === this.lastSignature) return;
    this.lastSignature = signature;

    this.list.replaceChildren();
    this.root.style.display = top.length > 0 ? '' : 'none';
    for (const ideo of top) {
      const row = document.createElement('div');
      row.className = 'arcadia-legend-row arcadia-clickable';
      const swatch = document.createElement('span');
      swatch.className = 'arcadia-legend-swatch';
      swatch.style.background = `hsl(${ideo.hue.toFixed(0)}, 80%, 60%)`;
      const label = document.createElement('span');
      label.className = 'arcadia-legend-label';
      label.textContent = `${ideo.name} · ${ideo.size}`;
      row.appendChild(swatch);
      row.appendChild(label);
      row.addEventListener('click', () => this.callbacks.onOpenIdeology(ideo.id));
      this.list.appendChild(row);
    }
  }

  /** Clear the legend (on new world). */
  clear(): void {
    this.list.replaceChildren();
    this.lastSignature = '';
  }

  dispose(): void {
    if (this.root.parentElement !== null) {
      this.root.parentElement.removeChild(this.root);
    }
  }
}
