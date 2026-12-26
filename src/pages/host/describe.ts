import { BYE, type BracketState, type EngineEvent } from '../../engine';

/** "Bob beat Sam" / "Bob withdrew", using player names instead of match codes. */
export function describeEvent(e: EngineEvent, name: (id: string) => string, state?: BracketState | null) {
  if (e.type === 'withdraw') return `${name(e.player)} withdrew`;
  if (e.type === 'queue') {
    const [a, b] = state?.matches[e.matchId]?.players ?? [];
    const who = a && b ? `${name(a)} vs ${name(b)}` : 'A match';
    return e.now ? `${who} put on the table` : `${who} moved up next`;
  }
  const loser = state?.matches[e.matchId]?.players.find((p) => p && p !== e.winner && p !== BYE);
  return loser ? `${name(e.winner)} beat ${name(loser)}` : `${name(e.winner)} won`;
}
