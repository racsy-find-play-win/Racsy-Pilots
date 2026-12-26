import type { BracketState } from '../engine';
import type { StatsData, Tournament } from './model';
import { STALE_LIVE_HOURS } from './util';

/** The night's four steps, in order, as the control center shows them. */
export const STEPS = ['Check-in', 'Bracket', 'Play', 'Finish'] as const;

const recent = (iso: string | null, now: number) => !!iso && now - Date.parse(iso) < STALE_LIVE_HOURS * 3600_000;

/** Belongs to tonight: today's date, or a night that ran past midnight. */
function isTonight(t: Tournament, today: string, now: number) {
  if (t.date >= today) return true;
  return recent(t.started_at ?? t.created_at, now);
}

export interface Nights {
  /** The night the control center is about: open tonight, or finished tonight. Null when nothing is on. */
  tonight: Tournament | null;
  /** Older nights nobody finished (newest first). They must be finished or deleted before a new one opens. */
  unfinished: Tournament[];
  /** Finished nights, newest first, without tonight's. */
  past: Tournament[];
}

/** Sorts a bar's nights for the control center. Expects them newest first. */
export function sortNights(list: Tournament[], today: string, now = Date.now()): Nights {
  const open = list.filter((t) => t.status !== 'complete');
  const done = list.filter((t) => t.status === 'complete');
  // A night being played wins over one that's only taking check-ins.
  const tonight =
    open.find((t) => t.status === 'live' && isTonight(t, today, now)) ??
    open.find((t) => isTonight(t, today, now)) ??
    done.find((t) => isTonight(t, today, now)) ??
    null;
  return { tonight, unfinished: open.filter((t) => t !== tonight), past: done.filter((t) => t !== tonight) };
}

/** Check-in from a phone is open: before the start, and before the host makes the bracket. */
export function checkInOpen(t: Pick<Tournament, 'status' | 'settings'>) {
  return t.status === 'draft' && !t.settings.bracketMade;
}

/** One match is left and nothing can follow it but the grand final's second game. */
export function lastGame(state: BracketState): boolean {
  if (state.complete) return false;
  const left = state.structure.matches.filter((d) => state.matches[d.id].active && state.matches[d.id].status !== 'done');
  return left.length === 1;
}

export type NightStep = { step: 1 | 2 | 3 | 4; done: boolean; button: string };

/** Where the night stands, and the one main button that moves it along. */
export function nightStep(t: Pick<Tournament, 'status' | 'settings'> | null, state: BracketState | null): NightStep {
  if (!t) return { step: 1, done: false, button: 'Open check-in' };
  if (t.status === 'complete') return { step: 4, done: true, button: 'See the bracket' };
  if (t.status === 'live') {
    return state && lastGame(state) ? { step: 4, done: false, button: 'Finish tournament' } : { step: 3, done: false, button: 'Go to live tournament' };
  }
  return t.settings.bracketMade ? { step: 2, done: false, button: 'Review the matches' } : { step: 1, done: false, button: 'Run check-in' };
}

/** Players, games and winner of each night, for the Past nights list. */
export function nightFacts(stats: Pick<StatsData, 'entrants' | 'matches' | 'players'>) {
  const players = new Map<string, number>();
  for (const e of stats.entrants) players.set(e.tournament_id, (players.get(e.tournament_id) ?? 0) + 1);
  const games = new Map<string, number>();
  for (const m of stats.matches) games.set(m.tournament_id, (games.get(m.tournament_id) ?? 0) + 1);
  const names = new Map(stats.players.map((p) => [p.id, p.display_name]));
  return (t: Tournament) => {
    const n = players.get(t.id) ?? 0;
    // Single: everyone but the winner loses once. Double: everyone but the winner loses twice.
    const total = (t.settings.format ?? 'double') === 'single' ? n - 1 : 2 * (n - 1);
    return {
      players: n,
      gamesLeft: t.status === 'live' ? Math.max(1, total - (games.get(t.id) ?? 0)) : 0,
      winner: t.champion_id ? names.get(t.champion_id) ?? null : null,
    };
  };
}

/** Games each player has played at this bar (forfeits don't count). */
export function gamesPlayed(stats: Pick<StatsData, 'matches'>): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of stats.matches) {
    if (m.kind !== 'normal') continue;
    for (const id of [m.winner_id, m.loser_id]) out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
