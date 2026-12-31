/**
 * A bracket from the Racsy app in the shape this site's own bracket component draws, so the TV looks
 * the same whichever one runs the night. Pure, no React.
 *
 * The app's bracket is already worked out (who plays whom, who is on a table), so nothing is replayed
 * here. Where a loser drops comes from the app too: from 16 players up, the two engines cross them
 * over differently.
 */
import { BYE, type BracketState, type MatchDef, type MatchState, type PlayerState, type Side, type Source } from '../engine';
import { isOnTable, onTable, upNext, type TvBracket, type TvMatch, type TvSlot } from './night';

/** "R2-1" is "L2-1" here, and the finals are GF1 and GF2. */
const siteId = (m: Pick<TvMatch, 'side' | 'round' | 'index'>) =>
  m.side === 'finals' ? (m.round > 1 || m.index > 0 ? 'GF2' : 'GF1') : `${m.side === 'winners' ? 'W' : 'L'}${m.round}-${m.index + 1}`;
const SIDE = { winners: 'W', redemption: 'L', finals: 'GF' } as const;

export function toBracketState(b: TvBracket, tables = 1): BracketState {
  const ids = new Map(b.matches.map((m) => [m.id, siteId(m)]));
  const source = (s: TvSlot): Source => {
    const match = s.from && ids.get(s.from.match);
    return match ? { kind: s.from!.result, match } : { kind: 'seed', seed: 0 };
  };
  const rounds = (side: TvMatch['side']) => Math.max(0, ...b.matches.filter((m) => m.side === side).map((m) => m.round));
  const rank = { winners: 0, redemption: 1, finals: 2 };
  const all = [...b.matches].sort((x, y) => rank[x.side] - rank[y.side] || x.round - y.round || x.index - y.index);

  const defs: MatchDef[] = [];
  const matches: Record<string, MatchState> = {};
  const add = (id: string, m: Pick<TvMatch, 'side' | 'round' | 'index'>, sources: [Source, Source]) => {
    const second = id === 'GF2';
    const def: MatchDef = { id, bracket: SIDE[m.side], round: second ? 2 : m.round, index: second ? 1 : m.index + 1, sources, order: defs.length + 1 };
    defs.push(def);
    matches[id] = {
      def, id, players: [null, null], status: 'pending', kind: null, winner: null, loser: null,
      eventIndex: null, table: null, readyAt: null, boost: 0, assignedAt: 0, active: !second,
    };
    return matches[id];
  };

  for (const m of all) {
    const id = ids.get(m.id)!;
    if (matches[id]) continue;
    const s = add(id, m, id === 'GF2' && matches.GF1 ? matches.GF1.def.sources : [source(m.a), source(m.b)]);
    if (id === 'GF2') {
      // Played only when the player with no losses lost the first one.
      const first = matches.GF1;
      s.active = first?.status === 'done' && first.winner === first.players[1];
      if (!s.active) continue;
      s.players = [m.a.playerId ?? first.players[0], m.b.playerId ?? first.players[1]];
    } else s.players = [side(m.a, m), side(m.b, m)];
    if (m.winner || m.bye) {
      const [x, y] = s.players;
      s.status = 'done';
      s.kind = m.bye ? 'bye' : 'normal';
      s.winner = m.winner ?? BYE;
      s.loser = s.winner === x ? y : x;
    } else if (s.players[0] && s.players[1] && s.players[0] !== BYE && s.players[1] !== BYE) s.status = 'ready';
    if (isOnTable(m)) s.table = m.table ?? 1;
  }

  /** Who is in a slot: a player, a bye when nobody can ever fill it, or null while it's open. */
  function side(slot: TvSlot, m: TvMatch): Side | null {
    if (slot.playerId) return slot.playerId;
    if (m.bye || !slot.from) return BYE;
    const from = matches[ids.get(slot.from.match) ?? ''];
    return from?.status === 'done' ? from[slot.from.result] : null;
  }

  const players: Record<string, PlayerState> = {};
  for (const m of b.matches) for (const p of [m.a.playerId, m.b.playerId]) {
    if (p && !players[p]) {
      players[p] = {
        id: p, seed: 0, status: 'winners', losses: 0, withdrawn: false, wins: 0, playedLosses: 0,
        currentMatch: null, eliminatedIn: null, place: null,
      };
    }
  }

  // Three players or fewer in double elimination: the app has no second bracket to draw.
  const format = b.format === 'double' && matches.GF1 ? 'double' : 'single';
  if (format === 'double' && !matches.GF2) add('GF2', { side: 'finals', round: 2, index: 0 }, matches.GF1.def.sources);
  const last = matches[format === 'double' ? (matches.GF2.active ? 'GF2' : 'GF1') : `W${rounds('winners')}-1`];
  const champion = last?.status === 'done' ? (last.winner as string) : null;
  return {
    structure: {
      size: b.size, format, winnersRounds: rounds('winners'), losersRounds: format === 'double' ? rounds('redemption') : 0,
      matches: defs, byId: Object.fromEntries(defs.map((d) => [d.id, d])),
    },
    matches,
    players,
    onTable: onTable(b).map((m) => ids.get(m.id)!),
    upNext: upNext(b).map((m) => ids.get(m.id)!),
    champion,
    complete: champion !== null,
    invalidEvents: [],
    // "Reset, if needed" shows only when the app's bracket has a second final to play.
    settings: { format, tables, grandFinalReset: b.matches.some((m) => ids.get(m.id) === 'GF2') },
  };
}
