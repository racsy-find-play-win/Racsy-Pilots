import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { apply, clamp, FIT, FOLLOW_PAUSE_MS, followView, panBy, zoomAt, ZOOM_STEP, type Dims, type TvCommand, type View } from '../shared/tvZoom';

/**
 * Fits its content in the box (the whole bracket by default), and the view
 * can be zoomed and panned: pinch and drag on a touch screen (a mirrored iPad),
 * mouse wheel and drag, the keyboard or a TV remote (+ / − / arrows / 0), and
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
  className = '',
  subscribe,
  follow,
}: {
  children: ReactNode;
  maxScale?: number;
  className?: string;
  subscribe?: (cb: (cmd: TvCommand) => void) => () => void;
  follow?: { selector: string; key: string };
}) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState<Dims>({ W: 0, H: 0, w: 0, h: 0, base: 1 });
  const [view, setView] = useState<View>(FIT);
  const [gesture, setGesture] = useState(false);
  const dimsRef = useRef(dims);
  dimsRef.current = dims;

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
      const next = { W, H, w, h, base: Math.min(W / w, H / h, maxScale) };
      setDims(next);
      setView((v) => clamp(v, next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, [maxScale]);

  // Following the match on the table (big fields only), unless someone zoomed or panned by hand lately.
  const manualUntil = useRef(0);
  const [following, setFollowing] = useState(false);
  const markManual = useCallback(() => {
    manualUntil.current = Date.now() + FOLLOW_PAUSE_MS;
    setFollowing(false);
  }, []);
  const selector = follow?.selector;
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
    const v = followView(d, (tr.left + tr.width / 2 - ir.left) / k - d.w / 2, (tr.top + tr.height / 2 - ir.top) / k - d.h / 2);
    setFollowing(!!v);
    setView((cur) => v ?? (cur.z > 1.01 && following ? FIT : cur));
  }, [selector, following]);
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
      setView((v) => apply(v, cmd, dimsRef.current));
    },
    [markManual],
  );

  // Remote commands from the host.
  useEffect(() => (subscribe ? subscribe(run) : undefined), [subscribe, run]);

  // Keyboard, laptop on the TV, or a smart TV remote's arrow keys.
  useEffect(() => {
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
  }, [run]);

  // Touch and mouse: one pointer drags, two pinch.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const lastTap = useRef(0);
  const fromCenter = (x: number, y: number) => {
    const r = outer.current!.getBoundingClientRect();
    return { x: x - r.left - r.width / 2, y: y - r.top - r.height / 2 };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    markManual();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setGesture(true);
    if (pointers.current.size === 1) {
      const now = Date.now();
      if (now - lastTap.current < 300) run({ kind: 'fit' });
      lastTap.current = now;
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const map = pointers.current;
    const prev = map.get(e.pointerId);
    if (!prev) return;
    const d = dimsRef.current;
    if (map.size === 1) {
      setView((v) => panBy(v, e.clientX - prev.x, e.clientY - prev.y, d));
    } else if (map.size === 2) {
      const [other] = [...map.entries()].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (before > 0) {
        const mid = fromCenter((e.clientX + other.x) / 2, (e.clientY + other.y) / 2);
        const midBefore = fromCenter((prev.x + other.x) / 2, (prev.y + other.y) / 2);
        setView((v) => panBy(zoomAt(v, after / before, mid.x, mid.y, d), mid.x - midBefore.x, mid.y - midBefore.y, d));
      }
    }
    map.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) setGesture(false);
  };

  // Wheel needs a non-passive listener to stop the page from scrolling.
  useEffect(() => {
    const o = outer.current;
    if (!o) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      markManual();
      const p = fromCenter(e.clientX, e.clientY);
      const factor = Math.pow(ZOOM_STEP, -e.deltaY / 200);
      setView((v) => zoomAt(v, factor, p.x, p.y, dimsRef.current));
    };
    o.addEventListener('wheel', onWheel, { passive: false });
    return () => o.removeEventListener('wheel', onWheel);
  }, [markManual]);

  const scale = dims.base * view.z;
  const zoomed = view.z > 1.01 && !following;

  return (
    <div
      ref={outer}
      data-zoom={view.z.toFixed(2)}
      className={`relative overflow-hidden touch-none ${className}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div
        ref={inner}
        className={`absolute left-1/2 top-1/2 origin-center ${gesture ? '' : 'transition-transform duration-300 ease-out'}`}
        style={{ transform: `translate(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px)) scale(${scale})`, width: 'max-content' }}
      >
        {children}
      </div>
      {zoomed && (
        <div className="pointer-events-none absolute top-3 left-3 chip bg-surface-3/90 text-ink text-base px-3 py-1 animate-pop">
          🔍 {view.z.toFixed(1)}×
        </div>
      )}
    </div>
  );
}
