// Arcadia — the ideology page drawer (plain TS + DOM, ADR-0011). Phase 3.
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Clicking an ideology mark/label/legend entry (or a being's faith) opens this
// drawer with the faith's Spanish page: name, dogma/tenets, fervour, adherents
// over time, prophet/founder, schism tree (parent/child sects), notable
// adherents, martyrs, and key chronicle events (brief §ideology page). It mirrors
// the clan-saga drawer pattern and reads an IdeologyPage projection; it renders
// events via the chronicler. All Spanish comes from the strings/narrative modules
// (the i18n boundary, ADR-0006). Ideologies are derived views (ADR-0007); the
// page is a snapshot of that view, not an agent.

import type { Disposable } from '../engine/lifecycle.js';
import type { IdeologyPage } from '../sim/ideology-page.js';
import { BELIEF_AXES } from '../sim/beliefs-axes.js';
import { renderEvent, isDramatic } from '../narrative/chronicler.js';
import type { ChronicleOptions } from '../narrative/chronicler.js';
import { years } from '../narrative/morphology.js';
import { UI_STRINGS, BELIEF_LABELS, dogmaText, formatPercent, beliefTendency } from './strings.js';

/** Callbacks the ideology drawer invokes. */
export interface IdeologyCallbacks {
  onClose(): void;
  /** Focus a notable adherent / the prophet (opens its biography). */
  onFocusMember(slot: number): void;
  /** Open a related ideology's page (parent or child sect). */
  onOpenIdeology(ideologyId: number): void;
  /** Open the nation page for a realm that carries this faith (Phase 4). */
  onOpenRealm(polityId: number): void;
}

export class IdeologyDrawer implements Disposable {
  private readonly root: HTMLDivElement;
  private readonly callbacks: IdeologyCallbacks;
  private readonly chronicleOpts: ChronicleOptions;
  private readonly ticksPerYear: number;

  constructor(
    container: HTMLElement,
    callbacks: IdeologyCallbacks,
    chronicleOpts: ChronicleOptions,
    ticksPerYear: number,
  ) {
    this.callbacks = callbacks;
    this.chronicleOpts = chronicleOpts;
    this.ticksPerYear = ticksPerYear;
    this.root = document.createElement('div');
    this.root.className = 'arcadia-ideology arcadia-hidden';
    container.appendChild(this.root);
  }

  /** Show the page for an ideology (replacing any current content). */
  show(page: IdeologyPage): void {
    this.root.replaceChildren();

    // Header: the faith name, tinted with its hue, + close.
    const header = document.createElement('div');
    header.className = 'arcadia-saga-header';
    const name = document.createElement('span');
    name.className = 'arcadia-saga-name';
    name.textContent = page.name;
    name.style.color = `hsl(${page.hue.toFixed(0)}, 70%, 64%)`;
    header.appendChild(name);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'arcadia-btn arcadia-saga-close';
    close.textContent = UI_STRINGS.ideoClose;
    close.addEventListener('click', () => this.callbacks.onClose());
    header.appendChild(close);
    this.root.appendChild(header);

    // Summary: founding year, adherents, fervour.
    const foundedYears = Math.max(0, Math.floor(page.foundedTick / this.ticksPerYear));
    const summary = document.createElement('div');
    summary.className = 'arcadia-saga-summary';
    summary.textContent =
      `${UI_STRINGS.ideoFounded}: ${UI_STRINGS.tickLabel} ${years(foundedYears)} · ` +
      `${UI_STRINGS.ideoSize}: ${page.size} · ` +
      `${UI_STRINGS.ideoConviction}: ${formatPercent(page.meanConviction)}`;
    this.root.appendChild(summary);

    // Prophet / founder (clickable → biography).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.ideoProphet));
    const prophet = document.createElement('div');
    if (page.prophetName !== '' && page.prophetSlot >= 0) {
      prophet.className = 'arcadia-saga-notable arcadia-clickable';
      prophet.textContent = page.prophetName;
      prophet.addEventListener('click', () => this.callbacks.onFocusMember(page.prophetSlot));
    } else {
      prophet.className = 'arcadia-muted';
      prophet.textContent = UI_STRINGS.ideoNoProphet;
    }
    this.root.appendChild(prophet);

    // Dogma / tenets (derived Spanish creed from the mean belief vector).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.ideoDogma));
    const dogma = document.createElement('div');
    dogma.className = 'arcadia-ideology-dogma';
    const dogmaLines = dogmaText(page.tenetKeys);
    dogma.textContent = dogmaLines !== '' ? dogmaLines : UI_STRINGS.ideoNoDogma;
    this.root.appendChild(dogma);

    // Behavioral tendency (Slice 2b, ADR-0018): the conduct this credo's axes
    // push (e.g. "credo militante y comunal") — belief→behavior made legible.
    const tendency = beliefTendency(page.tenetKeys);
    if (tendency !== '') {
      this.root.appendChild(this.sectionTitle(UI_STRINGS.ideoTendency));
      const tend = document.createElement('div');
      tend.className = 'arcadia-ideology-dogma';
      tend.textContent = tendency;
      this.root.appendChild(tend);
    }

    // Belief profile: the mean belief vector (the faith's signature).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.ideoProfile));
    const beliefs = document.createElement('div');
    beliefs.className = 'arcadia-bio-bars';
    for (const axis of BELIEF_AXES) {
      beliefs.appendChild(this.bar(BELIEF_LABELS[axis], page.meanBelief[axis]));
    }
    this.root.appendChild(beliefs);

    // Growth curve (adherents over time).
    if (page.sizeHistory.length > 1) {
      this.root.appendChild(this.sectionTitle(UI_STRINGS.ideoGrowth));
      this.root.appendChild(this.sparkline(page));
    }

    // Schism tree: parent faith (clickable) + child sects (clickable).
    if (page.parent !== null || page.children.length > 0) {
      this.root.appendChild(this.sectionTitle(UI_STRINGS.ideoChildren));
      const tree = document.createElement('div');
      tree.className = 'arcadia-ideology-tree';
      if (page.parent !== null) {
        const p = page.parent;
        const parentRow = document.createElement('div');
        parentRow.className = 'arcadia-saga-rivalry arcadia-clickable';
        parentRow.textContent = `${UI_STRINGS.ideoParent}: ${p.name}`;
        parentRow.addEventListener('click', () => this.callbacks.onOpenIdeology(p.id));
        tree.appendChild(parentRow);
      }
      for (const child of page.children) {
        const row = document.createElement('div');
        row.className = 'arcadia-saga-rivalry arcadia-clickable';
        row.textContent = `↳ ${child.name}`;
        row.addEventListener('click', () => this.callbacks.onOpenIdeology(child.id));
        tree.appendChild(row);
      }
      this.root.appendChild(tree);
    }

    // Notable adherents (clickable → biography), prophet flagged.
    this.root.appendChild(this.sectionTitle(UI_STRINGS.ideoNotables));
    const notables = document.createElement('div');
    notables.className = 'arcadia-saga-notables';
    for (const n of page.notables) {
      const row = document.createElement('div');
      row.className = 'arcadia-saga-notable arcadia-clickable';
      row.textContent = n.isProphet ? `${n.name} (${UI_STRINGS.ideoProphetTag})` : n.name;
      row.addEventListener('click', () => this.callbacks.onFocusMember(n.slot));
      notables.appendChild(row);
    }
    this.root.appendChild(notables);

    // Martyrs (venerated names).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.ideoMartyrs));
    const martyrs = document.createElement('div');
    martyrs.className = 'arcadia-ideology-martyrs';
    if (page.martyrs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'arcadia-muted';
      empty.textContent = UI_STRINGS.ideoNoMartyrs;
      martyrs.appendChild(empty);
    } else {
      martyrs.textContent = page.martyrs.join(' · ');
    }
    this.root.appendChild(martyrs);

    // Carrier realms (Phase 4): which nations hold this as their dominant faith,
    // clickable → nation page (ideology pages show which realms carry the faith).
    if (page.carriedByRealms.length > 0) {
      this.root.appendChild(this.sectionTitle(UI_STRINGS.ideoRealms));
      const realms = document.createElement('div');
      realms.className = 'arcadia-ideology-realms';
      for (const r of page.carriedByRealms) {
        const row = document.createElement('span');
        row.className = 'arcadia-clickable arcadia-ideology-realm';
        row.textContent = r.name;
        row.addEventListener('click', () => this.callbacks.onOpenRealm(r.id));
        realms.appendChild(row);
      }
      this.root.appendChild(realms);
    }

    // Faith chronicle events (rendered to Spanish, newest-first).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.ideoEvents));
    const events = document.createElement('div');
    events.className = 'arcadia-bio-deeds';
    if (page.events.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'arcadia-bio-deed arcadia-muted';
      empty.textContent = UI_STRINGS.ideoNoEvents;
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

  private sparkline(page: IdeologyPage): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = 'arcadia-saga-spark';
    let max = 1;
    for (const s of page.sizeHistory) if (s.size > max) max = s.size;
    for (const s of page.sizeHistory) {
      const bar = document.createElement('span');
      bar.className = 'arcadia-saga-spark-bar';
      bar.style.height = `${Math.max(2, Math.round((s.size / max) * 28))}px`;
      bar.style.background = `hsl(${page.hue.toFixed(0)}, 60%, 57%)`;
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
