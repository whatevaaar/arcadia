// Arcadia — the clan-saga drawer (plain TS + DOM, ADR-0011). Phase 2.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Clicking a clan label/territory (or a being's clan) opens this drawer with the
// clan's Spanish saga: name, founding, territory, size over time, notable
// members, rivalries, and key chronicle events (brief §clan saga). It mirrors
// the biography drawer pattern and reads a ClanSaga projection; it renders clan
// events via the chronicler. All Spanish comes from the strings/narrative
// modules (the i18n boundary, ADR-0006). Clans are derived views (ADR-0007); the
// saga is a snapshot of that view, not an agent.

import type { Disposable } from '../engine/lifecycle.js';
import type { ClanSaga } from '../sim/clan-saga.js';
import { GENE_KEYS } from '../sim/genes.js';
import { renderEvent, isDramatic } from '../narrative/chronicler.js';
import type { ChronicleOptions } from '../narrative/chronicler.js';
import { years } from '../narrative/morphology.js';
import { UI_STRINGS, GENE_LABELS, cultureLabel } from './strings.js';

/** Callbacks the saga drawer invokes. */
export interface ClanSagaCallbacks {
  onClose(): void;
  /** Focus a notable member (opens its biography). */
  onFocusMember(slot: number): void;
  /** Open a rival clan's saga. */
  onOpenClan(clanId: number): void;
  /** Open the nation page for the clan's realm (Phase 4); polityId >= 0. */
  onOpenRealm(polityId: number): void;
}

export class ClanSagaDrawer implements Disposable {
  private readonly root: HTMLDivElement;
  private readonly callbacks: ClanSagaCallbacks;
  private readonly chronicleOpts: ChronicleOptions;
  private readonly ticksPerYear: number;

  constructor(
    container: HTMLElement,
    callbacks: ClanSagaCallbacks,
    chronicleOpts: ChronicleOptions,
    ticksPerYear: number,
  ) {
    this.callbacks = callbacks;
    this.chronicleOpts = chronicleOpts;
    this.ticksPerYear = ticksPerYear;
    this.root = document.createElement('div');
    this.root.className = 'arcadia-saga arcadia-hidden';
    container.appendChild(this.root);
  }

  /** Show the saga for a clan (replacing any current content). */
  show(saga: ClanSaga): void {
    this.root.replaceChildren();

    // Header: the clan name, tinted with its hue, + close.
    const header = document.createElement('div');
    header.className = 'arcadia-saga-header';
    const name = document.createElement('span');
    name.className = 'arcadia-saga-name';
    name.textContent = saga.name;
    name.style.color = `hsl(${saga.hue.toFixed(0)}, 70%, 62%)`;
    header.appendChild(name);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'arcadia-btn arcadia-saga-close';
    close.textContent = UI_STRINGS.sagaClose;
    close.addEventListener('click', () => this.callbacks.onClose());
    header.appendChild(close);
    this.root.appendChild(header);

    // Summary: founding year, size, root culture.
    const foundedYears = Math.max(0, Math.floor(saga.foundedTick / this.ticksPerYear));
    const summary = document.createElement('div');
    summary.className = 'arcadia-saga-summary';
    summary.textContent =
      `${UI_STRINGS.sagaFounded}: ${UI_STRINGS.tickLabel} ${years(foundedYears)} · ` +
      `${UI_STRINGS.sagaSize}: ${saga.size} · ` +
      `${UI_STRINGS.sagaCulture}: ${cultureLabel(saga.dominantCulture)}`;
    this.root.appendChild(summary);

    // Realm line (Phase 4): the realm this clan is federated into (clan sagas
    // show their realm, brief §chronicle), clickable → nation page.
    const realmLine = document.createElement('div');
    realmLine.className = 'arcadia-saga-summary';
    if (saga.polityId >= 0 && saga.polityName !== '') {
      const realm = document.createElement('span');
      realm.className = 'arcadia-clickable';
      realm.textContent = `${UI_STRINGS.bioRealm}: ${saga.polityName}`;
      realm.addEventListener('click', () => this.callbacks.onOpenRealm(saga.polityId));
      realmLine.appendChild(realm);
    } else {
      realmLine.textContent = `${UI_STRINGS.bioRealm}: ${UI_STRINGS.bioNoRealm}`;
    }
    this.root.appendChild(realmLine);

    // Growth curve (size over time), a tiny sparkline of bars.
    if (saga.sizeHistory.length > 1) {
      this.root.appendChild(this.sectionTitle(UI_STRINGS.sagaGrowth));
      this.root.appendChild(this.sparkline(saga));
    }

    // Clan character: the mean gene vector (nascent culture signature).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.sagaMeanGenes));
    const genes = document.createElement('div');
    genes.className = 'arcadia-bio-bars';
    for (const g of GENE_KEYS) {
      genes.appendChild(this.bar(GENE_LABELS[g], saga.meanGenes[g]));
    }
    this.root.appendChild(genes);

    // Notable members (clickable -> biography).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.sagaNotables));
    const notables = document.createElement('div');
    notables.className = 'arcadia-saga-notables';
    for (const n of saga.notables) {
      const row = document.createElement('div');
      row.className = 'arcadia-saga-notable arcadia-clickable';
      row.textContent = n.name;
      row.addEventListener('click', () => this.callbacks.onFocusMember(n.slot));
      notables.appendChild(row);
    }
    this.root.appendChild(notables);

    // Rivalries (clickable -> other clan's saga).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.sagaRivalries));
    const rivalries = document.createElement('div');
    rivalries.className = 'arcadia-saga-rivalries';
    if (saga.rivalries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'arcadia-muted';
      empty.textContent = UI_STRINGS.sagaNoRivalries;
      rivalries.appendChild(empty);
    } else {
      for (const r of saga.rivalries) {
        const row = document.createElement('div');
        row.className = r.ignited
          ? 'arcadia-saga-rivalry arcadia-clickable arcadia-chronicle-dramatic'
          : 'arcadia-saga-rivalry arcadia-clickable';
        const state = r.ignited ? UI_STRINGS.sagaFeudIgnited : UI_STRINGS.sagaFeudCooled;
        row.textContent = `${r.otherClanName} — ${state}`;
        row.addEventListener('click', () => this.callbacks.onOpenClan(r.otherClanId));
        rivalries.appendChild(row);
      }
    }
    this.root.appendChild(rivalries);

    // Clan chronicle events (rendered to Spanish, newest-first).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.sagaEvents));
    const events = document.createElement('div');
    events.className = 'arcadia-bio-deeds';
    if (saga.events.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'arcadia-bio-deed arcadia-muted';
      empty.textContent = UI_STRINGS.sagaNoEvents;
      events.appendChild(empty);
    } else {
      for (const ev of saga.events) {
        const line = document.createElement('div');
        line.className = isDramatic(ev.kind)
          ? 'arcadia-bio-deed arcadia-chronicle-dramatic'
          : 'arcadia-bio-deed';
        line.textContent = renderEvent(ev, this.chronicleOpts);
        events.appendChild(line);
      }
    }
    this.root.appendChild(events);

    this.root.classList.remove('arcadia-hidden');
  }

  hide(): void {
    this.root.classList.add('arcadia-hidden');
  }

  private sparkline(saga: ClanSaga): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = 'arcadia-saga-spark';
    let max = 1;
    for (const s of saga.sizeHistory) if (s.size > max) max = s.size;
    for (const s of saga.sizeHistory) {
      const bar = document.createElement('span');
      bar.className = 'arcadia-saga-spark-bar';
      bar.style.height = `${Math.max(2, Math.round((s.size / max) * 28))}px`;
      bar.style.background = `hsl(${saga.hue.toFixed(0)}, 60%, 55%)`;
      wrap.appendChild(bar);
    }
    return wrap;
  }

  private sectionTitle(text: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'arcadia-bio-section';
    el.textContent = text;
    return el;
  }

  private bar(label: string, value: number): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = 'arcadia-bio-bar';
    const l = document.createElement('span');
    l.className = 'arcadia-bio-bar-label';
    l.textContent = label;
    const track = document.createElement('span');
    track.className = 'arcadia-bio-bar-track';
    const fill = document.createElement('span');
    fill.className = 'arcadia-bio-bar-fill';
    fill.style.width = `${Math.round(clamp01(value) * 100)}%`;
    track.appendChild(fill);
    wrap.appendChild(l);
    wrap.appendChild(track);
    return wrap;
  }

  dispose(): void {
    if (this.root.parentElement !== null) {
      this.root.parentElement.removeChild(this.root);
    }
  }
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
