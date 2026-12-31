import { describe, expect, it } from 'vitest';
import brackets from './fixtures.json';
import type { Tournament } from '../shared/model';
import { clock, hasStarted, nextLabel, onTable, runnersUp, siteNight, slideFor, upNext, type TvBracket } from './night';

// Made with the Racsy app's own bracket engine (Racsy-App src/state/bracket.ts).
const all = brackets as unknown as Record<string, TvBracket>;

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
  it('gives second place, and third only in double elimination', () => {
    expect(runnersUp(all.single16done)).toHaveLength(1);
    const places = runnersUp(all.double10done);
    expect(places).toHaveLength(2);
    expect(new Set(places).size).toBe(2);
  });
});

describe("the bar's own picture", () => {
  const slide = { src: '/assets/x.png', from: '2027-01-13', until: '2027-01-20' };
  it('is up from the first day until the tournament day', () => {
    expect(['2027-01-12', '2027-01-13', '2027-01-19', '2027-01-20'].map((d) => slideFor(slide, d))).toEqual([null, slide.src, slide.src, null]);
    expect(slideFor(undefined, '2027-01-14')).toBe(null);
    expect(slideFor(null, '2027-01-14')).toBe(null);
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
