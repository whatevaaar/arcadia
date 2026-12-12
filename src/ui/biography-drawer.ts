// Arcadia — the click-to-biography drawer (plain TS + DOM, ADR-0011).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Clicking a being opens this drawer with its Spanish biography: name, age,
// lineage, genes, current needs, and notable deeds/memory (brief §UI). It reads
// a BeingBiography projection and renders event deeds via the chronicler. All
// Spanish comes from the strings/narrative modules (i18n boundary, ADR-0006).

import type { Disposable } from '../engine/lifecycle.js';
import type { BeingBiography } from '../sim/biography.js';
import { GENE_KEYS, NEED_KEYS } from '../sim/genes.js';
import { BELIEF_AXES } from '../sim/beliefs-axes.js';
import type { ActionKind } from '../sim/utility-ai.js';
import { renderEvent, isDramatic } from '../narrative/chronicler.js';
import type { ChronicleOptions } from '../narrative/chronicler.js';
import {
  UI_STRINGS,
  GENE_LABELS,
  NEED_LABELS,
  BELIEF_LABELS,
  ACTION_LABELS,
  cultureLabel,
  formatPercent,
} from './strings.js';
import { years } from '../narrative/morphology.js';

/** Callbacks the drawer invokes. */
export interface BiographyCallbacks {
  onClose(): void;
  /** Open the saga for the being's clan (Phase 2); clanId >= 0. */
  onOpenClan(clanId: number): void;
  /** Open the page for the being's ideology (Phase 3); ideologyId >= 0. */
  onOpenIdeology(ideologyId: number): void;
  /** Open the nation page for the being's realm (Phase 4); polityId >= 0. */
  onOpenRealm(polityId: number): void;
}

export class BiographyDrawer implements Disposable {
  private readonly root: HTMLDivElement;
  private readonly callbacks: BiographyCallbacks;
  private readonly chronicleOpts: ChronicleOptions;
  /** Ticks that map to one displayed "año" (presentation scaling). */
  private readonly ticksPerYear: number;

  constructor(
    container: HTMLElement,
    callbacks: BiographyCallbacks,
    chronicleOpts: ChronicleOptions,
    ticksPerYear: number,
  ) {
    this.callbacks = callbacks;
    this.chronicleOpts = chronicleOpts;
    this.ticksPerYear = ticksPerYear;
    this.root = document.createElement('div');
    this.root.className = 'arcadia-bio arcadia-hidden';
    container.appendChild(this.root);
  }

  /** Show the biography for a being (replacing any current content). */
  show(bio: BeingBiography): void {
    this.root.replaceChildren();

    const header = document.createElement('div');
    header.className = 'arcadia-bio-header';
    const name = document.createElement('span');
    name.className = 'arcadia-bio-name';
    name.textContent = bio.name;
    header.appendChild(name);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'arcadia-btn arcadia-bio-close';
    close.textContent = UI_STRINGS.bioClose;
    close.addEventListener('click', () => this.callbacks.onClose());
    header.appendChild(close);
    this.root.appendChild(header);

    // Summary line: culture, age, maturity.
    const summary = document.createElement('div');
    summary.className = 'arcadia-bio-summary';
    const ageYears = Math.max(0, Math.floor(bio.age / this.ticksPerYear));
    summary.textContent =
      `${cultureLabel(bio.cultureId)} · ${UI_STRINGS.bioAge}: ${years(ageYears)} · ` +
      `${bio.mature ? UI_STRINGS.bioMature : UI_STRINGS.bioYoung}`;
    this.root.appendChild(summary);

    // Clan line (Phase 2): the being's derived clan, clickable -> clan saga.
    const clanLine = document.createElement('div');
    clanLine.className = 'arcadia-bio-clan';
    const clanLabel = document.createElement('span');
    clanLabel.className = 'arcadia-label';
    clanLabel.textContent = `${UI_STRINGS.bioClan}: `;
    clanLine.appendChild(clanLabel);
    const clanValue = document.createElement('span');
    if (bio.clanId >= 0 && bio.clanName !== '') {
      clanValue.className = 'arcadia-bio-clan-name arcadia-clickable';
      clanValue.textContent = bio.clanName;
      clanValue.addEventListener('click', () => this.callbacks.onOpenClan(bio.clanId));
    } else {
      clanValue.className = 'arcadia-muted';
      clanValue.textContent = UI_STRINGS.bioNoClan;
    }
    clanLine.appendChild(clanValue);
    this.root.appendChild(clanLine);

    // Faith line (Phase 3): the being's derived ideology, clickable -> page, plus
    // a prophet marker when applicable.
    const faithLine = document.createElement('div');
    faithLine.className = 'arcadia-bio-clan';
    const faithLabel = document.createElement('span');
    faithLabel.className = 'arcadia-label';
    faithLabel.textContent = `${UI_STRINGS.bioFaith}: `;
    faithLine.appendChild(faithLabel);
    const faithValue = document.createElement('span');
    if (bio.ideologyId >= 0 && bio.ideologyName !== '') {
      faithValue.className = 'arcadia-bio-clan-name arcadia-clickable';
      faithValue.textContent = bio.isProphet
        ? `${bio.ideologyName} (${UI_STRINGS.bioProphet})`
        : bio.ideologyName;
      faithValue.addEventListener('click', () => this.callbacks.onOpenIdeology(bio.ideologyId));
    } else {
      faithValue.className = 'arcadia-muted';
      faithValue.textContent = UI_STRINGS.bioNoFaith;
    }
    faithLine.appendChild(faithValue);
    this.root.appendChild(faithLine);

    // Realm line (Phase 4): the being's derived realm, clickable -> nation page,
    // plus a ruler marker when applicable (allegiance/realm, brief §biography).
    const realmLine = document.createElement('div');
    realmLine.className = 'arcadia-bio-clan';
    const realmLabel = document.createElement('span');
    realmLabel.className = 'arcadia-label';
    realmLabel.textContent = `${UI_STRINGS.bioRealm}: `;
    realmLine.appendChild(realmLabel);
    const realmValue = document.createElement('span');
    if (bio.polityId >= 0 && bio.polityName !== '') {
      realmValue.className = 'arcadia-bio-clan-name arcadia-clickable';
      realmValue.textContent = bio.isRuler
        ? `${bio.polityName} (${UI_STRINGS.bioRuler})`
        : bio.polityName;
      realmValue.addEventListener('click', () => this.callbacks.onOpenRealm(bio.polityId));
    } else {
      realmValue.className = 'arcadia-muted';
      realmValue.textContent = UI_STRINGS.bioNoRealm;
    }
    realmLine.appendChild(realmValue);
    this.root.appendChild(realmLine);

    // Vital stats: action, health, salience, offspring.
    const stats = document.createElement('div');
    stats.className = 'arcadia-bio-stats';
    stats.appendChild(
      this.stat(UI_STRINGS.bioAction, ACTION_LABELS[bio.action as ActionKind] ?? bio.action),
    );
    stats.appendChild(this.stat(UI_STRINGS.bioHealth, formatPercent(bio.health)));
    stats.appendChild(this.stat(UI_STRINGS.bioOffspring, String(bio.offspringCount)));
    stats.appendChild(this.stat(UI_STRINGS.bioSalience, formatPercent(clamp01(bio.salience / 5))));
    this.root.appendChild(stats);

    // Genes.
    this.root.appendChild(this.sectionTitle(UI_STRINGS.bioGenes));
    const genes = document.createElement('div');
    genes.className = 'arcadia-bio-bars';
    for (const g of GENE_KEYS) {
      genes.appendChild(this.bar(GENE_LABELS[g], bio.genes[g]));
    }
    this.root.appendChild(genes);

    // Needs.
    this.root.appendChild(this.sectionTitle(UI_STRINGS.bioNeeds));
    const needs = document.createElement('div');
    needs.className = 'arcadia-bio-bars';
    for (const nd of NEED_KEYS) {
      needs.appendChild(this.bar(NEED_LABELS[nd], bio.needs[nd]));
    }
    this.root.appendChild(needs);

    // Beliefs (Phase 3): the being's belief vector + conviction bar.
    this.root.appendChild(this.sectionTitle(UI_STRINGS.bioBeliefs));
    const beliefs = document.createElement('div');
    beliefs.className = 'arcadia-bio-bars';
    for (const axis of BELIEF_AXES) {
      beliefs.appendChild(this.bar(BELIEF_LABELS[axis], bio.beliefs[axis]));
    }
    beliefs.appendChild(this.bar(UI_STRINGS.bioConviction, bio.conviction));
    this.root.appendChild(beliefs);

    // Lineage.
    this.root.appendChild(this.sectionTitle(UI_STRINGS.bioLineage));
    const lineage = document.createElement('div');
    lineage.className = 'arcadia-bio-lineage';
    lineage.textContent =
      bio.parentNames.length > 0 ? bio.parentNames.join(' · ') : UI_STRINGS.bioFounder;
    this.root.appendChild(lineage);

    // Social ties (Phase 2): the being's strongest affinities, clanmates marked.
    this.root.appendChild(this.sectionTitle(UI_STRINGS.bioTies));
    const ties = document.createElement('div');
    ties.className = 'arcadia-bio-ties';
    if (bio.ties.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'arcadia-muted';
      empty.textContent = UI_STRINGS.bioNoTies;
      ties.appendChild(empty);
    } else {
      for (const t of bio.ties) {
        const row = document.createElement('div');
        row.className = t.sameClan ? 'arcadia-bio-tie arcadia-bio-tie-clan' : 'arcadia-bio-tie';
        row.textContent = t.name;
        ties.appendChild(row);
      }
    }
    this.root.appendChild(ties);

    // Deeds (notable events), newest-first, rendered to Spanish.
    this.root.appendChild(this.sectionTitle(UI_STRINGS.bioDeeds));
    const deeds = document.createElement('div');
    deeds.className = 'arcadia-bio-deeds';
    if (bio.deeds.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'arcadia-bio-deed arcadia-muted';
      empty.textContent = UI_STRINGS.bioNoDeeds;
      deeds.appendChild(empty);
    } else {
      for (const event of bio.deeds) {
        const line = document.createElement('div');
        line.className = isDramatic(event.kind)
          ? 'arcadia-bio-deed arcadia-chronicle-dramatic'
          : 'arcadia-bio-deed';
        line.textContent = renderEvent(event, this.chronicleOpts);
        deeds.appendChild(line);
      }
    }
    this.root.appendChild(deeds);

    this.root.classList.remove('arcadia-hidden');
  }

  hide(): void {
    this.root.classList.add('arcadia-hidden');
  }

  private sectionTitle(text: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'arcadia-bio-section';
    el.textContent = text;
    return el;
  }

  private stat(label: string, value: string): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = 'arcadia-bio-stat';
    const l = document.createElement('span');
    l.className = 'arcadia-label';
    l.textContent = label;
    const v = document.createElement('span');
    v.className = 'arcadia-bio-stat-value';
    v.textContent = value;
    wrap.appendChild(l);
    wrap.appendChild(v);
    return wrap;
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
