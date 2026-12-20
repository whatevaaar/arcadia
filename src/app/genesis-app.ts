import { openChapter, advanceChapter, chapterEvents } from './genesis-chapters.js';
import { MomentAudio } from './genesis-audio.js';
import { castActivity, castPortraitKey } from './genesis-cast.js';
import {
  openingBeat,
  openingCast,
  openingPremise,
  openingProfile,
  openingTitle,
} from './genesis-opening.js';
import { rememberFocus } from './genesis-focus.js';
import { MapGestures } from './genesis-map-gestures.js';
import {
  POLICIES,
  POLICY_EFFECT,
  ROLES,
  policyOf,
  buildingOrder,
  policyVotes,
  roleOf,
  villageCondition,
} from '../sim/genesis/society.js';
import { lifeStage, STAGE, caregiver } from '../sim/genesis/family.js';
import {
  archiveEvents,
  eventParticipants,
  sceneMoments,
  watchToggle,
  MAX_WATCHED,
} from './observation.js';
import { Loop } from './loop.js';
import { createWorld } from '../sim/genesis/world.js';
import { readCheckpoint, writeCheckpoint } from './genesis-checkpoint.js';
import type { Building } from '../sim/genesis/economy.js';
import { stepWorld } from '../sim/genesis/life.js';
import type { StoryThread } from '../sim/genesis/stories.js';
import { rationEligibility, reserveRation, rationCandidates } from '../sim/genesis/observer.js';
import {
  HABITS,
  meaningfulMemories,
  disposition,
  keepsakeLabel,
  rememberedLosses,
} from '../sim/genesis/personhood.js';
import {
  beatLabel,
  eventWeight,
  rankedHistory,
  rankedThreads,
  verifiedCauses,
  threadTimeline,
  threadHighlights,
  threadQuestion,
  villageRisks,
} from '../sim/genesis/chronicle.js';
import { alive, DAY_TICKS } from '../sim/genesis/model.js';
import type { Being, BeingId, GenesisState, HistoryEvent } from '../sim/genesis/model.js';
import { buildWorldUrl, generateGenesisSeed } from './seed.js';
import { GenesisRenderer, drawPortrait, palette } from '../render/genesis-renderer.js';
import {
  actionLabel,
  GOAL,
  TRAIT,
  reasonLabel,
  eventText,
  BUILDING,
  EVENT_CHAPTER,
} from '../ui/genesis-strings.js';
import { faith, OATHS } from '../sim/genesis/culture.js';
import { capacity, season } from '../sim/genesis/economy.js';
import type { SpeedStep } from '../engine/time.js';
import { drawScene } from '../render/genesis-scenes.js';
import '../ui/genesis.css';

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
function villageDeliberation(
  state: GenesisState,
  village: GenesisState['economy']['villages'][number],
): HTMLElement[] {
  const residents = state.beings.filter((b) => alive(b) && b.home === village.id);
  const leader = residents.find(
    (b) => b.id === state.civilization.councils.find((c) => c.village === village.id)?.leader,
  );
  if (!leader) return [];
  const votes = policyVotes(state, village, leader, residents);
  const pending = buildingOrder(village).find(
    (kind) => !village.buildings.some((b) => b.kind === kind && b.status !== 'ruined'),
  );
  const top = (Object.keys(votes) as (keyof typeof votes)[])
    .sort((a, b) => votes[b] - votes[a])
    .filter((p) => votes[p] > 0)
    .slice(0, 2);
  return [
    ...(pending ? [el('span', '', 'Próxima obra: ' + BUILDING[pending])] : []),
    ...(top.length > 1
      ? [
          el(
            'span',
            '',
            'Apoyo en el consejo de ' +
              leader.name +
              ': ' +
              top.map((p) => POLICIES[p] + ' ' + votes[p]).join(' / '),
          ),
        ]
      : []),
  ];
}
function portrait(b: Being): HTMLCanvasElement {
  const canvas = el('canvas', 'g-portrait');
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (ctx) drawPortrait(ctx, b, 2, 4, 1.8);
  return canvas;
}

function threadStateLabel(t: StoryThread): string {
  if (t.state === 'loss') return 'Pérdida';
  if (t.state === 'resolved') {
    if (t.kind === 'promise') return promiseResolution(t.outcome);
    return t.kind === 'faith' ? 'Tradición viva' : 'Resuelta';
  }
  if (t.state === 'choice') {
    if (t.kind === 'promise') return 'Decisión con un costo';
    if (t.outcome === 'observer-ration') return 'Intervención del observador';
    return t.outcome === 'refusal' ? 'Petición rechazada' : 'Recibió ayuda';
  }
  return 'En desarrollo';
}

function promiseResolution(outcome: string): string {
  if (outcome === 'recovered') return 'A salvo por ahora';
  return outcome === 'reconciled' ? 'Reconciliación' : 'Promesa viva';
}

export class GenesisApp {
  private state: GenesisState;
  private selected: BeingId | null = null;
  private follow = false;
  private selectedPlace: number | null = null;
  private timelineOpen = false;
  private readonly expandedVillages = new Set<number>();
  private favorites = new Set<BeingId>();
  private lens: 'person' | 'stories' | 'archive' | 'event' = 'person';
  private selectedEvent: number | null = null;
  private selectedThread: number | null = null;
  private trackedThread: number | null = null;
  private eventFocus: HistoryEvent | null = null;
  private autoPause = true;
  private readonly momentAudio = new MomentAudio();
  private seenEvent = 0;
  private opportunitySeen = false;
  private opportunityPaused = false;
  private readonly opening = el('section', 'g-opening');
  private readonly opportunity = el('section', 'g-intervention g-opportunity');
  private pendingScenes: HistoryEvent[] = [];
  private archiveFilter: 'all' | 'watched' | 'important' = 'important';
  private archiveLimit = 24;
  private readonly tabs = new Map<string, HTMLButtonElement>();
  private readonly mobileTabs = new Map<string, HTMLButtonElement>();
  private readonly body = el('main', 'g-body');
  private readonly worldMenu = el('details', 'g-world-menu');
  private mobileView: 'world' | typeof this.lens = 'world';
  private readonly hud = el('div', 'g-hud');
  private readonly watch = el('section', 'g-watch');
  private readonly stakes = el('section', 'g-stakes');
  private readonly eventDetail = el('section', 'g-event-detail');
  private readonly aside = el('aside', 'g-aside');
  private readonly storyHeading = el('h2', 'g-section-title', 'Historias');
  private readonly archiveHeading = el('h2', 'g-section-title', 'Crónica');
  private readonly autoButton = el('button', 'g-button', 'Pausa en hitos');
  private readonly primaryAdvance = this.button('Siguiente hito', () => this.advanceObserver());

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
  private readonly focus = el('button', 'g-button', 'Cámara: seguir');
  private readonly pause = el('button', 'g-button', 'Pausa');
  private speed: SpeedStep = 1;
  private readonly speedButtons = new Map<SpeedStep, HTMLButtonElement>();
  private lastCast = '';
  constructor(root: HTMLElement, seed: string) {
    this.state = createWorld(seed, 8);
    this.selected = this.state.beings[0]?.id ?? null;
    this.seenEvent = this.state.nextEventId - 1;
    root.classList.add('genesis');
    this.renderer = new GenesisRenderer(this.canvas);
    this.setupMapGestures();
    this.loop = new Loop({
      tick: () => {
        stepWorld(this.state);
        if (this.observeOpportunity() && this.autoPause) {
          this.opportunityPaused = true;
          this.loop.setPaused(true);
          this.pause.textContent = 'Continuar';
        }
      },
      render: () =>
        this.renderer.render(
          this.state,
          this.selected,
          this.follow,
          this.eventFocus?.point ??
            this.state.economy.villages
              .flatMap((v) => v.buildings)
              .find((b) => b.id === this.selectedPlace),
        ),
      afterFrame: (ticks) => {
        if (ticks > 0) {
          if (this.autoPause) {
            this.pendingScenes.push(
              ...sceneMoments(this.state.history, this.seenEvent, this.storyWatch()),
            );
          }
          this.seenEvent = this.state.nextEventId - 1;
          if (this.opportunityPaused) {
            this.opportunityPaused = false;
            this.changeLens('person');
            this.refresh();
            this.status.textContent = 'Hay una decisión de racionamiento disponible.';
            return;
          }
          if (this.nextScene()) return;
          if (this.state.tick % 30 < ticks) this.refresh();
        }
      },
    });
    this.setupHeader();
    const stage = el('div', 'g-stage');
    const canvasWrap = el('div', 'g-canvas-wrap');
    const mapToolbar = el('div', 'g-map-toolbar');
    mapToolbar.append(
      this.button('−', () => this.renderer.setZoom(this.renderer.getZoom() - 0.3)),
      this.button('+', () => this.renderer.setZoom(this.renderer.getZoom() + 0.3)),
      this.button('Vista general', () => {
        this.follow = false;
        this.eventFocus = null;
        this.renderer.resetView(1);
        this.refresh();
      }),
      this.focus,
    );
    this.focus.addEventListener('click', () => {
      this.follow = !this.follow;
      if (this.follow) this.renderer.setZoom(2);
      this.refresh();
    });
    canvasWrap.append(this.canvas, this.hud, mapToolbar);
    stage.append(canvasWrap, this.village, this.cast);
    const navigation = el('nav', 'g-lenses');
    for (const [id, label] of [
      ['stories', 'Historias'],
      ['person', 'Habitante'],
      ['archive', 'Archivo'],
      ['event', 'Momento'],
    ] as const) {
      const button = this.button(label, () => {
        this.changeLens(id);
        this.refresh();
      });
      this.tabs.set(id, button);
      navigation.append(button);
    }
    this.aside.append(
      navigation,
      this.opportunity,
      this.eventDetail,
      this.detail,
      this.storyHeading,
      this.stakes,
      this.stories,
      this.archiveHeading,
      this.feed,
      this.watch,
    );
    this.body.append(stage, this.aside);
    root.append(this.header, this.body, this.status, this.mobileNavigation());
    this.refreshSpeed();
    this.refresh();
    this.installOpening(root);
  }
  private installOpening(root: HTMLElement): void {
    root.append(this.opening);
    this.opening.setAttribute('aria-label', 'El primer encuentro');
    this.presentOpening();
  }
  private presentOpening(): void {
    this.loop.setPaused(true);
    this.pause.textContent = 'Continuar';
    this.opening.replaceChildren();
    const page = el('div', 'g-opening-page');
    page.append(
      el('p', 'g-kicker', 'El primer día'),
      el('h1', '', openingTitle(this.state)),
      el('p', 'g-opening-premise', openingPremise(this.state)),
    );
    const cast = el('div', 'g-opening-cast');
    for (const person of openingCast(this.state)) {
      const card = el('article', 'g-opening-person');
      const info = el('div');
      info.append(el('h2', '', person.name), el('p', '', openingProfile(person)));
      const image = portrait(person);
      card.append(image, info);
      cast.append(card);
    }
    const first = this.button('Ver primera historia', () => {
      this.dismissOpening();
      this.advanceMilestone(true);
    });
    first.classList.add('g-primary');
    const explore = this.button('Explorar a mi ritmo', () => {
      this.dismissOpening();
      this.loop.setPaused(false);
      this.pause.textContent = 'Pausa';
    });
    page.append(
      cast,
      el(
        'p',
        'g-opening-role',
        'No los controlas. Observa sus decisiones, sigue las vidas que te importen y ayúdalos cuando sea posible.',
      ),
      first,
      explore,
    );
    this.opening.append(page);
    this.setOpeningVisible(true);
  }
  private setOpeningVisible(visible: boolean): void {
    this.opening.hidden = !visible;
    for (const child of Array.from(this.opening.parentElement!.children)) {
      if (child !== this.opening) (child as HTMLElement).inert = visible;
    }
  }
  private dismissOpening(): void {
    this.setOpeningVisible(false);
  }
  private setupMapGestures(): void {
    this.canvas.setAttribute(
      'aria-label',
      'Mapa de la comunidad. Toca un habitante, arrastra para explorar o pellizca para acercar.',
    );
    new MapGestures(this.canvas, {
      tap: (event) => this.pickMap(event),
      pan: (dx, dy) => {
        this.releaseCamera();
        this.renderer.pan(dx, dy);
      },
      zoom: (scale, anchor) => {
        this.releaseCamera();
        this.renderer.zoomAt(this.renderer.getZoom() * scale, anchor);
      },
    });
    this.canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        this.releaseCamera();
        this.renderer.zoomAt(this.renderer.getZoom() + (event.deltaY < 0 ? 0.2 : -0.2), {
          x: event.clientX,
          y: event.clientY,
        });
      },
      { passive: false },
    );
  }
  private releaseCamera(): void {
    if (!this.follow && !this.eventFocus) return;
    this.follow = false;
    this.eventFocus = null;
    this.focus.textContent = 'Cámara: seguir';
  }
  private pickMap(event: MouseEvent): void {
    const id = this.renderer.pick(event, this.state);
    if (id !== null) this.select(id);
    else {
      const point = this.renderer.pointAt(event);
      const place = this.state.economy.villages
        .flatMap((v) => v.buildings)
        .find((b) => (b.x - point.x) ** 2 + (b.y - point.y) ** 2 < 32 ** 2);
      if (place) this.selectPlace(place.id);
    }
  }
  private mobileNavigation(): HTMLElement {
    const nav = el('nav', 'g-mobile-nav');
    nav.setAttribute('aria-label', 'Explorar Arcadia');
    for (const [id, label] of [
      ['world', 'Mundo'],
      ['stories', 'Historias'],
      ['person', 'Habitante'],
      ['archive', 'Archivo'],
      ['event', 'Momento'],
    ] as const) {
      const button = this.button(label, () => {
        if (id === 'world') this.showWorld();
        else this.changeLens(id);
        this.refresh();
      });
      button.setAttribute('aria-pressed', 'false');
      this.mobileTabs.set(id, button);
      nav.append(button);
    }
    return nav;
  }
  private showWorld(): void {
    this.mobileView = 'world';
  }
  private setupHeader(): void {
    const brand = el('div', 'g-brand');
    brand.append(el('strong', '', 'ARCADIA'), el('small', '', 'Second Genesis'));
    const controls = el('nav', 'g-controls');
    this.pause.addEventListener('click', () => {
      if (this.loop.isPaused() && this.nextScene()) return;
      this.loop.setPaused(!this.loop.isPaused());
      if (!this.loop.isPaused()) {
        this.status.textContent = '';
        this.eventFocus = null;
        if (this.lens === 'event') {
          this.changeLens('stories');
          this.follow = false;
          this.renderer.resetView(1);
          this.refresh();
        }
      }
      this.pause.textContent = this.loop.isPaused() ? 'Continuar' : 'Pausa';
    });
    this.autoButton.setAttribute('aria-pressed', 'true');
    this.autoButton.addEventListener('click', () => {
      this.autoPause = !this.autoPause;
      if (!this.autoPause) this.pendingScenes = [];
      this.autoButton.setAttribute('aria-pressed', String(this.autoPause));
    });
    const settings = el('div', 'g-menu-content');
    settings.append(this.autoButton, this.audioControl());
    const speeds = el('div', 'g-speeds');
    speeds.setAttribute('role', 'group');
    speeds.setAttribute('aria-label', 'Velocidad');
    for (const speed of [1, 2, 4, 8] as const) {
      const b = this.button(speed + '×', () => {
        this.speed = speed;
        this.loop.setSpeed(speed);
        this.refreshSpeed();
      });
      this.speedButtons.set(speed, b);
      speeds.append(b);
    }
    settings.append(speeds);
    this.primaryAdvance.classList.add('g-primary');
    settings.append(
      ...this.worldResetControls(),
      this.button('Guardar', () => {
        try {
          writeCheckpoint(localStorage, {
            state: this.state,
            favorites: this.favorites,
            trackedThread: this.trackedThread,
          });
          this.status.textContent = 'Mundo guardado.';
          this.worldMenu.open = false;
        } catch {
          this.status.textContent = 'No se pudo guardar.';
        }
      }),
      this.button('Continuar guardado', () => {
        try {
          const checkpoint = readCheckpoint(localStorage);
          this.state = checkpoint.state;
          this.selected = this.state.beings.find(alive)?.id ?? null;
          this.selectedPlace = null;
          this.favorites = checkpoint.favorites;
          this.resetObservation();
          this.dismissOpening();
          this.trackedThread = checkpoint.trackedThread;
          this.follow = false;
          this.refresh();
          this.status.textContent = 'Mundo recuperado.';
          this.worldMenu.open = false;
        } catch {
          this.status.textContent = 'No hay guardado compatible.';
        }
      }),
    );
    this.worldMenu.append(el('summary', 'g-button', 'Menú'), settings);
    controls.append(this.pause, this.primaryAdvance, this.worldMenu);
    this.status.setAttribute('role', 'status');
    this.status.setAttribute('aria-live', 'polite');
    this.header.append(brand, this.clock, controls);
  }
  private audioControl(): HTMLButtonElement {
    const control = this.button('Sonido: apagado', () => {
      void this.momentAudio.toggle().then((enabled) => {
        control.textContent = enabled ? 'Sonido: activado' : 'Sonido: apagado';
        control.setAttribute('aria-pressed', String(enabled));
      });
    });
    control.setAttribute('aria-pressed', 'false');
    return control;
  }
  private worldResetControls(): HTMLElement[] {
    const newWorld = this.button('Nuevo mundo', () => {
      confirmation.hidden = false;
    });
    const confirmation = el('div', 'g-confirm');
    confirmation.hidden = true;
    confirmation.append(
      el('p', '', '¿Crear otro mundo? Se perderá el progreso no guardado.'),
      this.button('Cancelar', () => {
        confirmation.hidden = true;
      }),
      this.button('Crear mundo', () => {
        confirmation.hidden = true;
        this.worldMenu.open = false;
        this.state = createWorld(generateGenesisSeed(performance.now() + this.state.tick), 8);
        this.selected = this.state.beings.find(alive)?.id ?? null;
        this.selectedPlace = null;
        this.favorites.clear();
        this.resetObservation();
        this.showWorld();
        this.follow = false;
        this.status.textContent = '';
        this.refresh();
        this.presentOpening();
      }),
    );
    return [newWorld, confirmation];
  }
  private advanceObserver(): void {
    const chapter = openChapter(this.state, this.trackedThread);
    if (!chapter) {
      this.advanceMilestone();
      return;
    }
    this.loop.setPaused(true);
    this.pause.textContent = 'Continuar';
    this.pendingScenes = chapterEvents(this.state, chapter.id, this.pendingScenes);
    if (this.nextScene()) return;
    const result = advanceChapter(this.state, chapter.id, () => this.observeOpportunity());
    this.pendingScenes = result.events;
    this.seenEvent = this.state.nextEventId - 1;
    if (result.ration) {
      this.changeLens('person');
      this.refresh();
      this.status.textContent = 'Hay una decisión de racionamiento disponible.';
    } else if (!this.nextScene()) {
      this.changeLens('stories');
      this.refresh();
      this.status.textContent =
        'Pasaron tres días sin novedades de esta historia. El resto está en el archivo.';
    }
  }
  private advanceMilestone(firstStory = false): void {
    this.loop.setPaused(true);
    this.pause.textContent = 'Continuar';
    if (this.nextScene()) return;
    let before = this.state.nextEventId - 1;
    const start = before;
    const cast = new Set(openingCast(this.state).map((b) => b.id));
    let rationWindow = false;
    for (let n = 0; n < DAY_TICKS * 3; n++) {
      stepWorld(this.state);
      rationWindow = this.observeOpportunity();
      if (rationWindow) {
        this.pendingScenes = sceneMoments(this.state.history, before, this.storyWatch(), true);
        break;
      }
      if (this.state.nextEventId - 1 === before) continue;
      const openingCastNow =
        firstStory && n >= DAY_TICKS ? new Set(this.state.beings.map((b) => b.id)) : cast;
      this.pendingScenes = this.milestoneScenes(firstStory, before, openingCastNow);
      if (this.pendingScenes.length) break;
      before = this.state.nextEventId - 1;
    }
    if (firstStory && !this.pendingScenes.length && !rationWindow)
      this.pendingScenes = sceneMoments(this.state.history, start, cast, true);
    this.seenEvent = this.state.nextEventId - 1;
    if (rationWindow) {
      this.changeLens('person');
      this.refresh();
      this.status.textContent = 'Hay una decisión de racionamiento disponible.';
    } else if (!this.nextScene()) {
      this.refresh();
      this.status.textContent = 'Tres días de vida cotidiana; ningún hito importante.';
    }
  }
  private milestoneScenes(
    firstStory: boolean,
    before: number,
    cast: ReadonlySet<number>,
  ): HistoryEvent[] {
    if (!firstStory) return sceneMoments(this.state.history, before, this.storyWatch(), true);
    const moment = openingBeat(this.state, before, cast);
    return moment ? [moment] : [];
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
    this.eventFocus = null;
    this.changeLens('person');
    this.selectedPlace = null;
    this.selected = id;
    this.refresh();
  }
  private selectPlace(id: number): void {
    this.eventFocus = null;
    this.changeLens('person');
    this.selected = null;
    this.selectedPlace = id;
    this.refresh();
  }
  private resetObservation(): void {
    this.pendingScenes = [];
    this.renderer.resetView();
    this.expandedVillages.clear();
    this.opportunitySeen = false;
    this.opportunityPaused = false;
    this.selectedEvent = null;
    this.selectedThread = null;
    this.trackedThread = null;
    this.eventFocus = null;
    this.seenEvent = this.state.nextEventId - 1;
    this.changeLens('person');
    this.archiveFilter = 'important';
    this.archiveLimit = 24;
    this.lastCast = '';
  }
  /** A pause belongs to an opportunity window, not each tick or candidate. */
  private observeOpportunity(): boolean {
    const available = rationCandidates(this.state).length > 0;
    const opened = available && !this.opportunitySeen;
    this.opportunitySeen = available;
    return opened;
  }
  private renderOpportunity(): void {
    const candidates = rationCandidates(this.state);
    this.opportunity.replaceChildren();
    this.opportunity.hidden = candidates.length === 0;
    if (!candidates.length) return;
    this.opportunity.append(
      el('h3', '', 'Una ración, una decisión'),
      el(
        'p',
        'g-muted',
        'Una vez cada seis días. Sale de las reservas comunes y no garantiza que sobreviva.',
      ),
    );
    for (const person of candidates) {
      const option = rationEligibility(this.state, person);
      const candidate = this.button(
        person.name +
          ' · Salud ' +
          Math.round(person.health) +
          ' · ' +
          option.reserves +
          ' raciones en reserva',
        () => {
          this.loop.setPaused(true);
          this.pause.textContent = 'Continuar';
          this.select(person.id);
        },
      );
      candidate.setAttribute('aria-pressed', String(this.selected === person.id));
      candidate.dataset.focusKey = 'ration-candidate-' + person.id;
      this.opportunity.append(candidate);
      if (this.selected === person.id) {
        this.opportunity.append(el('p', 'g-ration-cost', option.reason), this.rationButton(person));
      }
    }
  }
  private rationButton(b: Being): HTMLButtonElement {
    const button = this.button('Apartar 1 ración para ' + b.name, () => {
      const event = reserveRation(this.state, b.id);
      if (!event) {
        this.status.textContent = 'Ya no es posible intervenir en este momento.';
        this.refresh();
        return;
      }
      this.seenEvent = Math.max(this.seenEvent, event.id);
      this.inspectEvent(event);
      this.status.textContent = 'Una ración menos para la comunidad. Su destino sigue abierto.';
    });
    button.classList.add('g-ration-action');
    return button;
  }
  private storyWatch(): Set<BeingId> {
    const watched = new Set(this.favorites);
    const story = this.state.director.threads.find((t) => t.id === this.trackedThread);
    if (story) {
      watched.add(story.actor);
      if (story.target !== null) watched.add(story.target);
    }
    return watched;
  }
  private renderStakes(): void {
    const selected = this.state.director.threads.find((t) => t.id === this.trackedThread);
    const story =
      selected ?? rankedThreads(this.state, this.favorites, 8).find((t) => threadQuestion(t));
    this.stakes.replaceChildren();
    this.stakes.hidden = !story;
    if (!story) return;
    const cast = this.state.beings.filter((b) => b.id === story.actor || b.id === story.target);
    this.stakes.append(
      el('h3', '', selected ? 'Historia en seguimiento' : 'Una historia por descubrir'),
      el('p', 'g-stakes-names', cast.map((b) => b.name + (alive(b) ? '' : ' †')).join(' y ')),
    );
    const question = threadQuestion(story);
    this.stakes.append(el('p', 'g-action', question ?? threadStateLabel(story)));
    if (selected && question)
      this.stakes.append(this.button('Siguiente hito del mundo', () => this.advanceMilestone()));
    const last = threadHighlights(this.state, story).at(-1);
    if (last)
      this.stakes.append(this.button(eventText(this.state, last), () => this.inspectEvent(last)));
    this.stakes.append(
      this.button(selected ? 'Dejar de seguir historia' : 'Seguir esta historia', () => {
        this.trackedThread = selected ? null : story.id;
        this.refresh();
      }),
    );
    if (selected)
      this.stakes.append(
        this.button('Abrir historia', () => {
          this.selectedThread = selected.id;
          this.changeLens('stories');
          this.refresh();
        }),
      );
  }
  private changeLens(lens: typeof this.lens): void {
    this.lens = lens;
    this.mobileView = lens;
    this.aside.scrollTop = 0;
  }
  private nextScene(): boolean {
    const next = this.pendingScenes.shift();
    if (!next) return false;
    this.inspectEvent(next, true);
    this.momentAudio.play(next);
    this.status.textContent = eventText(this.state, next);
    return true;
  }
  private inspectEvent(e: HistoryEvent, automatic = false): void {
    this.selectedEvent = e.id;
    if (
      !automatic ||
      !this.follow ||
      this.selected === null ||
      !this.favorites.has(this.selected)
    ) {
      this.selected = e.actor;
      this.selectedPlace = null;
      this.eventFocus = e;
      this.follow = true;
      this.renderer.setZoom(1.85);
    } else this.eventFocus = null;
    this.loop.setPaused(true);
    this.pause.textContent = 'Continuar';
    this.changeLens('event');
    this.refresh();
  }
  private renderMoment(): void {
    this.eventDetail.replaceChildren();
    const e = this.state.history.find((e) => e.id === this.selectedEvent);
    if (!e) {
      this.eventDetail.append(
        el('p', 'g-muted', 'Selecciona un momento en las historias o el archivo.'),
      );
      return;
    }
    this.eventDetail.dataset.chapter = EVENT_CHAPTER[e.kind];
    const heading = el('div', 'g-moment-heading');
    heading.append(
      el(
        'p',
        'g-kicker',
        'Día ' + (Math.floor(e.tick / DAY_TICKS) + 1) + ' · ' + EVENT_CHAPTER[e.kind],
      ),
      el('h2', '', eventText(this.state, e)),
    );
    this.eventDetail.append(heading);
    if (e.scene) {
      const canvas = el('canvas', 'g-scene');
      canvas.width = 240;
      canvas.height = 112;
      canvas.setAttribute('aria-label', 'Ilustración simbólica del momento registrado');
      const ctx = canvas.getContext('2d');
      if (ctx) drawScene(ctx, e);
      this.eventDetail.append(canvas);
    }
    const participants = el('div', 'g-participants');
    for (const id of eventParticipants(this.state, e)) {
      const b = this.state.beings.find((b) => b.id === id)!;
      const btn = this.button(b.name + (alive(b) ? '' : ' †'), () => this.select(id));
      btn.prepend(portrait(b));
      participants.append(btn);
    }
    this.eventDetail.append(
      participants,
      this.button('Ver lugar del suceso', () => {
        this.eventFocus = e;
        this.follow = true;
        this.renderer.setZoom(2);
        this.showWorld();
        this.refresh();
      }),
    );
    if (this.pendingScenes.length)
      this.eventDetail.append(
        this.button('Siguiente escena (' + this.pendingScenes.length + ')', () => {
          this.nextScene();
        }),
      );
    const causes = verifiedCauses(this.state, e);
    if (causes.length) {
      this.eventDetail.append(el('h3', '', 'Hechos vinculados'));
      for (const cause of causes)
        this.eventDetail.append(
          this.button(eventText(this.state, cause), () => this.inspectEvent(cause)),
        );
    }
    const aftermath = this.state.history.filter(
      (n) => n.id > e.id && n.context !== undefined && n.causes.includes(e.id),
    );
    if (aftermath.length) {
      this.eventDetail.append(el('h3', '', 'Consecuencias registradas'));
      for (const next of aftermath.slice(-6))
        this.eventDetail.append(
          this.button(eventText(this.state, next), () => this.inspectEvent(next)),
        );
    }
    this.eventDetail.append(
      this.button('Volver al mundo', () => {
        this.eventFocus = null;
        this.follow = false;
        this.renderer.resetView(1);
        this.changeLens('stories');
        this.showWorld();
        this.refresh();
      }),
    );
  }
  private refresh(): void {
    const restoreFocus = rememberFocus(this.body);
    const scroll = this.aside.scrollTop;
    const living = this.state.beings.filter(alive),
      day = 1 + Math.floor(this.state.tick / DAY_TICKS);
    const seasons = { spring: 'Primavera', summer: 'Verano', autumn: 'Otoño', winter: 'Invierno' };
    const risks = villageRisks(this.state);
    this.renderHud(risks, day, seasons);
    this.renderOpportunity();
    this.primaryAdvance.textContent = openChapter(this.state, this.trackedThread)
      ? 'Siguiente capítulo'
      : 'Siguiente hito';
    this.renderStakes();
    this.renderWatch();
    for (const [key, button] of this.tabs)
      button.setAttribute('aria-pressed', String(key === this.lens));
    this.body.dataset.view = this.mobileView;
    for (const [key, button] of this.mobileTabs)
      button.setAttribute('aria-pressed', String(key === this.mobileView));
    this.aside.dataset.lens = this.lens;
    this.detail.hidden = this.lens !== 'person';
    this.storyHeading.hidden = this.stories.hidden = this.lens !== 'stories';
    this.archiveHeading.hidden = this.feed.hidden = this.lens !== 'archive';
    this.eventDetail.hidden = this.lens !== 'event';

    this.renderVillages(risks, living, seasons);
    this.clock.textContent = `Día ${day} · ${living.length} habitantes`;
    const url = buildWorldUrl(location.origin, location.pathname, this.state.seed);
    if (url !== location.href) history.replaceState(null, '', url);
    this.focus.textContent = this.follow ? 'Soltar cámara' : 'Cámara: seguir';
    this.focus.disabled = this.selected === null && this.selectedPlace === null;
    this.renderCast();
    this.renderDetail();
    this.renderStories();
    this.renderArchive();
    if (this.lens === 'event') this.renderMoment();
    this.aside.scrollTop = scroll;
    restoreFocus();
  }
  private renderHud(
    risks: ReturnType<typeof villageRisks>,
    day: number,
    seasons: Record<ReturnType<typeof season>, string>,
  ): void {
    const alerts = risks
      .filter((r) => r.status !== 'safe' && r.status !== 'abandoned')
      .sort((a, b) => Number(b.status === 'critical') - Number(a.status === 'critical'));
    this.hud.replaceChildren(
      el('span', 'g-season', seasons[season(this.state.tick)] + ' · Día ' + day),
    );
    for (const risk of alerts.slice(0, 2)) {
      const village = this.state.economy.villages.find((v) => v.id === risk.village)!;
      const text =
        risk.status === 'critical'
          ? 'Escasez grave'
          : risk.hazard
            ? 'Se acerca la ' + risk.hazard
            : 'Reservas bajas';
      this.hud.append(
        el(
          'span',
          risk.status === 'critical' ? 'g-hazard critical' : 'g-hazard',
          village.name + ' · ' + text,
        ),
      );
    }
  }
  private renderWatch(): void {
    this.watch.replaceChildren();
    if (this.favorites.size) {
      this.watch.append(el('h3', '', 'En seguimiento'));
      for (const id of this.favorites) {
        const b = this.state.beings.find((b) => b.id === id);
        if (b)
          this.watch.append(
            this.button(
              b.name +
                ' · ' +
                (!alive(b)
                  ? '†'
                  : b.person.grief.length
                    ? 'Duelo'
                    : b.hunger >= 72
                      ? 'Hambre'
                      : b.intention
                        ? actionLabel(b.intention)
                        : 'En calma'),
              () => {
                this.select(id);
                this.follow = alive(b);
                this.renderer.setZoom(2);
                this.refresh();
              },
            ),
          );
      }
    }
  }
  private renderVillages(
    risks: ReturnType<typeof villageRisks>,
    living: Being[],
    seasons: Record<ReturnType<typeof season>, string>,
  ): void {
    this.village.replaceChildren(
      ...this.state.economy.villages.map((v) => {
        const panel = el('div', 'g-village-panel');
        const risk = risks.find((r) => r.village === v.id)!;
        panel.dataset.risk = risk.status;
        const detail = el('div', 'g-village-details');
        const summary = el('div', 'g-village-summary');
        summary.append(el('strong', '', v.name), el('small', '', villageCondition(this.state, v)));
        detail.append(
          el('small', '', POLICIES[policyOf(v)]),
          ...(v.charter
            ? [
                this.button('Norma: ' + POLICY_EFFECT[policyOf(v)], () => {
                  const e = this.state.history.find((e) => e.id === v.charter?.event);
                  if (e) this.inspectEvent(e);
                }),
              ]
            : []),
          ...villageDeliberation(this.state, v),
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
        summary.append(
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
        );
        const more = el('details', 'g-village-more');
        more.open = this.expandedVillages.has(v.id);
        more.addEventListener('toggle', () => {
          if (more.open) this.expandedVillages.add(v.id);
          else this.expandedVillages.delete(v.id);
        });
        const disclosure = el('summary', '', 'Detalles de la aldea');
        disclosure.dataset.focusKey = 'village-' + v.id;
        more.append(disclosure, detail);
        panel.append(summary, more);
        return panel;
      }),
    );
  }
  private renderCast(): void {
    const signature =
      this.state.beings
        .map(
          (b) =>
            `${b.id}:${b.died}:${lifeStage(b.age)}:${this.favorites.has(b.id)}:${castPortraitKey(b)}`,
        )
        .join('|') +
      ';' +
      this.selected;
    if (signature !== this.lastCast) {
      this.lastCast = signature;
      this.cast.replaceChildren(
        ...[...this.state.beings]
          .sort(
            (a, b) =>
              Number(this.favorites.has(b.id)) - Number(this.favorites.has(a.id)) ||
              Number(alive(b)) - Number(alive(a)) ||
              a.id - b.id,
          )
          .map((b) => {
            const tile = el('button', 'g-being');
            tile.setAttribute('aria-pressed', String(b.id === this.selected));
            tile.dataset.focusKey = 'cast-' + b.id;
            tile.style.setProperty('--being-color', palette(b));
            tile.append(
              portrait(b),
              el(
                'span',
                '',
                b.name + (alive(b) ? '' : ' †') + (this.favorites.has(b.id) ? ' ♥' : ''),
              ),
              el('small', 'g-being-activity', castActivity(b)),
            );
            tile.addEventListener('click', () => this.select(b.id));
            return tile;
          }),
      );
    }
  }
  private renderDetail(): void {
    this.detail.replaceChildren();
    const b = this.state.beings.find((b) => b.id === this.selected);
    const place = this.state.economy.villages
      .flatMap((v) => v.buildings)
      .find((b) => b.id === this.selectedPlace);
    if (place) {
      this.renderPlaceDetail(place);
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
      this.renderBeingDetail(b);
    }
  }
  private renderPlaceDetail(place: Building): void {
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
      if (event)
        this.detail.append(
          this.button(eventText(this.state, event), () => this.inspectEvent(event)),
        );
    }
    const council = this.state.civilization.councils.find((c) => c.village === village?.id);
    const leader = this.state.beings.find((b) => b.id === council?.leader);
    if (leader)
      this.detail.append(this.button('Coordina: ' + leader.name, () => this.select(leader.id)));
  }
  private beingHeading(b: Being): HTMLElement {
    const top = el('div', 'g-subject');
    top.append(portrait(b));
    const label = el('div');
    label.append(
      el('h2', '', b.name),
      el('p', 'g-muted', TRAIT[b.trait] + ' · ' + b.age + ' ciclos'),
    );
    const watchButton = this.button(this.favorites.has(b.id) ? '♥' : '♡', () => {
      if (this.favorites.size >= MAX_WATCHED && !this.favorites.has(b.id))
        this.status.textContent = 'Puedes seguir hasta tres vidas. Quita una para fijar otra.';
      this.favorites = watchToggle(this.favorites, b.id);
      this.refresh();
    });
    watchButton.setAttribute(
      'aria-label',
      this.favorites.has(b.id) ? 'Dejar de seguir a ' + b.name : 'Fijar a ' + b.name,
    );
    watchButton.dataset.focusKey = 'favorite-' + b.id;
    watchButton.setAttribute('aria-pressed', String(this.favorites.has(b.id)));
    top.append(label, watchButton);
    return top;
  }
  private renderBeingDetail(b: Being): void {
    this.detail.append(
      this.beingHeading(b),
      el(
        'p',
        'g-muted',
        STAGE[lifeStage(b.age)] + ' · ' + HABITS[b.person.habit] + ' · ' + disposition(b),
      ),
      el('p', 'g-muted', ROLES[roleOf(this.state, b)]),
      el(
        'p',
        'g-muted',
        keepsakeLabel(b) + (b.person.crafted ? ' · Figuras talladas: ' + b.person.crafted : ''),
      ),
      ...(caregiver(this.state, b)
        ? [
            this.button('Al cuidado de ' + caregiver(this.state, b)!.name, () =>
              this.select(caregiver(this.state, b)!.id),
            ),
          ]
        : []),
      el(
        'h3',
        '',
        b.age < 12
          ? 'Crecer y sentirse a salvo'
          : b.age < 18
            ? 'Aprender de los mayores'
            : b.goal === 'provide'
              ? 'Llenar las reservas de ' +
                (this.state.economy.villages.find((v) => v.id === b.home)?.name ?? 'su hogar')
              : b.goal === 'discover'
                ? 'Encontrar un lugar desconocido'
                : GOAL[b.goal],
      ),
      el(
        'p',
        'g-action',
        alive(b)
          ? b.intention
            ? actionLabel(b.intention) +
              (b.intention.target !== null
                ? ' con ' +
                  (this.state.beings.find((other) => other.id === b.intention?.target)?.name ?? '')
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
          (alive(attachment) ? 'Promesa: cuidar a ' : 'Promesa inconclusa: ') +
            attachment.name +
            (alive(attachment) ? '' : ' †'),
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
    const losses = rememberedLosses(this.state, b);
    if (losses.length && !b.person.grief.length) {
      this.detail.append(el('h3', '', 'Siempre en su memoria'));
      for (const lost of losses)
        this.detail.append(this.button(lost.name + ' †', () => this.select(lost.id)));
    }
    this.renderVitals(b);
    this.renderBeliefs(b);
    this.renderRelationships(b);
  }
  private renderVitals(b: Being): void {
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
      line.append(progress, el('span', 'g-vital-value', String(Math.round(value))));
      meters.append(line);
    }
    if (alive(b))
      this.detail.append(meters, el('p', 'g-muted', `Lleva ${b.food} comida · ${b.wood} madera`));
    if (alive(b) && b.hunger >= 65 && b.food === 0) {
      const option = rationEligibility(this.state, b);
      if (!option.allowed) {
        const section = el('section', 'g-intervention');
        section.append(el('h3', '', 'Intervenir'), el('p', 'g-muted', option.reason));
        this.detail.append(section);
      }
    }
  }
  private renderBeliefs(b: Being): void {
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
          this.button('Origen: ' + eventText(this.state, origin), () => this.inspectEvent(origin)),
        );
    }
    const villagers = this.state.economy.villages.find((v) => v.id === b.home);
    if (villagers) this.detail.append(el('p', 'g-muted', 'Hogar: ' + villagers.name));
  }
  private renderRelationships(b: Being): void {
    const family = this.state.beings.filter(
      (o) =>
        b.parents.includes(o.id) ||
        o.parents.includes(b.id) ||
        b.guardian === o.id ||
        o.guardian === b.id,
    );
    if (family.length) {
      this.detail.append(el('h3', '', 'Familia'));
      for (const o of family)
        this.detail.append(
          this.button(
            o.name +
              (b.parents.includes(o.id)
                ? ' · progenitor'
                : o.parents.includes(b.id)
                  ? ' · descendiente'
                  : b.guardian === o.id
                    ? ' · cuidador'
                    : ' · a su cuidado') +
              (alive(o) ? '' : ' †'),
            () => this.select(o.id),
          ),
        );
    }
    if (b.relationships.length) {
      this.detail.append(el('h3', '', 'Sus vínculos'));
      for (const rel of [...b.relationships]
        .sort((a, c) => c.affection + c.trust - a.affection - a.trust)
        .slice(0, 8)) {
        const other = this.state.beings.find((x) => x.id === rel.other);
        if (!other || family.some((member) => member.id === other.id)) continue;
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
      this.detail.append(this.button(eventText(this.state, event), () => this.inspectEvent(event)));
  }
  private renderStories(): void {
    const snapshots = this.state.civilization.snapshots;
    const timeline = el('details', 'g-timeline');
    timeline.open = this.timelineOpen;
    timeline.addEventListener('toggle', () => {
      this.timelineOpen = timeline.open;
    });
    const timelineHeading = el(
      'summary',
      '',
      'Historia de los asentamientos · ' + snapshots.length + ' épocas',
    );
    timelineHeading.dataset.focusKey = 'settlement-timeline';
    timeline.append(timelineHeading);
    for (const snapshot of snapshots.slice(-6).reverse())
      timeline.append(
        el(
          'p',
          'g-memory',
          `Día ${1 + Math.floor(snapshot.tick / DAY_TICKS)}: ${snapshot.villages.map((v) => v.name + ' · ' + v.population + ' hab. · ' + v.food + ' comida · ' + v.buildings.filter((b) => b.endsWith('complete')).length + ' obras').join(' / ')}`,
        ),
      );
    const threads = rankedThreads(this.state, this.storyWatch());
    const tracked = this.state.director.threads.find((t) => t.id === this.trackedThread);
    if (tracked && !threads.some((t) => t.id === tracked.id)) threads.unshift(tracked);
    this.stories.replaceChildren(...threads.map((t) => this.renderThread(t)));
    if (!threads.length)
      this.stories.append(
        el('p', 'g-muted', 'Conoce a los habitantes mientras aparecen sus primeras historias.'),
      );
    this.stories.append(timeline);
  }
  private renderThread(t: StoryThread): HTMLElement {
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
      promise: 'Una promesa entre dos vidas',
      separation: 'Vidas separadas',
    }[t.kind];
    const expanded = this.selectedThread === t.id;
    const heading = this.button(title + ' · ' + names, () => {
      this.selectedThread = expanded ? null : t.id;
      this.refresh();
    });
    heading.setAttribute('aria-expanded', String(expanded));
    panel.dataset.state = t.state;
    panel.dataset.expanded = String(expanded);
    panel.append(heading, el('small', '', threadStateLabel(t)));
    const question = threadQuestion(t);
    if (question) {
      panel.append(el('p', 'g-action', question));
      const following = this.trackedThread === t.id;
      const follow = this.button(following ? 'Dejar de seguir' : 'Seguir historia', () => {
        this.trackedThread = following ? null : t.id;
        this.refresh();
      });
      follow.setAttribute(
        'aria-label',
        (following ? 'Dejar de seguir historia de ' : 'Seguir historia de ') + names,
      );
      follow.setAttribute('aria-pressed', String(following));
      follow.dataset.focusKey = 'follow-thread-' + t.id;
      panel.append(follow);
    }
    const timeline = threadTimeline(this.state, t);
    const beats = expanded ? timeline : threadHighlights(this.state, t);
    const count = el(
      'p',
      'g-thread-count',
      expanded ? timeline.length + ' hechos registrados' : 'Momentos clave',
    );
    panel.append(count);
    for (const [index, e] of beats.entries()) {
      const beat = this.button(
        beatLabel(e, index) +
          ' · Día ' +
          (Math.floor(e.tick / DAY_TICKS) + 1) +
          ' · ' +
          eventText(this.state, e),
        () => this.inspectEvent(e),
      );
      beat.classList.add('g-beat');
      panel.append(beat);
    }
    if (timeline.length > beats.length || expanded)
      panel.append(
        this.button(
          this.selectedThread === t.id
            ? 'Ver momentos clave'
            : 'Ver todos los hechos (' + timeline.length + ')',
          () => {
            this.selectedThread = this.selectedThread === t.id ? null : t.id;
            this.refresh();
          },
        ),
      );
    return panel;
  }
  private renderArchive(): void {
    const events =
      this.archiveFilter === 'important' && this.archiveLimit === 24
        ? rankedHistory(this.state, this.favorites, 24)
        : archiveEvents(this.state, this.favorites, this.archiveFilter, this.archiveLimit);
    const filters = el('div', 'g-archive-filters');
    for (const [id, label] of [
      ['important', 'Importantes'],
      ['watched', 'Seguidos'],
      ['all', 'Todos'],
    ] as const) {
      const btn = this.button(label, () => {
        this.archiveFilter = id;
        this.archiveLimit = 24;
        this.refresh();
      });
      btn.setAttribute('aria-pressed', String(this.archiveFilter === id));
      filters.append(btn);
    }
    this.feed.replaceChildren(
      filters,
      ...events.map((e) => {
        const article = el('button', 'g-event');
        article.append(
          el('small', '', `Día ${1 + Math.floor(e.tick / DAY_TICKS)} · ${EVENT_CHAPTER[e.kind]}`),
          el('span', '', eventText(this.state, e)),
        );
        article.dataset.weight = String(eventWeight(e));
        article.dataset.chapter = EVENT_CHAPTER[e.kind];
        if (e.causes.length) {
          const cause = verifiedCauses(this.state, e)[0];
          if (cause && !['birth', 'play'].includes(cause.kind))
            article.append(el('small', '', 'Vinculado: ' + eventText(this.state, cause)));
        }
        article.addEventListener('click', () => this.inspectEvent(e));
        return article;
      }),
    );
    if (!events.length)
      this.feed.append(el('p', 'g-muted', 'Todavía no hay recuerdos en esta selección.'));
    if (events.length >= this.archiveLimit)
      this.feed.append(
        this.button('Ver más recuerdos', () => {
          this.archiveLimit += 24;
          this.refresh();
        }),
      );
  }
}
