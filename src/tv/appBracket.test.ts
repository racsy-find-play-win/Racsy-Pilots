import { describe, expect, it } from 'vitest';
import brackets from './fixtures.json';
import { BYE, computeBracket, type BracketState, type EngineEvent } from '../engine';
import { toBracketState } from './appBracket';
import type { TvBracket, TvMatch } from './night';

// Made with the Racsy app's own bracket engine (Racsy-App src/state/bracket.ts), p1 being the first seed.
const all = brackets as unknown as Record<string, TvBracket>;

/** The same players and results in this site's own engine. */
function onSite(b: TvBracket, app: BracketState): BracketState {
  const n = new Set(b.matches.flatMap((m) => [m.a.playerId, m.b.playerId]).filter(Boolean)).size;
  const input = { seeds: Array.from({ length: n }, (_, i) => `p${i + 1}`), settings: { format: b.format, grandFinalReset: false, tables: 1 } };
  const events: EngineEvent[] = [];
  let left = Object.values(app.matches).filter((m) => m.kind === 'normal');
  while (left.length) {
    const now = computeBracket({ ...input, events });
    const next = left.find((m) => now.matches[m.id].status === 'ready')!;
    events.push({ type: 'result', matchId: next.id, winner: next.winner as string });
    left = left.filter((m) => m !== next);
  }
  const state = computeBracket({ ...input, events });
  expect(state.invalidEvents).toEqual([]);
  return state;
}

describe('a bracket from the Racsy app on this site', () => {
  // Up to 8 players the two engines draw the same double elimination, and every single elimination.
  for (const k of ['single5', 'single13', 'single16', 'single32', 'single16done', 'double7', 'double8done']) {
    it(`draws ${k} just as this site's own engine would`, () => {
      const app = toBracketState(all[k]);
      const site = onSite(all[k], app);
      expect(app.structure.matches.map((d) => d.id).sort()).toEqual(site.structure.matches.map((d) => d.id).sort());
      for (const [id, m] of Object.entries(site.matches)) {
        const { players, status, kind, winner, loser, active } = app.matches[id];
        expect({ id, players, status, kind, winner, loser, active }).toEqual({
          id, players: m.players, status: m.status, kind: m.kind, winner: m.winner, loser: m.loser, active: m.active,
        });
        if (m.def.sources[0].kind !== 'seed') expect(app.matches[id].def.sources).toEqual(m.def.sources);
      }
      expect(app.champion).toBe(site.champion);
    });
  }

  it('has a match for every box the bracket draws, whatever the field', () => {
    for (const b of Object.values(all)) {
      const s = toBracketState(b);
      const boxes = s.structure.matches.map((d) => d.id);
      const own = computeBracket({ seeds: Array.from({ length: b.size }, (_, i) => `p${i}`), events: [], settings: { format: s.structure.format, grandFinalReset: true, tables: 1 } });
      expect(boxes.sort()).toEqual(own.structure.matches.map((d) => d.id).sort());
      for (const id of s.onTable) for (const p of s.matches[id].players) expect(p && p !== BYE).toBeTruthy();
    }
  });

  it('keeps the tables and the line the app decided', () => {
    const s = toBracketState(all.double14, 1);
    expect(s.onTable).toHaveLength(1);
    expect(s.matches[s.onTable[0]].table).toBe(1);
    expect(s.upNext.length).toBeGreaterThan(0);
    expect(s.complete).toBe(false);
  });
});

describe('a second grand final', () => {
  const done = all.double10done;
  const first = done.matches.find((m) => m.side === 'finals')!;
  const [w, l] = [first.a.playerId!, first.b.playerId!];
  const withSecond = (winner: string | null, second: Partial<TvMatch> = {}): TvBracket => ({
    ...done,
    matches: [
      ...done.matches.map((m) => (m === first ? { ...m, winner, status: winner ? ('final' as const) : ('ready' as const) } : m)),
      { id: 'F2-1', side: 'finals', round: 2, index: 0, a: { playerId: null }, b: { playerId: null }, winner: null, status: 'pending', ...second },
    ],
  });
  it('waits as "if needed" while the first is still to be played', () => {
    const s = toBracketState(withSecond(null));
    expect(s.settings.grandFinalReset).toBe(true);
    expect(s.matches.GF2.active).toBe(false);
    expect(s.complete).toBe(false);
  });
  it('is played when the player with no losses loses the first', () => {
    const s = toBracketState(withSecond(l, { a: { playerId: w }, b: { playerId: l }, status: 'called', table: 1 }));
    expect(s.matches.GF2).toMatchObject({ active: true, players: [w, l], status: 'ready', table: 1 });
    expect(s.champion).toBe(null);
    expect(toBracketState(withSecond(l, { a: { playerId: w }, b: { playerId: l }, winner: w, status: 'final' })).champion).toBe(w);
  });
  it("isn't when they win it", () => {
    const s = toBracketState(withSecond(w));
    expect(s.matches.GF2.active).toBe(false);
    expect(s.champion).toBe(w);
  });
  it('is not promised when the app has none', () => {
    expect(toBracketState(all.double14).settings.grandFinalReset).toBe(false);
  });
});
