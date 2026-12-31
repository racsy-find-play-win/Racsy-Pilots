import { Avatar } from '../components/Avatar';
import { Bracket } from '../components/Bracket';
import { QR } from '../components/QR';
import { ChampionCard } from '../components/TournamentBits';
import { ConnectionPill } from '../components/ui';
import { ZoomableFit } from '../components/ZoomableFit';
import type { BracketState } from '../engine';
import type { PublicPlayer } from '../shared/model';
import type { TvCommand } from '../shared/tvZoom';

/**
 * The bracket on the bar's TV, the same one for a night run from this site and one run from the
 * Racsy app: bracket on the left 80% (zoomable), a fixed panel on the right 20%.
 */
export function LiveBracket({
  state,
  name,
  players,
  url,
  subscribe,
}: {
  state: BracketState;
  name: (id: string | null | undefined) => string;
  players: Record<string, Pick<PublicPlayer, 'avatar'>>;
  /** Where the code in the corner leads. */
  url: string;
  /** Zoom commands from the host's device. */
  subscribe?: (cb: (cmd: TvCommand) => void) => () => void;
}) {
  return (
    <div className="flex-1 min-h-0 grid grid-cols-[minmax(0,4fr)_minmax(240px,1fr)]">
      <div className="relative min-h-0 min-w-0">
        {state.complete ? (
          <div className="h-full min-h-0 grid grid-cols-[minmax(0,1.1fr)_1fr] gap-6 p-6">
            <div className="flex items-center"><div className="w-full"><ChampionCard state={state} name={name} tv /></div></div>
            <ZoomableFit className="min-h-0 h-full" subscribe={subscribe}>
              <Bracket state={state} name={name} mode="tv" />
            </ZoomableFit>
          </div>
        ) : (
          <ZoomableFit
            className="min-h-0 h-full p-4 pb-12"
            maxScale={1.8}
            subscribe={subscribe}
            follow={{ selector: '[data-on-table]', key: state.onTable.join(',') }}
          >
            <Bracket state={state} name={name} mode="tv" />
          </ZoomableFit>
        )}
        <div className="absolute top-3 right-3">
          <ConnectionPill />
        </div>
      </div>
      {/* Bottom padding keeps the QR code clear of Netlify's corner badge. */}
      <aside className="min-h-0 border-l border-line p-[1.2vw] pb-24 flex flex-col gap-[1.6vh] overflow-hidden">
        {!state.complete && <OnTable state={state} name={name} players={players} />}
        {!state.complete && <UpNext state={state} name={name} />}
        <QrPanel url={url} compact={!state.complete && state.onTable.length > 1} />
      </aside>
    </div>
  );
}

/** Matches being played right now: names stacked with VS, with each player's picture. */
function OnTable({ state, name, players }: { state: BracketState; name: (id: string | null | undefined) => string; players: Record<string, Pick<PublicPlayer, 'avatar'>> }) {
  // With two or more tables going, everything shrinks a little so Up Next still fits.
  const compact = state.onTable.length > 1;
  const line = (id: string) => (
    <div className="flex items-center gap-3 min-w-0">
      <Avatar player={{ id, avatar: players[id]?.avatar }} className={compact ? 'h-[3.6vh] w-[3.6vh]' : 'h-[5.5vh] w-[5.5vh]'} />
      <span className={`min-w-0 font-black leading-tight [overflow-wrap:anywhere] ${compact ? 'text-[2.3vh]' : 'text-[3vh]'}`}>{name(id)}</span>
    </div>
  );
  return (
    <section data-section="ontable" className="shrink-0 space-y-[1vh]">
      <h2 className="text-[3vh] font-black uppercase tracking-widest text-felt">On Table</h2>
      {state.onTable.length === 0 ? (
        <p className="text-xl text-muted">Waiting on results</p>
      ) : (
        state.onTable.map((id) => {
          const [a, b] = state.matches[id].players as string[];
          return (
            <div key={id} className={`rounded-2xl border-2 border-felt/60 bg-felt/10 space-y-[0.5vh] ${compact ? 'px-[1.2vh] py-[0.8vh]' : 'p-[1.5vh]'}`}>
              {line(a)}
              <div className={`font-black text-faint ${compact ? 'pl-[calc(3.6vh+0.75rem)] text-[1.5vh]' : 'pl-[calc(5.5vh+0.75rem)] text-[2vh]'}`}>VS</div>
              {line(b)}
            </div>
          );
        })
      )}
    </section>
  );
}

/** The next matches in line: just "name vs name". */
function UpNext({ state, name }: { state: BracketState; name: (id: string | null | undefined) => string }) {
  // Fewer upcoming matches on shorter screens (a mirrored iPad) so nothing gets cut off.
  const room = state.onTable.length > 1 ? 1 : window.innerHeight < 900 ? 2 : 3;
  const ids = state.upNext.slice(0, room);
  if (!ids.length) return null;
  return (
    <section data-section="upnext" className="shrink-0 space-y-[1vh]">
      <h2 className="text-[2.4vh] font-black uppercase tracking-widest text-sky">Up Next</h2>
      {ids.map((id) => {
        const [a, b] = state.matches[id].players;
        return (
          <div key={id} className="rounded-xl border border-sky/40 bg-sky/10 px-4 py-[1.2vh] text-[2.4vh] font-black text-center leading-tight">
            {name(a)} <span className="text-faint">vs</span> {name(b)}
          </div>
        );
      })}
    </section>
  );
}

/** Bottom-right QR code to each player's own page (next match and stats). */
function QrPanel({ url, compact }: { url: string; compact?: boolean }) {
  return (
    <div className="mt-auto shrink-0 flex flex-col items-center gap-[1vh] rounded-2xl bg-surface-2 border border-line p-[1.5vh] text-center">
      <div className="text-[2.2vh] font-black uppercase tracking-wide text-ink">Scan to see your stats</div>
      <QR url={url} className={compact ? 'w-[12vh] h-[12vh]' : 'w-[17vh] h-[17vh]'} />
    </div>
  );
}
