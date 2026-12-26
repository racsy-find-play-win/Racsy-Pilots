import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { BRANDS } from '../../src/brands';
import { PRESETS } from '../../src/shared/avatars';
import type { AllBarsRow, LinkRequest } from '../../src/shared/allBars';
import { dispatch, Service } from '../../src/shared/service';
import { pinProblem } from '../../src/shared/hostPin';
import { AppError } from '../../src/shared/util';
import { bearer, issueToken, readToken } from './auth';
import { VenueStore } from './store';

/**
 * Racsy shared server (Supabase Edge Function "racsy"). One function serves every bar:
 *   POST /racsy/<bar>/host-login  { pin }                 -> { token, expiresAt }
 *   POST /racsy/<bar>/host-pin    { current, next }       host changes the PIN (needs the host token)
 *   POST /racsy/<bar>/api         { action, payload }     host writes (needs the host token)
 *   POST /racsy/<bar>/checkin     { tournamentId, ... }   public self check-in
 *   POST /racsy/<bar>/avatar      { playerId, preset | image }
 *   GET  /racsy/<bar>/allbars                              all-bars leaderboard
 *   POST /racsy/<bar>/allbars     { action: request | pending | decide | unlink }
 *   GET  /racsy/health                                     setup check (no secrets)
 */

const BUCKET = 'player-photos';
// Photo and character changes per network address. A whole bar shares one Wi-Fi, so this is
// set high enough for every player there; check-in itself has no per-network limit.
const CHECKIN_WINDOW_MIN = 10;
const CHECKIN_MAX = 200;
const LOGIN_WINDOW_MIN = 15;
const LOGIN_MAX_FAILURES = 8;
const MAX_PHOTO_BYTES = 256 * 1024;

interface Venue {
  id: string;
  slug: string;
  name: string;
  storage_prefix: string;
  branding: Record<string, unknown> | null;
  timezone: string;
}

type Env = { url: string; key: string };

function env(): Env {
  const g = globalThis as { Deno?: { env: { get(k: string): string | undefined } } };
  const get = (k: string) => g.Deno?.env.get(k) ?? '';
  return { url: get('SUPABASE_URL'), key: get('SUPABASE_SERVICE_ROLE_KEY') };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;
let client: Db | null = null;
function db(e: Env): Db {
  client ??= createClient(e.url, e.key, { auth: { persistSession: false, autoRefreshToken: false }, db: { schema: 'racsy' } });
  return client;
}

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Max-Age': '86400',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS },
  });
}

function errorResponse(e: unknown) {
  if (e instanceof AppError) return json({ error: e.message, code: e.code }, e.status);
  console.error(e);
  const detail = e instanceof Error ? e.message : String(e);
  return json({ error: `Server error: ${detail}. Open the setup check to see what's wrong.` }, 500);
}

function clientIp(req: Request) {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
}

function rpcFail(error: { message: string; code?: string } | null) {
  if (!error) return;
  if (error.code === 'P0001' || error.code === 'P0002') throw new AppError(error.message, 400);
  throw new AppError(error.message, 500);
}

// Venue rows change rarely; keep them for a minute per server instance.
const venueCache = new Map<string, { at: number; venue: Venue | null }>();
async function getVenue(d: Db, slug: string): Promise<Venue | null> {
  const hit = venueCache.get(slug);
  if (hit && Date.now() - hit.at < 60_000) return hit.venue;
  const { data, error } = await d
    .from('venues')
    .select('id, slug, name, storage_prefix, branding, timezone')
    .eq('slug', slug)
    .eq('active', true)
    .maybeSingle();
  if (error) throw new AppError(error.message, 500);
  venueCache.set(slug, { at: Date.now(), venue: data as Venue | null });
  return data as Venue | null;
}

function eventShortFor(v: Venue): string | undefined {
  const fromRow = v.branding && typeof v.branding.eventShort === 'string' ? (v.branding.eventShort as string) : undefined;
  return fromRow ?? BRANDS[v.slug]?.eventShort;
}

function defaultFormatFor(v: Venue) {
  const f = v.branding?.defaultFormat;
  return f === 'single' || f === 'double' ? f : BRANDS[v.slug]?.defaultFormat;
}

function makeService(d: Db, v: Venue) {
  const store = new VenueStore(d, v.id);
  return { store, service: new Service(store, { eventShort: eventShortFor(v), defaultFormat: defaultFormatFor(v) }) };
}

/** Throws unless the request carries a live host token for this bar. */
async function requireHost(req: Request, e: Env, d: Db, v: Venue) {
  const claims = await readToken(e.key, bearer(req));
  if (!claims || claims.v !== v.id) throw new AppError('Please enter the host PIN again', 401, 'AUTH');
  const { data, error } = await d.rpc('pin_version', { p_venue: v.id });
  if (error) throw new AppError(error.message, 500);
  if (data !== claims.pv) throw new AppError('Please enter the host PIN again', 401, 'AUTH');
}

/** Per-address limit on photo and character changes. Fails open so it never breaks on a hiccup. */
async function underLimit(d: Db, v: Venue, ip: string) {
  const since = new Date(Date.now() - CHECKIN_WINDOW_MIN * 60_000).toISOString();
  const recent = await d.from('checkin_attempts').select('id', { count: 'exact', head: true }).eq('venue_id', v.id).eq('ip', ip).gte('created_at', since);
  if (!recent.error && (recent.count ?? 0) >= CHECKIN_MAX) return false;
  await d.from('checkin_attempts').insert({ venue_id: v.id, ip });
  return true;
}

async function body(req: Request): Promise<Record<string, unknown>> {
  return ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
}

// ------------------------------------------------------------------ routes

/** Too many wrong PINs from this address lately. Signing in and changing the PIN share the count. */
async function pinLocked(d: Db, v: Venue, ip: string) {
  const since = new Date(Date.now() - LOGIN_WINDOW_MIN * 60_000).toISOString();
  const { count } = await d
    .from('host_login_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('venue_id', v.id)
    .eq('ip', ip)
    .eq('ok', false)
    .gte('created_at', since);
  return (count ?? 0) >= LOGIN_MAX_FAILURES;
}
const lockedOut = () => json({ error: `Too many wrong PINs. Try again in ${LOGIN_WINDOW_MIN} minutes.` }, 429);

async function hostLogin(req: Request, e: Env, d: Db, v: Venue) {
  const ip = clientIp(req);
  if (await pinLocked(d, v, ip)) return lockedOut();
  const { pin } = await body(req);
  const res = await d.rpc('check_host_pin', { p_slug: v.slug, p_pin: String(pin ?? '').trim() });
  if (res.error) throw new AppError(res.error.message, 500);
  const row = (res.data as { venue_id: string; pin_version: number }[] | null)?.[0];
  const ok = !!row && row.venue_id === v.id;
  await d.from('host_login_attempts').insert({ venue_id: v.id, ip, ok });
  if (!ok) {
    await new Promise((r) => setTimeout(r, 600));
    return json({ error: 'Wrong PIN' }, 401);
  }
  return json(await issueToken(e.key, v.id, row.pin_version));
}

/** Saves a new PIN once the current one checks out, and keeps this device signed in with a new token. */
async function hostPin(req: Request, e: Env, d: Db, v: Venue) {
  await requireHost(req, e, d, v);
  const ip = clientIp(req);
  if (await pinLocked(d, v, ip)) return lockedOut();
  const b = await body(req);
  const current = String(b.current ?? '').trim();
  const next = String(b.next ?? '').trim();
  const problem = pinProblem(current, next);
  if (problem) throw new AppError(problem);
  const { data, error } = await d.rpc('change_host_pin', { p_slug: v.slug, p_current: current, p_new: next });
  rpcFail(error);
  const ok = typeof data === 'number';
  await d.from('host_login_attempts').insert({ venue_id: v.id, ip, ok });
  if (!ok) {
    await new Promise((r) => setTimeout(r, 600));
    // Not 401: the host is still signed in, they only mistyped.
    return json({ error: 'That isn’t the current PIN', code: 'WRONG_PIN' }, 403);
  }
  return json(await issueToken(e.key, v.id, data));
}

async function api(req: Request, e: Env, d: Db, v: Venue) {
  await requireHost(req, e, d, v);
  const { action, payload } = await body(req);
  if (typeof action !== 'string' || !action) throw new AppError('Missing action');
  const { service } = makeService(d, v);
  const result = await dispatch(service, action, payload);
  return json({ ok: true, result: result ?? null });
}

async function checkin(req: Request, d: Db, v: Venue) {
  const b = await body(req);
  if (typeof b.tournamentId !== 'string') return json({ error: 'Missing tournament' }, 400);
  const { service } = makeService(d, v);
  const result = await service.checkIn({
    tournamentId: b.tournamentId,
    playerId: typeof b.playerId === 'string' ? b.playerId : undefined,
    name: typeof b.name === 'string' ? b.name.slice(0, 80) : undefined,
  });
  return json(result);
}

function imageType(bytes: Uint8Array): string | null {
  const ascii = (a: number, b: number) => String.fromCharCode(...bytes.subarray(a, b));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((b, i) => bytes[i] === b)) return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

async function removeOldPhoto(d: Db, previous: string | null) {
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  if (!previous || !previous.includes(marker)) return;
  const old = decodeURIComponent(previous.split(marker)[1]);
  await d.storage.from(BUCKET).remove([old]).catch(() => {});
}

async function avatar(req: Request, d: Db, v: Venue) {
  const b = await body(req);
  if (typeof b.playerId !== 'string') return json({ error: 'Missing player' }, 400);
  if (!(await underLimit(d, v, clientIp(req)))) return json({ error: 'Too many changes from this phone. Try again in a few minutes.' }, 429);
  const { store, service } = makeService(d, v);
  const player = await store.getPlayer(b.playerId);
  if (!player) throw new AppError('Player not found', 404);

  if (typeof b.preset === 'number') {
    if (!Number.isInteger(b.preset) || b.preset < 0 || b.preset >= PRESETS.length) throw new AppError('Unknown character');
    const res = await service.setAvatar({ playerId: player.id, avatar: `px:${b.preset}` });
    await removeOldPhoto(d, res.previous);
    return json({ avatar: res.avatar });
  }

  if (typeof b.image !== 'string') throw new AppError('Pick a character or a photo');
  const m = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(b.image);
  if (!m) throw new AppError('That picture could not be read. Try a different photo.');
  const bytes = Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0));
  if (bytes.length > MAX_PHOTO_BYTES) throw new AppError('That picture is too large. Try a different photo.');
  const type = imageType(bytes);
  if (!type) throw new AppError('Only JPEG, PNG or WebP photos are supported.');
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${v.storage_prefix}/${player.id}/${Date.now()}.${ext}`;
  const up = await d.storage.from(BUCKET).upload(path, bytes, { contentType: type, upsert: true, cacheControl: '31536000' });
  if (up.error) {
    console.error('avatar upload failed:', up.error.message);
    throw new AppError("Photo uploads aren't set up yet. Pick a character instead.", 503, 'NO_STORAGE');
  }
  const url = d.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const res = await service.setAvatar({ playerId: player.id, avatar: url });
  await removeOldPhoto(d, res.previous);
  return json({ avatar: res.avatar });
}

async function allbars(req: Request, e: Env, d: Db, v: Venue) {
  if (req.method === 'GET') {
    const [venues, rows] = await Promise.all([
      d.from('venues').select('slug, name').eq('active', true).order('sort'),
      d.rpc('leaderboard'),
    ]);
    rpcFail(venues.error);
    rpcFail(rows.error);
    // Same shape the app already reads: schema_name and brand are the bar's slug.
    const list = ((venues.data ?? []) as { slug: string; name: string }[]).map((x) => ({ schema_name: x.slug, brand: x.slug, name: x.name }));
    return json({ here: v.slug, venues: list, rows: (rows.data ?? []) as AllBarsRow[] });
  }
  const b = await body(req);
  const str = (k: string) => (typeof b[k] === 'string' ? (b[k] as string) : '');
  if (b.action === 'request') {
    const from = await new VenueStore(d, v.id).getPlayer(str('fromPlayer'));
    if (!from) throw new AppError('Player not found', 404);
    const { data, error } = await d.rpc('request_link', { p_from_player: from.id, p_to_player: str('toPlayer'), p_ip: clientIp(req) });
    rpcFail(error);
    return json({ ok: true, id: data });
  }
  await requireHost(req, e, d, v);
  if (b.action === 'pending') {
    const { data, error } = await d.rpc('pending_links', { p_venue: v.id });
    rpcFail(error);
    return json({ ok: true, requests: (data ?? []) as LinkRequest[] });
  }
  if (b.action === 'decide') {
    const { error } = await d.rpc('decide_link', { p_id: str('id'), p_approve: b.approve === true, p_venue: v.id });
    rpcFail(error);
    return json({ ok: true });
  }
  if (b.action === 'unlink') {
    const { error } = await d.rpc('unlink', { p_venue: v.id, p_player: str('playerId') });
    rpcFail(error);
    return json({ ok: true });
  }
  throw new AppError('Unknown action', 404);
}

async function health(e: Env) {
  const lines: string[] = ['Racsy shared server: setup check', ''];
  const add = (ok: boolean, label: string, fix?: string) => lines.push(`${ok ? '✅' : '❌'} ${label}`, ...(ok || !fix ? [] : [`   → ${fix}`]));
  add(!!e.url && !!e.key, 'Server settings (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)', 'These come from Supabase automatically; redeploy the function.');
  if (e.url && e.key) {
    const d = db(e);
    const venues = await d.from('venues').select('slug').eq('active', true).order('sort');
    add(!venues.error, `Database connection and racsy schema${venues.error ? '' : `: ${(venues.data ?? []).map((x) => x.slug).join(', ')}`}`, venues.error?.message);
    const rpc = await d.rpc('write_events', { p_venue: '00000000-0000-0000-0000-000000000000', p_tournament: '00000000-0000-0000-0000-000000000000', p_expected: 0, p_from: 0, p_events: [] });
    add(!!rpc.error && /tournament not found/i.test(rpc.error.message), 'Database functions', rpc.error?.message ?? 'write_events answered unexpectedly');
    const bucket = await d.storage.getBucket(BUCKET);
    add(!bucket.error, `Photo storage (${BUCKET})`, bucket.error?.message);
  }
  const ok = !lines.some((l) => l.startsWith('❌'));
  lines.push('', ok ? '🎱 Everything looks good!' : 'Something needs fixing above.');
  return new Response(lines.join('\n'), { status: ok ? 200 : 500, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...CORS } });
}

// ------------------------------------------------------------------ entry

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  try {
    const parts = new URL(req.url).pathname.split('/').filter(Boolean);
    const at = parts.indexOf('racsy');
    const [first, second] = parts.slice(at + 1);
    const e = env();
    if (first === 'health' && !second) return await health(e);
    if (!first || !second) return json({ error: 'Not found' }, 404);
    if (!/^[a-z0-9-]{2,40}$/.test(first)) return json({ error: 'Unknown bar' }, 404);
    if (!e.url || !e.key) throw new AppError('Server settings are missing', 500, 'SETUP');
    const d = db(e);
    const venue = await getVenue(d, first);
    if (!venue) return json({ error: 'Unknown bar' }, 404);
    if (second === 'allbars') {
      if (req.method !== 'GET' && req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      return await allbars(req, e, d, venue);
    }
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    switch (second) {
      case 'host-login':
        return await hostLogin(req, e, d, venue);
      case 'host-pin':
        return await hostPin(req, e, d, venue);
      case 'api':
        return await api(req, e, d, venue);
      case 'checkin':
        return await checkin(req, d, venue);
      case 'avatar':
        return await avatar(req, d, venue);
      default:
        return json({ error: 'Not found' }, 404);
    }
  } catch (err) {
    return errorResponse(err);
  }
}

const g = globalThis as { Deno?: { serve(h: (r: Request) => Promise<Response>): void } };
g.Deno?.serve(handle);
