import { Loop } from './loop.js';
import { createWorld, loadWorld, saveWorld } from '../sim/genesis/world.js';
import { stepWorld } from '../sim/genesis/life.js';
import { biography, recentHistory } from '../sim/genesis/history.js';
import { alive, DAY_TICKS } from '../sim/genesis/model.js';
import type { BeingId, GenesisState } from '../sim/genesis/model.js';
import { GENESIS_RULESET, rulesetUrl } from './ruleset.js';

const SAVE_KEY = 'arcadia-genesis-checkpoint-v2';

export class GenesisApp {
  private state: GenesisState;
  private selected: BeingId | null = null;
  private readonly loop: Loop;
  private readonly header = document.createElement('header');
  private readonly cast = document.createElement('section');
  private readonly detail = document.createElement('section');
  private readonly feed = document.createElement('section');
  private readonly status = document.createElement('p');

  constructor(
    private readonly root: HTMLElement,
    seed: string,
  ) {
    this.state = createWorld(seed);
    this.root.classList.add('genesis');
    this.loop = new Loop({
      tick: () => stepWorld(this.state),
      render: () => {},
      afterFrame: (ticks) => {
        if (ticks > 0 && this.state.tick % 15 < ticks) this.refresh();
      },
    });
    const controls = document.createElement('nav');
    controls.append(
      this.button('Pausar / seguir', () => this.loop.setPaused(!this.loop.isPaused())),
      this.button('Guardar', () => {
        try {
          localStorage.setItem(SAVE_KEY, saveWorld(this.state));
          this.status.textContent = 'Mundo guardado.';
        } catch {
          this.status.textContent = 'No se pudo guardar el mundo.';
        }
      }),
      this.button('Continuar guardado', () => {
        try {
          const raw = localStorage.getItem(SAVE_KEY);
          if (!raw) throw new Error('No save');
          this.state = loadWorld(raw);
          this.selected = null;
          this.refresh();
          this.status.textContent = 'Mundo recuperado.';
        } catch {
          this.status.textContent = 'No hay un guardado compatible.';
        }
      }),
    );
    const legacy = document.createElement('a');
    legacy.href = '?ruleset=v1&seed=' + encodeURIComponent(seed);
    legacy.textContent = 'Versión clásica';
    controls.append(legacy);
    this.root.append(this.header, controls, this.status, this.cast, this.detail, this.feed);
    this.refresh();
  }
  start(): void {
    this.loop.start();
  }
  private button(label: string, action: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.textContent = label;
    button.addEventListener('click', action);
    return button;
  }
  private refresh(): void {
    const living = this.state.beings.filter(alive);
    this.header.textContent = `Arcadia · Día ${1 + Math.floor(this.state.tick / DAY_TICKS)} · ${living.length} vidas`;
    const url = rulesetUrl(location.origin, location.pathname, this.state.seed, GENESIS_RULESET);
    if (url !== location.href) history.replaceState(null, '', url);
    this.cast.replaceChildren(
      ...this.state.beings.map((b) =>
        this.button(b.name + (alive(b) ? '' : ' †'), () => {
          this.selected = b.id;
          this.refresh();
        }),
      ),
    );
    const subject = this.state.beings.find((b) => b.id === this.selected);
    this.detail.replaceChildren();
    if (subject) {
      this.detail.textContent = `${subject.name} · ${subject.age} ciclos · ${alive(subject) ? 'Vive' : 'Falleció'}`;
      for (const event of biography(this.state, subject.id)) {
        const line = document.createElement('p');
        line.textContent = `Día ${1 + Math.floor(event.tick / DAY_TICKS)}: ${event.kind} · ${event.detail}`;
        this.detail.append(line);
      }
    }
    this.feed.replaceChildren(
      ...recentHistory(this.state, 8)
        .reverse()
        .map((event) => {
          const line = document.createElement('p');
          line.textContent = `${this.state.beings.find((b) => b.id === event.actor)?.name ?? '?'} · ${event.kind} · ${event.detail}`;
          return line;
        }),
    );
  }
}
