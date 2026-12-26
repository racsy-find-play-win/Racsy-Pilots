import type { AllBarsData, LinkRequest } from '../shared/allBars';
import type { HostAction } from '../shared/service';
import type { TvCommand } from '../shared/tvZoom';
import type { PublicPlayer, Season, StatsData, Tournament, TournamentBundle } from '../shared/model';
import { BRAND, VENUE_SLUG } from '../brand';

export type ConnectionStatus = 'online' | 'reconnecting' | 'offline';

/** Everything the UI needs from the server. */
export interface Backend {
  readonly mode: 'supabase' | 'demo';

  // Public, read-only.
  getBundle(tournamentId: string): Promise<TournamentBundle | null>;
  listTournaments(): Promise<Tournament[]>;
  getStatsData(): Promise<StatsData>;
  listSeasons(): Promise<Season[]>;
  /** Everyone on the roster (names only), for the check-in search. */
  listPlayers(): Promise<PublicPlayer[]>;
  /** Public self check-in while the tournament is in registration. */
  checkIn(input: { tournamentId: string; playerId?: string; name?: string }): Promise<CheckInResult>;
  /** Public: pick a character (preset index) or upload a photo (JPEG data URL, already resized). */
  setAvatar(input: { playerId: string; preset?: number; image?: string }): Promise<{ avatar: string | null }>;
  /** Calls onChange whenever data for this tournament (or anything, with '*') changes. */
  /** Racsy! Pilots: every bar's players, for the All bars leaderboard. */
  getAllBars(): Promise<AllBarsData>;
  /** A player asks to link their record here with their record at another bar (a host approves). */
  requestLink(input: { fromPlayer: string; toVenue: string; toPlayer: string }): Promise<void>;
  /** Host: link requests waiting for this bar. */
  linkRequests(): Promise<LinkRequest[]>;
  /** Host: approve or reject a link request. */
  decideLink(id: string, approve: boolean): Promise<void>;

  subscribe(scope: string, onChange: () => void): () => void;
  onStatus(cb: (s: ConnectionStatus) => void): () => void;

  /** TV screen: zoom/pan commands from the host's remote for this tournament. */
  onTvCommand(tournamentId: string, cb: (cmd: TvCommand) => void): () => void;
  /** Host's remote: opens a line to the TV showing this tournament. Close it when done. */
  tvRemote(tournamentId: string): TvRemoteLink;

  // Host only.
  login(pin: string): Promise<void>;
  /** False on an old per-bar site, whose PIN is a website setting. */
  readonly canChangePin: boolean;
  /** Changes this bar's PIN. This device stays signed in; the others need the new PIN. */
  changePin(current: string, next: string): Promise<void>;
  logout(): void;
  hasHostSession(): boolean;
  host<T = unknown>(action: HostAction, payload?: unknown): Promise<T>;
}

export interface TvRemoteLink {
  send(cmd: TvCommand): void;
  close(): void;
}

export interface CheckInResult {
  playerId: string;
  displayName: string;
  already: boolean;
}

export class ApiError extends Error {
  constructor(message: string, readonly status = 400, readonly code?: string) {
    super(message);
  }
}

/** Read when used, so the shared site's bar (set at start-up) is the one in the key. */
const sessionKey = () => (VENUE_SLUG ? `racsy-${VENUE_SLUG}-host-session` : `${BRAND.storagePrefix}-host-session`);

export const session = {
  get(): { token: string; expiresAt: number } | null {
    try {
      const s = JSON.parse(localStorage.getItem(sessionKey()) ?? 'null');
      if (s && typeof s.token === 'string' && s.expiresAt > Date.now()) return s;
    } catch {
      // storage unavailable
    }
    return null;
  },
  set(token: string, expiresAt: number) {
    try {
      localStorage.setItem(sessionKey(), JSON.stringify({ token, expiresAt }));
    } catch {
      // storage unavailable: the session lasts until the page is closed
    }
    memory = { token, expiresAt };
  },
  clear() {
    try {
      localStorage.removeItem(sessionKey());
    } catch {
      // ignore
    }
    memory = null;
  },
  current() {
    return this.get() ?? (memory && memory.expiresAt > Date.now() ? memory : null);
  },
};
let memory: { token: string; expiresAt: number } | null = null;

/** Small status hub shared by both backends. */
export class StatusHub {
  private listeners = new Set<(s: ConnectionStatus) => void>();
  status: ConnectionStatus = typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online';
  set(s: ConnectionStatus) {
    if (s === this.status) return;
    this.status = s;
    this.listeners.forEach((l) => l(s));
  }
  on(cb: (s: ConnectionStatus) => void) {
    this.listeners.add(cb);
    cb(this.status);
    return () => void this.listeners.delete(cb);
  }
}
