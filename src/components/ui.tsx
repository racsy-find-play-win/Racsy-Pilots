import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { useConnection } from '../hooks/data';
import { isDemo } from '../data';
import { BRAND, SHARED } from '../brand';
import { dismissMovedNote, takeMovedFlag } from '../forward';

// ------------------------------------------------------------------- Logo

type MarkSize = 'header' | 'hero' | 'gate' | 'tv' | 'tvHeader' | 'crash';

// Class names are written out in full so Tailwind keeps them.
const WORDMARK_SIZES: Record<MarkSize, { word: string; tag: string; gap: string }> = {
  header: { word: 'h-8', tag: 'h-4', gap: 'gap-3' },
  hero: { word: 'h-16 sm:h-28', tag: 'h-5 sm:h-10 lg:h-12', gap: 'gap-3 sm:gap-6' },
  gate: { word: 'h-16', tag: 'h-5', gap: 'gap-3' },
  tv: { word: 'h-56', tag: 'h-20', gap: 'gap-12' },
  tvHeader: { word: 'h-20', tag: 'h-10', gap: 'gap-6' },
  crash: { word: 'h-12', tag: '', gap: '' },
};
const BADGE_SIZES: Record<MarkSize, { badge: string; word: string; layout: string }> = {
  header: { badge: 'h-9 w-9', word: 'text-lg', layout: 'flex-row gap-3' },
  hero: { badge: 'h-28 w-28 sm:h-32 sm:w-32', word: 'text-5xl sm:text-6xl', layout: 'flex-col sm:flex-row gap-4' },
  gate: { badge: 'h-24 w-24', word: 'text-3xl', layout: 'flex-col gap-4' },
  tv: { badge: 'h-40 w-40', word: 'text-7xl', layout: 'flex-col gap-6' },
  tvHeader: { badge: 'h-20 w-20', word: 'text-5xl', layout: 'flex-row gap-5' },
  crash: { badge: 'h-12 w-12', word: '', layout: '' },
};

function LogoImage({ src, alt, className, fallback }: { src: string; alt: string; className: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return <img src={src} alt={alt} className={className} onError={() => setFailed(true)} draggable={false} />;
}

/** This bar's logo at a given size: a wide logo (+ hashtag) or a round badge with the bar name. */
export function BrandMark({ size, sub }: { size: MarkSize; sub?: ReactNode }) {
  const logo = BRAND.logo;
  if (logo.kind === 'wordmark') {
    const z = WORDMARK_SIZES[size];
    const word = (
      <LogoImage
        src={logo.src}
        alt={logo.alt}
        className={`${z.word} w-auto max-w-full object-contain select-none`}
        fallback={<span className="text-4xl font-script leading-none text-white">{BRAND.bar}</span>}
      />
    );
    if (size === 'crash' || !logo.hashtag) return word;
    return (
      <div className={`flex items-center justify-center ${z.gap}`}>
        {word}
        <LogoImage src={logo.hashtag.src} alt={logo.hashtag.alt} className={`${z.tag} w-auto max-w-full object-contain select-none`} fallback={null} />
      </div>
    );
  }
  const z = BADGE_SIZES[size];
  const badge = (
    <LogoImage
      src={logo.src}
      alt={logo.alt}
      className={`${z.badge} rounded-full shrink-0`}
      fallback={<div className={`${z.badge} grid place-items-center rounded-full bg-white text-black font-black`} aria-label={logo.alt}>{logo.wordmark.slice(0, 1)}</div>}
    />
  );
  if (size === 'crash') return badge;
  return (
    <div className={`flex items-center ${z.layout}`}>
      {badge}
      <div className="flex flex-col gap-1">
        <span className={`${z.word} font-black tracking-[0.18em] leading-none`}>{logo.wordmark}</span>
        {sub && <span className="text-xs font-semibold uppercase tracking-widest text-muted">{sub}</span>}
      </div>
    </div>
  );
}

/** Header logo. */
export function Logo() {
  return <BrandMark size="header" sub={BRAND.headerSub} />;
}

// ------------------------------------------------------- Connection status

export function ConnectionPill() {
  const s = useConnection();
  if (s === 'online') return null;
  return (
    <div
      role="status"
      className={`chip ${s === 'offline' ? 'bg-danger text-black' : 'bg-gold text-black'} animate-pop`}
    >
      <span className="h-2 w-2 rounded-full bg-black/60 animate-pulse" />
      {s === 'offline' ? 'Offline: reconnecting when Wi-Fi is back' : 'Reconnecting…'}
    </div>
  );
}

export function DemoBanner() {
  if (!isDemo) return null;
  return (
    <div className="bg-sky/15 border-b border-sky/30 text-sky text-xs font-semibold text-center py-1.5 safe-x">
      Demo mode: data is saved in this browser only. Connect Supabase to go live (see README).
    </div>
  );
}

/** Shared site: for people who came from an old bar link, how to swap the home-screen icon. */
export function MovedNote() {
  const [show, setShow] = useState(() => SHARED && takeMovedFlag());
  if (!show) return null;
  return (
    <div role="status" className="bg-gold/15 border-b border-gold/30 text-ink text-sm safe-x py-2.5">
      <div className="mx-auto max-w-7xl flex items-start gap-3">
        <p className="flex-1">
          <span className="font-bold">{BRAND.bar} has a new link.</span> Add this page to your home screen (tap Share, then
          Add to Home Screen), then delete the old icon.
        </p>
        <button
          type="button"
          className="shrink-0 rounded-lg bg-surface-3 px-3 py-1.5 text-sm font-bold"
          onClick={() => {
            dismissMovedNote();
            setShow(false);
          }}
        >
          Got it
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Toasts

/** Toasts with the same `group` replace each other (e.g. only the latest result keeps its Undo button). */
type Toast = { id: number; text: string; tone: 'ok' | 'error' | 'info'; group?: string; action?: { label: string; run: () => void } };
const ToastCtx = createContext<(t: Omit<Toast, 'id'>) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  // Never show host messages on the TV screen.
  const onTv = useLocation().pathname.startsWith('/tv/');
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = nextId.current++;
    setToasts((ts) => [...ts.filter((x) => !t.group || x.group !== t.group).slice(-2), { ...t, id }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), t.tone === 'error' ? 7000 : 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 safe-b pointer-events-none">
        {!onTv && toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto animate-pop flex items-center gap-4 rounded-2xl px-5 py-3 font-semibold shadow-2xl max-w-xl ${
              t.tone === 'error' ? 'bg-danger text-black' : t.tone === 'ok' ? 'bg-felt text-black' : 'bg-surface-3 text-ink border border-line'
            }`}
          >
            <span>{t.text}</span>
            {t.action && (
              <button
                className="btn-sm btn bg-black/80 text-white"
                onClick={() => {
                  t.action!.run();
                  setToasts((ts) => ts.filter((x) => x.id !== t.id));
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

// ------------------------------------------------------------------- Modal

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className={`animate-pop card w-full ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} max-h-[90dvh] overflow-y-auto rounded-b-none sm:rounded-2xl p-5 safe-b`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <h2 className="text-xl font-black">{title}</h2>
          <button className="btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Promise-based confirm dialog. */
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
type ConfirmOpts = { title: string; body?: ReactNode; confirm?: string; /** Label of the way out (default "Cancel"). */ dismiss?: string; tone?: 'danger' | 'primary' };

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const ask = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <Modal open={!!state} onClose={() => close(false)} title={state?.title}>
        {state?.body && <div className="text-muted mb-6 space-y-2">{state.body}</div>}
        <div className="flex gap-3 justify-end">
          <button className="btn-secondary" onClick={() => close(false)}>
            {state?.dismiss ?? 'Cancel'}
          </button>
          <button className={state?.tone === 'danger' ? 'btn-danger' : 'btn-primary'} onClick={() => close(true)} autoFocus>
            {state?.confirm ?? 'OK'}
          </button>
        </div>
      </Modal>
    </ConfirmCtx.Provider>
  );
}

export const useConfirm = () => useContext(ConfirmCtx);

// ------------------------------------------------------------------- Misc

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-muted" role="status">
      <span className="h-6 w-6 rounded-full border-4 border-line border-t-felt animate-spin" />
      {label}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card p-8 text-center">
      <p className="text-lg font-bold">{title}</p>
      {children && <div className="text-muted mt-2">{children}</div>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex items-center justify-between gap-4 py-3 cursor-pointer">
      <span>
        <span className="font-semibold">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-8 w-14 shrink-0 rounded-full transition ${checked ? 'bg-felt' : 'bg-surface-3 border border-line'}`}
      >
        <span className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-all ${checked ? 'left-7' : 'left-1'}`} />
      </button>
    </label>
  );
}

export function Stepper({ value, onChange, min, max }: { value: number; onChange: (v: number) => void; min: number; max: number }) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" className="btn-secondary btn-sm w-12 text-xl" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label="Fewer">
        −
      </button>
      <span className="w-10 text-center text-2xl font-black tabular-nums">{value}</span>
      <button type="button" className="btn-secondary btn-sm w-12 text-xl" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="More">
        +
      </button>
    </div>
  );
}

/** Single / double elimination choice: two large buttons, one selected. */
export function FormatPicker({ value, onChange, disabled }: { value: 'single' | 'double'; onChange: (v: 'single' | 'double') => void; disabled?: boolean }) {
  const options = [
    { v: 'single' as const, label: 'Single elimination', hint: 'One loss and you’re out' },
    { v: 'double' as const, label: 'Double elimination', hint: 'Out after two losses' },
  ];
  return (
    <div role="radiogroup" aria-label="Bracket format" className="grid grid-cols-2 gap-2">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          disabled={disabled}
          onClick={() => value !== o.v && onChange(o.v)}
          className={`rounded-xl border-2 px-3 py-3 text-left min-h-14 disabled:opacity-60 ${value === o.v ? 'border-brand bg-brand/20' : 'border-line bg-surface-2'}`}
        >
          <span className="block font-bold">{o.label}</span>
          <span className="block text-sm text-muted">{o.hint}</span>
        </button>
      ))}
    </div>
  );
}
