import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  apply,
  clamp,
  drag,
  FIT,
  FOLLOW_PAUSE_MS,
  followView,
  panBy,
  pinch,
  settle,
  wheelZoom,
  zoomAt,
  ZOOM_STEP,
  type Dims,
  type Point,
  type TvCommand,
  type View,
} from '../shared/tvZoom';

/** Safari's own pinch event, for a Mac trackpad. */
type PinchEvent = Event & { scale: number; clientX: number; clientY: number };

/**
 * Fits its content in the box (the whole bracket by default), and the view
 * can be zoomed and panned: pinch and drag on a touch screen (a mirrored iPad),
 * trackpad or mouse wheel and drag, the keyboard or a TV remote (+ / − / arrows / 0), and
 * commands from the host's phone through `subscribe`. Double-tap fits again.
 * Only this box moves; whatever sits beside it stays put.
 *
 * With `follow`, a bracket too big to read when fitted (a big field) is shown zoomed in on the
 * element matching `follow.selector` (the match on the table), and moves when `follow.key`
 * changes. Zooming or panning by hand pauses this for a couple of minutes.
 */
export function ZoomableFit({
  children,
  maxScale = 1.6,
  topScale,
  className = '',
  subscribe,
  follow,
  tappable = false,
  controls,
}: {
  children: ReactNode;
  /** The largest the content is shown when fitted. */
  maxScale?: number;
  /** The largest it can be zoomed to, as a multiple of its own size. Without it, up to 5 times the fitted size. */
  topScale?: number;
  className?: string;
  subscribe?: (cb: (cmd: TvCommand) => void) => () => void;
  /** `min`: the scale the content has to fit at before it counts as readable (default 1, for a TV across the room). */
  follow?: { selector: string; key: string; min?: number };
  /**
   * The content has things to tap (the host's bracket): a short tap reaches them, a drag or pinch
   * moves the view, and the keyboard and double-tap are left alone. Two fingers on a trackpad move
   * it too, and a pinch there (or Ctrl or Cmd with the wheel) zooms.
   */
  tappable?: boolean;
  /** Extra buttons over the bottom-right corner, given the zoom commands. */
  controls?: (run: (cmd: TvCommand) => void) => ReactNode;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState<Dims>({ W: 0, H: 0, w: 0, h: 0, base: 1 });
  const [view, setView] = useState<View>(FIT);
  const [gesture, setGesture] = useState(false);
  const dimsRef = useRef(dims);
  dimsRef.current = dims;
  // The view as of the last event, which can be ahead of the last render.
  const viewRef = useRef(view);
  viewRef.current = view;
  const show = useCallback((v: View) => {
    viewRef.current = v;
    setView(v);
  }, []);

  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const measure = () => {
      const w = i.scrollWidth;
      const h = i.scrollHeight;
      if (!w || !h) return;
      const W = o.clientWidth;
      const H = o.clientHeight;
      const base = Math.min(W / w, H / h, maxScale);
      const next = { W, H, w, h, base, max: topScale && topScale / base };
      setDims(next);
      setView((v) => clamp(v, next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, [maxScale, topScale]);

  // Following the match on the table (big fields only), unless someone zoomed or panned by hand lately.
  const manualUntil = useRef(0);
  const [following, setFollowing] = useState(false);
  const markManual = useCallback(() => {
    manualUntil.current = Date.now() + FOLLOW_PAUSE_MS;
    setFollowing(false);
  }, []);
  const selector = follow?.selector;
  const minReadable = follow?.min;
  const followNow = useCallback(() => {
    const o = outer.current;
    const i = inner.current;
    const d = dimsRef.current;
    if (!selector || !o || !i || Date.now() < manualUntil.current) return;
    const target = i.querySelector(selector);
    const ir = i.getBoundingClientRect();
    if (!target || !ir.width || !d.w) return;
    const k = ir.width / d.w; // current on-screen scale
    const tr = target.getBoundingClientRect();
    const v = followView(d, (tr.left + tr.width / 2 - ir.left) / k - d.w / 2, (tr.top + tr.height / 2 - ir.top) / k - d.h / 2, minReadable);
    setFollowing(!!v);
    setView((cur) => v ?? (cur.z > 1.01 && following ? FIT : cur));
  }, [selector, minReadable, following]);
  useEffect(() => {
    followNow();
  }, [followNow, follow?.key, dims]);
  useEffect(() => {
    if (!selector) return;
    const timer = setInterval(followNow, 15_000);
    return () => clearInterval(timer);
  }, [selector, followNow]);

  const run = useCallback(
    (cmd: TvCommand) => {
      markManual();
      show(apply(viewRef.current, cmd, dimsRef.current));
    },
    [markManual, show],
  );

  // Remote commands from the host.
  useEffect(() => (subscribe ? subscribe(run) : undefined), [subscribe, run]);

  // Keyboard, laptop on the TV, or a smart TV remote's arrow keys.
  useEffect(() => {
    if (tappable) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const k = e.key;
      const cmd: TvCommand | null =
        k === '+' || k === '=' ? { kind: 'zoom', step: 1 }
        : k === '-' || k === '_' ? { kind: 'zoom', step: -1 }
        : k === '0' || k === 'Escape' ? { kind: 'fit' }
        : k === 'ArrowLeft' ? { kind: 'pan', dx: -1, dy: 0 }
        : k === 'ArrowRight' ? { kind: 'pan', dx: 1, dy: 0 }
        : k === 'ArrowUp' ? { kind: 'pan', dx: 0, dy: -1 }
        : k === 'ArrowDown' ? { kind: 'pan', dx: 0, dy: 1 }
        : null;
      if (!cmd) return;
      e.preventDefault();
      run(cmd);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [run, tappable]);

  // Touch and mouse: one pointer drags, two pinch. Every move is worked out from where the
  // fingers were when the last one went down or up, so the bracket never drifts from under them.
  const pointers = useRef(new Map<number, Point>());
  const start = useRef<{ view: View; mid: Point; spread: number } | null>(null);
  const lastMid = useRef<Point>({ x: 0, y: 0 });
  /** The fingers have moved the view since they went down, so it may need to spring back. */
  const moving = useRef(false);
  const lastTap = useRef(0);
  const fromCenter = (x: number, y: number): Point => {
    const r = outer.current!.getBoundingClientRect();
    return { x: x - r.left - r.width / 2, y: y - r.top - r.height / 2 };
  };
  const fingers = () => {
    const [a, b = a] = [...pointers.current.values()];
    return { mid: fromCenter((a.x + b.x) / 2, (a.y + b.y) / 2), spread: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  const anchor = () => {
    start.current = { view: viewRef.current, ...fingers() };
  };

  // tappable: how far the fingers have moved since the first one went down. Past a few pixels
  // it's a drag, so the tap at the end of it must not open a game.
  const travel = useRef(0);
  const TAP_SLOP = 8;

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (tappable) {
      travel.current = pointers.current.size === 0 ? 0 : Infinity;
    } else {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      markManual();
      setGesture(true);
      if (pointers.current.size === 0) {
        const now = Date.now();
        if (now - lastTap.current < 300) run({ kind: 'fit' });
        lastTap.current = now;
      }
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    anchor();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const map = pointers.current;
    const prev = map.get(e.pointerId);
    if (!prev || !start.current) return;
    map.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (tappable) {
      const wasTap = travel.current <= TAP_SLOP;
      travel.current += Math.hypot(e.clientX - prev.x, e.clientY - prev.y);
      if (travel.current <= TAP_SLOP) return;
      if (wasTap) anchor(); // a drag starts here, without a jump
      const el = e.currentTarget as HTMLElement;
      if (!el.hasPointerCapture(e.pointerId)) el.setPointerCapture(e.pointerId);
      markManual();
      setGesture(true);
    }
    const { view: from, mid, spread } = start.current;
    const now = fingers();
    lastMid.current = now.mid;
    moving.current = true;
    if (map.size === 1) show(drag(from, now.mid.x - mid.x, now.mid.y - mid.y, dimsRef.current));
    else if (spread > 0) show(pinch(from, now.spread / spread, mid, now.mid, dimsRef.current));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    if (pointers.current.size > 0) return anchor(); // the other finger carries on as a drag
    start.current = null;
    setGesture(false);
    if (!moving.current) return;
    moving.current = false;
    show(settle(viewRef.current, lastMid.current, dimsRef.current));
  };

  // Trackpad and mouse wheel. These need non-passive listeners to stop the page from moving instead.
  useEffect(() => {
    const o = outer.current;
    if (!o) return;
    let idle = 0;
    const onWheel = (e: WheelEvent) => {
      const d = dimsRef.current;
      const v = viewRef.current;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? d.H : 1;
      const [dx, dy] = [e.deltaX * unit, e.deltaY * unit];
      const zooming = e.ctrlKey || e.metaKey;
      const p = fromCenter(e.clientX, e.clientY);
      const next = zooming ? zoomAt(v, wheelZoom(dy), p.x, p.y, d) : tappable ? panBy(v, -dx, -dy, d) : zoomAt(v, Math.pow(ZOOM_STEP, -dy / 200), p.x, p.y, d);
      // Nothing left to move that way: let the page scroll. A pinch must never zoom the page.
      if (!zooming && tappable && next.x === v.x && next.y === v.y) return;
      e.preventDefault();
      markManual();
      // Straight to the new view: easing each of these small steps is what makes a zoom lag.
      setGesture(true);
      show(next);
      window.clearTimeout(idle);
      idle = window.setTimeout(() => pointers.current.size === 0 && setGesture(false), 160);
    };
    // Safari on a Mac. On an iPad the same events come with the fingers above, which already do the work.
    let from: { view: View; mid: Point } | null = null;
    const onPinchStart = (e: Event) => {
      e.preventDefault();
      const { clientX, clientY } = e as PinchEvent;
      from = pointers.current.size === 0 ? { view: viewRef.current, mid: fromCenter(clientX, clientY) } : null;
    };
    const onPinch = (e: Event) => {
      e.preventDefault();
      if (!from || pointers.current.size > 0) return;
      markManual();
      setGesture(true);
      show(pinch(from.view, (e as PinchEvent).scale, from.mid, from.mid, dimsRef.current));
    };
    const onPinchEnd = (e: Event) => {
      e.preventDefault();
      if (!from) return;
      setGesture(false);
      show(settle(viewRef.current, from.mid, dimsRef.current));
      from = null;
    };
    const opts = { passive: false };
    o.addEventListener('wheel', onWheel, opts);
    o.addEventListener('gesturestart', onPinchStart, opts);
    o.addEventListener('gesturechange', onPinch, opts);
    o.addEventListener('gestureend', onPinchEnd, opts);
    return () => {
      window.clearTimeout(idle);
      o.removeEventListener('wheel', onWheel);
      o.removeEventListener('gesturestart', onPinchStart);
      o.removeEventListener('gesturechange', onPinch);
      o.removeEventListener('gestureend', onPinchEnd);
    };
  }, [markManual, show, tappable]);

  const scale = dims.base * view.z;
  const zoomed = view.z > 1.01 && !following;

  return (
    <div
      ref={outer}
      data-zoom={view.z.toFixed(2)}
      className={`relative overflow-hidden touch-none select-none ${className}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={tappable ? onPointerUp : undefined}
      onClickCapture={
        tappable
          ? (e) => {
              // detail 0 = keyboard or switch control, never the end of a drag.
              if (e.detail !== 0 && travel.current > TAP_SLOP) {
                e.stopPropagation();
                e.preventDefault();
              }
            }
          : undefined
      }
    >
      <div
        ref={inner}
        className={`absolute left-1/2 top-1/2 origin-center ${gesture ? 'will-change-transform' : 'transition-transform duration-300 ease-out'}`}
        style={{ transform: `translate(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px)) scale(${scale})`, width: 'max-content' }}
      >
        {children}
      </div>
      {zoomed && !controls && (
        <div className="pointer-events-none absolute top-3 left-3 chip bg-surface-3/90 text-ink text-base px-3 py-1 animate-pop">
          🔍 {view.z.toFixed(1)}×
        </div>
      )}
      {controls && (
        // Its own taps: never the start of a drag, never blocked by one.
        <div className="absolute bottom-3 right-3 flex gap-2" onPointerDown={(e) => { e.stopPropagation(); travel.current = 0; }}>
          {controls(run)}
        </div>
      )}
    </div>
  );
}
