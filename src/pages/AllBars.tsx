import { useMemo, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { Empty, Modal, Spinner, useToast } from '../components/ui';
import { backend } from '../data';
import { useLive } from '../hooks/data';
import { MIN_GAMES_FOR_WIN_PCT, groupPeople, rankPeople, winPct, type AllBarsData, type AllBarsMetric } from '../shared/allBars';

/** Racsy Pilots: one leaderboard across every pilot bar. */
export function AllBars() {
  const data = useLive(() => backend.getAllBars(), null);
  const [metric, setMetric] = useState<AllBarsMetric>('titles');
  const [linking, setLinking] = useState(false);
  const d = data.data;

  const people = useMemo(() => (d ? rankPeople(groupPeople(d.rows, d.venues.map((v) => v.schema_name)), metric) : []), [d, metric]);
  const venueName = (id: string) => d?.venues.find((v) => v.schema_name === id)?.name ?? id;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black">All bars</h1>
          <p className="text-muted">{d ? `Every Racsy pilot bar: ${d.venues.map((v) => v.name).join(' · ')}` : 'Every Racsy pilot bar'}</p>
        </div>
        <div role="radiogroup" aria-label="Rank by" className="flex gap-1 rounded-2xl bg-surface p-1 border border-line">
          {(
            [
              ['titles', 'Tournaments Won'],
              ['winPct', 'Win %'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              role="radio"
              aria-checked={metric === key}
              className={`rounded-xl px-4 min-h-11 font-bold whitespace-nowrap ${metric === key ? 'bg-surface-3' : 'text-muted'}`}
              onClick={() => setMetric(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {data.error && !d ? (
        <Empty title="Couldn't load the all-bars leaderboard">{data.error.message}</Empty>
      ) : !d ? (
        <Spinner />
      ) : people.length === 0 ? (
        <Empty title="No finished tournaments yet" />
      ) : (
        <ol className="card divide-y divide-line/60">
          {people.map((p) => {
            const value = metric === 'titles' ? String(p.titles) : p.rank ? `${Math.round(winPct(p) * 100)}%` : '–';
            const detail =
              metric === 'titles'
                ? `${p.tournaments} played`
                : p.rank
                  ? `${p.gamesWon} of ${p.gamesPlayed} games`
                  : `needs ${MIN_GAMES_FOR_WIN_PCT - p.gamesPlayed} more game${MIN_GAMES_FOR_WIN_PCT - p.gamesPlayed === 1 ? '' : 's'}`;
            return (
              <li key={p.key} className="flex items-center gap-3 p-3">
                <span className="w-8 text-center font-black text-muted tabular-nums">{p.rank || ''}</span>
                <Avatar player={{ id: p.records[0].player_id, avatar: p.avatar }} className="h-10 w-10" />
                <div className="min-w-0 flex-1">
                  <div className="font-bold truncate">{p.name}</div>
                  <div className="flex flex-wrap gap-1 mt-0.5">
                    {p.venues.map((v) => (
                      <span key={v} className={`chip text-xs ${v === d.here ? 'bg-surface-3 text-ink' : 'bg-surface-2 text-muted'}`}>
                        {venueName(v)}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="text-right">
                  <div className={`text-2xl font-black tabular-nums ${metric === 'titles' ? 'text-gold' : p.rank ? '' : 'text-faint'}`}>{value}</div>
                  <div className="text-xs text-muted">{detail}</div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {d && d.venues.length > 1 && (
        <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted">Play at more than one bar? Combine your records into one spot on this board.</p>
          <button className="btn-primary" onClick={() => setLinking(true)}>
            Link my other bar
          </button>
        </div>
      )}
      <p className="text-xs text-faint">
        Tournaments Won counts 1st-place finishes. Win % is games won out of games played, ranked once you've played {MIN_GAMES_FOR_WIN_PCT} games; byes and forfeits don't count. Each bar keeps its own leaderboard too.
      </p>
      {d && <LinkModal open={linking} onClose={() => setLinking(false)} data={d} />}
    </div>
  );
}

function LinkModal({ open, onClose, data }: { open: boolean; onClose: () => void; data: AllBarsData }) {
  const toast = useToast();
  const others = data.venues.filter((v) => v.schema_name !== data.here);
  const [me, setMe] = useState('');
  const [venue, setVenue] = useState(others[0]?.schema_name ?? '');
  const [them, setThem] = useState('');
  const [busy, setBusy] = useState(false);
  const here = data.venues.find((v) => v.schema_name === data.here);
  const namesAt = (v: string) => data.rows.filter((r) => r.venue === v).sort((a, b) => a.display_name.localeCompare(b.display_name));

  const submit = async () => {
    setBusy(true);
    try {
      await backend.requestLink({ fromPlayer: me, toVenue: venue, toPlayer: them });
      toast({ tone: 'ok', text: 'Sent. A host will confirm it, then your records combine.' });
      onClose();
      setMe('');
      setThem('');
    } catch (e) {
      toast({ tone: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Link my other bar">
      <div className="space-y-4">
        <label className="block">
          <span className="label">Your name at {here?.name ?? 'this bar'}</span>
          <select className="field" value={me} onChange={(e) => setMe(e.target.value)}>
            <option value="">Choose your name</option>
            {namesAt(data.here).map((r) => (
              <option key={r.player_id} value={r.player_id}>
                {r.display_name}
              </option>
            ))}
          </select>
        </label>
        {others.length > 1 && (
          <label className="block">
            <span className="label">Other bar</span>
            <select className="field" value={venue} onChange={(e) => { setVenue(e.target.value); setThem(''); }}>
              {others.map((v) => (
                <option key={v.schema_name} value={v.schema_name}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className="label">Your name at {data.venues.find((v) => v.schema_name === venue)?.name ?? 'the other bar'}</span>
          <select className="field" value={them} onChange={(e) => setThem(e.target.value)}>
            <option value="">Choose your name</option>
            {namesAt(venue).map((r) => (
              <option key={r.player_id} value={r.player_id}>
                {r.display_name}
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm text-muted">A host checks it's really you before your records combine.</p>
        <button className="btn-primary w-full" disabled={!me || !them || busy} onClick={submit}>
          {busy ? 'Sending…' : 'Send to the host'}
        </button>
      </div>
    </Modal>
  );
}
