import { useEffect, useState } from 'react';
import { BRAND, VENUE_SLUG } from '../brand';
import { appTv } from '../data';
import { todayAtBar } from '../shared/util';
import type { TvAnswer } from './night';

/**
 * Keeps the TV on whatever the Racsy app says is happening at this bar. The stick runs for weeks with
 * nobody to reload it, so this asks again on a timer (a plain request each time, nothing to stay
 * connected) and keeps the last answer on the screen while the Wi-Fi is out.
 */
export type AppTv =
  | { mode: 'loading' }
  /** This bar isn't switched on, or its database doesn't have the app's nights: the TV works as before. */
  | { mode: 'absent' }
  | { mode: 'ok'; data: TvAnswer; stale: boolean };

const NIGHT_MS = 4_000;
const IDLE_MS = 15_000;
const RETRY_MS = 5_000;
const ABSENT_MS = 5 * 60_000;
/** Shorter gaps than this happen all evening on bar Wi-Fi and aren't worth a note on the screen. */
const STALE_MS = 25_000;

export function useAppTv(): AppTv {
  const on = !!VENUE_SLUG && BRAND.tv === 'app';
  const [state, setState] = useState<AppTv>(on ? { mode: 'loading' } : { mode: 'absent' });
  useEffect(() => {
    if (!on) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let token: string | null = null;
    let night = false;
    let lastOk = Date.now();
    const ask = async () => {
      let wait: number;
      try {
        const r = await appTv(token);
        if (!alive) return;
        lastOk = Date.now();
        if (r === 'absent' || (r !== 'same' && !r.bar)) {
          token = null;
          setState((s) => (s.mode === 'absent' ? s : { mode: 'absent' }));
          wait = ABSENT_MS;
        } else {
          if (r !== 'same') {
            token = r.token;
            night = !!r.night;
            setState({ mode: 'ok', data: r, stale: false });
          } else setState((s) => (s.mode === 'ok' && s.stale ? { ...s, stale: false } : s));
          wait = night ? NIGHT_MS : IDLE_MS;
        }
      } catch {
        if (!alive) return;
        if (Date.now() - lastOk > STALE_MS) setState((s) => (s.mode === 'ok' && !s.stale ? { ...s, stale: true } : s));
        wait = RETRY_MS;
      }
      timer = setTimeout(ask, wait);
    };
    void ask();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [on]);
  return state;
}

/**
 * Between nights, loads the page afresh every few hours so the stick picks up new versions of the
 * site. It checks the site answers first: a failed reload would leave a blank TV.
 */
export function useFreshPage(idle: boolean) {
  useEffect(() => {
    if (!idle) return;
    const timer = setInterval(() => {
      fetch(location.href, { cache: 'no-store' })
        .then((r) => r.ok && location.reload())
        .catch(() => {});
    }, 6 * 3600_000);
    return () => clearInterval(timer);
  }, [idle]);
}

/** Today's date at the bar. Changes by itself at midnight, on a screen nobody reloads. */
export function useToday(): string {
  const [today, setToday] = useState(() => todayAtBar());
  useEffect(() => {
    const timer = setInterval(() => setToday(todayAtBar()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return today;
}
