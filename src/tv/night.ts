/**
 * What the bar's TV shows for a night run from the Racsy app: the shapes public.app_tv answers with,
 * and how a bracket is cut into pages that can be read from across a bar. Pure, no React.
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

/** Most games stacked in one column, and most columns side by side, that stay readable across a bar. */
export const MAX_ROWS = 8;
export const MAX_COLS = 4;

export const isOnTable = (m: TvMatch) => m.status === 'called' || m.status === 'live';
/** A game someone has to play (a bye never is). */
const real = (m: TvMatch) => !m.bye;
const open = (m: TvMatch) => real(m) && !m.winner;

/** The host has started: a game is on a table or has a result. Until then the draw can still change. */
export const hasStarted = (b: TvBracket) => b.matches.some((m) => isOnTable(m) || (!!m.winner && real(m)));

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
  return [loserOf(finals(b).filter((m) => m.winner).pop() ?? last(b, 'winners')), loserOf(last(b, 'redemption'))];
}

/**
 * The grand final, then the second one that's played only when the winners' side loses the first.
 * A second final nobody has reached is left out, so the TV never shows a game that may not happen.
 */
const finals = (b: TvBracket) =>
  b.matches.filter((m) => m.side === 'finals' && real(m) && (m.a.playerId || m.b.playerId)).sort((x, y) => x.round - y.round || x.index - y.index);

/** Rounds of one side, first to last, each in bracket order. */
function rounds(b: TvBracket, side: TvSide): TvMatch[][] {
  const by = new Map<number, TvMatch[]>();
  for (const m of b.matches) if (m.side === side) by.set(m.round, [...(by.get(m.round) ?? []), m]);
  return [...by.entries()].sort(([x], [y]) => x - y).map(([, ms]) => ms.sort((x, y) => x.index - y.index));
}

export function roundName(b: TvBracket, m: Pick<TvMatch, 'side' | 'round'>): string {
  if (m.side === 'finals') return 'Grand final';
  const total = rounds(b, m.side).length;
  const fromEnd = total - m.round;
  if (m.side === 'redemption') return fromEnd === 0 ? 'Final' : `Round ${m.round}`;
  if (fromEnd === 0) return b.format === 'double' ? 'Winners final' : 'Final';
  if (fromEnd === 1) return 'Semifinals';
  return `Round ${m.round}`;
}

export interface TvPage {
  key: string;
  title: string;
  side: TvSide;
  columns: { name: string; matches: TvMatch[] }[];
}

/** One side cut into pages of at most MAX_ROWS games by MAX_COLS rounds, from the round now being played. */
function sidePages(b: TvBracket, side: 'winners' | 'redemption', title: string): TvPage[] {
  const all = rounds(b, side);
  if (!all.length) return [];
  let first = all.findIndex((ms) => ms.some(open));
  if (first < 0) first = all.length - 1;
  // Few rounds left: keep earlier ones on the screen while they fit, so people see how it got here.
  while (first > 0 && all.length - first < MAX_COLS && all[first - 1].length <= MAX_ROWS) first--;
  const shown = all.slice(first, first + MAX_COLS);
  const parts = Math.max(1, Math.ceil(shown[0].length / MAX_ROWS));
  const pages: TvPage[] = [];
  for (let p = 0; p < parts; p++) {
    const columns = shown
      // A round smaller than the number of parts can't be shared out; it shows once the field shrinks.
      .filter((ms) => ms.length >= parts)
      .map((ms) => {
        const each = ms.length / parts;
        return { name: roundName(b, ms[0]), matches: ms.slice(p * each, (p + 1) * each) };
      });
    if (columns.some((c) => c.matches.some(real))) {
      pages.push({ key: `${side}-${p}`, title: parts > 1 ? `${title}, part ${p + 1} of ${parts}` : title, side, columns });
    }
  }
  return pages;
}

/**
 * The bracket as the TV shows it, one page after another. A side that's played out makes room for
 * the ones still going; the grand final gets a page once someone has reached it.
 */
export function tvPages(b: TvBracket): TvPage[] {
  if (b.format === 'single') return sidePages(b, 'winners', 'Bracket');
  const going = (side: TvSide) => b.matches.some((m) => m.side === side && open(m));
  const pages: TvPage[] = [];
  if (going('winners')) pages.push(...sidePages(b, 'winners', 'Winners bracket'));
  if (going('redemption')) pages.push(...sidePages(b, 'redemption', 'Second chance bracket'));
  const [final, second] = finals(b);
  if (final) {
    const feeders = [last(b, 'winners'), last(b, 'redemption')].filter((m): m is TvMatch => !!m);
    pages.push({
      key: 'final',
      title: second ? 'Second final' : 'Grand final',
      side: 'finals',
      columns: [
        { name: 'Bracket finals', matches: feeders },
        { name: 'Grand final', matches: [final] },
        ...(second ? [{ name: 'Second final', matches: [second] }] : []),
      ],
    });
  }
  return pages.length ? pages : sidePages(b, 'winners', 'Winners bracket');
}

/** Who will fill an empty slot, when it's down to two people: "Ana / Dee". Nothing before that. */
export function slotHint(b: TvBracket, slot: TvSlot, name: (id: string) => string): string {
  const src = slot.from && b.matches.find((m) => m.id === slot.from!.match);
  if (!src?.a.playerId || !src.b.playerId) return '';
  return `${slot.from!.result === 'loser' ? 'Loser: ' : ''}${name(src.a.playerId)} / ${name(src.b.playerId)}`;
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
