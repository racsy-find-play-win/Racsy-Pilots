import type { Context } from '@netlify/functions';
import { createClient } from '@supabase/supabase-js';
import { AppError } from '../../src/shared/util';
import type { AllBarsRow, AllBarsVenue, LinkRequest } from '../../src/shared/allBars';
import { bearer, verifyToken } from '../lib/auth';
import { dbSchema, serverSupabaseConfig } from '../lib/env';
import { clientIp, errorResponse, json } from '../lib/http';

/**
 * Racsy Pilots all-bars leaderboard and player links (same function on every bar's site).
 * GET: every bar's players with titles and games won.
 * POST { action: 'request', fromPlayer, toVenue, toPlayer }: a player asks to link their record here
 *   with their record at another bar. Needs a host to approve.
 * POST { action: 'pending' | 'decide' | 'unlink', ... } with the host token: this bar's host handles requests.
 * The data lives in public.pilots_* and is only reachable with the secret key.
 */
function db() {
  const { url, key } = serverSupabaseConfig();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, db: { schema: 'public' } });
}

function fail(error: { message: string; code?: string } | null) {
  if (!error) return;
  if (error.code === 'P0001' || error.code === 'P0002') throw new AppError(error.message, 400);
  throw new AppError(error.message, 500);
}

export default async (req: Request, context: Context) => {
  try {
    const here = dbSchema();
    const client = db();

    if (req.method === 'GET') {
      const [venues, rows] = await Promise.all([
        client.from('pilots_venues').select('schema_name, brand, name').order('sort'),
        client.rpc('pilots_leaderboard'),
      ]);
      fail(venues.error);
      fail(rows.error);
      return json({ here, venues: (venues.data ?? []) as AllBarsVenue[], rows: (rows.data ?? []) as AllBarsRow[] });
    }
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const str = (k: string) => (typeof body[k] === 'string' ? (body[k] as string) : '');

    if (body.action === 'request') {
      const { data, error } = await client.rpc('pilots_request_link', {
        p_from_venue: here,
        p_from_player: str('fromPlayer'),
        p_to_venue: str('toVenue'),
        p_to_player: str('toPlayer'),
        p_ip: clientIp(req, context),
      });
      fail(error);
      return json({ ok: true, id: data });
    }

    if (!verifyToken(bearer(req))) throw new AppError('Please enter the host PIN again', 401, 'AUTH');
    if (body.action === 'pending') {
      const { data, error } = await client.rpc('pilots_pending', { p_venue: here });
      fail(error);
      return json({ ok: true, requests: (data ?? []) as LinkRequest[] });
    }
    if (body.action === 'decide') {
      const { error } = await client.rpc('pilots_decide', { p_id: str('id'), p_approve: body.approve === true, p_venue: here });
      fail(error);
      return json({ ok: true });
    }
    if (body.action === 'unlink') {
      const { error } = await client.rpc('pilots_unlink', { p_venue: here, p_player: str('playerId') });
      fail(error);
      return json({ ok: true });
    }
    throw new AppError('Unknown action', 404);
  } catch (e) {
    return errorResponse(e);
  }
};
