// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TOUCH_GAIN } from '../shared/tvZoom';
import { ZoomableFit } from './ZoomableFit';

// An 800x600 box around a 1600x1200 bracket, so it fits at half size.
let root: Root;
let tapped = 0;
const box = () => document.querySelector<HTMLElement>('[data-zoom]')!;
const sheet = () => box().firstElementChild as HTMLElement;
const zoom = () => Number(sheet().style.transform.match(/scale\(([\d.]+)\)/)![1]) / 0.5;
const eased = () => sheet().className.includes('transition');
const fire = (e: Event, on: Element = box()) => act(async () => void on.dispatchEvent(e));
type Finger = [id: number, x: number, y: number];
/** The fingers on the screen after the event, as an iPad reports them. */
const fingers = async (type: string, ...on: Finger[]) => {
  const target = document.querySelector('button')!;
  const e = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches: on.map(([identifier, clientX, clientY]) => ({ identifier, clientX, clientY, target })) });
  await fire(e, target);
  return e;
};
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

it('two fingers: the zoom grows with the distance between them, a little faster than one to one', async () => {
  await fingers('touchstart', [1, 350, 300]);
  await fingers('touchstart', [1, 350, 300], [2, 450, 300]);
  expect((await fingers('touchmove', [1, 300, 300], [2, 500, 300])).defaultPrevented).toBe(true);
  expect(zoom()).toBeCloseTo(2 ** TOUCH_GAIN);
  expect(eased()).toBe(false);
  await fingers('touchmove', [1, 350, 300], [2, 450, 300]);
  expect(zoom()).toBeCloseTo(1);
  // Pinched smaller than the whole bracket: it gives, then springs back.
  await fingers('touchmove', [1, 380, 300], [2, 420, 300]);
  expect(zoom()).toBeLessThan(1);
  await fingers('touchend', [2, 420, 300]);
  await fingers('touchend');
  expect(zoom()).toBeCloseTo(1);
  expect(eased()).toBe(true);
});

it('an iPad saying a finger left the box, or was cancelled, does not end the pinch', async () => {
  await fingers('touchstart', [1, 350, 300], [2, 450, 300]);
  for (const type of ['pointerdown', 'pointerout', 'pointerleave', 'pointercancel']) {
    await fire(new PointerEvent(type, { pointerId: 1, pointerType: 'touch', bubbles: true, relatedTarget: null }), document.querySelector('button')!);
  }
  await fingers('touchmove', [1, 325, 300], [2, 475, 300]);
  await fingers('touchmove', [1, 300, 300], [2, 500, 300]);
  expect(zoom()).toBeCloseTo(2 ** TOUCH_GAIN);
});

it('a tap still opens a game, and a pinch or drag never does', async () => {
  const click = () => fire(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }), document.querySelector('button')!);
  expect((await fingers('touchstart', [1, 100, 100])).defaultPrevented).toBe(false);
  await fingers('touchmove', [1, 103, 100]);
  await fingers('touchend');
  await click();
  expect(tapped).toBe(1);
  await fingers('touchstart', [1, 100, 100]);
  await fingers('touchmove', [1, 160, 100]);
  await fingers('touchend');
  await click();
  expect(tapped).toBe(1);
});

it('a mouse drags the bracket, and does not press the game under it', async () => {
  await wheel({ deltaY: -25, ctrlKey: true });
  await wheel({ deltaY: -25, ctrlKey: true });
  const mouse = (type: string, x: number) => fire(new PointerEvent(type, { pointerId: 9, pointerType: 'mouse', button: 0, clientX: x, clientY: 300, bubbles: true }), document.querySelector('button')!);
  await mouse('pointerdown', 400);
  await mouse('pointermove', 410);
  await mouse('pointermove', 440);
  await mouse('pointerup', 440);
  expect(sheet().style.transform).toContain('calc(-50% + 30px)');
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
  await fingers('touchstart', [1, 350, 300], [2, 450, 300]);
  await pinch('gesturestart', 1);
  await pinch('gesturechange', 2);
  expect(zoom()).toBeCloseTo(2);
});
