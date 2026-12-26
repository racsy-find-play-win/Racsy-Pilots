// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ZoomableFit } from './ZoomableFit';

// An 800x600 box around a 1600x1200 bracket, so it fits at half size.
let root: Root;
let tapped = 0;
const box = () => document.querySelector<HTMLElement>('[data-zoom]')!;
const sheet = () => box().firstElementChild as HTMLElement;
const zoom = () => Number(sheet().style.transform.match(/scale\(([\d.]+)\)/)![1]) / 0.5;
const eased = () => sheet().className.includes('transition');
const fire = (e: Event, on: Element = box()) => act(async () => void on.dispatchEvent(e));
const finger = (type: string, id: number, x: number, y: number) =>
  fire(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true }), document.querySelector('button')!);
const wheel = async (init: WheelEventInit) => {
  const e = new WheelEvent('wheel', { clientX: 400, clientY: 300, bubbles: true, cancelable: true, ...init });
  await fire(e);
  return e;
};

beforeEach(async () => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const size = (k: string, n: number) => vi.spyOn(HTMLElement.prototype, k as 'clientWidth', 'get').mockReturnValue(n);
  size('clientWidth', 800);
  size('clientHeight', 600);
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(1600);
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(1200);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 600));
  Object.assign(HTMLElement.prototype, { setPointerCapture() {}, hasPointerCapture: () => true });
  document.body.innerHTML = '<div id="t"></div>';
  tapped = 0;
  root = createRoot(document.getElementById('t')!);
  await act(async () => root.render(<ZoomableFit tappable topScale={2}><button onClick={() => tapped++}>Game</button></ZoomableFit>));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('two fingers: the zoom is the finger distance now over the distance at the start', async () => {
  await finger('pointerdown', 1, 350, 300);
  await finger('pointerdown', 2, 450, 300);
  await finger('pointermove', 1, 300, 300);
  await finger('pointermove', 2, 500, 300);
  expect(zoom()).toBeCloseTo(2);
  expect(eased()).toBe(false);
  await finger('pointermove', 1, 350, 300);
  await finger('pointermove', 2, 450, 300);
  expect(zoom()).toBeCloseTo(1);
  // Pinched smaller than the whole bracket: it gives, then springs back.
  await finger('pointermove', 1, 380, 300);
  await finger('pointermove', 2, 420, 300);
  expect(zoom()).toBeLessThan(1);
  await finger('pointerup', 1, 380, 300);
  await finger('pointerup', 2, 420, 300);
  expect(zoom()).toBeCloseTo(1);
  expect(eased()).toBe(true);
});

it('a tap still opens a game, and a pinch or drag never does', async () => {
  const click = () => fire(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }), document.querySelector('button')!);
  await finger('pointerdown', 1, 100, 100);
  await finger('pointermove', 1, 103, 100);
  await finger('pointerup', 1, 103, 100);
  await click();
  expect(tapped).toBe(1);
  await finger('pointerdown', 1, 100, 100);
  await finger('pointermove', 1, 160, 100);
  await finger('pointerup', 1, 160, 100);
  await click();
  expect(tapped).toBe(1);
});

it('trackpad: a pinch zooms at once, and two fingers move the bracket', async () => {
  for (let i = 0; i < 10; i++) expect((await wheel({ deltaY: -100 * Math.log(2) / 10, ctrlKey: true })).defaultPrevented).toBe(true);
  expect(zoom()).toBeCloseTo(2);
  expect(eased()).toBe(false);
  expect((await wheel({ deltaX: 30, deltaY: 50 })).defaultPrevented).toBe(true);
  expect(zoom()).toBeCloseTo(2);
  expect(sheet().style.transform).toMatch(/30px\), calc\(-50% - 50px/);
});

it('Safari on a Mac: its own pinch event zooms too, but not on top of fingers', async () => {
  const pinch = (type: string, scale: number) => fire(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { scale, clientX: 400, clientY: 300 }));
  await pinch('gesturestart', 1);
  await pinch('gesturechange', 1.5);
  await pinch('gesturechange', 2);
  await pinch('gestureend', 2);
  expect(zoom()).toBeCloseTo(2);
  await finger('pointerdown', 1, 350, 300);
  await finger('pointerdown', 2, 450, 300);
  await pinch('gesturestart', 1);
  await pinch('gesturechange', 2);
  expect(zoom()).toBeCloseTo(2);
});
