/**
 * Zoom and pan for the TV bracket. Pure math, shared by the TV screen (touch,
 * mouse, keyboard) and the host's remote, which sends TvCommands.
 */

/** A command from the host's remote to the TV. */
export type TvCommand =
  | { kind: 'zoom'; step: 1 | -1 }
  | { kind: 'pan'; dx: -1 | 0 | 1; dy: -1 | 0 | 1 }
  | { kind: 'fit' };

/** z: zoom on top of the fit-to-screen scale (1 = whole bracket). x, y: pan in screen pixels from centered. */
export interface View {
  z: number;
  x: number;
  y: number;
}

/** W, H: the visible box. w, h: the bracket's natural size. base: the scale that fits it in the box. */
export interface Dims {
  W: number;
  H: number;
  w: number;
  h: number;
  base: number;
  /** The furthest zoom in, when it isn't MAX_ZOOM. */
  max?: number;
}

export const FIT: View = { z: 1, x: 0, y: 0 };
export const MAX_ZOOM = 5;
/** One press of zoom in/out on the remote or keyboard. */
export const ZOOM_STEP = 1.4;
/** One press of an arrow moves a quarter of the screen. */
export const PAN_STEP = 0.25;

export function isCommand(c: unknown): c is TvCommand {
  if (!c || typeof c !== 'object') return false;
  const o = c as Record<string, unknown>;
  if (o.kind === 'fit') return true;
  if (o.kind === 'zoom') return o.step === 1 || o.step === -1;
  if (o.kind === 'pan') return [-1, 0, 1].includes(o.dx as number) && [-1, 0, 1].includes(o.dy as number);
  return false;
}

const maxZoom = (d: Dims) => Math.max(1, d.max ?? MAX_ZOOM);

/** How far the bracket can be moved from the center each way at zoom z. */
const limits = (z: number, d: Dims) => [Math.max(0, (d.w * d.base * z - d.W) / 2), Math.max(0, (d.h * d.base * z - d.H) / 2)];

/** Keeps the bracket from being dragged off screen: an edge can't pull past the opposite side of the box. */
export function clamp(v: View, d: Dims): View {
  const z = Math.min(maxZoom(d), Math.max(1, v.z));
  const [limX, limY] = limits(z, d);
  const c = (n: number, lim: number) => (Number.isFinite(n) ? Math.min(lim, Math.max(-lim, n)) + 0 : 0);
  return { z, x: c(v.x, limX), y: c(v.y, limY) };
}

/** Zoom by `factor` keeping the point (px, py), measured from the box center, still. */
export function zoomAt(v: View, factor: number, px: number, py: number, d: Dims): View {
  const z = Math.min(maxZoom(d), Math.max(1, v.z * factor));
  const k = z / v.z;
  return clamp({ z, x: px - (px - v.x) * k, y: py - (py - v.y) * k }, d);
}

export function panBy(v: View, dx: number, dy: number, d: Dims): View {
  return clamp({ z: v.z, x: v.x + dx, y: v.y + dy }, d);
}

/**
 * Below this fit scale the bracket's names get too small to read across a bar (a big field),
 * so the TV follows the match on the table instead of showing the whole bracket.
 */
export const MIN_READABLE = 1;
/** After the host or a viewer zooms or pans by hand, the TV waits this long before following again. */
export const FOLLOW_PAUSE_MS = 120_000;

/**
 * The view that shows the point (cx, cy), measured in bracket pixels from the bracket's center,
 * at a readable size. Null when the whole bracket already reads well, so nothing needs to move.
 */
export function followView(d: Dims, cx: number, cy: number, minReadable = MIN_READABLE): View | null {
  if (!d.base || d.base >= minReadable) return null;
  const z = Math.min(maxZoom(d), minReadable / d.base);
  const s = d.base * z;
  return clamp({ z, x: -cx * s, y: -cy * s }, d);
}

/** Applies a remote command. Arrows move the view the way they point (→ shows what's to the right). */
export function apply(v: View, c: TvCommand, d: Dims): View {
  if (c.kind === 'fit') return FIT;
  if (c.kind === 'zoom') return zoomAt(v, c.step > 0 ? ZOOM_STEP : 1 / ZOOM_STEP, 0, 0, d);
  return panBy(v, -c.dx * d.W * PAN_STEP, -c.dy * d.H * PAN_STEP, d);
}

// ------------------------------------------------------------------ fingers
// The standard from phones and tablets: zoom = zoom at the start x (finger distance now / finger
// distance at the start), made a little stronger by TOUCH_GAIN, and the spot between the fingers stays between them. Past a limit the
// view gives a little, then springs back when the fingers lift.

export interface Point {
  x: number;
  y: number;
}

/**
 * How strongly a pinch on a touch screen counts. 1 is exactly one to one; that felt slow to hosts on
 * an iPad, so fingers twice as far apart make it 2.8 times as big.
 */
export const TOUCH_GAIN = 1.5;
/** How much the zoom gives past its limits: 1 = not held back, 0 = a hard stop. */
const ZOOM_GIVE = 0.35;
/** How much a drag gives past the edge (the figure iPhones and iPads are known for). */
const PAN_GIVE = 0.55;

const giveZoom = (z: number, max: number, give: number) => (z > max ? max * (z / max) ** give : z < 1 ? z ** give : z);
const givePan = (n: number, lim: number, size: number) => {
  const over = Math.abs(n) - lim;
  return over > 0 && size > 0 ? Math.sign(n) * (lim + size * (1 - 1 / ((over * PAN_GIVE) / size + 1))) : n;
};
const ungivePan = (n: number, lim: number, size: number) => {
  const over = Math.min(Math.abs(n) - lim, size * 0.9);
  return over > 0 && size > 0 ? Math.sign(n) * (lim + ((size / PAN_GIVE) * over) / (size - over)) : n;
};

/** Two fingers: they started around `from` and are around `to` now, `ratio` times as far apart. */
export function pinch(start: View, ratio: number, from: Point, to: Point, d: Dims): View {
  // A second pinch can start before the view has sprung back, so begin from what the fingers had asked for.
  const asked = giveZoom(start.z, maxZoom(d), 1 / ZOOM_GIVE) * ratio;
  const z = giveZoom(asked, maxZoom(d), ZOOM_GIVE);
  const k = z / start.z;
  return { z, x: to.x - (from.x - start.x) * k, y: to.y - (from.y - start.y) * k };
}

/** One finger, moved by (dx, dy) since `start`. */
export function drag(start: View, dx: number, dy: number, d: Dims): View {
  const [limX, limY] = limits(start.z, d);
  return {
    z: start.z,
    x: givePan(ungivePan(start.x, limX, d.W) + dx, limX, d.W),
    y: givePan(ungivePan(start.y, limY, d.H) + dy, limY, d.H),
  };
}

/** Where the view comes to rest once the fingers lift, around the spot they were on. */
export const settle = (v: View, at: Point, d: Dims) => zoomAt(v, 1, at.x, at.y, d);

/**
 * A trackpad pinch reaches the page as wheel steps with Ctrl held, sized so that exp(-step / 100)
 * is how much the fingers spread. The cap keeps one notch of a real wheel with Ctrl to about 1.3x.
 */
export const wheelZoom = (deltaY: number) => Math.exp(-Math.max(-25, Math.min(25, deltaY)) / 100);
