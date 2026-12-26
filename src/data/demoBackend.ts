import { MemoryStore, emptyData, type MemoryData } from '../shared/memoryStore';
import { Service, dispatch, loadBundle, type HostAction } from '../shared/service';
import { seedDemoData } from '../shared/seed';
import { AppError, todayAtBar } from '../shared/util';
import { ApiError, session, StatusHub, type Backend, type TvRemoteLink } from './backend';
import { isCommand, type TvCommand } from '../shared/tvZoom';
import { BRAND } from '../brand';
import { computeStats } from '../shared/stats';
import type { AllBarsData, LinkRequest } from '../shared/allBars';

const KEY = `${BRAND.storagePrefix}-demo-db-v1`;

function load(): MemoryData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // fall through
  }
  return emptyData();
}

/**
 * Demo mode: no Supabase or Netlify needed. Data lives in this browser's
 * localStorage, and other tabs on the same device update live (BroadcastChannel),
 * so you can open TV mode in a second tab. Same service code as production.
 */
export class DemoBackend implements Backend {
  readonly mode = 'demo' as const;
  readonly store: MemoryStore;
  readonly service: Service;
  private hub = new StatusHub();
  private listeners = new Set<() => void>();
  private channel: BroadcastChannel | null = null;
  private dirty = false;

  constructor() {
    this.store = new MemoryStore(load(), () => this.scheduleSave());
    this.service = new Service(this.store);
    try {
      this.channel = new BroadcastChannel(KEY);
      this.channel.onmessage = () => this.reload();
    } catch {
      // older browsers: fall back to storage events
    }
    window.addEventListener('storage', (e) => e.key === KEY && this.reload());
  }

  private scheduleSave() {
    if (this.dirty) return;
    this.dirty = true;
    queueMicrotask(() => {
      this.dirty = false;
      try {
        localStorage.setItem(KEY, JSON.stringify(this.store.data));
      } catch {
        // storage full or blocked: data stays in memory for this tab
      }
      this.channel?.postMessage('changed');
      this.listeners.forEach((l) => l());
    });
  }

  private reload() {
    this.store.data = load();
    this.listeners.forEach((l) => l());
  }

  getBundle(id: string) {
    return loadBundle(this.store, id);
  }
  async listTournaments() {
    return (await this.store.listTournaments()).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
  }
  async getStatsData() {
    return {
      players: (await this.store.listPlayers()).map((p) => ({ id: p.id, display_name: p.display_name })),
      tournaments: await this.store.listTournaments(),
      entrants: await this.store.listEntrants(),
      matches: await this.store.listMatches(),
    };
  }
  listSeasons() {
    return this.store.listSeasons();
  }
  /** Demo mode has one bar only; linking bars works on the live sites. */
  async getAllBars(): Promise<AllBarsData> {
    const stats = computeStats(await this.getStatsData());
    return {
      here: 'demo',
      venues: [{ schema_name: 'demo', brand: BRAND.id, name: BRAND.bar }],
      rows: stats.map((s) => ({
        person_key: s.playerId, venue: 'demo', player_id: s.playerId, display_name: s.name, avatar: null,
        titles: s.titles, games_won: s.wins, games_played: s.wins + s.losses, tournaments: s.tournaments,
      })),
    };
  }
  async requestLink(): Promise<void> {
    throw new ApiError('Linking bars works on the live site, not in demo mode.');
  }
  async linkRequests(): Promise<LinkRequest[]> {
    return [];
  }
  async decideLink(): Promise<void> {
    throw new ApiError('Linking bars works on the live site, not in demo mode.');
  }
  async listPlayers() {
    return (await this.store.listPlayers()).map((p) => ({ id: p.id, display_name: p.display_name, avatar: p.avatar ?? null }));
  }
  async setAvatar(input: { playerId: string; preset?: number; image?: string }) {
    try {
      const avatar = input.image ?? (input.preset !== undefined ? `px:${input.preset}` : null);
      const res = await this.service.setAvatar({ playerId: input.playerId, avatar });
      return { avatar: res.avatar };
    } catch (e) {
      if (e instanceof AppError) throw new ApiError(e.message, e.status, e.code);
      throw e;
    }
  }
  async checkIn(input: { tournamentId: string; playerId?: string; name?: string }) {
    try {
      return await this.service.checkIn(input);
    } catch (e) {
      if (e instanceof AppError) throw new ApiError(e.message, e.status, e.code);
      throw e;
    }
  }
  subscribe(_scope: string, onChange: () => void) {
    this.listeners.add(onChange);
    return () => void this.listeners.delete(onChange);
  }
  onStatus(cb: (s: 'online' | 'reconnecting' | 'offline') => void) {
    return this.hub.on(cb);
  }

  // The TV remote works between tabs on the same device, like the rest of demo mode.
  onTvCommand(tournamentId: string, cb: (cmd: TvCommand) => void) {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(`${KEY}-tv-${tournamentId}`);
      ch.onmessage = (e) => isCommand(e.data) && cb(e.data);
    } catch {
      // no BroadcastChannel: the remote doesn't reach other tabs
    }
    return () => ch?.close();
  }
  tvRemote(tournamentId: string): TvRemoteLink {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(`${KEY}-tv-${tournamentId}`);
    } catch {
      // ignore
    }
    return { send: (c) => ch?.postMessage(c), close: () => ch?.close() };
  }

  readonly canChangePin = true;
  /** Demo only: back to the first PIN when the page reloads. */
  private pin: string = import.meta.env.VITE_DEMO_PIN || '1234';
  async changePin(current: string, next: string) {
    if (current !== this.pin) throw new ApiError('That isn’t the current PIN', 403, 'WRONG_PIN');
    this.pin = next;
  }
  async login(pin: string) {
    if (pin !== this.pin) throw new ApiError('Wrong PIN', 401);
    session.set('demo', Date.now() + 12 * 3600_000);
  }
  logout() {
    session.clear();
  }
  hasHostSession() {
    return !!session.current();
  }
  async host<T>(action: HostAction, payload?: unknown): Promise<T> {
    if (!session.current()) throw new ApiError('Please enter the host PIN again', 401, 'AUTH');
    try {
      // Match the API: void actions resolve to null.
      return ((await dispatch(this.service, action, payload)) ?? null) as T;
    } catch (e) {
      if (e instanceof AppError) throw new ApiError(e.message, e.status, e.code);
      throw e;
    }
  }

  async loadDemoData() {
    await seedDemoData(this.service, this.store, { today: todayAtBar() });
  }

  async resetDemo() {
    this.store.data = emptyData();
    this.scheduleSave();
  }
}
