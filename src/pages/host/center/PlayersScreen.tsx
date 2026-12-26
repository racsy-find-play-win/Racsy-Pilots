import { useMemo, useState } from 'react';
import { Avatar } from '../../../components/Avatar';
import { Spinner } from '../../../components/ui';
import { backend } from '../../../data';
import { useLive } from '../../../hooks/data';
import { gamesPlayed, plural } from '../../../shared/hostFlow';
import type { Player } from '../../../shared/model';
import { searchPlayers } from '../../../shared/names';
import { BackToCenter, TopRow } from './HostShell';
import { PlayerSheet } from './PlayerSheet';

/** Your bar > Players: tap anyone to fix their name or picture. */
export function PlayersScreen() {
  const players = useLive(() => backend.host<Player[]>('hostPlayers'), null);
  const stats = useLive(() => backend.getStatsData(), null);
  const games = useMemo(() => (stats.data ? gamesPlayed(stats.data) : new Map<string, number>()), [stats.data]);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Player | null>(null);
  const list = useMemo(() => searchPlayers(query, players.data ?? []), [query, players.data]);
  return (
    <div className="pb-24 space-y-4">
      <TopRow back={<BackToCenter />} />
      <h1 className="text-3xl font-black">Players ({players.data?.length ?? 0})</h1>
      <input className="field text-lg" placeholder="Search players" aria-label="Search players" value={query} onChange={(e) => setQuery(e.target.value)} />
      <p className="text-muted">Tap a player to fix their name or picture. New players are added at check-in.</p>
      {players.loading ? (
        <Spinner />
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {list.map((p) => (
            <li key={p.id}>
              <button className="w-full flex items-center gap-4 px-5 py-3 text-left active:bg-surface-2" onClick={() => setOpen(p)}>
                <Avatar player={p} className="h-11 w-11" />
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-lg font-bold">{p.display_name}</span>
                  <span className="block text-sm text-muted">{games.get(p.id) ? `${plural(games.get(p.id)!, 'game')} here` : 'No games yet'}</span>
                </span>
                <span className="text-felt font-bold">Edit</span>
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="p-6 text-muted">{query ? 'Nobody by that name.' : 'No players yet.'}</li>}
        </ul>
      )}
      <PlayerSheet
        player={open}
        onClose={() => setOpen(null)}
        onSaved={() => {
          setOpen(null);
          void players.refresh();
        }}
      />
    </div>
  );
}
