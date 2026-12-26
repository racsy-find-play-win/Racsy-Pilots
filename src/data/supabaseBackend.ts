import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { EngineEvent } from '../engine';
import type { AllBarsData, LinkRequest } from '../shared/allBars';
import type { HostAction } from '../shared/service';
import { isCommand, type TvCommand } from '../shared/tvZoom';
import type { Entrant, MatchRow, PublicPlayer, Season, StatsData, Tournament, TournamentBundle } from '../shared/model';
import { ApiError, session, StatusHub, type Backend, type CheckInResult, type TvRemoteLink } from './backend';

/** A bar in the shared Racsy layout: one racsy schema, a venue_id on every row. */
export interface SharedVenue {
  id: string;
  slug: string;
}

/**
 * Production backend: reads straight from Supabase, writes through the server.
 * Per-bar sites (old layout) use their own schema and Netlify Functions. In the shared layout
 * (venue set) every read is filtered to this bar, writes go to the Supabase function "racsy",
 * and live updates come from one Broadcast channel per bar.
 */
export class SupabaseBackend implements Backend {
  readonly mode = 'supabase' as const;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private db: SupabaseClient<any, any, any>;
  private hub = new StatusHub();
  private schema: string;
  private venue: SharedVenue | null;
  private fnBase: string;
  private fnHeaders: Record<string, string>;

  constructor(url: string, anonKey: string, opts: { schema?: string; venue?: SharedVenue | null } = {}) {
    this.venue = opts.venue ?? null;
    this.schema = this.venue ? 'racsy' : (opts.schema ?? 'public');
    this.db = createClient(url, anonKey, { auth: { persistSession: false }, db: { schema: this.schema } });
    this.fnBase = this.venue ? `${url}/functions/v1/racsy/${this.venue.slug}` : '/.netlify/functions';
    this.fnHeaders = this.venue ? { apikey: anonKey } : {};
    window.addEventListener('offline', () => this.hub.set('offline'));
    window.addEventListener('online', () => this.hub.set('reconnecting'));
  }

  /** Server endpoint: /.netlify/functions/<name> or <supabase>/functions/v1/racsy/<bar>/<name>. */
  private fn(name: 'api' | 'checkin' | 'avatar' | 'allbars' | 'host-login' | 'host-pin') {
    return `${this.fnBase}/${name}`;
  }

  /** select() on a table, limited to this bar in the shared layout. */
  private sel(table: string, columns = '*') {
    const q = this.db.from(table).select(columns);
    return this.venue ? q.eq('venue_id', this.venue.id) : q;
  }

  private async q<T>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
    try {
      const { data, error } = await p;
      if (error) throw new ApiError(error.message, 503);
      return data as T;
    } catch (e) {
      if (!(e instanceof ApiError)) this.hub.set('reconnecting');
      throw e;
    }
  }

  /** Reads every row (Supabase returns at most 1000 per request). */
  private async all<T>(table: string, columns = '*'): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; ; from += 1000) {
      const page = await this.q<T[]>(this.sel(table, columns).range(from, from + 999));
      out.push(...page);
      if (page.length < 1000) return out;
    }
  }

  async getBundle(id: string): Promise<TournamentBundle | null> {
    const t = await this.q<Tournament | null>(this.sel('tournaments').eq('id', id).maybeSingle());
    if (!t) return null;
    const [entrants, events] = await Promise.all([
      this.q<Entrant[]>(this.sel('entrants').eq('tournament_id', id)),
      this.q<{ event: EngineEvent }[]>(this.sel('tournament_events', 'seq, event').eq('tournament_id', id).order('seq')),
    ]);
    const ids = entrants.map((e) => e.player_id);
    const players = ids.length
      ? await this.q<PublicPlayer[]>(this.sel('players').in('id', ids))
      : [];
    this.markOnline();
    return {
      tournament: t,
      entrants,
      events: events.map((e) => e.event),
      players: Object.fromEntries(players.map((p) => [p.id, { id: p.id, display_name: p.display_name, avatar: p.avatar ?? null }])),
    };
  }

  async listTournaments() {
    const rows = await this.q<Tournament[]>(this.sel('tournaments').order('date', { ascending: false }).order('created_at', { ascending: false }));
    this.markOnline();
    return rows;
  }

  async getStatsData(): Promise<StatsData> {
    const [players, tournaments, entrants, matches] = await Promise.all([
      this.all<{ id: string; display_name: string }>('players', 'id, display_name'),
      this.all<Tournament>('tournaments'),
      this.all<Entrant>('entrants'),
      this.all<MatchRow>('matches'),
    ]);
    this.markOnline();
    return { players, tournaments, entrants, matches };
  }

  async listPlayers(): Promise<PublicPlayer[]> {
    const rows = await this.all<PublicPlayer>('players', '*');
    return rows.map((p) => ({ id: p.id, display_name: p.display_name, avatar: p.avatar ?? null }));
  }

  async setAvatar(input: { playerId: string; preset?: number; image?: string }) {
    let res: Response;
    try {
      res = await fetch(this.fn('avatar'), {
        method: 'POST',
        headers: { ...this.fnHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
    } catch {
      throw new ApiError('No connection. Check the Wi-Fi and try again.', 0, 'NETWORK');
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(body.error ?? `Error ${res.status}`, res.status, body.code);
    return body as { avatar: string | null };
  }

  async checkIn(input: { tournamentId: string; playerId?: string; name?: string }): Promise<CheckInResult> {
    let res: Response;
    try {
      res = await fetch(this.fn('checkin'), {
        method: 'POST',
        headers: { ...this.fnHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
    } catch {
      throw new ApiError('No connection. Check the Wi-Fi and try again.', 0, 'NETWORK');
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(body.error ?? `Error ${res.status}`, res.status, body.code);
    return body as CheckInResult;
  }

  private async allBars<T>(init?: { body: unknown; host?: boolean }): Promise<T> {
    const headers: Record<string, string> = { ...this.fnHeaders, 'Content-Type': 'application/json' };
    if (init?.host) {
      const s = session.current();
      if (!s) throw new ApiError('Please enter the host PIN again', 401, 'AUTH');
      headers.Authorization = `Bearer ${s.token}`;
    }
    let res: Response;
    try {
      res = await fetch(this.fn('allbars'), init ? { method: 'POST', headers, body: JSON.stringify(init.body) } : { headers: this.fnHeaders });
    } catch {
      throw new ApiError('No connection. Check the Wi-Fi and try again.', 0, 'NETWORK');
    }
    const body = await res.json().catch(() => ({}));
    if (res.status === 401 && init?.host) session.clear();
    if (!res.ok) throw new ApiError(body.error ?? `Error ${res.status}`, res.status, body.code);
    return body as T;
  }

  getAllBars() {
    return this.allBars<AllBarsData>();
  }

  async requestLink(input: { fromPlayer: string; toVenue: string; toPlayer: string }) {
    await this.allBars({ body: { action: 'request', ...input } });
  }

  async linkRequests() {
    return (await this.allBars<{ requests: LinkRequest[] }>({ body: { action: 'pending' }, host: true })).requests;
  }

  async decideLink(id: string, approve: boolean) {
    await this.allBars({ body: { action: 'decide', id, approve }, host: true });
  }

  listSeasons() {
    return this.q<Season[]>(this.sel('seasons').order('start_date', { ascending: false }));
  }

  private markOnline() {
    if (this.hub.status !== 'online' && navigator.onLine) this.hub.set('online');
  }

  subscribe(scope: string, onChange: () => void) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fire = () => {
      clearTimeout(timer);
      timer = setTimeout(onChange, 120);
    };
    if (this.venue) return this.subscribeShared(scope, fire, () => clearTimeout(timer));
    const filter = scope === '*' ? undefined : `tournament_id=eq.${scope}`;
    let channel: RealtimeChannel = this.db.channel(`live-${scope}-${Math.random().toString(36).slice(2)}`);
    channel = channel
      .on('postgres_changes', { event: '*', schema: this.schema, table: 'tournaments', ...(scope === '*' ? {} : { filter: `id=eq.${scope}` }) }, fire)
      .on('postgres_changes', { event: '*', schema: this.schema, table: 'entrants', ...(filter ? { filter } : {}) }, fire)
      .on('postgres_changes', { event: '*', schema: this.schema, table: 'tournament_events', ...(filter ? { filter } : {}) }, fire);
    let wasDown = false;
    let removed = false;
    channel.subscribe((status) => {
      // Closing it ourselves (screen changed) is not a lost connection.
      if (removed) return;
      if (status === 'SUBSCRIBED') {
        this.markOnline();
        // Catch up on anything missed while disconnected.
        if (wasDown) fire();
        wasDown = false;
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        wasDown = true;
        this.hub.set(navigator.onLine ? 'reconnecting' : 'offline');
      }
    });
    // Phones/iPads suspend tabs; refresh when the screen comes back.
    const onVisible = () => document.visibilityState === 'visible' && fire();
    const onOnline = () => fire();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      removed = true;
      void this.db.removeChannel(channel);
    };
  }

  /**
   * Shared layout: the database sends one Broadcast message per change on "venue:<id>"
   * ({ tournament_id, what }). Supabase keeps one channel per topic, so every screen
   * listener shares it.
   */
  private listeners = new Map<(tournamentId: string | null) => void, true>();
  private venueChannel: RealtimeChannel | null = null;
  private venueDown = false;

  private subscribeShared(scope: string, fire: () => void, cleanup: () => void) {
    const listener = (tournamentId: string | null) => {
      if (scope === '*' || tournamentId === null || tournamentId === scope) fire();
    };
    this.listeners.set(listener, true);
    if (!this.venueChannel) {
      const ch = (this.venueChannel = this.db
        .channel(`venue:${this.venue!.id}`)
        .on('broadcast', { event: 'change' }, (msg) => {
          const t = (msg.payload as { tournament_id?: unknown } | undefined)?.tournament_id;
          const id = typeof t === 'string' ? t : null;
          this.listeners.forEach((_, l) => l(id));
        }));
      ch.subscribe((status) => {
        // Closing it ourselves (no screen listening) is not a lost connection.
        if (this.venueChannel !== ch) return;
        if (status === 'SUBSCRIBED') {
          this.markOnline();
          // Catch up on anything missed while disconnected.
          if (this.venueDown) this.listeners.forEach((_, l) => l(null));
          this.venueDown = false;
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          this.venueDown = true;
          this.hub.set(navigator.onLine ? 'reconnecting' : 'offline');
        }
      });
    }
    const onVisible = () => document.visibilityState === 'visible' && fire();
    const onOnline = () => fire();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      cleanup();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      this.listeners.delete(listener);
      if (!this.listeners.size && this.venueChannel) {
        const ch = this.venueChannel;
        this.venueChannel = null;
        this.venueDown = false;
        void this.db.removeChannel(ch);
      }
    };
  }

  onStatus(cb: (s: 'online' | 'reconnecting' | 'offline') => void) {
    return this.hub.on(cb);
  }

  /** One Realtime broadcast topic per bar and tournament; nothing is stored in the database. */
  private tvTopic(tournamentId: string) {
    return `tv-${this.venue ? this.venue.slug : this.schema}-${tournamentId}`;
  }

  onTvCommand(tournamentId: string, cb: (cmd: TvCommand) => void) {
    const channel = this.db
      .channel(this.tvTopic(tournamentId))
      .on('broadcast', { event: 'cmd' }, (msg) => {
        if (isCommand(msg.payload)) cb(msg.payload);
      })
      .subscribe();
    return () => void this.db.removeChannel(channel);
  }

  tvRemote(tournamentId: string): TvRemoteLink {
    const channel = this.db.channel(this.tvTopic(tournamentId));
    let ready = false;
    const queued: TvCommand[] = [];
    channel.subscribe((status) => {
      ready = status === 'SUBSCRIBED';
      if (ready) queued.splice(0).forEach((c) => void channel.send({ type: 'broadcast', event: 'cmd', payload: c }));
    });
    return {
      send: (c) => {
        if (ready) void channel.send({ type: 'broadcast', event: 'cmd', payload: c });
        else queued.push(c);
      },
      close: () => void this.db.removeChannel(channel),
    };
  }

  async login(pin: string) {
    let res: Response;
    try {
      res = await fetch(this.fn('host-login'), {
        method: 'POST',
        headers: { ...this.fnHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
      });
    } catch {
      throw new ApiError('No connection. Check the Wi-Fi and try again.', 0);
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(body.error ?? 'Login failed', res.status);
    session.set(body.token, body.expiresAt);
  }

  get canChangePin() {
    return !!this.venue;
  }

  async changePin(current: string, next: string) {
    const s = session.current();
    if (!s) throw new ApiError('Please enter the host PIN again', 401, 'AUTH');
    let res: Response;
    try {
      res = await fetch(this.fn('host-pin'), {
        method: 'POST',
        headers: { ...this.fnHeaders, 'Content-Type': 'application/json', Authorization: `Bearer ${s.token}` },
        body: JSON.stringify({ current, next }),
      });
    } catch {
      throw new ApiError('No answer from the server. Try signing in with the new PIN before you change it again.', 0, 'NETWORK');
    }
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) session.clear();
    if (!res.ok) throw new ApiError(body.error ?? `Error ${res.status}`, res.status, body.code);
    session.set(body.token, body.expiresAt);
  }

  logout() {
    session.clear();
  }

  hasHostSession() {
    return !!session.current();
  }

  async host<T>(action: HostAction, payload?: unknown): Promise<T> {
    const s = session.current();
    if (!s) throw new ApiError('Please enter the host PIN again', 401, 'AUTH');
    let res: Response;
    try {
      res = await fetch(this.fn('api'), {
        method: 'POST',
        headers: { ...this.fnHeaders, 'Content-Type': 'application/json', Authorization: `Bearer ${s.token}` },
        body: JSON.stringify({ action, payload }),
      });
    } catch {
      this.hub.set('reconnecting');
      throw new ApiError('Could not reach the server. Nothing was lost; check the Wi-Fi and tap again.', 0, 'NETWORK');
    }
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) session.clear();
    if (!res.ok) throw new ApiError(body.error ?? `Error ${res.status}`, res.status, body.code);
    this.markOnline();
    return body.result as T;
  }
}
