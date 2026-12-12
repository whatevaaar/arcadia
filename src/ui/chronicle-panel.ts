// Arcadia — the live chronicle feed panel (plain TS + DOM, ADR-0011).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// A scrolling feed of Spanish narrative lines rendered from the sim's event log
// (ADR-0006). Clicking a line focuses the camera on the event's subject AND sets
// the followed subject (brief §chronicle follow modes, ADR-0015). The panel also
// shows a pinned "Siguiendo a ___" header with a "soltar" button when a subject
// is being followed. It reads projections only and issues observer-level commands
// (ADR-0004 boundary).
//
// Two feed modes:
//   - 'all' (the firehose): APPEND newest lines incrementally (cheap DOM).
//   - a filtered follow view: REBUILD from the provided (already-filtered) lines
//     whenever they change — the subset is small, so a rebuild is inexpensive.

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
  /** Release the current follow subject (the "soltar" button), ADR-0015. */
  onReleaseFollow(): void;
}

const MAX_LINES = 80;

export class ChroniclePanel implements Disposable {
  private readonly root: HTMLDivElement;
  private readonly followBar: HTMLDivElement;
  private readonly followText: HTMLSpanElement;
  private readonly releaseButton: HTMLButtonElement;
  private readonly list: HTMLDivElement;
  private readonly callbacks: ChronicleCallbacks;
  private lastRenderedId = -1;
  /** When true the panel is in filtered mode and rebuilds instead of appending. */
  private filtered = false;
  /** The signature of the last filtered render, to skip redundant rebuilds. */
  private lastFilterSig = '';

  constructor(container: HTMLElement, callbacks: ChronicleCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'arcadia-chronicle';

    const header = document.createElement('div');
    header.className = 'arcadia-chronicle-header';
    header.textContent = UI_STRINGS.chronicleTitle;
    this.root.appendChild(header);

    // Pinned "Siguiendo a ___" bar with a "soltar" button (hidden by default).
    this.followBar = document.createElement('div');
    this.followBar.className = 'arcadia-follow-bar arcadia-hidden';
    this.followText = document.createElement('span');
    this.followText.className = 'arcadia-follow-text';
    this.releaseButton = document.createElement('button');
    this.releaseButton.type = 'button';
    this.releaseButton.className = 'arcadia-btn arcadia-follow-release';
    this.releaseButton.textContent = UI_STRINGS.followRelease;
    this.releaseButton.addEventListener('click', () => this.callbacks.onReleaseFollow());
    this.followBar.appendChild(this.followText);
    this.followBar.appendChild(this.releaseButton);
    this.root.appendChild(this.followBar);

    this.list = document.createElement('div');
    this.list.className = 'arcadia-chronicle-list';
    this.root.appendChild(this.list);

    container.appendChild(this.root);
  }

  /**
   * Show / hide the pinned follow header. `subjectLabel` is the Spanish name of
   * the followed subject (e.g. a being or realm name); pass '' to hide it.
   */
  setFollowing(subjectLabel: string): void {
    if (subjectLabel === '') {
      this.followBar.classList.add('arcadia-hidden');
      this.followText.textContent = '';
      return;
    }
    this.followBar.classList.remove('arcadia-hidden');
    this.followText.textContent = `${UI_STRINGS.followingLabel} ${subjectLabel}`;
  }

  /**
   * Append any lines newer than the last one shown (firehose/all mode). Lines
   * must be oldest-first. Older lines beyond MAX_LINES are trimmed.
   */
  append(lines: readonly ChronicleLine[]): void {
    if (this.filtered) {
      // Switching back from a filtered view: clear and resume appending.
      this.filtered = false;
      this.list.replaceChildren();
      this.lastRenderedId = -1;
    }
    let appended = false;
    for (const line of lines) {
      if (line.id <= this.lastRenderedId) continue;
      this.appendLine(line);
      this.lastRenderedId = line.id;
      appended = true;
    }
    if (!appended) return;
    while (this.list.childElementCount > MAX_LINES) {
      const first = this.list.firstElementChild;
      if (first === null) break;
      this.list.removeChild(first);
    }
    this.list.scrollTop = this.list.scrollHeight;
  }

  /**
   * Rebuild the feed from an already-filtered line set (follow modes, ADR-0015).
   * Skips the rebuild when the visible set is unchanged (by id signature).
   */
  rebuildFiltered(lines: readonly ChronicleLine[]): void {
    const trimmed = lines.slice(-MAX_LINES);
    const sig = `${trimmed.length}:${trimmed.length > 0 ? (trimmed[trimmed.length - 1] as ChronicleLine).id : -1}`;
    if (this.filtered && sig === this.lastFilterSig) return;
    this.filtered = true;
    this.lastFilterSig = sig;
    this.list.replaceChildren();
    for (const line of trimmed) this.appendLine(line);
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
    this.filtered = false;
    this.lastFilterSig = '';
    this.setFollowing('');
  }

  dispose(): void {
    if (this.root.parentElement !== null) {
      this.root.parentElement.removeChild(this.root);
    }
  }
}
