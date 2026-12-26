import type { SupabaseClient } from '@supabase/supabase-js';
import type { EngineEvent } from '../../src/engine';
import type { Entrant, MatchRow, Player, Season, Tournament } from '../../src/shared/model';
import type { Store } from '../../src/shared/store';
import { AppError } from '../../src/shared/util';

/** Columns the app knows about; venue_id and the new payment columns stay on the server. */
const PLAYER = 'id, display_name, name_key, avatar, created_at';
const TOURNAMENT = 'id, date, name, status, settings, started_at, completed_at, champion_id, created_at, updated_at';
const ENTRANT = 'tournament_id, player_id, seed, final_place, created_at, paid';
const MATCH = 'tournament_id, match_id, bracket, round, winner_id, loser_id, kind, seq';
const SEASON = 'id, name, start_date, end_date';

/**
 * Store for one bar in the shared racsy schema. Every read is filtered by venue_id and
 * every write stamps it, so one bar's host can never touch another bar's rows.
 */
export class VenueStore implements Store {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(readonly db: SupabaseClient<any, any, any>, readonly venueId: string) {}

  private check<T>(res: { data: T; error: { message: string; code?: string } | null }): T {
    if (res.error) {
      if (res.error.message.includes('STALE')) {
        throw new AppError('The bracket changed on another device. It has been refreshed.', 409, 'STALE');
      }
      throw new AppError(res.error.message, 500);
    }
    return res.data;
  }

  private t(name: string) {
    return this.db.from(name);
  }

  async listPlayers() {
    return this.check(await this.t('players').select(PLAYER).eq('venue_id', this.venueId).order('display_name')) as unknown as Player[];
  }
  async getPlayer(id: string) {
    return this.check(await this.t('players').select(PLAYER).eq('venue_id', this.venueId).eq('id', id).maybeSingle()) as unknown as Player | null;
  }
  async insertPlayer(p: Player) {
    const res = await this.t('players').insert({ ...p, venue_id: this.venueId });
    if (res.error?.code === '23505') throw new AppError('That player already exists', 409, 'DUPLICATE');
    this.check(res);
  }
  async updatePlayer(id: string, patch: Partial<Player>) {
    const res = await this.t('players').update(patch).eq('venue_id', this.venueId).eq('id', id);
    if (res.error?.code === '23505') throw new AppError('That name is already taken', 409, 'DUPLICATE');
    this.check(res);
  }

  async listTournaments() {
    return this.check(
      await this.t('tournaments').select(TOURNAMENT).eq('venue_id', this.venueId).order('date', { ascending: false }),
    ) as unknown as Tournament[];
  }
  async getTournament(id: string) {
    return this.check(await this.t('tournaments').select(TOURNAMENT).eq('venue_id', this.venueId).eq('id', id).maybeSingle()) as unknown as Tournament | null;
  }
  async insertTournament(t: Tournament) {
    this.check(await this.t('tournaments').insert({ ...t, venue_id: this.venueId }));
  }
  async updateTournament(id: string, patch: Partial<Tournament>) {
    this.check(await this.t('tournaments').update(patch).eq('venue_id', this.venueId).eq('id', id));
  }
  async deleteTournament(id: string) {
    this.check(await this.t('tournaments').delete().eq('venue_id', this.venueId).eq('id', id));
  }

  async listEntrants(tid?: string) {
    let q = this.t('entrants').select(ENTRANT).eq('venue_id', this.venueId);
    if (tid) q = q.eq('tournament_id', tid);
    return this.check(await q) as unknown as Entrant[];
  }
  async insertEntrant(e: Entrant) {
    const res = await this.t('entrants').insert({ ...e, venue_id: this.venueId });
    if (res.error?.code === '23505') throw new AppError('Already entered');
    this.check(res);
  }
  async updateEntrant(tid: string, pid: string, patch: Partial<Entrant>) {
    this.check(await this.t('entrants').update(patch).eq('venue_id', this.venueId).eq('tournament_id', tid).eq('player_id', pid));
  }
  async deleteEntrant(tid: string, pid: string) {
    this.check(await this.t('entrants').delete().eq('venue_id', this.venueId).eq('tournament_id', tid).eq('player_id', pid));
  }

  async listEvents(tid: string) {
    const rows = this.check(
      await this.t('tournament_events').select('seq, event').eq('venue_id', this.venueId).eq('tournament_id', tid).order('seq'),
    ) as { event: EngineEvent }[];
    return rows.map((r) => r.event);
  }
  async writeEvents(tid: string, expected: number, from: number, events: EngineEvent[]) {
    return this.check(
      await this.db.rpc('write_events', { p_venue: this.venueId, p_tournament: tid, p_expected: expected, p_from: from, p_events: events }),
    ) as number;
  }

  async listMatches(tid?: string) {
    let q = this.t('matches').select(MATCH).eq('venue_id', this.venueId);
    if (tid) q = q.eq('tournament_id', tid);
    return this.check(await q) as unknown as MatchRow[];
  }
  async replaceMatches(tid: string, rows: MatchRow[]) {
    this.check(await this.db.rpc('replace_matches', { p_venue: this.venueId, p_tournament: tid, p_rows: rows }));
  }

  async listSeasons() {
    return this.check(
      await this.t('seasons').select(SEASON).eq('venue_id', this.venueId).order('start_date', { ascending: false }),
    ) as unknown as Season[];
  }
  async upsertSeason(s: Season) {
    // Upsert only within this bar: an id that belongs to another bar fails the composite check.
    const existing = await this.t('seasons').select('id, venue_id').eq('id', s.id).maybeSingle();
    if (existing.data && existing.data.venue_id !== this.venueId) throw new AppError('Season not found', 404);
    this.check(await this.t('seasons').upsert({ ...s, venue_id: this.venueId }));
  }
  async deleteSeason(id: string) {
    this.check(await this.t('seasons').delete().eq('venue_id', this.venueId).eq('id', id));
  }
}
