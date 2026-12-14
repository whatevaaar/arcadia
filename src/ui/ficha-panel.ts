// Arcadia — the live subject panel ("ficha viva"), plain TS + DOM (ADR-0011/0016).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// A PERSISTENT, LIVE-UPDATING panel for the followed/selected subject — distinct
// from the click-only biography drawer (which stays). Three tabs:
//   - Individuo: archetype + role + mood + intent, beliefs + conviction, their
//     recent personal events (thread), and ranked, clickable relationships;
//   - Civilización: the live realm sheet (via the existing nation page);
//   - Linaje: a compact dynasty tree.
// It reads PROJECTIONS only (SubjectPanel / NationPage / Dynasty) and re-renders
// each frame from fresh data, so it is "live". All Spanish via strings/narrative
// (i18n boundary, ADR-0001/0006).

import type { Disposable } from '../engine/lifecycle.js';
import type { SubjectPanel } from '../sim/subject-panel.js';
import type { Dynasty } from '../sim/dynasty.js';
import type { NationPage } from '../sim/nation-page.js';
import { BELIEF_AXES } from '../sim/beliefs-axes.js';
import { archetypeIcon } from '../render/glyphs.js';
import { renderEvent, isDramatic } from '../narrative/chronicler.js';
import type { ChronicleOptions } from '../narrative/chronicler.js';
import { years } from '../narrative/morphology.js';
import {
  UI_STRINGS,
  BELIEF_LABELS,
  ACTION_LABELS,
  archetypeLabel,
  traitLabel,
  roleLabel,
  moodLabel,
  relationLabel,
  cultureLabel,
  dogmaText,
  beliefTendency,
  doctrineLabel,
} from './strings.js';
import type { ActionKind } from '../sim/utility-ai.js';

/** Which tab the ficha is showing. */
export type FichaTab = 'individual' | 'realm' | 'lineage';

/** Callbacks the ficha invokes. */
export interface FichaCallbacks {
  onClose(): void;
  /** Jump-to/follow another being (relationship or lineage click). */
  onJumpBeing(slot: number): void;
  /** Open the realm's nation page / follow it. */
  onOpenRealm(polityId: number): void;
  /** Open the clan's saga drawer (Wave 4 B — the clan line is now clickable). */
  onOpenClan(clanId: number): void;
  /** Open the faith's ideology drawer (Wave 4 B — the faith line is clickable). */
  onOpenIdeology(ideologyId: number): void;
}

/** The live data the ficha renders (all projection-only). */
export interface FichaData {
  readonly panel: SubjectPanel;
  /** The subject's realm sheet (if any), for the Civilización tab. */
  readonly nation: NationPage | null;
  /** The subject's dynasty tree, for the Linaje tab. */
  readonly dynasty: Dynasty | null;
  /** How many ticks we have been following this being AS THE STICKY PROTAGONIST
   * (Wave 4 Tier 0), or -1 if this subject is not the protagonist. Drives the
   * pinned "siguiendo a X · N ticks · …" header. Presentation-only. */
  readonly followingTicks: number;
}

export class FichaPanel implements Disposable {
  private readonly root: HTMLDivElement;
  private readonly callbacks: FichaCallbacks;
  private readonly chronicleOpts: ChronicleOptions;
  private readonly ticksPerYear: number;
  private tab: FichaTab = 'individual';
  private lastSlot = -1;

  constructor(
    container: HTMLElement,
    callbacks: FichaCallbacks,
    chronicleOpts: ChronicleOptions,
    ticksPerYear: number,
  ) {
    this.callbacks = callbacks;
    this.chronicleOpts = chronicleOpts;
    this.ticksPerYear = ticksPerYear;
    this.root = document.createElement('div');
    this.root.className = 'arcadia-ficha arcadia-hidden';
    container.appendChild(this.root);
  }

  /** Render (or re-render) the ficha for the current subject. Called each frame. */
  show(data: FichaData): void {
    // Reset to the Individuo tab when the subject changes.
    if (data.panel.slot !== this.lastSlot) {
      this.tab = 'individual';
      this.lastSlot = data.panel.slot;
    }
    this.root.replaceChildren();
    this.root.appendChild(this.header(data.panel));
    // Wave 4: the pinned "siguiendo a X · N ticks · edad · ánimo · arquetipo"
    // header, shown only while this subject is the sticky protagonist.
    if (data.followingTicks >= 0) {
      this.root.appendChild(this.followingHeader(data.panel, data.followingTicks));
    }
    this.root.appendChild(this.tabs(data));
    if (this.tab === 'individual') this.renderIndividual(data.panel, data.nation);
    else if (this.tab === 'realm') this.renderRealm(data);
    else this.renderLineage(data.dynasty);
    this.root.classList.remove('arcadia-hidden');
  }

  hide(): void {
    this.root.classList.add('arcadia-hidden');
    this.lastSlot = -1;
  }

  // --- Header + tabs ---------------------------------------------------------

  private header(p: SubjectPanel): HTMLDivElement {
    const header = document.createElement('div');
    header.className = 'arcadia-ficha-header';
    const title = document.createElement('div');
    title.className = 'arcadia-ficha-title';
    const icon = document.createElement('span');
    icon.className = 'arcadia-ficha-icon';
    icon.textContent = archetypeIcon(p.archetype.key);
    const name = document.createElement('span');
    name.className = 'arcadia-ficha-name';
    name.textContent = p.name;
    title.appendChild(icon);
    title.appendChild(name);
    const live = document.createElement('span');
    live.className = 'arcadia-ficha-live';
    live.textContent = UI_STRINGS.fichaLiveTag;
    title.appendChild(live);
    header.appendChild(title);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'arcadia-btn arcadia-ficha-close';
    close.textContent = UI_STRINGS.fichaClose;
    close.addEventListener('click', () => this.callbacks.onClose());
    header.appendChild(close);
    return header;
  }

  /** The pinned protagonist header: "siguiendo a X · durante N ticks · edad ·
   * ánimo · arquetipo" (Wave 4 Tier 0). All Spanish, derived from the panel. */
  private followingHeader(p: SubjectPanel, followingTicks: number): HTMLDivElement {
    const bar = document.createElement('div');
    bar.className = 'arcadia-ficha-following';
    const ageYears = Math.max(0, Math.floor(p.age / this.ticksPerYear));
    const parts = [
      `${UI_STRINGS.fichaFollowing} ${p.name}`,
      `${UI_STRINGS.fichaFollowingFor} ${followingTicks} ${UI_STRINGS.fichaTicks}`,
      years(ageYears),
      moodLabel(p.mood),
      archetypeLabel(p.archetype.key),
    ];
    bar.textContent = parts.join(' · ');
    return bar;
  }

  private tabs(data: FichaData): HTMLDivElement {
    const row = document.createElement('div');
    row.className = 'arcadia-ficha-tabs';
    const mk = (tab: FichaTab, label: string, enabled: boolean): void => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'arcadia-btn arcadia-ficha-tab';
      if (tab === this.tab) b.classList.add('arcadia-active');
      if (!enabled) b.disabled = true;
      b.textContent = label;
      b.addEventListener('click', () => {
        this.tab = tab;
        this.show(data);
      });
      row.appendChild(b);
    };
    mk('individual', UI_STRINGS.fichaTabIndividual, true);
    mk('realm', UI_STRINGS.fichaTabRealm, data.nation !== null);
    mk('lineage', UI_STRINGS.fichaTabLineage, data.dynasty !== null);
    return row;
  }

  // --- Individuo tab ---------------------------------------------------------

  private renderIndividual(p: SubjectPanel, nation: NationPage | null): void {
    // Summary: culture, age, archetype traits.
    const summary = document.createElement('div');
    summary.className = 'arcadia-ficha-summary';
    const ageYears = Math.max(0, Math.floor(p.age / this.ticksPerYear));
    summary.textContent = `${cultureLabel(p.cultureId)} · ${years(ageYears)}`;
    this.root.appendChild(summary);

    // Archetype line (label + traits), the "personality in natural language".
    const archLine = document.createElement('div');
    archLine.className = 'arcadia-ficha-archetype';
    const traits = p.archetype.traits.map((t) => traitLabel(t)).join(', ');
    archLine.textContent =
      `${archetypeLabel(p.archetype.key)}` + (traits !== '' ? ` — ${traits}` : '');
    this.root.appendChild(archLine);

    // Role / mood / intent chips.
    const chips = document.createElement('div');
    chips.className = 'arcadia-ficha-chips';
    chips.appendChild(this.chip(UI_STRINGS.fichaRole, roleLabel(p.role)));
    chips.appendChild(this.chip(UI_STRINGS.fichaMood, moodLabel(p.mood)));
    chips.appendChild(
      this.chip(UI_STRINGS.fichaIntent, ACTION_LABELS[p.action as ActionKind] ?? p.action),
    );
    this.root.appendChild(chips);

    // Clan / faith / realm context lines (Wave 4 B): each now carries its MEANING,
    // in Spanish, all derived — a color swatch + clickable clan, a one-line creed +
    // clickable faith, and a realm founding year + doctrine.
    const ctx = document.createElement('div');
    ctx.className = 'arcadia-ficha-context';

    // Clan: a color swatch in the clan hue + clickable → the clan saga drawer.
    if (p.clanId >= 0 && p.clanName !== '') {
      const line = this.tagLine(UI_STRINGS.bioClan, p.clanName);
      if (p.clanHue >= 0) {
        const swatch = document.createElement('span');
        swatch.className = 'arcadia-ficha-swatch';
        swatch.style.background = `hsl(${p.clanHue.toFixed(0)}, 62%, 55%)`;
        line.insertBefore(swatch, line.firstChild);
      }
      line.classList.add('arcadia-clickable');
      line.addEventListener('click', () => this.callbacks.onOpenClan(p.clanId));
      ctx.appendChild(line);
    }

    // Faith: the name + the derived one-line creed & tendency, clickable → ideology.
    if (p.beliefs.faithName !== '') {
      const line = this.tagLine(UI_STRINGS.fichaFaith, p.beliefs.faithName);
      line.classList.add('arcadia-clickable');
      if (p.beliefs.ideologyId >= 0) {
        line.addEventListener('click', () => this.callbacks.onOpenIdeology(p.beliefs.ideologyId));
      }
      ctx.appendChild(line);
      // The creed one-liner: the dominant dogma tenet(s) + the behavioral tendency.
      const creedText = dogmaText(p.beliefs.tenetKeys);
      const tendency = beliefTendency(p.beliefs.tenetKeys);
      const creedLine = [creedText, tendency].filter((s) => s !== '').join(' · ');
      if (creedLine !== '') {
        const creed = document.createElement('div');
        creed.className = 'arcadia-ficha-creed';
        creed.textContent = creedLine;
        ctx.appendChild(creed);
      }
    }

    // Realm: the name + founding year + doctrine (from the nation page), clickable.
    if (p.polityId >= 0 && p.polityName !== '') {
      let realmValue = p.polityName;
      if (nation !== null) {
        const extras: string[] = [];
        const foundedYears = Math.max(0, Math.floor(nation.foundedTick / this.ticksPerYear));
        extras.push(`${UI_STRINGS.fichaFoundedYear} ${foundedYears}`);
        if (nation.doctrine !== '' && nation.doctrine !== 'none') {
          extras.push(`${UI_STRINGS.fichaDoctrine}: ${doctrineLabel(nation.doctrine)}`);
        }
        if (extras.length > 0) realmValue = `${p.polityName} · ${extras.join(' · ')}`;
      }
      const line = this.tagLine(UI_STRINGS.bioRealm, realmValue);
      line.classList.add('arcadia-clickable');
      line.addEventListener('click', () => this.callbacks.onOpenRealm(p.polityId));
      ctx.appendChild(line);
    }
    this.root.appendChild(ctx);

    // Beliefs + conviction bars.
    this.root.appendChild(this.sectionTitle(UI_STRINGS.fichaBeliefs));
    const beliefs = document.createElement('div');
    beliefs.className = 'arcadia-bio-bars';
    for (const axis of BELIEF_AXES) {
      beliefs.appendChild(this.bar(BELIEF_LABELS[axis], p.beliefs.axes[axis] ?? 0));
    }
    beliefs.appendChild(this.bar(UI_STRINGS.fichaConviction, p.beliefs.conviction));
    this.root.appendChild(beliefs);

    // Relationships (ranked, clickable, with type + strength).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.fichaRelations));
    const rel = document.createElement('div');
    rel.className = 'arcadia-ficha-relations';
    if (p.relationships.length === 0) {
      rel.appendChild(this.muted(UI_STRINGS.fichaNoRelations));
    } else {
      for (const r of p.relationships) {
        const row = document.createElement('div');
        row.className =
          r.kind === 'rival'
            ? 'arcadia-ficha-relation arcadia-ficha-relation-rival arcadia-clickable'
            : 'arcadia-ficha-relation arcadia-clickable';
        const nm = document.createElement('span');
        nm.className = 'arcadia-ficha-relation-name';
        nm.textContent = r.name;
        const kind = document.createElement('span');
        kind.className = 'arcadia-ficha-relation-kind';
        kind.textContent = relationLabel(r.kind);
        const str = document.createElement('span');
        str.className = 'arcadia-ficha-relation-strength';
        str.style.width = `${Math.round(r.strength * 100)}%`;
        const track = document.createElement('span');
        track.className = 'arcadia-ficha-relation-track';
        track.appendChild(str);
        row.appendChild(nm);
        row.appendChild(kind);
        row.appendChild(track);
        if (r.slot >= 0) row.addEventListener('click', () => this.callbacks.onJumpBeing(r.slot));
        rel.appendChild(row);
      }
    }
    this.root.appendChild(rel);

    // Their thread: recent personal events, newest-first, rendered to Spanish.
    this.root.appendChild(this.sectionTitle(UI_STRINGS.fichaThread));
    const thread = document.createElement('div');
    thread.className = 'arcadia-ficha-thread';
    if (p.recentEvents.length === 0) {
      thread.appendChild(this.muted(UI_STRINGS.fichaNoThread));
    } else {
      for (const e of p.recentEvents) {
        const line = document.createElement('div');
        line.className = isDramatic(e.kind)
          ? 'arcadia-ficha-event arcadia-chronicle-dramatic'
          : 'arcadia-ficha-event';
        line.textContent = renderEvent(e, this.chronicleOpts);
        thread.appendChild(line);
      }
    }
    this.root.appendChild(thread);
  }

  // --- Civilización tab (live realm sheet) -----------------------------------

  private renderRealm(data: FichaData): void {
    const nation = data.nation;
    if (nation === null) {
      this.root.appendChild(this.muted(UI_STRINGS.bioNoRealm));
      return;
    }
    const name = document.createElement('div');
    name.className = 'arcadia-ficha-archetype arcadia-clickable';
    name.textContent = nation.name;
    name.addEventListener('click', () => this.callbacks.onOpenRealm(nation.id));
    this.root.appendChild(name);

    const chips = document.createElement('div');
    chips.className = 'arcadia-ficha-chips';
    chips.appendChild(this.chip(UI_STRINGS.nationPopulation, String(nation.population)));
    chips.appendChild(
      this.chip(
        UI_STRINGS.nationRuler,
        nation.rulerName !== '' ? nation.rulerName : UI_STRINGS.nationNoRuler,
      ),
    );
    chips.appendChild(
      this.chip(
        UI_STRINGS.nationFaith,
        nation.dominantFaithName !== '' ? nation.dominantFaithName : UI_STRINGS.nationNoFaith,
      ),
    );
    this.root.appendChild(chips);

    // Member clans.
    this.root.appendChild(this.sectionTitle(UI_STRINGS.nationClans));
    const clans = document.createElement('div');
    clans.className = 'arcadia-ficha-relations';
    for (const c of nation.memberClans) {
      const row = document.createElement('div');
      row.className = 'arcadia-ficha-relation';
      row.textContent = `${c.name} · ${c.size}`;
      clans.appendChild(row);
    }
    this.root.appendChild(clans);

    // Wars (drama).
    this.root.appendChild(this.sectionTitle(UI_STRINGS.nationWars));
    const wars = document.createElement('div');
    wars.className = 'arcadia-ficha-relations';
    if (nation.wars.length === 0) {
      wars.appendChild(this.muted(UI_STRINGS.nationNoWars));
    } else {
      for (const w of nation.wars) {
        const row = document.createElement('div');
        row.className = 'arcadia-ficha-relation arcadia-ficha-relation-rival';
        row.textContent = w.rivalName !== '' ? w.rivalName : '—';
        wars.appendChild(row);
      }
    }
    this.root.appendChild(wars);
  }

  // --- Linaje tab (compact dynasty tree) -------------------------------------

  private renderLineage(dynasty: Dynasty | null): void {
    if (dynasty === null || (dynasty.ancestors.length === 0 && dynasty.descendants.length === 0)) {
      this.root.appendChild(this.muted(UI_STRINGS.fichaNoLineage));
      return;
    }
    if (dynasty.ancestors.length > 0) {
      this.root.appendChild(this.sectionTitle(UI_STRINGS.fichaAncestors));
      this.root.appendChild(this.lineageList(dynasty.ancestors));
    }
    if (dynasty.descendants.length > 0) {
      this.root.appendChild(this.sectionTitle(UI_STRINGS.fichaDescendants));
      this.root.appendChild(this.lineageList(dynasty.descendants));
    }
  }

  private lineageList(
    nodes: readonly { slot: number; name: string; generation: number }[],
  ): HTMLDivElement {
    const list = document.createElement('div');
    list.className = 'arcadia-ficha-lineage';
    for (const n of nodes) {
      const row = document.createElement('div');
      const depth = Math.min(4, Math.abs(n.generation));
      row.className = 'arcadia-ficha-lineage-node arcadia-clickable';
      row.style.paddingLeft = `${depth * 10}px`;
      row.textContent = n.name !== '' ? n.name : `#${n.slot}`;
      if (n.slot >= 0) row.addEventListener('click', () => this.callbacks.onJumpBeing(n.slot));
      list.appendChild(row);
    }
    return list;
  }

  // --- Small builders --------------------------------------------------------

  private sectionTitle(text: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'arcadia-bio-section';
    el.textContent = text;
    return el;
  }

  private chip(label: string, value: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'arcadia-ficha-chip';
    const l = document.createElement('span');
    l.className = 'arcadia-label';
    l.textContent = label;
    const v = document.createElement('span');
    v.className = 'arcadia-ficha-chip-value';
    v.textContent = value;
    el.appendChild(l);
    el.appendChild(v);
    return el;
  }

  private tagLine(label: string, value: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'arcadia-ficha-tagline';
    const l = document.createElement('span');
    l.className = 'arcadia-label';
    l.textContent = `${label}: `;
    const v = document.createElement('span');
    v.className = 'arcadia-ficha-tag-value';
    v.textContent = value;
    el.appendChild(l);
    el.appendChild(v);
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

  private muted(text: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'arcadia-muted';
    el.textContent = text;
    return el;
  }

  dispose(): void {
    if (this.root.parentElement !== null) this.root.parentElement.removeChild(this.root);
  }
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
