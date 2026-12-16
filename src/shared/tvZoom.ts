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

/** Keeps the bracket from being dragged off screen: an edge can't pull past the opposite side of the box. */
export function clamp(v: View, d: Dims): View {
  const z = Math.min(MAX_ZOOM, Math.max(1, v.z));
  const limX = Math.max(0, (d.w * d.base * z - d.W) / 2);
  const limY = Math.max(0, (d.h * d.base * z - d.H) / 2);
  const c = (n: number, lim: number) => (Number.isFinite(n) ? Math.min(lim, Math.max(-lim, n)) + 0 : 0);
  return { z, x: c(v.x, limX), y: c(v.y, limY) };
}

/** Zoom by `factor` keeping the point (px, py), measured from the box center, still. */
export function zoomAt(v: View, factor: number, px: number, py: number, d: Dims): View {
  const z = Math.min(MAX_ZOOM, Math.max(1, v.z * factor));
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
export const MIN_READABLE = 0.8;
/** After the host or a viewer zooms or pans by hand, the TV waits this long before following again. */
export const FOLLOW_PAUSE_MS = 120_000;

/**
 * The view that shows the point (cx, cy), measured in bracket pixels from the bracket's center,
 * at a readable size. Null when the whole bracket already reads well, so nothing needs to move.
 */
export function followView(d: Dims, cx: number, cy: number, minReadable = MIN_READABLE): View | null {
  if (!d.base || d.base >= minReadable) return null;
  const z = Math.min(MAX_ZOOM, minReadable / d.base);
  const s = d.base * z;
  return clamp({ z, x: -cx * s, y: -cy * s }, d);
}

/** Applies a remote command. Arrows move the view the way they point (→ shows what's to the right). */
export function apply(v: View, c: TvCommand, d: Dims): View {
  if (c.kind === 'fit') return FIT;
  if (c.kind === 'zoom') return zoomAt(v, c.step > 0 ? ZOOM_STEP : 1 / ZOOM_STEP, 0, 0, d);
  return panBy(v, -c.dx * d.W * PAN_STEP, -c.dy * d.H * PAN_STEP, d);
}
