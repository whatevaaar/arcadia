import { expect, it, vi } from 'vitest';
import { GenesisCamera } from '../src/render/genesis-camera.js';
import { MapGestures } from '../src/app/genesis-map-gestures.js';

it('fills a portrait map by default, preserves overview, and clamps visible edges', () => {
  const camera = new GenesisCamera();
  camera.frame(390, 460);
  expect(camera.zoom).toBeGreaterThan(1.7);
  expect(camera.transform.y).toBeCloseTo(0);
  camera.reset(1);
  expect(camera.transform.x).toBeCloseTo(0);
  expect(camera.transform.y).toBeGreaterThan(0);
  camera.pan(4000, 4000);
  expect(camera.worldAt({ x: 195, y: 230 })).toEqual({ x: 480, y: 320 });
  camera.setZoom(100);
  expect(camera.zoom).toBe(2.8);
  camera.pan(4000, 4000);
  expect(camera.transform.x).toBeCloseTo(0);
  expect(camera.transform.y).toBeCloseTo(0);
  camera.pan(-4000, -4000);
  expect(camera.worldAt({ x: 390, y: 460 }).x).toBeCloseTo(960);
  expect(camera.worldAt({ x: 390, y: 460 }).y).toBeCloseTo(640);
  camera.setZoom(-10);
  expect(camera.zoom).toBe(1);
  camera.reset();
  expect(camera.zoom).toBeGreaterThan(1.7);
  camera.frame(960, 640);
  expect(camera.zoom).toBe(1.3);
});

it('keeps a zoom anchor fixed, follows a target, and uses a shared inverse transform', () => {
  const camera = new GenesisCamera();
  camera.frame(960, 640);
  camera.setZoom(1.7);
  const anchor = { x: 400, y: 200 };
  const before = camera.worldAt(anchor);
  camera.zoomAt(2.2, anchor);
  expect(camera.worldAt(anchor).x).toBeCloseTo(before.x);
  expect(camera.worldAt(anchor).y).toBeCloseTo(before.y);
  const center = { x: 480, y: 320 };
  const current = camera.worldAt(center);
  camera.frame(960, 640, { x: 700, y: 320 });
  expect(camera.worldAt(center).x).toBeGreaterThan(current.x);
  camera.reset(4);
  expect(camera.zoom).toBe(2.8);
});

function gesturesHarness() {
  const listeners = new Map<string, (event: PointerEvent) => void>();
  const capture = vi.fn();
  const canvas = {
    addEventListener: (type: string, handler: (event: PointerEvent) => void) =>
      listeners.set(type, handler),
    setPointerCapture: capture,
  } as unknown as HTMLCanvasElement;
  const actions = { tap: vi.fn(), pan: vi.fn(), zoom: vi.fn() };
  new MapGestures(canvas, actions);
  const send = (type: string, pointerId: number, clientX = 0, clientY = 0, button = 0) =>
    listeners.get(type)!({ pointerId, clientX, clientY, button } as PointerEvent);
  return { send, capture, ...actions };
}

it('taps once, ignores right clicks and small jitter, and cancels dragged clicks', () => {
  const { send, tap, pan, capture } = gesturesHarness();
  send('pointerdown', 1, 10, 10, 2);
  send('pointerup', 1);
  expect(capture).not.toHaveBeenCalled();
  send('pointerdown', 1, 10, 10);
  send('pointermove', 1, 12, 10);
  send('pointerup', 1, 12, 10);
  expect(tap).toHaveBeenCalledTimes(1);
  expect(pan).not.toHaveBeenCalled();
  send('pointerdown', 2, 10, 10);
  send('pointermove', 2, 18, 10);
  send('pointermove', 2, 25, 12);
  send('pointerup', 2, 25, 12);
  expect(pan).toHaveBeenNthCalledWith(1, 8, 0);
  expect(pan).toHaveBeenNthCalledWith(2, 7, 2);
  expect(tap).toHaveBeenCalledTimes(1);
});

it('pinches around its midpoint and never selects when a finger lifts or capture is lost', () => {
  const { send, pan, tap, zoom } = gesturesHarness();
  send('pointermove', 1);
  send('pointerdown', 1, 20, 20);
  send('pointerdown', 2, 40, 20);
  send('pointermove', 2, 60, 20);
  expect(pan).toHaveBeenCalledWith(10, 0);
  expect(zoom).toHaveBeenCalledWith(2, { x: 40, y: 20 });
  send('pointerup', 2);
  send('pointermove', 1, 10, 20);
  send('pointerup', 1);
  send('pointerdown', 3);
  send('pointercancel', 3);
  send('pointerdown', 4);
  send('lostpointercapture', 4);
  expect(tap).not.toHaveBeenCalled();
});
