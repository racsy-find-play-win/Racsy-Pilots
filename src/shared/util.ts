import { BRAND } from '../brand';

/** Small helpers shared by the browser and Netlify Functions. */

export const TIME_ZONE = 'America/Denver';

/** Today's date at the bar, as YYYY-MM-DD. */
export function todayAtBar(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now);
}

/** A live tournament untouched this long was left running by mistake (nobody pressed finish). */
export const STALE_LIVE_HOURS = 16;

/**
 * True when a tournament is running and was started (or last changed) within the last
 * STALE_LIVE_HOURS. Player screens and the TV use this so a night nobody finished doesn't show
 * "LIVE NOW" for days. The host dashboard still lists it, so it can be finished or deleted.
 */
export function isLiveNow(t: { status: string; started_at: string | null; updated_at: string; created_at: string }, now = Date.now()): boolean {
  if (t.status !== 'live') return false;
  const times = [t.started_at, t.updated_at, t.created_at].map((x) => (x ? Date.parse(x) : NaN)).filter(Number.isFinite);
  if (!times.length) return true;
  return now - Math.max(...times) < STALE_LIVE_HOURS * 3600_000;
}

export function formatDate(date: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
}

export function defaultTournamentName(date: string, eventShort: string = BRAND.eventShort) {
  return `${eventShort} · ${formatDate(date, { month: 'short', day: 'numeric' })}`;
}

export function uuid(): string {
  return globalThis.crypto.randomUUID();
}

export function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export class AppError extends Error {
  constructor(message: string, readonly status = 400, readonly code?: string) {
    super(message);
  }
}
