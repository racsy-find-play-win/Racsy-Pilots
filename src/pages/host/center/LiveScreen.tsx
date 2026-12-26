import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BYE, canAddLateEntrant, type BracketState, type EngineEvent } from '../../../engine';
import { Avatar } from '../../../components/Avatar';
import { placements } from '../../../components/TournamentBits';
import { Modal, Stepper, useConfirm, useToast } from '../../../components/ui';
import type { LiveTournament } from '../../../hooks/data';
import { useHostAction } from '../../../hooks/host';
import { useWakeLock } from '../../../hooks/wakeLock';
import { plural } from '../../../shared/hostFlow';
import { engineSettings, type PublicPlayer } from '../../../shared/model';
import { formatDate, ordinal } from '../../../shared/util';
import { describeEvent } from '../describe';
import type { useHostData } from '../HostTournament';
import { PlayerPicker } from '../PlayerPicker';
import { useDeleteNight } from './actions';
import { BracketBoard } from './BracketBoard';
import { BackToCenter, TopRow } from './HostShell';

type HostData = ReturnType<typeof useHostData>;
/** Sideways, the bracket and the games window are the same height, so the page itself stays put. */
const PANEL_HEIGHT = 'lg:h-[calc(100dvh-13rem)] lg:min-h-96';
/** The games window: a fixed frame on an iPad. A phone has no room for one, so there only Up next scrolls by itself. */
const GAMES_WINDOW = 'md:rounded-2xl md:border md:border-line md:overflow-hidden md:max-h-[max(40dvh,20rem)] lg:max-h-none';
/** A list's heading stays at the top of the games window while its list scrolls under it. */
const STICKY_HEAD = 'md:sticky md:top-0 md:z-10 bg-bg py-2';
type Name = (id: string | null | undefined) => string;

/** One screen for the whole night: the bracket on the left, the live games and Up next on the right. */
export function LiveScreen({ t, host, refresh }: { t: LiveTournament; host: HostData; refresh: () => Promise<void> }) {
  const { bundle, state, name } = t;
  const tour = bundle.tournament;
  const events = bundle.events;
  const n = events.length;
  const { run, busy } = useHostAction();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const removeNight = useDeleteNight();
  const [params] = useSearchParams();
  const [game, setGame] = useState<string | null>(null);
  const [noShow, setNoShow] = useState<string | null>(null);
  const [late, setLate] = useState(false);
  const [tables, setTables] = useState(false);
  useWakeLock();

  if (!state) return null;
  const onStale = () => void refresh();
  const single = state.structure.format === 'single';

  /** Undo the newest thing. `known`: from the message right after it was recorded, so no question. */
  const undo = async (expected = n, known?: EngineEvent) => {
    const last = known ?? events[expected - 1];
    if (!last) return;
    const text = describeEvent(last, name, state);
    if (!known && !(await confirm({ title: 'Undo this?', body: <p>{text}</p>, confirm: 'Undo', dismiss: 'Keep it', tone: 'danger' }))) return;
    if ((await run('undo', { tournamentId: tour.id, expectedEvents: expected }, { onStale })) === undefined) return;
    await refresh();
    toast({ tone: 'info', group: 'result', text: `Undone: ${text}` });
  };

  /** Records one event, then says what happened with an Undo. */
  const act = async (action: 'recordResult' | 'queueMatch' | 'withdraw', payload: Record<string, unknown>, event: EngineEvent) => {
    const text = describeEvent(event, name, state);
    if ((await run(action, { tournamentId: tour.id, ...payload, expectedEvents: n }, { onStale })) === undefined) return;
    await refresh();
    toast({ tone: 'ok', group: 'result', text, action: { label: 'Undo', run: () => void undo(n + 1, event) } });
  };
  /** Every winner is confirmed before it's recorded, with the same words as the Racsy app. */
  const win = async (matchId: string, winner: string) => {
    const m = state.matches[matchId];
    const loser = m.players.find((p) => p !== winner);
    const then =
      m.def.bracket === 'GF' ? '' : m.def.bracket === 'W' && !single ? ` ${name(loser)} goes to the Second chance bracket.` : ` ${name(loser)} is out.`;
    const ok = await confirm({
      title: `${name(winner)} won?`,
      body: (
        <p>
          {name(winner)} beat {name(loser)}.{then} Players and the TV see it right away.
        </p>
      ),
      confirm: 'Yes, record it',
    });
    if (ok) await act('recordResult', { matchId, winner }, { type: 'result', matchId, winner });
  };
  const queue = (matchId: string, now: boolean) => act('queueMatch', { matchId, now }, { type: 'queue', matchId, now });

  const withdraw = async (id: string) => {
    const ok = await confirm({
      title: `${name(id)} isn’t playing?`,
      body: <p>Their opponents move on without playing. It doesn’t count as a win or a loss in anyone’s stats, and you can undo it.</p>,
      confirm: `${name(id)} is out`,
      dismiss: 'Keep playing',
      tone: 'danger',
    });
    if (!ok) return;
    setNoShow(null);
    setGame(null);
    await act('withdraw', { playerId: id }, { type: 'withdraw', player: id });
  };

  const changeWinner = async (matchId: string, winner: string) => {
    const preview = await run<{ dropped: EngineEvent[]; expectedEvents: number }>('previewCorrection', { tournamentId: tour.id, matchId, winner });
    if (!preview) return;
    // Only results matter here; dropped play-order picks aren't worth listing.
    const lost = preview.dropped.filter((e) => e.type !== 'queue');
    const ok = await confirm({
      title: `Change the winner to ${name(winner)}?`,
      confirm: 'Change result',
      dismiss: 'Keep it',
      tone: 'danger',
      body: lost.length ? (
        <>
          <p className="text-gold font-bold">This also erases {plural(lost.length, 'later result')}:</p>
          <ul className="list-disc pl-5">
            {lost.map((e, i) => (
              <li key={i}>{describeEvent(e, name, state)}</li>
            ))}
          </ul>
          <p>Record those games again after this.</p>
        </>
      ) : (
        <p>No later results change.</p>
      ),
    });
    if (!ok) return;
    const loser = state.matches[matchId].players.find((p) => p !== winner);
    if ((await run('correctResult', { tournamentId: tour.id, matchId, winner, expectedEvents: preview.expectedEvents }, { onStale })) === undefined) return;
    await refresh();
    setGame(null);
    toast({ tone: 'ok', group: 'result', text: `Changed: ${name(winner)} beat ${name(loser)}` });
  };

  const last = events[n - 1];

  return (
    <div className={`space-y-4 pb-24 ${state.complete ? '' : 'lg:pb-0'}`}>
      <TopRow
        back={<BackToCenter />}
        right={
          !state.complete && (
            <button className="txt-btn" onClick={() => setLate(true)}>
              + Add late check-in
            </button>
          )
        }
      />
      <div>
        <h1 className="text-3xl font-black">{state.complete ? formatDate(tour.date, { weekday: 'long', month: 'short', day: 'numeric' }) : 'Live tournament'}</h1>
        <p className="text-muted">
          {plural(bundle.entrants.length, 'player')} / {single ? 'Single' : 'Double'} elimination{state.complete ? ' / Finished' : ''}
        </p>
      </div>
      {state.complete && params.get('fix') && (
        <p role="status" className="rounded-xl border border-gold bg-gold/10 px-4 py-3 font-bold text-gold">
          Tap the game with the wrong winner to fix it.
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_21.5rem] items-start">
        <div className="space-y-2 min-w-0">
          <BracketBoard
            state={state}
            name={name}
            onGame={setGame}
            title={tour.name}
            className={`h-[62dvh] md:h-[42dvh] min-h-96 ${PANEL_HEIGHT}`}
          />
          <p className="text-sm text-muted">Tap a game to {state.complete ? 'change its result' : 'pick the winner or change a result'}. Drag to move, pinch to zoom.</p>
        </div>

        {/* On a phone or an upright iPad the live games come first. On an iPad they scroll in their own window. */}
        <section
          aria-label={state.complete ? 'Results' : 'Live games and Up next'}
          className={`order-first lg:order-none min-w-0 flex flex-col ${state.complete ? 'gap-5' : `${GAMES_WINDOW} ${PANEL_HEIGHT}`}`}
        >
          {state.complete ? (
            <Podium state={state} name={name} />
          ) : (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-1 items-start content-start md:flex-1 md:min-h-0 md:overflow-y-auto md:overscroll-contain md:px-3 md:pb-3">
              {/* Upright iPad: with nothing up next, the live games take the full width, side by side. */}
              <section className={`space-y-1 min-w-0 ${state.upNext.length ? '' : 'md:col-span-full'}`}>
                <div className={`flex items-center justify-between gap-3 ${STICKY_HEAD}`}>
                  <h2 className="text-xl font-black">Live ({state.onTable.length})</h2>
                  <button className="txt-btn" onClick={() => setTables(true)}>
                    Change tables
                  </button>
                </div>
                <div className={`grid gap-3 ${!state.upNext.length && state.onTable.length > 1 ? 'md:grid-cols-2 lg:grid-cols-1' : ''}`}>
                  {state.onTable.map((id) => (
                    <LiveGame key={id} id={id} state={state} name={name} players={bundle.players} busy={busy} onWin={win} onNoShow={() => setNoShow(id)} />
                  ))}
                </div>
                {state.onTable.length === 0 && <p className="text-muted">Waiting on results.</p>}
              </section>
              {state.upNext.length > 0 && (
                <section className="space-y-1 min-w-0">
                  <div className={`flex items-center min-h-15 ${STICKY_HEAD}`}>
                    <h2 className="text-xl font-black">Up next ({state.upNext.length})</h2>
                  </div>
                  <ul className="card divide-y divide-line overflow-hidden max-md:max-h-96 max-md:overflow-y-auto">
                    {state.upNext.map((id, i) => (
                      <li key={id} className="flex items-center gap-2 pl-4 pr-3">
                        <button className="flex-1 min-w-0 py-3 text-left font-bold leading-tight active:opacity-60" onClick={() => setGame(id)}>
                          {name(state.matches[id].players[0])} <span className="text-muted font-semibold">vs</span> {name(state.matches[id].players[1])}
                        </button>
                        <button className="txt-btn shrink-0 text-sm" disabled={busy} onClick={() => void queue(id, i === 0)}>
                          {i === 0 ? 'Play now' : 'Move up'}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
          {/* The last result stays under the lists, so Undo never scrolls away. */}
          {last && (
            <div
              className={`shrink-0 flex items-center justify-between gap-3 pl-4 pr-3 py-1 bg-surface-3 border-line rounded-2xl border ${
                state.complete ? '' : 'mt-5 md:mt-0 md:rounded-none md:border-0 md:border-t'
              }`}
            >
              <span className="min-w-0 font-bold [overflow-wrap:anywhere]">{describeEvent(last, name, state)}</span>
              <button className="txt-btn shrink-0" onClick={() => void undo()} disabled={busy}>
                Undo
              </button>
            </div>
          )}
        </section>
      </div>

      {state.complete && (
        <div className="flex justify-center border-t border-line pt-3">
          <button className="txt-danger" onClick={async () => (await removeNight(tour, 'delete')) && navigate('/host')}>
            Delete this night
          </button>
        </div>
      )}

      <GameSheet
        id={game}
        state={state}
        name={name}
        busy={busy}
        onClose={() => setGame(null)}
        onWin={(m, w) => {
          setGame(null);
          void win(m, w);
        }}
        onQueue={(m, now) => {
          setGame(null);
          void queue(m, now);
        }}
        onChange={changeWinner}
        onGone={withdraw}
      />
      <Modal open={!!noShow} onClose={() => setNoShow(null)} title="Who didn’t show up?">
        {noShow && (
          <div className="space-y-3">
            {(state.matches[noShow].players as string[]).map((p) => (
              <button key={p} className="btn-secondary btn-lg w-full" onClick={() => void withdraw(p)} disabled={busy}>
                {name(p)}
              </button>
            ))}
            <p className="text-muted">Running late? Tap “Play now” or “Move up” on another game, and this one waits.</p>
          </div>
        )}
      </Modal>
      <LateModal open={late} onClose={() => setLate(false)} t={t} host={host} refresh={refresh} />
      <Modal open={tables} onClose={() => setTables(false)} title="Tables tonight">
        <div className="flex items-center justify-between gap-4">
          <span className="text-muted">Games played at once</span>
          <Stepper
            value={tour.settings.tables}
            min={1}
            max={8}
            onChange={async (v) => {
              if (!busy && (await run('updateTournament', { id: tour.id, settings: { tables: v } })) !== undefined) await refresh();
            }}
          />
        </div>
        <button className="btn-primary btn-lg w-full mt-6" onClick={() => setTables(false)}>
          Done
        </button>
      </Modal>
    </div>
  );
}

/** A game being played: tap the winner. */
function LiveGame({
  id,
  state,
  name,
  players,
  busy,
  onWin,
  onNoShow,
}: {
  id: string;
  state: BracketState;
  name: Name;
  players: Record<string, PublicPlayer>;
  busy: boolean;
  onWin: (id: string, winner: string) => Promise<void>;
  onNoShow: () => void;
}) {
  const m = state.matches[id];
  return (
    <div className="rounded-2xl border-2 border-felt bg-surface p-4 space-y-3">
      <p className="text-center font-bold text-muted">{state.settings.tables > 1 ? `Table ${m.table}: tap the winner` : 'Tap the winner'}</p>
      {(m.players as string[]).map((p) => (
        <button
          key={p}
          className="w-full min-h-16 rounded-xl border border-line bg-surface-3 px-3 flex items-center gap-3 text-left disabled:opacity-50 active:bg-felt active:text-black"
          disabled={busy}
          onClick={() => void onWin(id, p)}
          aria-label={`${name(p)} wins`}
        >
          <Avatar player={{ id: p, avatar: players[p]?.avatar }} className="h-10 w-10" />
          <span className="min-w-0 text-xl font-black leading-tight [overflow-wrap:anywhere]">{name(p)}</span>
        </button>
      ))}
      <div className="flex justify-center -my-1">
        <button className="txt-btn" onClick={onNoShow} disabled={busy}>
          Someone didn’t show up
        </button>
      </div>
    </div>
  );
}

/** One game, opened from the bracket or Up next. */
function GameSheet({
  id,
  state,
  name,
  busy,
  onClose,
  onWin,
  onQueue,
  onChange,
  onGone,
}: {
  id: string | null;
  state: BracketState;
  name: Name;
  busy: boolean;
  onClose: () => void;
  onWin: (id: string, winner: string) => void;
  onQueue: (id: string, now: boolean) => void;
  onChange: (id: string, winner: string) => Promise<void>;
  onGone: (player: string) => Promise<void>;
}) {
  const m = id ? state.matches[id] : null;
  if (!m) return null;
  const here = m.players.filter((p): p is string => !!p && p !== BYE);
  const waiting = m.status === 'ready' && m.table === null;
  const gone = !state.complete && m.status !== 'done' ? here.filter((p) => !state.players[p]?.withdrawn) : [];
  return (
    <Modal open onClose={onClose} title={here.length === 2 ? `${name(here[0])} vs ${name(here[1])}` : `${name(here[0])}’s next game`}>
      <div className="space-y-4">
        {m.status === 'ready' && (
          <div className="space-y-3">
            <p className="text-muted">{waiting ? 'Already played? Tap the winner.' : 'Tap the winner.'}</p>
            {here.map((p) => (
              <button key={p} className="btn-secondary btn-lg w-full" onClick={() => onWin(m.id, p)} disabled={busy}>
                {name(p)}
              </button>
            ))}
          </div>
        )}
        {waiting && (
          <div className="flex flex-wrap gap-x-8 border-t border-line pt-2">
            <button className="txt-btn" onClick={() => onQueue(m.id, true)} disabled={busy}>
              Play now
            </button>
            {state.upNext[0] !== m.id && (
              <button className="txt-btn" onClick={() => onQueue(m.id, false)} disabled={busy}>
                Move up
              </button>
            )}
          </div>
        )}
        {m.status === 'pending' && <p className="text-muted">This game is waiting for its other player.</p>}
        {m.status === 'done' && m.winner && m.loser && m.loser !== BYE && (
          <>
            <p className="text-lg">
              <b className="text-felt">{name(m.winner)}</b> beat <b>{name(m.loser)}</b>.
            </p>
            <button className="btn-secondary btn-lg w-full" onClick={() => void onChange(m.id, m.loser as string)} disabled={busy}>
              {name(m.loser)} won
            </button>
            <p className="text-muted">Tap only if the winner is wrong. You’ll see what else changes first.</p>
          </>
        )}
        {gone.length > 0 && (
          <div className="border-t border-line pt-2 flex flex-col items-start">
            {gone.map((p) => (
              <button key={p} className="txt-danger" onClick={() => void onGone(p)} disabled={busy}>
                {name(p)} left or didn’t show up
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

/** A late player takes a free first-round spot. If none is left, say so instead of offering a list. */
function LateModal({ open, onClose, t, host, refresh }: { open: boolean; onClose: () => void; t: LiveTournament; host: HostData; refresh: () => Promise<void> }) {
  const { bundle } = t;
  const tour = bundle.tournament;
  const { run, busy } = useHostAction();
  const toast = useToast();
  const entered = useMemo(() => new Set(bundle.entrants.map((e) => e.player_id)), [bundle.entrants]);
  const blocked = useMemo(
    () =>
      open
        ? canAddLateEntrant(
            { seeds: [...bundle.entrants].sort((a, b) => a.seed - b.seed).map((e) => e.player_id), events: bundle.events, settings: engineSettings(tour.settings) },
            'late-player',
          )
        : null,
    [open, bundle, tour.settings],
  );
  return (
    <Modal open={open} onClose={onClose} title="Add late check-in">
      {blocked ? (
        <div className="space-y-4">
          <p className="text-lg font-bold">There’s no free spot left tonight.</p>
          <p className="text-muted">A late player needs a free pass that hasn’t been used yet. Adding someone now would change games already played.</p>
          <button className="btn-primary btn-lg w-full" onClick={onClose}>
            OK
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-muted">They take a free first-round spot. Collect their entry first.</p>
          <PlayerPicker
            players={host.players}
            entered={entered}
            onCreated={host.reloadPlayers}
            disabled={busy}
            placeholder="Search past players or type a new name"
            onPick={async (playerId) => {
              const res = await run('addEntrant', { tournamentId: tour.id, playerId, expectedEvents: bundle.events.length }, { onStale: () => void refresh() });
              if (res === undefined) return;
              await refresh();
              onClose();
              const who = host.players.find((p) => p.id === playerId)?.display_name ?? 'They';
              toast({ tone: 'ok', group: 'result', text: who === 'They' ? 'They’re in the bracket' : `${who} is in the bracket` });
            }}
          />
        </div>
      )}
    </Modal>
  );
}

/** The finished night: who won, and the places after them. */
function Podium({ state, name }: { state: BracketState; name: Name }) {
  return (
    <section className="rounded-2xl border-2 border-gold bg-surface p-5 space-y-4 md:col-span-full">
      <div>
        <p className="text-sm font-bold uppercase tracking-[0.15em] text-gold">Winner</p>
        <p className="text-3xl font-black [overflow-wrap:anywhere]">{name(state.champion)}</p>
      </div>
      <ol className="divide-y divide-line">
        {placements(state)
          .slice(1, 4)
          .map((p) => (
            <li key={p.id} className="flex items-baseline gap-3 py-2">
              <span className="w-10 shrink-0 font-black text-muted">{ordinal(p.place!)}</span>
              <span className="flex-1 min-w-0 truncate font-bold">{name(p.id)}</span>
              <span className="text-muted tabular-nums">
                {p.wins}-{p.playedLosses}
              </span>
            </li>
          ))}
      </ol>
    </section>
  );
}
