// Integration smoke with a minimal DOM double: exercises real App navigation and
// handlers without a browser dependency. Layout remains a browser playtest.
import { afterEach, expect, it, vi } from 'vitest';
import { GenesisApp } from '../src/app/genesis-app.js';
class NodeDouble {
  children: NodeDouble[] = [];
  className = '';
  textContent = '';
  hidden = false;
  scrollTop = 0;
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  handlers = new Map<string, () => void>();
  classList = { add: () => undefined };
  style = { setProperty: () => undefined };
  append(...children: NodeDouble[]) {
    this.children.push(...children);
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
it('opens a single eight-founder world, pins a life, inspects an important moment and preserves watch state', () => {
  const root = new NodeDouble();
  const storage = new Map<string, string>();
  vi.stubGlobal('document', { createElement: () => new NodeDouble() });
  vi.stubGlobal('location', {
    origin: 'https://example.test',
    pathname: '/',
    href: 'https://example.test/?seed=observer',
  });
  vi.stubGlobal('history', { replaceState: () => undefined });
  vi.stubGlobal('localStorage', {
    setItem: (k: string, v: string) => storage.set(k, v),
    getItem: (k: string) => storage.get(k) ?? null,
  });
  new GenesisApp(root as unknown as HTMLElement, 'ogfbmuitc2hr');
  expect(root.byClass('g-cast').children).toHaveLength(8);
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
  expect(
    root
      .byClass('g-event-detail')
      .all()
      .some((n) => n.textContent === 'Ver lugar del suceso'),
  ).toBe(true);
  root.find('Guardar').click();
  root.find('Nuevo mundo').click();
  expect(root.byClass('g-watch').children).toHaveLength(0);
  root.find('Continuar guardado').click();
  expect(
    root
      .byClass('g-watch')
      .all()
      .some((n) => n.textContent.startsWith('Numa ·')),
  ).toBe(true);
});
