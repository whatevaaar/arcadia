// Arcadia — the live chronicle feed panel (plain TS + DOM, ADR-0011).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// A scrolling feed of Spanish narrative lines rendered from the sim's event log
// (ADR-0006). Append-mostly, so a thin DOM layer is ideal (ADR-0011). Clicking a
// line focuses the camera on the event's subject (brief §chronicle). The panel
// reads projections only and issues observer-level commands (ADR-0004 boundary).

import type { Disposable } from '../engine/lifecycle.js';
import { UI_STRINGS } from './strings.js';

/** One rendered chronicle line, ready to display. */
export interface ChronicleLine {
  /** The event id (stable; used for de-duplication). */
  readonly id: number;
  /** The rendered Spanish text. */
  readonly text: string;
  /** The subject entity slot to focus on click (or -1). */
  readonly subject: number;
  /** Whether to accentuate this line (dramatic event). */
  readonly dramatic: boolean;
}

/** Callbacks the chronicle panel invokes. */
export interface ChronicleCallbacks {
  /** Focus the camera / select the subject of a clicked event. */
  onFocusSubject(slot: number): void;
}

const MAX_LINES = 80;

export class ChroniclePanel implements Disposable {
  private readonly root: HTMLDivElement;
  private readonly list: HTMLDivElement;
  private readonly callbacks: ChronicleCallbacks;
  private lastRenderedId = -1;

  constructor(container: HTMLElement, callbacks: ChronicleCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'arcadia-chronicle';

    const header = document.createElement('div');
    header.className = 'arcadia-chronicle-header';
    header.textContent = UI_STRINGS.chronicleTitle;
    this.root.appendChild(header);

    this.list = document.createElement('div');
    this.list.className = 'arcadia-chronicle-list';
    this.root.appendChild(this.list);

    container.appendChild(this.root);
  }

  /**
   * Append any lines newer than the last one shown. Lines must be oldest-first.
   * Older lines beyond MAX_LINES are trimmed to keep the DOM light.
   */
  append(lines: readonly ChronicleLine[]): void {
    let appended = false;
    for (const line of lines) {
      if (line.id <= this.lastRenderedId) continue;
      this.appendLine(line);
      this.lastRenderedId = line.id;
      appended = true;
    }
    if (!appended) return;
    // Trim old DOM nodes.
    while (this.list.childElementCount > MAX_LINES) {
      const first = this.list.firstElementChild;
      if (first === null) break;
      this.list.removeChild(first);
    }
    // Autoscroll to the newest entry.
    this.list.scrollTop = this.list.scrollHeight;
  }

  private appendLine(line: ChronicleLine): void {
    const el = document.createElement('div');
    el.className = line.dramatic
      ? 'arcadia-chronicle-line arcadia-chronicle-dramatic'
      : 'arcadia-chronicle-line';
    el.textContent = line.text;
    if (line.subject >= 0) {
      el.classList.add('arcadia-clickable');
      el.addEventListener('click', () => this.callbacks.onFocusSubject(line.subject));
    }
    this.list.appendChild(el);
  }

  /** Clear all lines (on new world). */
  clear(): void {
    this.list.replaceChildren();
    this.lastRenderedId = -1;
  }

  dispose(): void {
    if (this.root.parentElement !== null) {
      this.root.parentElement.removeChild(this.root);
    }
  }
}
