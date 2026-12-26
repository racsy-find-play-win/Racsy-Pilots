import { useMemo, useState } from 'react';
import { computeBracket, nextPowerOfTwo, seedOrder } from '../../../engine';
import { useToast } from '../../../components/ui';
import type { LiveTournament } from '../../../hooks/data';
import { useHostAction } from '../../../hooks/host';
import { useWakeLock } from '../../../hooks/wakeLock';
import { plural } from '../../../shared/hostFlow';
import { engineSettings } from '../../../shared/model';
import { shuffle } from '../../../shared/util';
import { BracketBoard } from './BracketBoard';
import { BottomBar, TopRow } from './HostShell';

/** A new random order that's never the same as the one on screen. */
export function reshuffle(ids: string[], draw: <T>(items: T[]) => T[] = shuffle): string[] {
  for (let i = 0; i < 20; i++) {
    const next = draw(ids);
    if (next.some((id, k) => id !== ids[k])) return next;
  }
  return [...ids].reverse();
}

/**
 * Between check-in and the start: the host looks over the first round, swaps players, or draws
 * again as often as they like. Players and the TV don't see any of it until Start tournament.
 */
export function ReviewMatches({ t, refresh }: { t: LiveTournament; refresh: () => Promise<void> }) {
  const { bundle, name } = t;
  const tour = bundle.tournament;
  const { run, busy } = useHostAction();
  const toast = useToast();
  const [picked, setPicked] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  // The draws before each change, newest last, for Undo last change.
  const [history, setHistory] = useState<string[][]>([]);
  // The order just asked for, shown at once and dropped when the saved one arrives.
  const [ahead, setAhead] = useState<string[] | null>(null);
  useWakeLock();

  const sorted = useMemo(() => [...bundle.entrants].sort((a, b) => a.seed - b.seed), [bundle.entrants]);
  const unpaid = sorted.filter((e) => !e.paid).map((e) => e.player_id);
  const saved = sorted.filter((e) => e.paid).map((e) => e.player_id);
  const ids = ahead ?? saved;
  const size = nextPowerOfTwo(ids.length);
  const order = seedOrder(size);
  const matches = Array.from({ length: size / 2 }, (_, i) => [order[2 * i], order[2 * i + 1]]);
  const state = useMemo(
    () => (ids.length >= 2 ? computeBracket({ seeds: ids, events: [], settings: engineSettings(tour.settings) }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ids.join(), tour.settings],
  );

  const save = async (next: string[], undoing = false) => {
    if (busy) return;
    const before = ids;
    setPicked(null);
    setAhead(next);
    const ok = await run('setSeeds', { tournamentId: tour.id, playerIds: [...next, ...unpaid] });
    if (ok !== undefined) setHistory((h) => (undoing ? h.slice(0, -1) : [...h, before]));
    await refresh();
    setAhead(null);
  };
  const tap = (id: string) => {
    if (busy) return;
    if (!picked) return setPicked(id);
    if (picked === id) return setPicked(null);
    const next = [...ids];
    const a = next.indexOf(picked);
    const b = next.indexOf(id);
    [next[a], next[b]] = [next[b], next[a]];
    void save(next);
  };

  const start = async () => {
    if ((await run('startTournament', { tournamentId: tour.id })) === undefined) return void refresh();
    await refresh();
    toast({ tone: 'ok', text: 'Tournament started. The bracket is on the TV and players’ phones.' });
  };

  const slot = (seed: number) => {
    const id = ids[seed - 1];
    if (!id) return <div className="min-h-13 rounded-xl border border-dashed border-line px-4 flex items-center text-muted">Free pass to round 2</div>;
    const on = picked === id;
    return (
      <button
        type="button"
        onClick={() => tap(id)}
        aria-pressed={on}
        className={`w-full min-h-13 rounded-xl border-2 px-4 flex items-center justify-between gap-2 text-left text-lg font-bold transition ${
          on ? 'border-gold bg-gold text-black' : picked ? 'border-sky/60 bg-surface-3' : 'border-line bg-surface-3'
        }`}
      >
        <span className="truncate">{name(id)}</span>
        {on && <span className="text-sm">Picked</span>}
      </button>
    );
  };

  return (
    <div className="space-y-4 pb-44 md:pb-32">
      <TopRow
        back={
          <button
            className="txt-btn"
            disabled={busy}
            onClick={async () => {
              if ((await run('backToCheckIn', { tournamentId: tour.id })) !== undefined) await refresh();
            }}
          >
            ‹ Back to check-in
          </button>
        }
        right={
          <button className="txt-btn" onClick={() => setWhole((v) => !v)}>
            {whole ? 'See the first round' : 'See the full bracket'}
          </button>
        }
      />
      <div>
        <h1 className="text-3xl font-black">Review the matches</h1>
        <p className="text-muted">
          {plural(ids.length, 'player')} / {tour.settings.format === 'single' ? 'Single' : 'Double'} elimination / {plural(tour.settings.tables, 'table')} / Not started
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_17rem] items-start">
        <aside className="card p-5 md:order-last space-y-3">
          <h2 className="text-xl font-black">Random draw</h2>
          <button className="btn-primary btn-lg w-full" onClick={() => void save(reshuffle(ids))} disabled={busy}>
            Shuffle again
          </button>
          <p className="text-muted">A new random draw each tap. Shuffle as often as you like.</p>
          <button className="txt-btn" onClick={() => void save(history[history.length - 1], true)} disabled={busy || !history.length}>
            Undo last change
          </button>
          <div className="hidden md:block border-t border-line pt-4">
            <h3 className="font-black text-lg">Swap two players</h3>
            <p className="text-muted">Tap one name, then another. They trade places.</p>
          </div>
          <div className="hidden md:block border-t border-line pt-4">
            <h3 className="font-black text-lg">Only you see this</h3>
            <p className="text-muted">Players and the TV get the bracket when you start.</p>
          </div>
        </aside>
        {whole && state ? (
          <BracketBoard state={state} name={name} title="The full bracket" preview className="h-[60dvh] md:h-[calc(100dvh-19rem)] min-h-80" />
        ) : (
          <section className="space-y-4">
            <p
              role="status"
              className={`rounded-xl border px-4 py-3 font-bold ${picked ? 'border-gold bg-gold/10 text-gold' : 'border-line bg-surface text-muted'}`}
            >
              {picked ? `${name(picked)} is picked. Tap the player to swap with.` : 'Tap a name to swap that player with someone.'}
            </p>
            <ol className="grid gap-4 sm:grid-cols-2">
              {matches.map(([a, b], i) => (
                <li key={i} className="card p-4">
                  <p className="mb-2 text-sm font-bold text-muted">Round 1 / Match {i + 1}</p>
                  {slot(a)}
                  <p className="py-0.5 text-center text-sm font-bold text-muted">vs</p>
                  {slot(b)}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>

      <BottomBar>
        <button className="btn-gold btn-lg w-full" onClick={() => void start()} disabled={busy}>
          Start tournament
        </button>
      </BottomBar>
    </div>
  );
}
