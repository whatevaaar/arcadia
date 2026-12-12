// Arcadia — the hover tooltip (plain TS + DOM, ADR-0011/0016).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// A lightweight tooltip shown on hover over a being / realm / resource — most
// useful while paused. The app resolves what is under the cursor (reusing the
// renderer's pick + world-space lookups) and feeds this a short Spanish summary.
// Presentation only; Spanish via the app (which composes from strings/projections).

import type { Disposable } from '../engine/lifecycle.js';

/** A short tooltip line + optional subtitle. */
export interface TooltipContent {
  readonly title: string;
  readonly subtitle: string;
}

export class Tooltip implements Disposable {
  private readonly root: HTMLDivElement;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'arcadia-tooltip arcadia-hidden';
    container.appendChild(this.root);
  }

  /** Show the tooltip at a screen position with the given content. */
  show(screenX: number, screenY: number, content: TooltipContent): void {
    this.root.replaceChildren();
    const title = document.createElement('div');
    title.className = 'arcadia-tooltip-title';
    title.textContent = content.title;
    this.root.appendChild(title);
    if (content.subtitle !== '') {
      const sub = document.createElement('div');
      sub.className = 'arcadia-tooltip-sub';
      sub.textContent = content.subtitle;
      this.root.appendChild(sub);
    }
    // Offset so the cursor does not cover the tip; keep on-screen-ish.
    this.root.style.left = `${screenX + 14}px`;
    this.root.style.top = `${screenY + 14}px`;
    this.root.classList.remove('arcadia-hidden');
  }

  hide(): void {
    this.root.classList.add('arcadia-hidden');
  }

  dispose(): void {
    if (this.root.parentElement !== null) this.root.parentElement.removeChild(this.root);
  }
}
