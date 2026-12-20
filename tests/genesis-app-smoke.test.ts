// Integration smoke with a minimal DOM double: exercises real App navigation and
// handlers without a browser dependency. Layout remains a browser playtest.
import { afterEach, expect, it, vi } from 'vitest';
import { GenesisApp } from '../src/app/genesis-app.js';
import { createWorld, saveWorld, loadWorld } from '../src/sim/genesis/world.js';
class NodeDouble {
  children: NodeDouble[] = [];
  parentElement: NodeDouble | null = null;
  inert = false;
  className = '';
  textContent = '';
  hidden = false;
  open = false;
  scrollTop = 0;
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  handlers = new Map<string, () => void>();
  classList = { add: () => undefined };
  style = { setProperty: () => undefined };
  append(...children: NodeDouble[]) {
    this.children.push(...children);
    children.forEach((child) => (child.parentElement = this));
  }
  prepend(...children: NodeDouble[]) {
    this.children.unshift(...children);
  }
  replaceChildren(...children: NodeDouble[]) {
    this.children = children;
  }
  setAttribute(key: string, value: string) {
    this.attributes.set(key, value);
  }
  addEventListener(type: string, handler: () => void) {
    this.handlers.set(type, handler);
  }
  getContext() {
    return { fillStyle: '', fillRect: () => undefined };
  }
  click() {
    this.handlers.get('click')?.();
  }
  all(): NodeDouble[] {
    return [this, ...this.children.flatMap((n) => n.all())];
  }
  find(text: string) {
    const node = this.all().find((n) => n.textContent === text);
    if (!node) throw Error('missing ' + text);
    return node;
  }
  byClass(name: string) {
    const node = this.all().find((n) => n.className === name);
    if (!node) throw Error('missing ' + name);
    return node;
  }
}
afterEach(() => vi.unstubAllGlobals());

/** Shared, isolated browser harness; optionally seed a checkpoint before boot. */
function boot(seed: string, checkpoint?: string) {
  const root = new NodeDouble();
  const storage = new Map<string, string>();
  if (checkpoint !== undefined) storage.set('arcadia-genesis-checkpoint-v2', checkpoint);
  vi.stubGlobal('document', { createElement: () => new NodeDouble() });
  vi.stubGlobal('location', {
    origin: 'https://example.test',
    pathname: '/',
    href: 'https://example.test/?seed=' + seed,
  });
  vi.stubGlobal('history', { replaceState: () => undefined });
  vi.stubGlobal('localStorage', {
    setItem: (k: string, v: string) => storage.set(k, v),
    getItem: (k: string) => storage.get(k) ?? null,
  });
  new GenesisApp(root as unknown as HTMLElement, seed);
  return { root, storage };
}

it('opens a single eight-founder world, pins a life, inspects an important moment and preserves watch state', () => {
  const { root } = boot('ogfbmuitc2hr');
  expect(root.byClass('g-cast').children).toHaveLength(8);
  expect(root.byClass('g-body').dataset.view).toBe('world');
  root.byClass('g-mobile-nav').find('Habitante').click();
  expect(root.byClass('g-body').dataset.view).toBe('person');
  root.byClass('g-mobile-nav').find('Mundo').click();
  expect(root.byClass('g-body').dataset.view).toBe('world');
  const disclosure = root.byClass('g-village-more');
  disclosure.open = true;
  disclosure.handlers.get('toggle')?.();
  root.find('Archivo').click();
  expect(root.byClass('g-village-more').open).toBe(true);
  const expanded = root.byClass('g-village-more');
  expanded.open = false;
  expanded.handlers.get('toggle')?.();
  root.find('Habitante').click();
  expect(root.byClass('g-village-more').open).toBe(false);
  expect(root.all().some((n) => n.textContent === 'Clásico')).toBe(false);
  root
    .all()
    .find((n) => n.attributes.get('aria-label') === 'Fijar a Numa')!
    .click();
  expect(
    root
      .byClass('g-watch')
      .all()
      .some((n) => n.textContent.startsWith('Numa ·')),
  ).toBe(true);
  root.find('Siguiente hito').click();
  expect(root.byClass('g-event-detail').hidden).toBe(false);
  expect(root.byClass('g-event-detail').dataset.chapter).toBeTruthy();
  expect(root.byClass('g-body').dataset.view).toBe('event');
  expect(
    root
      .byClass('g-event-detail')
      .all()
      .some((n) => n.textContent === 'Ver lugar del suceso'),
  ).toBe(true);
  root.find('Guardar').click();
  root.find('Nuevo mundo').click();
  expect(root.byClass('g-confirm').hidden).toBe(false);
  root.find('Cancelar').click();
  expect(root.byClass('g-confirm').hidden).toBe(true);
  expect(root.byClass('g-watch').children.length).toBeGreaterThan(0);
  root.find('Nuevo mundo').click();
  root.find('Crear mundo').click();
  expect(root.byClass('g-watch').children).toHaveLength(0);
  root.find('Continuar guardado').click();
  expect(
    root
      .byClass('g-watch')
      .all()
      .some((n) => n.textContent.startsWith('Numa ·')),
  ).toBe(true);
});

it('exposes the cost of a scarce ration and commits the observer choice only once', () => {
  const world = createWorld('intervention-ui', 8);
  world.economy.villages[0]!.food = 1;
  Object.assign(world.beings[0]!, { hunger: 90, food: 0 });
  const { root, storage } = boot('intervention-ui', saveWorld(world));
  root.find('Continuar guardado').click();
  expect(root.find('Apartar una ración: quedarán 0 para la comunidad.')).toBeDefined();
  root.find('Apartar 1 ración para Numa').click();
  expect(root.find('El observador apartó una ración de El Claro para Numa.')).toBeDefined();
  root.find('Guardar').click();
  const saved = loadWorld(storage.get('arcadia-genesis-checkpoint-v2')!);
  expect(saved.economy.villages[0]?.food).toBe(0);
  expect(saved.beings[0]?.food).toBe(1);
  expect(saved.history.filter((e) => e.kind === 'observer-ration')).toHaveLength(1);
});

it('stepping to a milestone stops at the actual scarce decision window, across lenses', async () => {
  const { stepWorld } = await import('../src/sim/genesis/life.js');
  const { rationCandidates } = await import('../src/sim/genesis/observer.js');
  const { DAY_TICKS } = await import('../src/sim/genesis/model.js');
  const seed = 'abc';
  const evolved = createWorld(seed, 8);
  while (!rationCandidates(evolved).length && evolved.tick < DAY_TICKS * 30) stepWorld(evolved);
  const candidate = rationCandidates(evolved)[0]!;
  expect(candidate).toBeDefined();
  const previous = createWorld(seed, 8);
  while (previous.tick < evolved.tick - 1) stepWorld(previous);
  expect(rationCandidates(previous)).toHaveLength(0);

  const { root, storage } = boot(seed, saveWorld(previous));
  root.find('Continuar guardado').click();
  root.find('Archivo').click();
  root.find('Siguiente hito').click();
  const prompt = root.byClass('g-intervention g-opportunity');
  expect(prompt.hidden).toBe(false);
  expect(root.byClass('g-body').dataset.view).toBe('person');
  expect(prompt.find('Una ración, una decisión')).toBeDefined();
  root.find('Guardar').click();
  const stopped = loadWorld(storage.get('arcadia-genesis-checkpoint-v2')!);
  expect(stopped.tick).toBe(evolved.tick);
  prompt
    .all()
    .find((n) => n.textContent.startsWith(candidate.name + ' · Salud'))!
    .click();
  root.find('Apartar 1 ración para ' + candidate.name).click();
  expect(prompt.hidden).toBe(true);
  root.find('Guardar').click();
  const after = loadWorld(storage.get('arcadia-genesis-checkpoint-v2')!);
  expect(after.tick).toBe(stopped.tick);
  expect(after.economy.villages[0]!.food).toBe(stopped.economy.villages[0]!.food - 1);
  expect(after.history.filter((e) => e.kind === 'observer-ration')).toHaveLength(1);
});

it('allows following an unresolved story across lenses and checkpoints', async () => {
  const { record } = await import('../src/sim/genesis/history.js');
  const { consumeStoryEvents } = await import('../src/sim/genesis/stories.js');
  const s = createWorld('observer-stakes', 8);
  const [a, b] = s.beings;
  record(s, 'commitment', a!, b!, 'stay');
  record(s, 'refusal', a!, b!, 'last-ration');
  consumeStoryEvents(s);
  const { root } = boot(s.seed, saveWorld(s));
  root.find('Continuar guardado').click();
  root.find('Seguir esta historia').click();
  root.find('Archivo').click();
  expect(root.find('Historia en seguimiento')).toBeDefined();
  root.find('Guardar').click();
  root.find('Nuevo mundo').click();
  root.find('Crear mundo').click();
  expect(root.byClass('g-stakes').hidden).toBe(true);
  root.find('Continuar guardado').click();
  expect(root.find('Dejar de seguir historia')).toBeDefined();
  root.find('Abrir historia').click();
  expect(root.byClass('g-stories').hidden).toBe(false);
  const heading = root.byClass('g-thread').children[0]!;
  expect(heading.attributes.get('aria-expanded')).toBe('true');
  heading.click();
  expect(root.byClass('g-thread').children[0]!.attributes.get('aria-expanded')).toBe('false');
});

it('opens a seeded introduction and presents an actual moment when the observer is ready', () => {
  const { root, storage } = boot('ogfbmuitc2hr');
  expect(root.byClass('g-opening').hidden).toBe(false);
  expect(root.byClass('g-body').inert).toBe(true);
  root.find('Guardar').click();
  expect(loadWorld(storage.get('arcadia-genesis-checkpoint-v2')!).tick).toBe(0);
  root.find('Ver primera historia').click();
  expect(root.byClass('g-opening').hidden).toBe(true);
  expect(root.byClass('g-body').inert).toBe(false);
  expect(root.byClass('g-event-detail').hidden).toBe(false);
  root.find('Nuevo mundo').click();
  root.find('Crear mundo').click();
  expect(root.byClass('g-opening').hidden).toBe(false);
  root.find('Explorar a mi ritmo').click();
  expect(root.byClass('g-opening').hidden).toBe(true);
});
