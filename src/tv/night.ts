/**
 * What the bar's TV shows for a night run from the Racsy app: the shapes public.app_tv answers with,
 * and what's on, next and won. Pure, no React. The bracket itself is drawn from appBracket.ts.
 *
 * The bracket comes from the app's own engine (Racsy-App, src/state/bracket.ts). The TV only reads it.
 */
import type { Tournament } from '../shared/model';
import { isLiveNow, STALE_LIVE_HOURS } from '../shared/util';

export type TvSide = 'winners' | 'redemption' | 'finals';
export interface TvSlot {
  playerId: string | null;
  from?: { match: string; result: 'winner' | 'loser' };
}
export interface TvMatch {
  id: string;
  side: TvSide;
  round: number;
  index: number;
  a: TvSlot;
  b: TvSlot;
  winner: string | null;
  status: 'pending' | 'ready' | 'called' | 'live' | 'final';
  table?: number;
  bye?: boolean;
}
export interface TvBracket {
  format: 'single' | 'double';
  size: number;
  matches: TvMatch[];
}
export interface TvNight {
  key: string;
  status: 'checkin' | 'play' | 'complete';
  game: string;
  format: 'single' | 'double';
  start: string;
  tables: number;
  code: string;
  bracket: TvBracket | null;
  champion: string | null;
  players: { id: string; name: string }[];
}
export interface TvNext {
  date: string;
  start: string;
  game: string;
  format: 'single' | 'double';
  buy_in: number;
}
export interface TvAnswer {
  token: string;
  bar: string | null;
  next: TvNext | null;
  night: TvNight | null;
}

export const isOnTable = (m: TvMatch) => m.status === 'called' || m.status === 'live';
/** The host has started: a game is on a table or has a result. Until then the draw can still change. */
export const hasStarted = (b: TvBracket) => b.matches.some((m) => isOnTable(m) || (!!m.winner && !m.bye));

export const onTable = (b: TvBracket) => b.matches.filter(isOnTable).sort((x, y) => (x.table ?? 0) - (y.table ?? 0));

/** Games with both players known and no table yet, in the order the app gives them one. */
export function upNext(b: TvBracket): TvMatch[] {
  const rank = (m: TvMatch) => (m.side === 'winners' ? 0 : m.side === 'redemption' ? 1 : 2) * 100 + m.round * 10 + m.index;
  return b.matches.filter((m) => m.status === 'ready').sort((x, y) => rank(x) - rank(y));
}

const loserOf = (m: TvMatch | undefined) => (m?.winner ? (m.a.playerId === m.winner ? m.b.playerId : m.a.playerId) : null);
const last = (b: TvBracket, side: TvSide) => b.matches.filter((m) => m.side === side).sort((x, y) => y.round - x.round)[0] as TvMatch | undefined;

/** Second place, and third in double elimination (single has two losing semifinalists, so none). */
export function runnersUp(b: TvBracket): (string | null)[] {
  if (b.format === 'single') return [loserOf(last(b, 'winners'))];
  // The second grand final decides it when it was played.
  const final = b.matches.filter((m) => m.side === 'finals' && m.winner).sort((x, y) => y.round - x.round || y.index - x.index)[0];
  return [loserOf(final ?? last(b, 'winners')), loserOf(last(b, 'redemption'))];
}

/** "19:00" is "7 PM", "18:30" is "6:30 PM". */
export function clock(t: string): string {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "Tonight at 7 PM", "Tomorrow at 7 PM" or "Wednesday, January 6 at 7 PM". */
export function nextLabel(next: Pick<TvNext, 'date' | 'start'>, today: string): string {
  const day = (s: string) => Date.parse(`${s}T12:00:00Z`);
  const days = Math.round((day(next.date) - day(today)) / 86_400_000);
  const when = days <= 0 ? 'Tonight' : days === 1 ? 'Tomorrow' : new Date(day(next.date)).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  return `${when} at ${clock(next.start)}`;
}

/** The bar's own picture, on the days it's up. `today` is the bar's date, YYYY-MM-DD. */
export function slideFor(slide: { src: string; from: string; until: string } | null | undefined, today: string): string | null {
  return slide?.src && today >= slide.from && today < slide.until ? slide.src : null;
}

const HOUR = 3600_000;

/** A night run from this site that belongs on the TV now: being played, checking in, or won in the last hour. */
export function siteNight(list: Tournament[], now = Date.now()): Tournament | undefined {
  const within = (iso: string | null, hours: number) => !!iso && now - Date.parse(iso) < hours * HOUR;
  return (
    list.find((t) => isLiveNow(t, now)) ??
    list.find((t) => t.status === 'draft' && within(t.updated_at, STALE_LIVE_HOURS)) ??
    list.find((t) => t.status === 'complete' && within(t.completed_at, 1))
  );
}
