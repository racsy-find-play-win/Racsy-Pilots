import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { hostCenter, VENUE_SLUG } from './brand';
import { Layout } from './components/Layout';
import { ConfirmProvider, ToastProvider } from './components/ui';
import { ControlCenter } from './pages/host/center/ControlCenter';
import { HostShell } from './pages/host/center/HostShell';
import { PlayersScreen } from './pages/host/center/PlayersScreen';
import { HostGate } from './pages/host/HostGate';
import { HostHome } from './pages/host/HostHome';
import { HostPlayers } from './pages/host/HostPlayers';
import { HostTournament } from './pages/host/HostTournament';
import { CheckIn } from './pages/CheckIn';
import { FindName } from './pages/FindName';
import { History } from './pages/History';
import { Home } from './pages/Home';
import { Join } from './pages/Join';
import { Leaderboard } from './pages/Leaderboard';
import { AllBars } from './pages/AllBars';
import { NotFound } from './pages/NotFound';
import { PlayerPage } from './pages/PlayerView';
import { PlayerProfile } from './pages/PlayerProfile';
import { TournamentPage } from './pages/TournamentPage';
import { TvCurrent, TvPage } from './pages/TvPage';

export function App() {
  return (
    // Shared site: every page sits under the bar's slug (/velvetbanjo/host), so links stay unchanged.
    <BrowserRouter basename={VENUE_SLUG ? `/${VENUE_SLUG}` : undefined}>
      <ToastProvider>
        <ConfirmProvider>
          <Routes>
            <Route path="/tv" element={<TvCurrent />} />
            <Route path="/tv/:id" element={<TvPage />} />
            {hostCenter() && (
              <Route path="host" element={<HostShell />}>
                <Route index element={<ControlCenter />} />
                <Route path="players" element={<PlayersScreen />} />
                <Route path="t/:id" element={<HostTournament />} />
              </Route>
            )}
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="t/:id" element={<TournamentPage />} />
              <Route path="t/:id/find" element={<FindName />} />
              <Route path="t/:id/checkin" element={<CheckIn />} />
              <Route path="t/:id/p/:playerId" element={<PlayerPage />} />
              <Route path="join" element={<Join />} />
              <Route path="leaderboard" element={<Leaderboard />} />
              <Route path="all-bars" element={<AllBars />} />
              <Route path="history" element={<History />} />
              <Route path="players/:id" element={<PlayerProfile />} />
              {!hostCenter() && (
                <Route path="host" element={<HostGate />}>
                  <Route index element={<HostHome />} />
                  <Route path="players" element={<HostPlayers />} />
                  <Route path="t/:id" element={<HostTournament />} />
                </Route>
              )}
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </ConfirmProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
