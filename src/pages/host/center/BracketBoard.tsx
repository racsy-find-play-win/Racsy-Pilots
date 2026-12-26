import { useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { SECOND_BRACKET } from '../../../brand';
import { sourceLabel } from '../../../components/Bracket';
import { ZoomableFit } from '../../../components/ZoomableFit';
import { BYE, type BracketState } from '../../../engine';
import { CARD_H, CARD_W, connectors, hidden, layoutBracket, TAG_H, type Placed } from './layout';

const SIDE = { W: 'border-l-felt', L: 'border-l-ember', GF: 'border-l-gold' } as const;

/**
 * The host's bracket: both sides in one window that moves like a map. Drag to move, pinch or use
 * the buttons to zoom, tap a game to open it. Without onGame it's view only.
 */
export function BracketBoard({
  state,
  name,
  onGame,
  className = '',
  title,
  preview,
}: {
  state: BracketState;
  name: (id: string | null | undefined) => string;
  onGame?: (matchId: string) => void;
  className?: string;
  /** Shown over the bracket in full screen. */
  title?: ReactNode;
  /** Not started yet: nothing is being played, so games only say which table goes first. */
  preview?: boolean;
}) {
  const [full, setFull] = useState(false);
  const board = (
    <ZoomableFit
      className="h-full w-full"
      maxScale={1.15}
      tappable
      follow={{ selector: '[data-playing]', key: state.onTable.join(','), min: 0.62 }}
      controls={(run) => (
        <>
          <RoundButton label="Zoom out" onClick={() => run({ kind: 'zoom', step: -1 })}>
            −
          </RoundButton>
          <RoundButton label="Fit the whole bracket" onClick={() => run({ kind: 'fit' })}>
            Fit
          </RoundButton>
          <RoundButton label="Zoom in" onClick={() => run({ kind: 'zoom', step: 1 })}>
            +
          </RoundButton>
          {!full && (
            <RoundButton label="Full screen" onClick={() => setFull(true)}>
              Full screen
            </RoundButton>
          )}
        </>
      )}
    >
      <Sheet state={state} name={name} onGame={onGame} preview={preview} />
    </ZoomableFit>
  );
  return (
    <>
      <div className={`rounded-2xl border border-line bg-bg overflow-hidden ${className}`}>{!full && board}</div>
      {full &&
        createPortal(
          // Under pop-ups (z-40), so a game still opens over the full-screen bracket.
          <div className="fixed inset-0 z-30 bg-bg flex flex-col" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
            <div className="flex items-center justify-between gap-4 safe-x border-b border-line">
              <span className="font-black truncate">{title}</span>
              <button className="txt-btn shrink-0" onClick={() => setFull(false)}>
                Exit full screen
              </button>
            </div>
            <div className="flex-1 min-h-0">{board}</div>
          </div>,
          document.body,
        )}
    </>
  );
}

function RoundButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="min-h-11 min-w-11 rounded-full border border-line bg-surface-3/95 px-3.5 font-bold active:opacity-60">
      {children}
    </button>
  );
}

/** The bracket itself at 100%, before zooming. */
export function Sheet({ state, name, onGame, preview }: { state: BracketState; name: (id: string | null | undefined) => string; onGame?: (id: string) => void; preview?: boolean }) {
  const { at, width, height, lTop } = useMemo(() => layoutBracket(state), [state]);
  const lines = useMemo(() => connectors(state, at), [state, at]);
  const PAD = 14;
  return (
    <div style={{ width: width + 2 * PAD, height: height + 2 * PAD, padding: PAD }}>
      <div className="relative" style={{ width, height }}>
        <svg width={width} height={height} className="absolute inset-0 text-line" aria-hidden>
          {lines.map((d, i) => (
            <path key={i} d={d} stroke="currentColor" strokeWidth={2} fill="none" />
          ))}
        </svg>
        {lTop !== null && (
          <>
            <Head top={0} tone="text-felt">
              Winners bracket
            </Head>
            <Head top={lTop} tone="text-ember">
              {SECOND_BRACKET}
            </Head>
          </>
        )}
        {[...at.values()]
          .filter((p) => !hidden(state, p.def))
          .map((p) => (
            <Game key={p.def.id} p={p} state={state} name={name} onGame={onGame} preview={preview} />
          ))}
      </div>
    </div>
  );
}

function Head({ top, tone, children }: { top: number; tone: string; children: ReactNode }) {
  return (
    <h3 className={`absolute left-0 text-sm font-black uppercase tracking-[0.12em] whitespace-nowrap ${tone}`} style={{ top }}>
      {children}
    </h3>
  );
}

/** What the host can do with a game: pick or change the winner, change the order, or mark someone as gone. */
export function openable(state: BracketState, id: string) {
  const m = state.matches[id];
  if (!m.active) return false;
  if (m.status === 'ready') return true;
  if (m.status === 'done') return m.kind === 'normal';
  // Waiting on the other player: the one who's there may have left.
  return m.players.some((p) => p && p !== BYE);
}

function Game({ p, state, name, onGame, preview }: { p: Placed; state: BracketState; name: (id: string | null | undefined) => string; onGame?: (id: string) => void; preview?: boolean }) {
  const m = state.matches[p.def.id];
  const onTable = m.table !== null && m.status === 'ready';
  const playing = onTable && !preview;
  const next = !preview && state.upNext[0] === m.id;
  const free = m.kind === 'bye';
  const tag = playing ? (
    <span className="text-felt">{state.settings.tables > 1 ? `Table ${m.table}, playing now` : 'Playing now'}</span>
  ) : onTable ? (
    <span className="text-sky">{state.settings.tables > 1 ? `First on table ${m.table}` : 'First game'}</span>
  ) : next ? (
    <span className="text-sky">Up next</span>
  ) : free ? (
    <span className="text-muted">Free pass</span>
  ) : m.kind === 'walkover' ? (
    <span className="text-muted">Didn’t show</span>
  ) : p.def.bracket === 'GF' ? (
    <span className="text-gold">{p.def.id === 'GF1' ? 'Grand final' : 'Grand final, last game'}</span>
  ) : state.structure.format === 'single' && p.def.round === state.structure.winnersRounds ? (
    <span className="text-gold">Final</span>
  ) : null;

  const row = (i: 0 | 1) => {
    const id = m.players[i];
    const won = m.status === 'done' && id !== BYE && m.winner === id;
    const lost = m.status === 'done' && m.loser === id;
    const gone = !!id && id !== BYE && state.players[id]?.withdrawn;
    return (
      <span
        className={`flex flex-1 min-h-0 items-center justify-between gap-1.5 px-2.5 ${i === 0 ? 'border-b border-line/70' : ''} ${
          won ? 'font-black text-ink' : lost ? 'text-muted' : id && id !== BYE ? 'font-semibold text-ink' : 'text-faint text-xs'
        }`}
      >
        <span className="truncate">{id === BYE ? 'Free pass' : id ? name(id) : sourceLabel(m.def.sources[i], state, name)}</span>
        {won && <span className="text-felt text-sm" aria-label="won">✓</span>}
        {gone && !won && <span className="text-danger text-[11px] font-bold">left</span>}
      </span>
    );
  };
  const open = !!onGame && openable(state, m.id);
  const Tag = open ? 'button' : 'div';
  return (
    <div className="absolute" style={{ left: p.x, top: p.y - TAG_H, width: CARD_W }}>
      <div className="truncate text-xs font-bold leading-none" style={{ height: TAG_H, paddingTop: 3 }}>
        {tag}
      </div>
      <Tag
        type={open ? 'button' : undefined}
        data-playing={playing ? m.table : undefined}
        data-match={m.id}
        onClick={open ? () => onGame!(m.id) : undefined}
        className={`flex w-full flex-col text-left text-[15px] rounded-lg border border-l-4 bg-surface-2 overflow-hidden ${SIDE[p.def.bracket]} ${
          playing ? 'border-felt outline-2 outline-felt' : next ? 'border-sky' : 'border-line'
        } ${free ? 'opacity-60' : ''} ${open ? 'active:bg-surface-3' : ''}`}
        style={{ height: CARD_H }}
      >
        {row(0)}
        {row(1)}
      </Tag>
    </div>
  );
}
