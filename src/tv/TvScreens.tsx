import { useEffect, useMemo, useState, type ReactNode } from 'react';
import './tv.css';
import { QR } from '../components/QR';
import { useWakeLock } from '../hooks/wakeLock';
import { BRAND, siteUrl } from '../brand';
import { BYE } from '../engine';
import { defaultPreset } from '../shared/avatars';
import { toBracketState } from './appBracket';
import { LiveBracket } from './LiveBracket';
import { clock, hasStarted, nextLabel, runnersUp, slideFor, type TvNext, type TvNight } from './night';
import { useToday } from './useAppTv';

/**
 * The screens a bar's TV goes through on a night run from the Racsy app:
 * sign-up or the bar's own picture (nothing on) > check-in > "almost ready" > live bracket > the winner > sign-up again.
 * Nobody touches them: useAppTv says what's happening and TvCurrent (pages/TvPage.tsx) picks one.
 */

/** Where the code on the screen leads. With check-in open it carries tonight's code. */
const joinUrl = (code = '') => siteUrl(`/join${code ? `?code=${encodeURIComponent(code)}` : ''}`);

function Shell({ stale, children }: { stale?: boolean; children: ReactNode }) {
  useWakeLock();
  useEffect(() => {
    document.title = `${BRAND.event || BRAND.bar} · TV`;
  }, []);
  return (
    <div className="tv">
      <div className="tv-in">{children}</div>
      {stale && <div className="tv-note">Waiting for the Wi-Fi</div>}
    </div>
  );
}

/** The bar's own logo: a wide one, or a round badge with the bar's name beside it. */
function BarLogo({ small }: { small?: boolean }) {
  const l = BRAND.logo;
  const s = small ? ' small' : '';
  if (l.kind === 'wordmark') return <img className={`tv-logo${s}`} src={l.src} alt={l.alt} />;
  return (
    <div className={`tv-badge${s}`}>
      <img src={l.src} alt="" />
      <span>{l.wordmark}</span>
    </div>
  );
}

export function TvWaiting() {
  return (
    <Shell>
      <div className="tv-wait">
        <BarLogo />
      </div>
    </Shell>
  );
}

/** Nothing on: the bar's own picture on the days it has one, else what this is, when it's next, and the code to sign up. */
export function TvOpening({ next, stale }: { next: TvNext | null; stale?: boolean }) {
  const today = useToday();
  const slide = slideFor(BRAND.tvSlide, today);
  const [broken, setBroken] = useState<string | null>(null);
  if (slide && slide !== broken) {
    return (
      <Shell stale={stale}>
        <img className="tv-slide" src={slide} alt="" onError={() => setBroken(slide)} />
      </Shell>
    );
  }
  return (
    <Shell stale={stale}>
      <div className="tv-split">
        <div className="tv-left">
          <BarLogo />
          {BRAND.event && <div className="tv-event event-title">{BRAND.event}</div>}
          <div className="tv-when">
            Pool tournament
            {next && (
              <>
                <br />
                <b>{nextLabel(next, today)}</b>
              </>
            )}
          </div>
          <ol className="tv-steps">
            <li><i>1</i>Scan the code with your phone</li>
            <li><i>2</i>Sign up or log in</li>
            <li><i>3</i>Check in here on the night</li>
          </ol>
        </div>
        <div className="tv-scan">
          <h2>Scan to sign up</h2>
          <QR url={joinUrl()} className="tv-qr" />
          <div className="tv-racsy">
            <img src="/assets/racsy-icon.png" alt="" />
            <span>Free on Racsy</span>
          </div>
        </div>
      </div>
    </Shell>
  );
}

/** Check-in is open: the code, and everyone who's in so far. */
export function TvCheckIn({ night, stale }: { night: TvNight; stale?: boolean }) {
  const n = night.players.length;
  const size = n > 48 ? 2.5 : n > 32 ? 3 : n > 20 ? 3.6 : n > 10 ? 4.4 : 5.4;
  const almost = !!night.bracket;
  return (
    <Shell stale={stale}>
      <div className="tv-split">
        <div className="tv-left">
          <BarLogo small />
          <div className="tv-count">
            Checked in
            <span>{n}</span>
          </div>
          {n === 0 ? (
            <div className="tv-big">Be the first. We start at {clock(night.start)}.</div>
          ) : (
            <div className="tv-names" style={{ fontSize: `calc(var(--u) * ${size})` }}>
              {night.players.map((p) => (
                <span key={p.id}>{p.name}</span>
              ))}
            </div>
          )}
        </div>
        {almost ? (
          // The host is looking over the draw, and can still shuffle it: nobody sees it before the start.
          <div className="tv-scan">
            <h2>The bracket is almost ready</h2>
            <p style={{ marginTop: 'calc(var(--u) * 4)' }}>Just got here? Talk to the host.</p>
          </div>
        ) : (
          <div className="tv-scan">
            <h2>Scan to check in</h2>
            <QR url={joinUrl(night.code)} className="tv-qr" />
            {night.code && (
              <>
                <p>Check-in code</p>
                <div className="tv-code">{night.code}</div>
              </>
            )}
          </div>
        )}
      </div>
    </Shell>
  );
}

/** The live bracket: the same view as a night run from this site. */
export function TvLive({ night }: { night: TvNight }) {
  useWakeLock();
  useEffect(() => {
    document.title = `${BRAND.event || BRAND.bar} · TV`;
  }, []);
  const state = useMemo(() => toBracketState(night.bracket!, night.tables), [night.bracket, night.tables]);
  const names = useMemo(() => new Map(night.players.map((p) => [p.id, p.name])), [night.players]);
  // The app's own pictures are drawn differently, so each player gets one of this site's characters, always the same one.
  const players = useMemo(() => Object.fromEntries(night.players.map((p) => [p.id, { avatar: `px:${defaultPreset(p.name)}` }])), [night.players]);
  const name = (id: string | null | undefined) => (!id ? '' : id === BYE ? 'BYE' : (names.get(id) ?? 'Player'));
  return (
    <div className="h-dvh w-screen overflow-hidden bg-bg flex flex-col select-none">
      <LiveBracket state={state} name={name} players={players} url={joinUrl()} />
    </div>
  );
}

/** The night is over: the winner, for an hour. */
export function TvChampion({ night, stale }: { night: TvNight; stale?: boolean }) {
  const who = night.champion ?? '';
  const names = new Map(night.players.map((p) => [p.id, p.name]));
  const rest = night.bracket ? runnersUp(night.bracket).map((id) => (id ? names.get(id) : undefined)) : [];
  return (
    <Shell stale={stale}>
      <div className="tv-champ">
        <BarLogo />
        <h1>Tonight's champion</h1>
        <div className="name" style={{ fontSize: `calc(var(--u) * ${who.length > 16 ? 13 : who.length > 10 ? 18 : 24})` }}>
          {who}
        </div>
        <ul>
          {rest.map((n, i) => n && <li key={n}><em>{i === 0 ? '2nd' : '3rd'}</em>{n}</li>)}
        </ul>
      </div>
    </Shell>
  );
}

/** The right screen for a night from the app. */
export function TvAppNight({ night, stale }: { night: TvNight; stale?: boolean }) {
  if (night.status === 'complete') return <TvChampion night={night} stale={stale} />;
  if (night.status === 'play' && night.bracket && hasStarted(night.bracket)) return <TvLive night={night} />;
  return <TvCheckIn night={night} stale={stale} />;
}
