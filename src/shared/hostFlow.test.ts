import { describe, expect, it } from 'vitest';
import { computeBracket } from '../engine';
import { layoutBracket, CARD_H, CARD_W } from '../pages/host/center/layout';
import { checkInOpen, gamesPlayed, lastGame, nightFacts, nightStep, sortNights } from './hostFlow';
import { MemoryStore } from './memoryStore';
import type { Tournament } from './model';
import { engineSettings } from './model';
import { Service } from './service';

const NOW = Date.parse('2027-01-14T02:00:00Z'); // Wed Jan 13, 7 PM in Denver
const night = (over: Partial<Tournament>): Tournament => ({
  id: 'x', date: '2027-01-13', name: 'Night', status: 'draft',
  settings: { format: 'double', tables: 1, grandFinalReset: true, randomSeeding: true },
  started_at: null, completed_at: null, champion_id: null,
  created_at: '2027-01-14T01:00:00Z', updated_at: '2027-01-14T01:00:00Z', ...over,
});

async function checkInNight(names: string[], paid = names.length) {
  const store = new MemoryStore();
  const service = new Service(store);
  const t = await service.createTournament({ date: '2027-01-13', onlyOne: true, settings: { format: 'double' } });
  const ids: string[] = [];
  for (const [i, name] of names.entries()) {
    const p = await service.createPlayer({ name });
    await service.addEntrant({ tournamentId: t.id, playerId: p.id });
    if (i < paid) await service.setPaid({ tournamentId: t.id, playerId: p.id, paid: true });
    ids.push(p.id);
  }
  const seeds = async () => (await store.listEntrants(t.id)).sort((a, b) => a.seed - b.seed).map((e) => e.player_id);
  return { store, service, t, ids, seeds };
}
const NAMES = ['Ana', 'Ben', 'Carlos', 'Dev', 'Eli', 'Fern', 'Gus', 'Hugo'];

describe('control center', () => {
  it('knows tonight, unfinished and past nights', () => {
    const tonight = night({ id: 'tonight' });
    const old = night({ id: 'old', date: '2026-12-20', created_at: '2026-12-20T20:00:00Z' });
    const done = night({ id: 'done', date: '2027-01-06', status: 'complete', created_at: '2027-01-06T20:00:00Z', started_at: '2027-01-07T02:00:00Z' });
    const s = sortNights([tonight, done, old], '2027-01-13', NOW);
    expect(s.tonight?.id).toBe('tonight');
    expect(s.unfinished.map((t) => t.id)).toEqual(['old']);
    expect(s.past.map((t) => t.id)).toEqual(['done']);
    // Nothing on tonight: the old open night is what the host sees first.
    expect(sortNights([done, old], '2027-01-13', NOW)).toMatchObject({ tonight: null, unfinished: [{ id: 'old' }] });
  });

  it('keeps a night that runs past midnight as tonight', () => {
    const live = night({ status: 'live', started_at: '2027-01-14T02:10:00Z' });
    expect(sortNights([live], '2027-01-14', Date.parse('2027-01-14T08:30:00Z')).tonight?.id).toBe('x');
    expect(sortNights([live], '2027-01-20', Date.parse('2027-01-21T02:00:00Z')).tonight).toBeNull();
  });

  it('shows one next step at a time', async () => {
    expect(nightStep(null, null).button).toBe('Open check-in');
    const { service, store, t } = await checkInNight(NAMES.slice(0, 4));
    const row = async () => (await store.getTournament(t.id))!;
    const state = async () => {
      const r = await row();
      return computeBracket({ seeds: (await store.listEntrants(t.id)).sort((a, b) => a.seed - b.seed).map((e) => e.player_id), events: await store.listEvents(t.id), settings: engineSettings(r.settings) });
    };
    expect(nightStep(await row(), null)).toMatchObject({ step: 1, button: 'Run check-in' });
    await service.makeBracket({ tournamentId: t.id, format: 'double', tables: 1 });
    expect(nightStep(await row(), null)).toMatchObject({ step: 2, button: 'Review the matches' });
    await service.startTournament({ tournamentId: t.id });
    expect(nightStep(await row(), await state())).toMatchObject({ step: 3, button: 'Go to live tournament' });
    // Second slot wins every game, so the grand final is reached and may go to a second game.
    let n = 0;
    let sawFinish = false;
    for (;;) {
      const s = await state();
      if (s.complete) break;
      if (lastGame(s)) {
        sawFinish = true;
        expect(nightStep(await row(), s)).toMatchObject({ step: 4, done: false, button: 'Finish tournament' });
      }
      const id = s.onTable[0];
      await service.recordResult({ tournamentId: t.id, matchId: id, winner: s.matches[id].players[1] as string, expectedEvents: n++ });
    }
    expect(sawFinish).toBe(true);
    expect(nightStep(await row(), await state())).toMatchObject({ step: 4, done: true });
    const stats = { players: await store.listPlayers(), entrants: await store.listEntrants(), matches: await store.listMatches() };
    const facts = nightFacts(stats)(await row());
    expect(facts).toMatchObject({ players: 4, gamesLeft: 0 });
    expect(facts.winner).toBeTruthy();
    expect([...gamesPlayed(stats).values()].reduce((a, b) => a + b, 0)).toBe(2 * n);
  });

  it('opens only one night at a time', async () => {
    const { service } = await checkInNight([]);
    await expect(service.createTournament({ date: '2027-01-14', onlyOne: true })).rejects.toThrow(/still open/);
    // The first dashboard still allows it.
    await expect(service.createTournament({ date: '2027-01-14' })).resolves.toBeTruthy();
  });
});

describe('check-in and the bracket review', () => {
  it('puts only paid players in the bracket and keeps the reviewed draw', async () => {
    const { service, store, t, ids, seeds } = await checkInNight(NAMES, 6);
    await service.makeBracket({ tournamentId: t.id, format: 'single', tables: 3 });
    const made = (await store.getTournament(t.id))!;
    expect(made.status).toBe('draft');
    expect(made.settings).toMatchObject({ format: 'single', tables: 3, grandFinalReset: true, bracketMade: true });
    expect(checkInOpen(made)).toBe(false);
    expect((await seeds()).slice(6).sort()).toEqual(ids.slice(6).sort()); // not paid: behind everyone, still on the list
    // The host swaps two players; the start keeps exactly that order.
    const order = await seeds();
    [order[0], order[3]] = [order[3], order[0]];
    await service.setSeeds({ tournamentId: t.id, playerIds: order });
    await service.startTournament({ tournamentId: t.id });
    expect(await seeds()).toEqual(order.slice(0, 6));
    expect((await store.getTournament(t.id))!.status).toBe('live');
  });

  it('needs four paid players', async () => {
    const { service, t } = await checkInNight(NAMES, 3);
    await expect(service.makeBracket({ tournamentId: t.id, format: 'double', tables: 1 })).rejects.toThrow(/at least 4 paid/);
  });

  it('marks everyone the host was shown as paid in one go', async () => {
    const { service, store, t, ids } = await checkInNight(NAMES, 2);
    const paid = async () => (await store.listEntrants(t.id)).filter((e) => e.paid).map((e) => e.player_id).sort();
    // Someone checks in from their phone after the host saw the list, and one player was removed.
    await service.checkIn({ tournamentId: t.id, name: 'Iris' });
    await service.removeEntrant({ tournamentId: t.id, playerId: ids[7] });
    await service.setPaidMany({ tournamentId: t.id, playerIds: ids.slice(2) });
    expect(await paid()).toEqual(ids.slice(0, 7).sort());
    await service.makeBracket({ tournamentId: t.id, format: 'double', tables: 1 });
    await expect(service.setPaidMany({ tournamentId: t.id, playerIds: ids })).rejects.toThrow(/Go back to check-in/);
  });

  it('closes check-in while the bracket is under review, and opens it again', async () => {
    const { service, store, t, ids } = await checkInNight(NAMES, 8);
    await service.makeBracket({ tournamentId: t.id, format: 'double', tables: 1 });
    await expect(service.checkIn({ tournamentId: t.id, name: 'Iris' })).rejects.toMatchObject({ code: 'CLOSED' });
    await expect(service.removeEntrant({ tournamentId: t.id, playerId: ids[0] })).rejects.toThrow(/Go back to check-in/);
    await expect(service.setPaid({ tournamentId: t.id, playerId: ids[0], paid: false })).rejects.toThrow(/Go back to check-in/);
    await service.backToCheckIn({ tournamentId: t.id });
    expect(checkInOpen((await store.getTournament(t.id))!)).toBe(true);
    await service.checkIn({ tournamentId: t.id, name: 'Iris' });
    const iris = (await store.listEntrants(t.id)).find((e) => !ids.includes(e.player_id))!;
    expect(!!iris.paid).toBe(false);
  });

  it('goes back to check-in after the start with everyone still paid', async () => {
    const { service, store, t } = await checkInNight(NAMES, 8);
    await service.makeBracket({ tournamentId: t.id, format: 'double', tables: 1 });
    await service.startTournament({ tournamentId: t.id });
    await service.reopenRegistration({ tournamentId: t.id, expectedEvents: 0 });
    expect(checkInOpen((await store.getTournament(t.id))!)).toBe(true);
    expect((await store.listEntrants(t.id)).every((e) => e.paid)).toBe(true);
  });

  it('puts a late player straight in', async () => {
    const { service, store, t } = await checkInNight(NAMES, 7);
    await service.makeBracket({ tournamentId: t.id, format: 'double', tables: 1 });
    await service.startTournament({ tournamentId: t.id });
    const late = await service.createPlayer({ name: 'Late Lou' });
    await service.addEntrant({ tournamentId: t.id, playerId: late.id, expectedEvents: 0 });
    expect((await store.listEntrants(t.id)).find((e) => e.player_id === late.id)?.paid).toBe(true);
  });

  it('leaves nights on the first dashboard alone: nobody is dropped for not being marked paid', async () => {
    const store = new MemoryStore();
    const service = new Service(store);
    const t = await service.createTournament({ date: '2027-01-13' });
    for (const name of NAMES) await service.addEntrant({ tournamentId: t.id, playerId: (await service.createPlayer({ name })).id });
    await service.startTournament({ tournamentId: t.id });
    expect(await store.listEntrants(t.id)).toHaveLength(8);
  });
});

describe('host bracket layout', () => {
  const seeds = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
  for (const format of ['single', 'double'] as const) {
    for (const n of [4, 5, 8, 13, 16, 32, 64]) {
      it(`${format} with ${n} players: no game overlaps another, all inside the sheet`, () => {
        const state = computeBracket({ seeds: seeds(n), events: [], settings: { format, tables: 1, grandFinalReset: true } });
        const { at, width, height } = layoutBracket(state);
        const boxes = [...at.values()];
        for (const b of boxes) {
          expect(b.x).toBeGreaterThanOrEqual(0);
          expect(b.y).toBeGreaterThanOrEqual(0);
          expect(b.x + CARD_W).toBeLessThanOrEqual(width);
          expect(b.y + CARD_H).toBeLessThanOrEqual(height);
        }
        const byX = new Map<number, number[]>();
        for (const b of boxes) byX.set(b.x, [...(byX.get(b.x) ?? []), b.y]);
        for (const ys of byX.values()) {
          ys.sort((a, b) => a - b).slice(1).forEach((y, i) => expect(y - ys[i]).toBeGreaterThanOrEqual(CARD_H + 18));
        }
      });
    }
  }
});
