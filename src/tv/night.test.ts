import { describe, expect, it } from 'vitest';
import brackets from './fixtures.json';
import type { Tournament } from '../shared/model';
import { clock, hasStarted, MAX_COLS, MAX_ROWS, nextLabel, onTable, runnersUp, siteNight, slotHint, tvPages, upNext, type TvBracket, type TvMatch } from './night';

// Made with the Racsy app's own bracket engine (Racsy-App src/state/bracket.ts).
const all = brackets as unknown as Record<string, TvBracket>;
const titles = (b: TvBracket) => tvPages(b).map((p) => p.title);

describe('bracket pages', () => {
  it('never puts more on a page than can be read across a bar', () => {
    for (const b of Object.values(all)) {
      const pages = tvPages(b);
      expect(pages.length).toBeGreaterThan(0);
      for (const p of pages) {
        expect(p.columns.length).toBeLessThanOrEqual(MAX_COLS);
        for (const c of p.columns) expect(c.matches.length).toBeLessThanOrEqual(MAX_ROWS);
      }
    }
  });

  it('shows every game on a table on some page', () => {
    for (const [k, b] of Object.entries(all)) {
      const shown = new Set(tvPages(b).flatMap((p) => p.columns.flatMap((c) => c.matches.map((m) => m.id))));
      for (const m of onTable(b)) expect(shown.has(m.id), `${k} ${m.id}`).toBe(true);
    }
  });

  it('fits 16 players in single elimination on one page', () => {
    const [page, ...rest] = tvPages(all.single16);
    expect(rest).toEqual([]);
    expect(page.columns.map((c) => [c.name, c.matches.length])).toEqual([['Round 1', 8], ['Round 2', 4], ['Semifinals', 2], ['Final', 1]]);
  });

  it('splits a bigger field and keeps each half together', () => {
    expect(titles(all.single32)).toEqual(['Bracket, part 1 of 2', 'Bracket, part 2 of 2']);
    expect(tvPages(all.single32)[1].columns.map((c) => c.matches[0].index)).toEqual([8, 4, 2, 1]);
  });

  it('turns between the two brackets, then moves to the grand final', () => {
    expect(titles(all.double14)).toEqual(['Winners bracket', 'Second chance bracket']);
    expect(titles(all.double14late)).toContain('Grand final');
    expect(titles(all.double14late)).not.toContain('Winners bracket');
  });
});

describe('a second grand final', () => {
  // The winners' side lost the first final, so both players have one loss and play again.
  const done = all.double10done;
  const first = done.matches.find((m) => m.side === 'finals')!;
  const [w, l] = [first.a.playerId!, first.b.playerId!];
  const withSecond = (second: Partial<TvMatch>): TvBracket => ({
    ...done,
    matches: [
      ...done.matches.map((m) => (m === first ? { ...m, winner: l } : m)),
      { id: 'GF2', side: 'finals', round: first.round + 1, index: 0, a: { playerId: null }, b: { playerId: null }, winner: null, status: 'pending', ...second },
    ],
  });
  it('gets its own column once both players are in it', () => {
    const page = tvPages(withSecond({ a: { playerId: w }, b: { playerId: l }, status: 'called', table: 1 })).at(-1)!;
    expect(page.title).toBe('Second final');
    expect(page.columns.map((c) => c.name)).toEqual(['Bracket finals', 'Grand final', 'Second final']);
  });
  it('stays off the screen while nobody has reached it', () => {
    const page = tvPages(withSecond({})).at(-1)!;
    expect(page.title).toBe('Grand final');
    expect(page.columns).toHaveLength(2);
    expect(runnersUp(withSecond({}))[0]).toBe(w);
  });
  it('decides second place when it is played', () => {
    expect(runnersUp(withSecond({ a: { playerId: w }, b: { playerId: l }, winner: w, status: 'final' }))[0]).toBe(l);
  });
});

describe('who plays', () => {
  it('starts only once a game is on a table', () => {
    expect(hasStarted(all.fresh16)).toBe(false);
    expect(hasStarted(all.single16)).toBe(true);
    expect(hasStarted(all.single13)).toBe(true);
  });
  it('lists games on a table by table number, and only games with both players next', () => {
    expect(onTable(all.single32).map((m) => m.table)).toEqual([1, 2]);
    for (const m of upNext(all.double14)) expect(m.a.playerId && m.b.playerId).toBeTruthy();
  });
  it('names an empty slot only when two people can still fill it', () => {
    const b = all.fresh16;
    const second = b.matches.find((m) => m.id === 'W2-1')!;
    expect(slotHint(b, second.a, (id) => id)).toBe('p1 / p16');
    expect(slotHint(b, b.matches.find((m) => m.id === 'W3-1')!.a, (id) => id)).toBe('');
  });
  it('gives second place, and third only in double elimination', () => {
    expect(runnersUp(all.single16done)).toHaveLength(1);
    const places = runnersUp(all.double10done);
    expect(places).toHaveLength(2);
    expect(new Set(places).size).toBe(2);
  });
});

describe('words', () => {
  it('says when the next night is', () => {
    expect(clock('19:00')).toBe('7 PM');
    expect(clock('18:30')).toBe('6:30 PM');
    expect(clock('00:15')).toBe('12:15 AM');
    expect(nextLabel({ date: '2027-01-20', start: '19:00' }, '2027-01-20')).toBe('Tonight at 7 PM');
    expect(nextLabel({ date: '2027-01-20', start: '19:00' }, '2027-01-19')).toBe('Tomorrow at 7 PM');
    expect(nextLabel({ date: '2027-01-20', start: '19:00' }, '2027-01-14')).toBe('Wednesday, January 20 at 7 PM');
  });
});

describe('a night run from the site', () => {
  const now = Date.parse('2027-01-14T07:00:00Z');
  const ago = (h: number) => new Date(now - h * 3600_000).toISOString();
  const t = (o: Partial<Tournament>) => ({ id: 'x', date: '2027-01-13', name: '', status: 'draft', settings: {}, started_at: null, completed_at: null, champion_id: null, created_at: ago(2), updated_at: ago(2), ...o }) as Tournament;
  it('takes the TV while it is on, keeps the winner an hour, then gives it back', () => {
    expect(siteNight([t({ status: 'live', started_at: ago(2) })], now)).toBeTruthy();
    expect(siteNight([t({})], now)).toBeTruthy();
    expect(siteNight([t({ status: 'complete', completed_at: ago(0.5) })], now)).toBeTruthy();
    expect(siteNight([t({ status: 'complete', completed_at: ago(1.5) })], now)).toBeUndefined();
    expect(siteNight([t({ updated_at: ago(30), created_at: ago(30) })], now)).toBeUndefined();
  });
});
