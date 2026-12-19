import { Loop } from './loop.js';
import { createWorld, loadWorld, saveWorld } from '../sim/genesis/world.js';
import { stepWorld } from '../sim/genesis/life.js';
import { HABITS, meaningfulMemories } from '../sim/genesis/personhood.js';
import {
  eventWeight,
  rankedHistory,
  rankedThreads,
  isMilestone,
  verifiedCauses,
  villageRisks,
} from '../sim/genesis/chronicle.js';
import { alive, DAY_TICKS } from '../sim/genesis/model.js';
import type { Being, BeingId, GenesisState } from '../sim/genesis/model.js';
import { buildWorldUrl, generateSeedFromEntropy } from './seed.js';
import { GenesisRenderer, drawPortrait, palette } from '../render/genesis-renderer.js';
import { ACTION, GOAL, TRAIT, reasonLabel, eventText, BUILDING } from '../ui/genesis-strings.js';
import { faith, OATHS } from '../sim/genesis/culture.js';
import { capacity, season } from '../sim/genesis/economy.js';
import type { SpeedStep } from '../engine/time.js';
import '../ui/genesis.css';

const SAVE_KEY = 'arcadia-genesis-checkpoint-v2';
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}
function portrait(b: Being): HTMLCanvasElement {
  const canvas = el('canvas', 'g-portrait');
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (ctx) drawPortrait(ctx, b, 0, 0, 3);
  return canvas;
}

export class GenesisApp {
  private state: GenesisState;
  private selected: BeingId | null = null;
  private follow = false;
  private selectedPlace: number | null = null;
  private timelineOpen = false;
  private readonly favorites = new Set<BeingId>();
  private readonly loop: Loop;
  private readonly header = el('header', 'g-header');
  private readonly cast = el('section', 'g-cast');
  private readonly detail = el('section', 'g-detail');
  private readonly stories = el('section', 'g-stories');
  private readonly feed = el('section', 'g-feed');
  private readonly status = el('p', 'g-status');
  private readonly village = el('section', 'g-village');
  private readonly clock = el('span', 'g-clock');
  private readonly canvas = el('canvas', 'g-world');
  private readonly renderer: GenesisRenderer;
  private readonly focus = el('button', 'g-button', 'Seguir');
  private readonly pause = el('button', 'g-button', 'Pausa');
  private speed: SpeedStep = 1;
  private readonly speedButtons = new Map<SpeedStep, HTMLButtonElement>();
  private lastCast = '';
  constructor(root: HTMLElement, seed: string) {
    this.state = createWorld(seed, 8);
    this.selected = this.state.beings[0]?.id ?? null;
    root.classList.add('genesis');
    this.renderer = new GenesisRenderer(this.canvas);
    this.canvas.setAttribute('aria-label', 'Mapa de la comunidad. Selecciona un habitante.');
    this.canvas.addEventListener('click', (event) => {
      const id = this.renderer.pick(event, this.state);
      if (id !== null) this.select(id);
      else {
        const point = this.renderer.pointAt(event);
        const place = this.state.economy.villages
          .flatMap((v) => v.buildings)
          .find((b) => (b.x - point.x) ** 2 + (b.y - point.y) ** 2 < 32 ** 2);
        if (place) this.selectPlace(place.id);
      }
    });
    this.canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        this.renderer.setZoom(this.renderer.getZoom() + (event.deltaY < 0 ? 0.2 : -0.2));
      },
      { passive: false },
    );
    this.loop = new Loop({
      tick: () => stepWorld(this.state),
      render: () =>
        this.renderer.render(
          this.state,
          this.selected,
          this.follow,
          this.state.economy.villages
            .flatMap((v) => v.buildings)
            .find((b) => b.id === this.selectedPlace),
        ),
      afterFrame: (ticks) => {
        if (ticks > 0 && this.state.tick % 30 < ticks) this.refresh();
      },
    });
    const brand = el('div', 'g-brand');
    brand.append(el('strong', '', 'ARCADIA'), el('small', '', 'Second Genesis'));
    const controls = el('nav', 'g-controls');
    this.pause.addEventListener('click', () => {
      this.loop.setPaused(!this.loop.isPaused());
      this.pause.textContent = this.loop.isPaused() ? 'Continuar' : 'Pausa';
    });
    controls.append(this.pause);
    for (const speed of [1, 2, 4, 8] as const) {
      const b = this.button(speed + '×', () => {
        this.speed = speed;
        this.loop.setSpeed(speed);
        this.refreshSpeed();
      });
      this.speedButtons.set(speed, b);
      controls.append(b);
    }
    const newWorld = this.button('Nuevo mundo', () => {
      this.state = createWorld(generateSeedFromEntropy(performance.now() + this.state.tick), 8);
      this.selected = this.state.beings.find(alive)?.id ?? null;
      this.selectedPlace = null;
      this.favorites.clear();
      this.follow = false;
      this.refresh();
    });
    controls.append(
      newWorld,
      this.button('Siguiente hito', () => {
        this.loop.setPaused(true);
        this.pause.textContent = 'Continuar';
        const before = this.state.nextEventId;
        for (let n = 0; n < DAY_TICKS * 3; n++) {
          stepWorld(this.state);
          if (this.state.history.some((e) => e.id >= before && isMilestone(e))) break;
        }
        this.refresh();
        const next = this.state.history.find((e) => e.id >= before && isMilestone(e));
        this.status.textContent = next
          ? eventText(this.state, next)
          : 'Tres días de vida cotidiana; ningún hito importante.';
      }),
      this.button('Guardar', () => {
        try {
          localStorage.setItem(SAVE_KEY, saveWorld(this.state));
          this.status.textContent = 'Mundo guardado.';
        } catch {
          this.status.textContent = 'No se pudo guardar.';
        }
      }),
      this.button('Continuar guardado', () => {
        try {
          const raw = localStorage.getItem(SAVE_KEY);
          if (!raw) throw Error();
          this.state = loadWorld(raw);
          this.selected = this.state.beings.find(alive)?.id ?? null;
          this.selectedPlace = null;
          this.favorites.clear();
          this.follow = false;
          this.refresh();
          this.status.textContent = 'Mundo recuperado.';
        } catch {
          this.status.textContent = 'No hay guardado compatible.';
        }
      }),
    );
    this.header.append(brand, this.clock, controls);
    const stage = el('div', 'g-stage');
    const canvasWrap = el('div', 'g-canvas-wrap');
    const mapToolbar = el('div', 'g-map-toolbar');
    mapToolbar.append(
      this.button('−', () => this.renderer.setZoom(this.renderer.getZoom() - 0.3)),
      this.button('+', () => this.renderer.setZoom(this.renderer.getZoom() + 0.3)),
      this.button('Vista general', () => {
        this.follow = false;
        this.renderer.setZoom(1);
        this.refresh();
      }),
      this.focus,
    );
    this.focus.addEventListener('click', () => {
      this.follow = !this.follow;
      if (this.follow) this.renderer.setZoom(2);
      this.refresh();
    });
    canvasWrap.append(this.canvas, mapToolbar);
    stage.append(canvasWrap, this.village, this.cast);
    const aside = el('aside', 'g-aside');
    aside.append(
      this.detail,
      el('h2', 'g-section-title', 'Historias'),
      this.stories,
      el('h2', 'g-section-title', 'Crónica'),
      this.feed,
    );
    const body = el('main', 'g-body');
    body.append(stage, aside);
    root.append(this.header, body, this.status);
    this.refreshSpeed();
    this.refresh();
  }
  start(): void {
    this.loop.start();
  }
  private button(text: string, action: () => void): HTMLButtonElement {
    const b = el('button', 'g-button', text);
    b.addEventListener('click', action);
    return b;
  }
  private refreshSpeed(): void {
    for (const [speed, b] of this.speedButtons)
      b.setAttribute('aria-pressed', String(speed === this.speed));
  }
  private select(id: BeingId): void {
    this.selectedPlace = null;
    this.selected = id;
    this.refresh();
  }
  private selectPlace(id: number): void {
    this.selected = null;
    this.selectedPlace = id;
    this.refresh();
  }
  private refresh(): void {
    const living = this.state.beings.filter(alive),
      day = 1 + Math.floor(this.state.tick / DAY_TICKS);
    const seasons = { spring: 'Primavera', summer: 'Verano', autumn: 'Otoño', winter: 'Invierno' };
    const risks = villageRisks(this.state);
    this.village.replaceChildren(
      ...this.state.economy.villages.map((v) => {
        const panel = el('div', 'g-village-panel');
        const risk = risks.find((r) => r.village === v.id)!;
        panel.dataset.risk = risk.status;
        panel.append(
          el('strong', '', v.name),
          ...(risk.status === 'critical'
            ? [el('strong', 'g-risk', 'Escasez grave')]
            : risk.status === 'abandoned'
              ? [el('strong', 'g-risk', 'Deshabitada')]
              : risk.forecastDays !== null
                ? [
                    el(
                      'strong',
                      'g-risk',
                      (risk.hazard === 'helada' ? 'Helada' : 'Sequía') +
                        ' en ' +
                        risk.forecastDays +
                        ' días',
                    ),
                  ]
                : risk.status === 'watch'
                  ? [el('strong', 'g-risk', 'Reservas bajas')]
                  : []),
          el(
            'span',
            '',
            `Comida ${v.food}/${capacity(v)} · Madera ${v.wood} · ${seasons[season(this.state.tick)]}`,
          ),
          el('span', '', '' + living.filter((b) => b.home === v.id).length + ' hab.'),
          ...this.state.culture.institutions
            .filter((i) => i.village === v.id)
            .map((i) => el('small', '', i.name)),
          ...this.state.civilization.knowledge
            .filter((k) => k.village === v.id)
            .map(() => el('small', '', 'Riego aprendido')),
          ...v.buildings.map((b) =>
            this.button(
              `${BUILDING[b.kind]} ${b.status === 'complete' ? '✓' : b.status === 'ruined' ? 'Ruina' : b.labor + '/' + b.required}`,
              () => this.selectPlace(b.id),
            ),
          ),
        );
        return panel;
      }),
    );
    this.clock.textContent = `Día ${day} · ${living.length} habitantes`;
    const url = buildWorldUrl(location.origin, location.pathname, this.state.seed);
    if (url !== location.href) history.replaceState(null, '', url);
    this.focus.textContent = this.follow ? 'Dejar de seguir' : 'Seguir';
    this.focus.disabled = this.selected === null && this.selectedPlace === null;
    const signature =
      this.state.beings.map((b) => `${b.id}:${b.died}:${this.favorites.has(b.id)}`).join('|') +
      ';' +
      this.selected;
    if (signature !== this.lastCast) {
      this.lastCast = signature;
      this.cast.replaceChildren(
        ...this.state.beings.map((b) => {
          const tile = el('button', 'g-being');
          tile.setAttribute('aria-pressed', String(b.id === this.selected));
          tile.style.setProperty('--being-color', palette(b));
          tile.append(
            portrait(b),
            el(
              'span',
              '',
              b.name + (alive(b) ? '' : ' †') + (this.favorites.has(b.id) ? ' ♥' : ''),
            ),
          );
          tile.addEventListener('click', () => this.select(b.id));
          return tile;
        }),
      );
    }
    this.detail.replaceChildren();
    const b = this.state.beings.find((b) => b.id === this.selected);
    const place = this.state.economy.villages
      .flatMap((v) => v.buildings)
      .find((b) => b.id === this.selectedPlace);
    if (place) {
      const village = this.state.economy.villages.find((v) => v.buildings.includes(place));
      this.detail.append(
        el('h2', '', BUILDING[place.kind] ?? place.kind),
        el('p', 'g-muted', village?.name ?? ''),
        el(
          'p',
          '',
          place.status === 'complete'
            ? 'Terminada'
            : place.status === 'ruined'
              ? 'En ruinas'
              : 'En construcción: ' + place.labor + '/' + place.required,
        ),
        el('p', 'g-muted', 'Iniciada el día ' + (1 + Math.floor(place.created / DAY_TICKS))),
      );
      if (place.completed !== null)
        this.detail.append(
          el('p', 'g-muted', 'Terminada el día ' + (1 + Math.floor(place.completed / DAY_TICKS))),
        );
      if (place.builders.length) this.detail.append(el('h3', '', 'Quienes la construyeron'));
      for (const id of place.builders) {
        const builder = this.state.beings.find((b) => b.id === id);
        if (builder) this.detail.append(this.button(builder.name, () => this.select(id)));
      }
      if (place.event !== null) {
        const event = this.state.history.find((e) => e.id === place.event);
        if (event) this.detail.append(el('p', 'g-memory', eventText(this.state, event)));
      }
      const council = this.state.civilization.councils.find((c) => c.village === village?.id);
      const leader = this.state.beings.find((b) => b.id === council?.leader);
      if (leader)
        this.detail.append(this.button('Coordina: ' + leader.name, () => this.select(leader.id)));
    } else if (!b) {
      this.detail.append(
        el('h2', '', 'Conoce a la comunidad'),
        el(
          'p',
          'g-muted',
          'Selecciona un habitante para descubrir qué desea, sus vínculos y recuerdos.',
        ),
      );
    } else {
      const top = el('div', 'g-subject');
      top.append(portrait(b));
      const label = el('div');
      label.append(
        el('h2', '', b.name),
        el('p', 'g-muted', TRAIT[b.trait] + ' · ' + b.age + ' ciclos'),
      );
      top.append(
        label,
        this.button(this.favorites.has(b.id) ? '♥' : '♡', () => {
          if (this.favorites.has(b.id)) this.favorites.delete(b.id);
          else this.favorites.add(b.id);
          this.refresh();
        }),
      );
      this.detail.append(
        top,
        el('p', 'g-muted', HABITS[b.person.habit]),
        el('h3', '', GOAL[b.goal]),
        el(
          'p',
          'g-action',
          alive(b)
            ? b.intention
              ? ACTION[b.intention.kind] +
                (b.intention.target !== null
                  ? ' con ' +
                    (this.state.beings.find((other) => other.id === b.intention?.target)?.name ??
                      '')
                  : '') +
                ' · ' +
                reasonLabel(b.intention.reason)
              : 'Observa a su alrededor'
            : 'Su historia terminó.',
        ),
      );
      const attachment = this.state.beings.find((o) => o.id === b.person.attachment);
      if (attachment)
        this.detail.append(
          this.button(
            'Promesa: cuidar a ' + attachment.name + (alive(attachment) ? '' : ' †'),
            () => this.select(attachment.id),
          ),
        );
      if (b.person.grief.length)
        this.detail.append(
          el(
            'p',
            'g-action',
            'De duelo por ' +
              b.person.grief
                .map((g) => this.state.beings.find((o) => o.id === g.about)?.name)
                .join(', '),
          ),
        );
      const meters = el('div', 'g-meters');
      for (const [name, value] of [
        ['Ánimo', b.mood],
        ['Salud', b.health],
        ['Saciedad', 100 - b.hunger],
        ['Energía', b.energy],
      ] as const) {
        const line = el('div', 'g-meter');
        line.append(el('span', '', name));
        const progress = el('progress');
        progress.max = 100;
        progress.value = value;
        progress.setAttribute('aria-label', name);
        line.append(progress);
        meters.append(line);
      }
      this.detail.append(meters, el('p', 'g-muted', `Lleva ${b.food} comida · ${b.wood} madera`));
      const institution = faith(this.state, b);
      if (institution) {
        this.detail.append(
          el('h3', '', institution.name),
          el('p', 'g-muted', OATHS[institution.creed]),
          el(
            'p',
            'g-memory',
            `Miembros vivos: ${this.state.beings.filter((b) => alive(b) && institution.membership.includes(b.id)).length}`,
          ),
        );
        const origin = this.state.history.find((e) => e.id === institution.origin);
        if (origin)
          this.detail.append(
            this.button('Origen: ' + eventText(this.state, origin), () =>
              this.select(origin.actor),
            ),
          );
      }
      const villagers = this.state.economy.villages.find((v) => v.id === b.home);
      if (villagers) this.detail.append(el('p', 'g-muted', 'Hogar: ' + villagers.name));
      const family = this.state.beings.filter(
        (o) => b.parents.includes(o.id) || o.parents.includes(b.id),
      );
      if (family.length) {
        this.detail.append(el('h3', '', 'Familia'));
        for (const o of family)
          this.detail.append(
            this.button(
              o.name +
                (b.parents.includes(o.id) ? ' · progenitor' : ' · descendiente') +
                (alive(o) ? '' : ' †'),
              () => this.select(o.id),
            ),
          );
      }
      if (b.relationships.length) {
        this.detail.append(el('h3', '', 'Sus vínculos'));
        for (const rel of [...b.relationships]
          .sort((a, c) => c.affection + c.trust - a.affection - a.trust)
          .slice(0, 4)) {
          const other = this.state.beings.find((x) => x.id === rel.other);
          if (!other) continue;
          const link = this.button(
            other.name +
              ' · ' +
              (rel.resentment > 25
                ? 'Tensión'
                : rel.affection >= 30
                  ? 'Amistad'
                  : rel.trust > 20
                    ? 'Confianza'
                    : 'Conocido'),
            () => this.select(other.id),
          );
          link.classList.add('g-relation');
          this.detail.append(link);
        }
      }
      this.detail.append(el('h3', '', 'Recuerdos'));
      for (const event of meaningfulMemories(this.state, b))
        this.detail.append(el('p', 'g-memory', eventText(this.state, event)));
    }
    const snapshots = this.state.civilization.snapshots;
    const timeline = el('details', 'g-timeline');
    timeline.open = this.timelineOpen;
    timeline.addEventListener('toggle', () => {
      this.timelineOpen = timeline.open;
    });
    timeline.append(
      el('summary', '', 'Historia de los asentamientos · ' + snapshots.length + ' épocas'),
    );
    for (const snapshot of snapshots.slice(-6).reverse())
      timeline.append(
        el(
          'p',
          'g-memory',
          `Día ${1 + Math.floor(snapshot.tick / DAY_TICKS)}: ${snapshot.villages.map((v) => v.name + ' · ' + v.population + ' hab. · ' + v.buildings.filter((b) => b.endsWith('complete')).length + ' obras').join(' / ')}`,
        ),
      );
    const threads = rankedThreads(this.state, this.favorites);
    this.stories.replaceChildren(
      ...threads.map((t) => {
        const panel = el('article', 'g-thread');
        const names = this.state.beings
          .filter((b) => b.id === t.actor || b.id === t.target)
          .map((b) => b.name)
          .join(' y ');
        const title = {
          hunger: 'Una vida en riesgo',
          rivalry: 'Una relación en tensión',
          construction: 'El pueblo toma forma',
          migration: 'Un nuevo hogar',
          exchange: 'Provisiones en camino',
          faith: 'Una tradición nace',
        }[t.kind];
        panel.append(
          this.button(title + ' · ' + names, () => this.select(t.actor)),
          el(
            'small',
            '',
            t.state === 'resolved'
              ? 'Resuelta'
              : t.state === 'loss'
                ? 'Pérdida'
                : t.state === 'choice'
                  ? 'Recibió ayuda'
                  : 'En desarrollo',
          ),
        );
        for (const id of t.events.slice(-4)) {
          const e = this.state.history.find((e) => e.id === id);
          if (e) panel.append(el('p', 'g-memory', eventText(this.state, e)));
        }
        return panel;
      }),
    );
    this.stories.append(timeline);
    const events = rankedHistory(this.state, this.favorites);
    this.feed.replaceChildren(
      ...events.map((e) => {
        const article = el('button', 'g-event');
        article.append(
          el('small', '', `Día ${1 + Math.floor(e.tick / DAY_TICKS)}`),
          el('span', '', eventText(this.state, e)),
        );
        article.dataset.weight = String(eventWeight(e));
        if (e.causes.length) {
          const cause = verifiedCauses(this.state, e)[0];
          if (cause && !['birth', 'play'].includes(cause.kind))
            article.append(el('small', '', 'Vinculado: ' + eventText(this.state, cause)));
        }
        article.addEventListener('click', () => this.select(e.actor));
        return article;
      }),
    );
  }
}
