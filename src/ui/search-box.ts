// Arcadia — the search / jump-to box (plain TS + DOM, ADR-0011/0016).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// A small search field that lets the observer jump the camera to any named
// being, clan or realm. It calls back into the app with the query; the app ranks
// matches via the pure search module and feeds results here to render. Picking a
// result fires onJump(kind, id). Presentation only; Spanish via strings.

import type { Disposable } from '../engine/lifecycle.js';
import type { SearchHit } from '../sim/search.js';
import { UI_STRINGS } from './strings.js';

/** Callbacks the search box invokes. */
export interface SearchCallbacks {
  /** The query changed; the app should recompute + call {@link SearchBox.setResults}. */
  onQuery(query: string): void;
  /** A result was chosen → jump the camera / follow it. */
  onJump(hit: SearchHit): void;
}

export class SearchBox implements Disposable {
  private readonly root: HTMLDivElement;
  private readonly input: HTMLInputElement;
  private readonly results: HTMLDivElement;
  private readonly callbacks: SearchCallbacks;

  constructor(container: HTMLElement, callbacks: SearchCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'arcadia-search';

    this.input = document.createElement('input');
    this.input.type = 'text';
    this.input.className = 'arcadia-search-input';
    this.input.placeholder = UI_STRINGS.searchPlaceholder;
    this.input.addEventListener('input', () => this.callbacks.onQuery(this.input.value));
    this.input.addEventListener('focus', () => this.callbacks.onQuery(this.input.value));
    this.input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') this.clear();
    });
    this.root.appendChild(this.input);

    this.results = document.createElement('div');
    this.results.className = 'arcadia-search-results arcadia-hidden';
    this.root.appendChild(this.results);

    container.appendChild(this.root);
  }

  /** Render the ranked results (called by the app after onQuery). */
  setResults(hits: readonly SearchHit[]): void {
    this.results.replaceChildren();
    if (this.input.value.trim() === '') {
      this.results.classList.add('arcadia-hidden');
      return;
    }
    if (hits.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'arcadia-search-empty arcadia-muted';
      empty.textContent = UI_STRINGS.searchNoResults;
      this.results.appendChild(empty);
    } else {
      for (const hit of hits) {
        const row = document.createElement('div');
        row.className = 'arcadia-search-row arcadia-clickable';
        const name = document.createElement('span');
        name.className = 'arcadia-search-name';
        name.textContent = hit.name;
        const kind = document.createElement('span');
        kind.className = 'arcadia-search-kind';
        kind.textContent = kindLabel(hit.kind);
        row.appendChild(name);
        row.appendChild(kind);
        row.addEventListener('click', () => {
          this.callbacks.onJump(hit);
          this.clear();
        });
        this.results.appendChild(row);
      }
    }
    this.results.classList.remove('arcadia-hidden');
  }

  /** Clear the field + hide results. */
  clear(): void {
    this.input.value = '';
    this.results.replaceChildren();
    this.results.classList.add('arcadia-hidden');
  }

  dispose(): void {
    if (this.root.parentElement !== null) this.root.parentElement.removeChild(this.root);
  }
}

/** A short Spanish label for a search hit's kind. */
function kindLabel(kind: SearchHit['kind']): string {
  switch (kind) {
    case 'realm':
      return 'reino';
    case 'clan':
      return 'clan';
    case 'settlement':
      return 'asentamiento';
    default:
      return 'ser';
  }
}
