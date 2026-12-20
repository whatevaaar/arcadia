import { afterEach, expect, it, vi } from 'vitest';
import { rememberFocus } from '../src/app/genesis-focus.js';

afterEach(() => vi.unstubAllGlobals());

it('restores a replaced keyed control, not one that is hidden or in another panel', () => {
  const focus = vi.fn();
  const active = { dataset: { focusKey: 'favorite-1' }, isConnected: true };
  const unrelated = {
    dataset: { focusKey: 'favorite-2' },
    getClientRects: () => [1],
    focus: vi.fn(),
  };
  const hidden = { dataset: { focusKey: 'favorite-1' }, getClientRects: () => [], focus: vi.fn() };
  const replacement = { dataset: { focusKey: 'favorite-1' }, getClientRects: () => [1], focus };
  const root = {
    contains: () => true,
    querySelectorAll: () => [unrelated, hidden, replacement],
  } as unknown as HTMLElement;
  vi.stubGlobal('document', { activeElement: active });
  const restore = rememberFocus(root);
  restore();
  expect(focus).not.toHaveBeenCalled();
  active.isConnected = false;
  restore();
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(hidden.focus).not.toHaveBeenCalled();
  expect(unrelated.focus).not.toHaveBeenCalled();
  vi.stubGlobal('document', { activeElement: { dataset: {} } });
  rememberFocus(root)();
  vi.stubGlobal('document', { activeElement: active });
  rememberFocus({ contains: () => false } as unknown as HTMLElement)();
  expect(focus).toHaveBeenCalledTimes(1);
});
