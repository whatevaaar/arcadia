// Arcadia — the nation page drawer (plain TS + DOM, ADR-0011). Phase 4.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Clicking a realm banner/territory (or a being's/clan's realm) opens this drawer
// with the realm's Spanish page: name + banner, founding, capital, dominant faith,
// ruler, member clans, notable figures, wars (with outcomes), population over
// time, and key chronicle events. It mirrors the clan-saga drawer pattern and
// reads a NationPage projection, rendering events via the chronicler. All Spanish
// comes from the strings/narrative modules (the i18n boundary, ADR-0006).
// Polities are derived views (ADR-0007); the page is a snapshot of that view.

import type { Disposable } from '../engine/lifecycle.js';
import type { NationPage } from '../sim/nation-page.js';
import { renderEvent, isDramatic } from '../narrative/chronicler.js';
import type { ChronicleOptions } from '../narrative/chronicler.js';
import { years } from '../narrative/morphology.js';
import { UI_STRINGS, warStateLabel, doctrineLabel } from './strings.js';

/** Callbacks the nation drawer invokes. */
export interface NationCallbacks {
  onClose(): void;
  /** Focus a notable figure / the ruler (opens its biography). */
  onFocusMember(slot: number): void;
  /** Open a member clan's saga. */
  onOpenClan(clanId: number): void;
  /** Open the dominant faith's ideology page. */
  onOpenIdeology(ideologyId: number): void;
}

export class NationDrawer implements Disposable {
  private readonly root: HTMLDivElement;
  private readonly callbacks: NationCallbacks;
  private readonly chronicleOpts: ChronicleOptions;
  private readonly ticksPerYear: number;

  constructor(
    container: HTMLElement,
    callbacks: NationCallbacks,
    chronicleOpts: ChronicleOptions,
    ticksPerYear: number,
  ) {
    this.callbacks = callbacks;
    this.chronicleOpts = chronicleOpts;
    this.ticksPerYear = ticksPerYear;
    this.root = document.createElement('div');
    this.root.className = 'arcadia-nation arcadia-hidden';
    container.appendChild(this.root);
  }

  /** Show the page for a realm (replacing any current content). */
  show(page: NationPage): void {
    this.root.replaceChildren();

    // Header: a small banner swatch + the realm name + close.
    const header = document.createElement('div');
    header.className = 'arcadia-nation-header';
    const swatch = document.createElement('span');
    swatch.className = 'arcadia-nation-banner';
    swatch.style.background = `hsl(${page.banner.hue.toFixed(0)}, 55%, 45%)`;
    swatch.style.borderColor = `hsl(${page.banner.accentHue.toFixed(0)}, 70%, 60%)`;
    header.appendChild(swatch);
    const name = document.createElement('span');
    name.className = 'arcadia-nation-name';
    name.textContent = page.name;
    name.style.color = `hsl(${page.banner.hue.toFixed(0)}, 70%, 64%)`;
    header.appendChild(name);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'arcadia-btn arcadia-nation-close';
    close.textContent = UI_STRINGS.nationClose;
    close.addEventListener('click', () => this.callbacks.onClose());
    header.appendChild(close);
    this.root.appendChild(header);

    // Summary: founding year, population, capital.
    const foundedYears = Math.max(0, Math.floor(page.foundedTick / this.ticksPerYear));
    const summary = document.createElement('div');
    summary.className = 'arcadia-nation-summary';
    summary.textContent =
      `${UI_STRINGS.nationFounded}: ${UI_STRINGS.tickLabel} ${years(foundedYears)} · ` +
      `${UI_STRINGS.nationPopulation}: ${page.population} · ` +
      `${UI_STRINGS.nationCapital}: ${page.capitalName !== '' ? page.capitalName : UI_STRINGS.nationNoCapital}`;
    this.root.appendChild(summary);

    // Dominant faith (clickable → ideology page) + ruler (clickable → biography).
    const faithRow = document.createElement('div');
    faithRow.className = 'arcadia-nation-summary';
    if (page.dominantFaithName !== '' && page.dominantFaithId >= 0) {
      const faith = document.createElement('span');
      faith.className = 'arcadia-clickable';
      faith.textContent = `${UI_STRINGS.nationFaith}: ${page.dominantFaithName}`;
      faith.addEventListener('click', () => this.callbacks.onOpenIdeology(page.dominantFaithId));
      faithRow.appendChild(faith);
    } else {
      faithRow.textContent = `${UI_STRINGS.nationFaith}: ${UI_STRINGS.nationNoFaith}`;
    }
    this.root.appendChild(faithRow);

    // Doctrine badge (Slice 2b): the realm's derived conduct — the belief→behavior
    // keystone surfaced on the nation page.
    const doctrineRow = document.createElement('div');
    doctrineRow.className = 'arcadia-nation-summary';
    const hasDoctrine = page.doctrine !== '' && page.doctrine !== 'none';
    doctrineRow.textContent = `${UI_STRINGS.nationDoctrine}: ${
      hasDoctrine ? doctrineLabel(page.doctrine) : UI_STRINGS.nationNoDoctrine
    }`;
    this.root.appendChild(doctrineRow);

    const rulerRow = document.createElement('div');
    rulerRow.className = 'arcadia-nation-summary';
    if (page.rulerName !== '' && page.rulerSlot >= 0) {
      const ruler = document.createElement('span');
      ruler.className = 'arcadia-clickable';
      ruler.textContent = `${UI_STRINGS.nationRuler}: ${page.rulerName}`;
      ruler.addEventListener('click', () => this.callbacks.onFocusMember(page.rulerSlot));
      rulerRow.appendChild(ruler);
    } else {
      rulerRow.textContent = `${UI_STRINGS.nationRuler}: ${UI_STRINGS.nationNoRuler}`;
    }
    this.root.appendChild(rulerRow);

    // Growth curve (population over time).
    if (page.populationHistory.length > 1) {
      this.root.appendChild(this.sectionTitle(UI_STRINGS.nationGrowth));
      this.root.appendChild(this.sparkline(page));
    }

    // Member clans (clickable → clan saga).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.nationClans));
    const clans = document.createElement('div');
    clans.className = 'arcadia-nation-clans';
    for (const c of page.memberClans) {
      const row = document.createElement('div');
      row.className = 'arcadia-nation-clan arcadia-clickable';
      row.textContent = `${c.name} (${c.size})`;
      row.style.color = `hsl(${c.hue.toFixed(0)}, 60%, 66%)`;
      row.addEventListener('click', () => this.callbacks.onOpenClan(c.id));
      clans.appendChild(row);
    }
    this.root.appendChild(clans);

    // Notable figures (clickable → biography).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.nationNotables));
    const notables = document.createElement('div');
    notables.className = 'arcadia-nation-notables';
    for (const n of page.notables) {
      const row = document.createElement('div');
      row.className = 'arcadia-nation-notable arcadia-clickable';
      row.textContent = n.isRuler ? `${n.name} — ${UI_STRINGS.nationRulerTag}` : n.name;
      row.addEventListener('click', () => this.callbacks.onFocusMember(n.slot));
      notables.appendChild(row);
    }
    this.root.appendChild(notables);

    // Wars (with outcomes).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.nationWars));
    const wars = document.createElement('div');
    wars.className = 'arcadia-nation-wars';
    if (page.wars.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'arcadia-muted';
      empty.textContent = UI_STRINGS.nationNoWars;
      wars.appendChild(empty);
    } else {
      for (const w of page.wars) {
        const row = document.createElement('div');
        row.className = w.active
          ? 'arcadia-nation-war arcadia-chronicle-dramatic'
          : 'arcadia-nation-war';
        const rival = w.rivalName !== '' ? w.rivalName : '—';
        row.textContent = `${rival} — ${warStateLabel(w.stateKey)} (${w.casualties})`;
        wars.appendChild(row);
      }
    }
    this.root.appendChild(wars);

    // Realm chronicle events (newest-first).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.nationEvents));
    const events = document.createElement('div');
    events.className = 'arcadia-bio-deeds';
    if (page.events.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'arcadia-bio-deed arcadia-muted';
      empty.textContent = UI_STRINGS.nationNoEvents;
      events.appendChild(empty);
    } else {
      for (const ev of page.events) {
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

  private sparkline(page: NationPage): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = 'arcadia-saga-spark';
    let max = 1;
    for (const s of page.populationHistory) if (s.population > max) max = s.population;
    for (const s of page.populationHistory) {
      const bar = document.createElement('span');
      bar.className = 'arcadia-saga-spark-bar';
      bar.style.height = `${Math.max(2, Math.round((s.population / max) * 28))}px`;
      bar.style.background = `hsl(${page.banner.hue.toFixed(0)}, 60%, 55%)`;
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

  dispose(): void {
    if (this.root.parentElement !== null) {
      this.root.parentElement.removeChild(this.root);
    }
  }
}
