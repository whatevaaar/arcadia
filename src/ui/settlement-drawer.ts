// Arcadia — the settlement/city page drawer (plain TS + DOM, ADR-0011). Phase 4.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Clicking a settlement/city marker opens this drawer with the settlement's
// Spanish page: name + tier, founding, population (+ peak), the realm it sits in,
// whether it is a capital or has been sacked, population over time, and key
// chronicle events. Mirrors the clan-saga/nation drawer pattern; reads a
// SettlementPage projection and renders events via the chronicler. All Spanish
// comes from the strings/narrative modules (the i18n boundary, ADR-0006).

import type { Disposable } from '../engine/lifecycle.js';
import type { SettlementPage } from '../sim/settlement-page.js';
import { renderEvent, isDramatic } from '../narrative/chronicler.js';
import type { ChronicleOptions } from '../narrative/chronicler.js';
import { years } from '../narrative/morphology.js';
import { UI_STRINGS, settlementTierLabel } from './strings.js';

/** Callbacks the settlement drawer invokes. */
export interface SettlementCallbacks {
  onClose(): void;
  /** Open the realm (polity) this settlement sits in. */
  onOpenRealm(polityId: number): void;
}

export class SettlementDrawer implements Disposable {
  private readonly root: HTMLDivElement;
  private readonly callbacks: SettlementCallbacks;
  private readonly chronicleOpts: ChronicleOptions;
  private readonly ticksPerYear: number;

  constructor(
    container: HTMLElement,
    callbacks: SettlementCallbacks,
    chronicleOpts: ChronicleOptions,
    ticksPerYear: number,
  ) {
    this.callbacks = callbacks;
    this.chronicleOpts = chronicleOpts;
    this.ticksPerYear = ticksPerYear;
    this.root = document.createElement('div');
    this.root.className = 'arcadia-settlement arcadia-hidden';
    container.appendChild(this.root);
  }

  /** Show the page for a settlement (replacing any current content). */
  show(page: SettlementPage): void {
    this.root.replaceChildren();

    // Header: name + tier + flags + close.
    const header = document.createElement('div');
    header.className = 'arcadia-settlement-header';
    const name = document.createElement('span');
    name.className = 'arcadia-settlement-name';
    name.textContent = page.name;
    header.appendChild(name);
    const tier = document.createElement('span');
    tier.className = 'arcadia-settlement-tier';
    tier.textContent = settlementTierLabel(page.tier);
    header.appendChild(tier);
    if (page.isCapital) {
      const cap = document.createElement('span');
      cap.className = 'arcadia-settlement-flag';
      cap.textContent = UI_STRINGS.settlementCapitalTag;
      header.appendChild(cap);
    }
    if (page.sacked) {
      const sacked = document.createElement('span');
      sacked.className = 'arcadia-settlement-flag arcadia-chronicle-dramatic';
      sacked.textContent = UI_STRINGS.settlementSackedTag;
      header.appendChild(sacked);
    }
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'arcadia-btn arcadia-settlement-close';
    close.textContent = UI_STRINGS.settlementClose;
    close.addEventListener('click', () => this.callbacks.onClose());
    header.appendChild(close);
    this.root.appendChild(header);

    // Summary: founding year, population (+peak).
    const foundedYears = Math.max(0, Math.floor(page.foundedTick / this.ticksPerYear));
    const summary = document.createElement('div');
    summary.className = 'arcadia-settlement-summary';
    summary.textContent =
      `${UI_STRINGS.settlementFounded}: ${UI_STRINGS.tickLabel} ${years(foundedYears)} · ` +
      `${UI_STRINGS.settlementPopulation}: ${page.population} · ` +
      `${UI_STRINGS.settlementPeak}: ${page.peakPopulation}`;
    this.root.appendChild(summary);

    // Realm it belongs to (clickable → nation page).
    const realmRow = document.createElement('div');
    realmRow.className = 'arcadia-settlement-summary';
    if (page.realmName !== '' && page.realmId >= 0) {
      const realm = document.createElement('span');
      realm.className = 'arcadia-clickable';
      realm.textContent = `${UI_STRINGS.settlementRealm}: ${page.realmName}`;
      realm.addEventListener('click', () => this.callbacks.onOpenRealm(page.realmId));
      realmRow.appendChild(realm);
    } else {
      realmRow.textContent = `${UI_STRINGS.settlementRealm}: ${UI_STRINGS.settlementNoRealm}`;
    }
    this.root.appendChild(realmRow);

    // Growth curve.
    if (page.populationHistory.length > 1) {
      this.root.appendChild(this.sectionTitle(UI_STRINGS.settlementGrowth));
      this.root.appendChild(this.sparkline(page));
    }

    // Settlement chronicle events.
    this.root.appendChild(this.sectionTitle(UI_STRINGS.settlementEvents));
    const events = document.createElement('div');
    events.className = 'arcadia-bio-deeds';
    if (page.events.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'arcadia-bio-deed arcadia-muted';
      empty.textContent = UI_STRINGS.settlementNoEvents;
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

  private sparkline(page: SettlementPage): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = 'arcadia-saga-spark';
    let max = 1;
    for (const s of page.populationHistory) if (s.population > max) max = s.population;
    for (const s of page.populationHistory) {
      const bar = document.createElement('span');
      bar.className = 'arcadia-saga-spark-bar';
      bar.style.height = `${Math.max(2, Math.round((s.population / max) * 28))}px`;
      bar.style.background = 'hsl(40, 45%, 60%)';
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
