import type { Context } from '@netlify/functions';
import { errorResponse, json, makeService } from '../lib/http';

/**
 * POST { tournamentId, playerId } or { tournamentId, name }: public self
 * check-in from a player's phone. Only works while the tournament is in
 * registration. There is no per-network limit: a whole bar shares one Wi-Fi.
 */
export default async (req: Request, _context: Context) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const body = (await req.json().catch(() => ({}))) as { tournamentId?: unknown; playerId?: unknown; name?: unknown };
    if (typeof body.tournamentId !== 'string') return json({ error: 'Missing tournament' }, 400);
    const { service } = makeService();

    const result = await service.checkIn({
      tournamentId: body.tournamentId,
      playerId: typeof body.playerId === 'string' ? body.playerId : undefined,
      name: typeof body.name === 'string' ? body.name.slice(0, 80) : undefined,
    });
    return json(result);
  } catch (e) {
    return errorResponse(e);
  }
};
