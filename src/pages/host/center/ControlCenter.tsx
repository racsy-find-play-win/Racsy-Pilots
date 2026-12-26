import { useContext, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Modal, Spinner } from '../../../components/ui';
import { backend, demoBackend } from '../../../data';
import type { BracketState } from '../../../engine';
import { useLive, useTournament } from '../../../hooks/data';
import { HostCtx, useHostAction } from '../../../hooks/host';
import { nightFacts, nightStep, plural, sortNights, STEPS, type NightStep } from '../../../shared/hostFlow';
import type { Tournament } from '../../../shared/model';
import { formatDate, todayAtBar } from '../../../shared/util';
import { BRAND, siteUrl } from '../../../brand';
import { ChangePinModal } from '../ChangePin';
import { DemoTools, LinkRequests } from '../HostHome';
import { useDeleteNight, useReopenCheckIn } from './actions';
import { HostHeader } from './HostShell';

const longDate = (d: string) => formatDate(d, { weekday: 'long', month: 'short', day: 'numeric' });
const shortDate = (d: string) => formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' });

/** /host: the host's home for the night. One main button, which always shows the next step. */
export function ControlCenter() {
  const { logout } = useContext(HostCtx);
  const navigate = useNavigate();
  const { run, busy } = useHostAction();
  const tournaments = useLive(() => backend.listTournaments(), '*');
  const stats = useLive(() => backend.getStatsData(), '*');
  const today = todayAtBar();
  const [changingPin, setChangingPin] = useState(false);

  const open = async () => {
    const t = await run<Tournament>(
      'createTournament',
      { date: today, onlyOne: true, settings: { format: 'double', grandFinalReset: true, randomSeeding: true } },
    );
    if (t) navigate(`/host/t/${t.id}`);
    else void tournaments.refresh();
  };

  const { tonight, unfinished, past } = sortNights(tournaments.data ?? [], today);
  const facts = stats.data ? nightFacts(stats.data) : null;

  return (
    <div className="pb-24">
      <HostHeader onSignOut={logout} />
      <div className="py-5 space-y-7">
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.15em] text-muted">Host control center</p>
          <h1 className="text-3xl md:text-4xl font-black mt-1">{longDate(today)}</h1>
        </div>

        {tournaments.loading ? (
          <Spinner />
        ) : tonight ? (
          <TonightCard key={tonight.id} t={tonight} refreshList={tournaments.refresh} openAnother={tonight.status === 'complete' && !unfinished.length ? open : undefined} busy={busy} />
        ) : unfinished.length ? (
          <UnfinishedCard t={unfinished[0]} refreshList={tournaments.refresh} />
        ) : (
          <Card tone="brand" label="Tonight" title={BRAND.event || BRAND.bar} body="Nothing is open yet. Open check-in when players start to arrive.">
            <Steps at={nightStep(null, null)} />
            <button className="btn-primary btn-lg w-full" onClick={open} disabled={busy}>
              Open check-in
            </button>
          </Card>
        )}

        <LinkRequests />

        <div className="grid gap-7 md:grid-cols-[minmax(0,5fr)_minmax(0,3fr)] items-start">
          <section>
            <h2 className="text-xl font-black mb-3">Past nights</h2>
            <ul className="card divide-y divide-line overflow-hidden">
              {[...unfinished, ...past.slice(0, 12)].map((t) => {
                const f = facts?.(t);
                const done = t.status === 'complete';
                return (
                  <li key={t.id}>
                    <Link to={`/host/t/${t.id}`} className="flex items-center justify-between gap-4 px-5 py-4 active:bg-surface-2">
                      <span className="min-w-0">
                        <span className="block text-lg font-bold">{shortDate(t.date)}</span>
                        <span className="block text-muted">
                          {!f
                            ? ' '
                            : done
                              ? `${plural(f.players, 'player')}.${f.winner ? ` Won by ${f.winner}` : ''}`
                              : t.status === 'live'
                                ? `${plural(f.players, 'player')}. ${plural(f.gamesLeft, 'game')} left to record`
                                : `${plural(f.players, 'player')}. Never started`}
                        </span>
                      </span>
                      {done ? <Chevron /> : <span className="shrink-0 rounded-full bg-gold text-black font-bold px-4 py-2">{t.status === 'live' ? 'Finish it' : 'Open or delete'}</span>}
                    </Link>
                  </li>
                );
              })}
              {!unfinished.length && !past.length && <li className="px-5 py-4 text-muted">Finished nights show up here.</li>}
            </ul>
          </section>
          <section>
            <h2 className="text-xl font-black mb-3">Your bar</h2>
            <ul className="card divide-y divide-line overflow-hidden">
              <li>
                <Link to="/host/players" className="flex items-center justify-between gap-4 px-5 py-4 active:bg-surface-2">
                  <span>
                    <span className="block text-lg font-bold">Players</span>
                    <span className="block text-muted">Fix a name or picture</span>
                  </span>
                  <Chevron />
                </Link>
              </li>
              <li>
                <Link to="/tv" className="flex items-center justify-between gap-4 px-5 py-4 active:bg-surface-2">
                  <span className="min-w-0">
                    <span className="block text-lg font-bold">Bar TV</span>
                    <span className="block text-muted [overflow-wrap:anywhere]">{siteUrl('/tv').replace(/^https?:\/\//, '')}</span>
                  </span>
                  <Chevron />
                </Link>
              </li>
              {backend.canChangePin && (
                <li>
                  <button className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left active:bg-surface-2" onClick={() => setChangingPin(true)}>
                    <span>
                      <span className="block text-lg font-bold">Host PIN</span>
                      <span className="block text-muted">Change the PIN hosts sign in with</span>
                    </span>
                    <Chevron />
                  </button>
                </li>
              )}
            </ul>
            {demoBackend && (
              <div className="card p-5 mt-4">
                <DemoTools />
              </div>
            )}
          </section>
        </div>
      </div>
      <ChangePinModal open={changingPin} onClose={() => setChangingPin(false)} />
    </div>
  );
}

function Chevron() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

function Card({ tone, label, title, body, children }: { tone: 'brand' | 'gold'; label: string; title: ReactNode; body: ReactNode; children: ReactNode }) {
  return (
    <section className={`rounded-3xl border-2 bg-surface p-5 md:p-7 space-y-5 ${tone === 'gold' ? 'border-gold' : 'border-brand'}`}>
      <div>
        <p className={`text-sm font-bold uppercase tracking-[0.15em] ${tone === 'gold' ? 'text-gold' : 'text-sky'}`}>{label}</p>
        <div className="mt-1 text-2xl md:text-3xl font-black [overflow-wrap:anywhere]">{title}</div>
        <p className="mt-1 text-lg text-muted">{body}</p>
      </div>
      {children}
    </section>
  );
}

/** Check-in, Bracket, Play, Finish: what's done, and where the night is now. */
export function Steps({ at }: { at: NightStep }) {
  return (
    <ol className="flex items-start sm:items-center gap-2 sm:gap-4" aria-label="Tonight's steps">
      {STEPS.map((s, i) => {
        const n = i + 1;
        const done = at.done || n < at.step;
        const now = !at.done && n === at.step;
        return (
          <li key={s} className={`flex items-center gap-2 sm:gap-4 ${i < STEPS.length - 1 ? 'flex-1' : ''}`} aria-current={now ? 'step' : undefined}>
            <span className="flex flex-col sm:flex-row items-center gap-1 sm:gap-2">
              <span
                className={`grid place-items-center h-8 w-8 shrink-0 rounded-full border-2 text-sm font-black ${
                  done ? 'bg-felt border-felt text-black' : now ? 'bg-primary-bg border-primary-bg text-primary-ink' : 'border-line text-muted'
                }`}
              >
                {done ? '✓' : n}
              </span>
              <span className={`text-xs sm:text-base ${done || now ? 'font-bold text-ink' : 'text-muted'}`}>{s}</span>
            </span>
            {i < STEPS.length - 1 && <span className={`hidden sm:block h-0.5 flex-1 ${done ? 'bg-felt' : 'bg-line'}`} aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}

/** Tonight: open for check-in, waiting on the bracket review, being played, or finished. */
function TonightCard({ t: row, refreshList, openAnother, busy }: { t: Tournament; refreshList: () => Promise<void>; openAnother?: () => void; busy: boolean }) {
  const { t, refresh } = useTournament(row.id);
  const [renaming, setRenaming] = useState(false);
  const removeNight = useDeleteNight();
  const reopen = useReopenCheckIn();
  const tour = t?.bundle.tournament ?? row;
  const state = t?.state ?? null;
  const at = nightStep(tour, state);
  const n = t?.bundle.entrants.length ?? 0;
  const paid = t?.bundle.entrants.filter((e) => e.paid).length ?? 0;

  if (tour.status === 'complete') {
    const games = state ? Object.values(state.matches).filter((m) => m.status === 'done' && m.kind === 'normal').length : 0;
    return (
      <Card
        tone="gold"
        label="Tonight is finished"
        title={t && state ? `${t.name(state.champion)} won` : tour.name}
        body={state ? `${plural(n, 'player')}, ${plural(games, 'game')}. Results are saved and on the leaderboard.` : 'Results are saved and on the leaderboard.'}
      >
        <Steps at={at} />
        <div className="flex flex-wrap gap-x-8">
          <Link to={`/host/t/${tour.id}`} className="txt-btn">
            See the bracket
          </Link>
          <Link to={`/host/t/${tour.id}?fix=1`} className="txt-btn">
            Fix a result
          </Link>
          {openAnother && (
            <button className="txt-btn" onClick={openAnother} disabled={busy}>
              Open another night
            </button>
          )}
        </div>
      </Card>
    );
  }

  const body = !t
    ? ' '
    : tour.status === 'live'
      ? `${plural(n, 'player')}. ${at.step === 4 ? 'One game left.' : `${plural(gamesLeft(state), 'game')} left.`}`
      : tour.settings.bracketMade
        ? `${plural(paid, 'player')}. Look over the first round, then start.`
        : n === 0
          ? 'Check-in is open. Players scan the code on the bar TV, or you add them.'
          : `Check-in is open. ${paid} in, ${n - paid} not paid yet.`;

  return (
    <Card
      tone="brand"
      label="Tonight"
      title={
        <button className="text-left font-black active:opacity-60" onClick={() => setRenaming(true)} aria-label={`${tour.name}. Tap to rename`}>
          {tour.name}
        </button>
      }
      body={body}
    >
      <Steps at={at} />
      <Link to={`/host/t/${tour.id}`} className={`${at.step === 4 ? 'btn-gold' : 'btn-primary'} btn-lg w-full`}>
        {at.button}
      </Link>
      {t && (
        <div className="flex justify-center -mb-2">
          {tour.status === 'live' ? (
            <button className="txt-danger" onClick={() => void reopen(t, refresh)}>
              Go back to check-in
            </button>
          ) : (
            <button className="txt-danger" onClick={async () => (await removeNight(tour, 'cancel', n)) && void refreshList()}>
              Cancel tonight
            </button>
          )}
        </div>
      )}
      <RenameModal
        open={renaming}
        onClose={() => setRenaming(false)}
        t={tour}
        onSaved={() => {
          setRenaming(false);
          void refresh();
          void refreshList();
        }}
      />
    </Card>
  );
}

/** Games still to play as the bracket stands (the grand final's second game only once it's needed). */
function gamesLeft(state: BracketState | null) {
  if (!state) return 0;
  return state.structure.matches.filter((d) => state.matches[d.id].active && state.matches[d.id].status !== 'done').length;
}

/** An older night was left open. Only one night can be open at a time, so it comes first. */
function UnfinishedCard({ t, refreshList }: { t: Tournament; refreshList: () => Promise<void> }) {
  const removeNight = useDeleteNight();
  const live = t.status === 'live';
  return (
    <Card
      tone="gold"
      label="Still open"
      title={longDate(t.date)}
      body={live ? 'This night has games left to record. Finish it, then you can open tonight.' : 'This night never started. Delete it, then you can open tonight.'}
    >
      <Steps at={nightStep(t, null)} />
      {live ? (
        <Link to={`/host/t/${t.id}`} className="btn-gold btn-lg w-full">
          Finish {shortDate(t.date)}
        </Link>
      ) : (
        <button className="btn-gold btn-lg w-full" onClick={async () => (await removeNight(t, 'delete')) && void refreshList()}>
          Delete {shortDate(t.date)}
        </button>
      )}
      <div className="flex justify-center -mb-2">
        {live ? (
          <button className="txt-danger" onClick={async () => (await removeNight(t, 'delete')) && void refreshList()}>
            Delete this night
          </button>
        ) : (
          <Link to={`/host/t/${t.id}`} className="txt-btn">
            Use it anyway
          </Link>
        )}
      </div>
    </Card>
  );
}

function RenameModal({ open, onClose, t, onSaved }: { open: boolean; onClose: () => void; t: Tournament; onSaved: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Name tonight">
      <RenameForm t={t} onSaved={onSaved} />
    </Modal>
  );
}

function RenameForm({ t, onSaved }: { t: Tournament; onSaved: () => void }) {
  const [name, setName] = useState(t.name);
  const { run, busy } = useHostAction();
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await run('updateTournament', { id: t.id, name })) !== undefined) onSaved();
      }}
    >
      <label className="block">
        <span className="label">Players and the TV see this name</span>
        <input className="field text-lg" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
      </label>
      <button className="btn-primary btn-lg w-full" disabled={busy || !name.trim()}>
        Save
      </button>
    </form>
  );
}
