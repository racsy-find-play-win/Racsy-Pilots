import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Empty, Spinner } from '../../components/ui';
import { backend } from '../../data';
import { useTournament } from '../../hooks/data';
import type { Player } from '../../shared/model';
import { hostCenter } from '../../brand';
import { CheckInScreen } from './center/CheckInScreen';
import { LiveScreen } from './center/LiveScreen';
import { ReviewMatches } from './center/ReviewMatches';
import { Registration } from './Registration';
import { RunView } from './RunView';

/** The full player roster, for registration and late entry. */
export function useHostData() {
  const [players, setPlayers] = useState<Player[]>([]);
  const reloadPlayers = useCallback(async () => {
    try {
      setPlayers(await backend.host<Player[]>('hostPlayers'));
    } catch {
      // keep the last list
    }
  }, []);
  useEffect(() => {
    void reloadPlayers();
  }, [reloadPlayers]);
  return { players, reloadPlayers };
}

export function HostTournament() {
  const { id } = useParams();
  const { t, refresh } = useTournament(id);
  const host = useHostData();

  if (t === undefined) return <Spinner />;
  if (t === null)
    return (
      <Empty title="Tournament not found">
        <Link to="/host" className="btn-secondary mt-4">
          {hostCenter() ? 'Back to the control center' : 'Back to host dashboard'}
        </Link>
      </Empty>
    );
  const { status, settings } = t.bundle.tournament;
  // A bracket under review only fits the review screen, even if the bar was just switched back.
  if (status === 'draft' && settings.bracketMade) return <ReviewMatches t={t} refresh={refresh} />;
  if (hostCenter()) {
    return status === 'draft' ? <CheckInScreen t={t} host={host} refresh={refresh} /> : <LiveScreen t={t} host={host} refresh={refresh} />;
  }
  return status === 'draft' ? (
    <Registration t={t} host={host} refresh={refresh} />
  ) : (
    <RunView t={t} host={host} refresh={refresh} />
  );
}
