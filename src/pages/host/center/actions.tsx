import { useConfirm, useToast } from '../../../components/ui';
import type { LiveTournament } from '../../../hooks/data';
import { useHostAction } from '../../../hooks/host';
import { plural } from '../../../shared/hostFlow';
import type { Tournament } from '../../../shared/model';
import { formatDate } from '../../../shared/util';

/** Deletes a night, after asking. Resolves to true once it's gone. */
export function useDeleteNight() {
  const { run } = useHostAction();
  const confirm = useConfirm();
  return async (t: Tournament, kind: 'cancel' | 'delete', players = 0): Promise<boolean> => {
    const started = t.status !== 'draft';
    const ok = await confirm({
      title: kind === 'cancel' ? 'Cancel tonight?' : `Delete ${formatDate(t.date, { weekday: 'short', month: 'short', day: 'numeric' })}?`,
      body: started
        ? 'Every result from this night comes off the history and the leaderboard. This can’t be undone.'
        : `Check-in closes${players ? ` and tonight’s list of ${plural(players, 'player')} is cleared` : ''}. Everyone stays in your player list.`,
      dismiss: 'Keep it',
      confirm: kind === 'cancel' ? 'Cancel tonight' : started ? 'Delete forever' : 'Delete',
      tone: 'danger',
    });
    if (!ok) return false;
    return (await run('deleteTournament', { id: t.id })) !== undefined;
  };
}

/** Undo the start: back to check-in with the same players, after saying what that erases. */
export function useReopenCheckIn() {
  const { run } = useHostAction();
  const confirm = useConfirm();
  const toast = useToast();
  return async (t: LiveTournament, refresh: () => Promise<void>): Promise<boolean> => {
    const events = t.bundle.events;
    const results = events.filter((e) => e.type === 'result').length;
    const left = events.filter((e) => e.type === 'withdraw').length;
    const lost = [results && plural(results, 'recorded result'), left && plural(left, 'player marked as gone', 'players marked as gone')].filter(Boolean).join(' and ');
    const ok = await confirm({
      title: 'Go back to check-in?',
      body: (
        <>
          <p>Everyone stays on tonight’s list. You make the bracket and start again.</p>
          {lost ? <p className="text-gold font-bold">This erases {lost}.</p> : <p>No results are recorded yet, so nothing is lost.</p>}
        </>
      ),
      dismiss: 'Keep playing',
      confirm: 'Go back to check-in',
      tone: 'danger',
    });
    if (!ok) return false;
    const res = await run('reopenRegistration', { tournamentId: t.bundle.tournament.id, expectedEvents: events.length }, { onStale: () => void refresh() });
    if (res === undefined) return false;
    await refresh();
    toast({ tone: 'info', text: 'Check-in is open again' });
    return true;
  };
}
