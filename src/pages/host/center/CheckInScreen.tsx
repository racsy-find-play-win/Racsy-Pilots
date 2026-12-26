import { useEffect, useMemo, useState } from 'react';
import { MAX_PLAYERS, MIN_PLAYERS } from '../../../engine';
import { Avatar } from '../../../components/Avatar';
import { FormatPicker, Modal, Stepper, useToast } from '../../../components/ui';
import { backend } from '../../../data';
import { useLive, type LiveTournament } from '../../../hooks/data';
import { useHostAction } from '../../../hooks/host';
import { useWakeLock } from '../../../hooks/wakeLock';
import { gamesPlayed, plural } from '../../../shared/hostFlow';
import type { BracketFormat } from '../../../engine';
import type { Player } from '../../../shared/model';
import { formatDate } from '../../../shared/util';
import { BRAND } from '../../../brand';
import type { useHostData } from '../HostTournament';
import { PlayerPicker } from '../PlayerPicker';
import { BackToCenter, BottomBar, TopRow } from './HostShell';
import { PlayerSheet } from './PlayerSheet';

type HostData = ReturnType<typeof useHostData>;

/** Check-in: past players on the left, tonight's players on the right. Paid players go in the bracket. */
export function CheckInScreen({ t, host, refresh }: { t: LiveTournament; host: HostData; refresh: () => Promise<void> }) {
  const { bundle, name } = t;
  const tour = bundle.tournament;
  const { run } = useHostAction();
  const adding = useHostAction();
  const toast = useToast();
  const [editing, setEditing] = useState<Player | null>(null);
  const [making, setMaking] = useState(false);
  // A tap on "Tap when paid" shows at once and is replaced by the saved value when it lands.
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const stats = useLive(() => backend.getStatsData(), null);
  const games = useMemo(() => (stats.data ? gamesPlayed(stats.data) : new Map<string, number>()), [stats.data]);
  useWakeLock();

  const n = bundle.entrants.length;
  const entered = useMemo(() => new Set(bundle.entrants.map((e) => e.player_id)), [bundle.entrants]);
  const byId = useMemo(() => new Map(host.players.map((p) => [p.id, p])), [host.players]);
  const isPaid = (e: { player_id: string; paid?: boolean }) => pending[e.player_id] ?? !!e.paid;
  const rows = [...bundle.entrants].sort((a, b) => Number(isPaid(a)) - Number(isPaid(b)) || a.created_at.localeCompare(b.created_at));
  const unpaid = rows.filter((e) => !isPaid(e));
  const paid = n - unpaid.length;

  // Players who check in from their phones may be new to the roster.
  const { reloadPlayers } = host;
  useEffect(() => {
    void reloadPlayers();
  }, [n, reloadPlayers]);

  const add = async (playerId: string) => {
    if ((await adding.run('addEntrant', { tournamentId: tour.id, playerId })) !== undefined) await refresh();
  };
  const remove = async (playerId: string) => {
    const who = name(playerId);
    if ((await run('removeEntrant', { tournamentId: tour.id, playerId })) === undefined) return;
    await refresh();
    toast({ tone: 'info', group: 'checkin', text: `${who} is off tonight’s list` });
  };
  const setPaid = async (playerId: string, value: boolean) => {
    if (pending[playerId] !== undefined) return;
    setPending((p) => ({ ...p, [playerId]: value }));
    const ok = await run('setPaid', { tournamentId: tour.id, playerId, paid: value });
    if (ok !== undefined) await refresh();
    setPending(({ [playerId]: _, ...rest }) => rest);
  };

  /** From the Make the bracket pop-up: everyone it lists as not paid, in one tap. */
  const setAllPaid = async () => {
    const ids = unpaid.map((e) => e.player_id);
    setPending((p) => ({ ...p, ...Object.fromEntries(ids.map((id) => [id, true])) }));
    const ok = await run('setPaidMany', { tournamentId: tour.id, playerIds: ids });
    if (ok !== undefined) await refresh();
    setPending((p) => Object.fromEntries(Object.entries(p).filter(([id]) => !ids.includes(id))));
  };

  const short = MIN_PLAYERS - n;
  return (
    <div className="space-y-4 pb-52 md:pb-40">
      <TopRow
        back={<BackToCenter />}
        right={
          <span className="text-muted text-right">
            {BRAND.bar} / {formatDate(tour.date, { weekday: 'short', month: 'short', day: 'numeric' })}
          </span>
        }
      />
      <h1 className="text-3xl font-black">Check-in</h1>
      <div className="grid gap-6 md:grid-cols-2 items-start">
        <section className="space-y-3">
          <h2 className="text-xl font-black">Add players</h2>
          <PlayerPicker
            players={host.players}
            entered={entered}
            onPick={add}
            onCreated={host.reloadPlayers}
            disabled={adding.busy || n >= MAX_PLAYERS}
            placeholder="Search past players or type a new name"
            games={games}
            listClass="max-h-[38dvh] md:max-h-[calc(100dvh-24rem)] bg-surface"
          />
        </section>
        <section className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-xl font-black">Tonight ({n})</h2>
            {n > 0 && (
              <span className="text-muted">
                {paid} in{unpaid.length > 0 && `, ${unpaid.length} not paid yet`}
              </span>
            )}
          </div>
          <ul className="card divide-y divide-line overflow-hidden">
            {n === 0 && <li className="p-5 text-muted">Nobody yet. Add players on this screen, or let them scan the code on the bar TV.</li>}
            {rows.map((e) => {
              const id = e.player_id;
              const inNow = isPaid(e);
              const p = byId.get(id);
              return (
                <li key={id} className="flex items-center gap-3 px-4 py-2.5">
                  <button className="flex flex-1 items-center gap-3 min-w-0 text-left active:opacity-60" onClick={() => p && setEditing(p)} disabled={!p} aria-label={`${name(id)}. Fix name or remove`}>
                    <Avatar player={{ id, avatar: bundle.players[id]?.avatar }} className="h-11 w-11" />
                    <span className="min-w-0">
                      <span className="block truncate text-lg font-bold leading-tight">{name(id)}</span>
                      <span className="block text-sm text-muted">{inNow ? 'In the bracket' : 'Not paid yet'}</span>
                    </span>
                  </button>
                  {inNow ? (
                    <button
                      className="shrink-0 min-h-11 rounded-full border-2 border-felt bg-felt/20 px-5 font-bold text-felt active:opacity-60"
                      onClick={() => void setPaid(id, false)}
                      aria-label={`${name(id)} is paid and in. Tap to change to not paid`}
                    >
                      In
                    </button>
                  ) : (
                    <>
                      <button className="txt-danger shrink-0" onClick={() => void remove(id)} aria-label={`Remove ${name(id)}`}>
                        Remove
                      </button>
                      <button
                        className="shrink-0 min-h-11 rounded-full border border-line bg-surface-3 px-4 font-bold active:bg-felt active:text-black"
                        onClick={() => void setPaid(id, true)}
                        aria-label={`Mark ${name(id)} paid`}
                      >
                        Tap when paid
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <BottomBar note={short > 0 ? `${short} more ${short === 1 ? 'player' : 'players'} to make the bracket` : undefined}>
        <button className="btn-primary btn-lg w-full" onClick={() => setMaking(true)} disabled={short > 0}>
          Make the bracket
        </button>
      </BottomBar>

      <Modal open={making} onClose={() => setMaking(false)} title="Make the bracket">
        {making && (
          <MakeBracket
            paid={paid}
            unpaid={unpaid.map((e) => name(e.player_id))}
            tables={tour.settings.tables}
            onClose={() => setMaking(false)}
            onAllPaid={setAllPaid}
            onMake={async (format, tables) => {
              if ((await run('makeBracket', { tournamentId: tour.id, format, tables })) === undefined) return;
              // The review screen takes over as soon as the night reloads.
              await refresh();
            }}
          />
        )}
      </Modal>
      <PlayerSheet
        player={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          void host.reloadPlayers();
          void refresh();
        }}
        onRemove={(id) => {
          setEditing(null);
          void remove(id);
        }}
      />
    </div>
  );
}

/** "Ana", "Ana and Ben", "Ana, Ben and Carlos", "Ana, Ben, Carlos and 4 more". */
export function nameList(names: string[], max = 4): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length > max) return `${names.slice(0, max - 1).join(', ')} and ${names.length - max + 1} more`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The two things that change from night to night, asked once. */
function MakeBracket({
  paid,
  unpaid,
  tables: startTables,
  onClose,
  onAllPaid,
  onMake,
}: {
  paid: number;
  unpaid: string[];
  tables: number;
  onClose: () => void;
  onAllPaid: () => Promise<void>;
  onMake: (format: BracketFormat, tables: number) => Promise<void>;
}) {
  const [format, setFormat] = useState<BracketFormat>('double');
  const [tables, setTables] = useState(startTables);
  const [busy, setBusy] = useState<'paid' | 'make' | null>(null);
  const [marked, setMarked] = useState(false);
  const short = MIN_PLAYERS - paid;
  return (
    <div className="space-y-5">
      <FormatPicker value={format} onChange={setFormat} />
      <div className="flex items-center justify-between gap-4">
        <span>
          <span className="block font-bold text-lg">Tables tonight</span>
          <span className="block text-muted">Games played at once</span>
        </span>
        <Stepper value={tables} min={1} max={8} onChange={setTables} />
      </div>
      {unpaid.length > 0 && (
        <div className="rounded-xl border border-gold/60 bg-gold/10 p-4 space-y-3">
          <div>
            <p className="font-bold text-gold">
              {nameList(unpaid)} {unpaid.length === 1 ? 'isn’t' : 'aren’t'} marked paid
            </p>
            <p className="text-muted">Anyone not marked paid is left out of the bracket.</p>
          </div>
          <button
            className="btn-secondary w-full"
            disabled={!!busy}
            onClick={async () => {
              setBusy('paid');
              await onAllPaid();
              setMarked(true);
              setBusy(null);
            }}
          >
            {unpaid.length === 1 ? `Mark ${unpaid[0]} as paid` : 'Mark everyone as paid'}
          </button>
        </div>
      )}
      {marked && unpaid.length === 0 && (
        <p role="status" className="rounded-xl border border-felt/60 bg-felt/10 px-4 py-3 font-bold text-felt">
          Everyone is marked paid.
        </p>
      )}
      <button
        className="btn-primary btn-lg w-full"
        disabled={!!busy || short > 0}
        onClick={async () => {
          setBusy('make');
          await onMake(format, tables);
          setBusy(null);
        }}
      >
        {busy === 'make' ? 'Making the bracket…' : short > 0 ? `${short} more paid to make the bracket` : `Make the bracket with ${plural(paid, 'player')}`}
      </button>
      <div className="flex justify-center">
        <button className="txt-btn" onClick={onClose} disabled={!!busy}>
          Not yet
        </button>
      </div>
    </div>
  );
}
