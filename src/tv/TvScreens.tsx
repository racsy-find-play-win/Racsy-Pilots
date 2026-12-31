import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import './tv.css';
import { QR } from '../components/QR';
import { useWakeLock } from '../hooks/wakeLock';
import { todayAtBar } from '../shared/util';
import { BRAND, siteUrl } from '../brand';
import { clock, hasStarted, isOnTable, nextLabel, onTable, runnersUp, slotHint, tvPages, upNext, type TvBracket, type TvMatch, type TvNext, type TvNight, type TvPage } from './night';

/**
 * The screens a bar's TV goes through on a night run from the Racsy app:
 * sign-up (nothing on) > check-in > "almost ready" > live bracket > the winner > sign-up again.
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

const Racsy = ({ children }: { children: ReactNode }) => (
  <div className="tv-racsy">
    <img src="/icon-192.png" alt="" />
    <span>{children}</span>
  </div>
);

export function TvWaiting() {
  return (
    <Shell>
      <div className="tv-wait">
        <BarLogo />
      </div>
    </Shell>
  );
}

/** Nothing on: what this is, when it's next, and the code to sign up. */
export function TvOpening({ next, stale }: { next: TvNext | null; stale?: boolean }) {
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
                <b>{nextLabel(next, todayAtBar())}</b>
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
          <Racsy>Free on Racsy!</Racsy>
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

const PAGE_MS = 14_000;

/** Text that shrinks to fit its line instead of being cut off, down to `least` of its full size. */
function Fit({ children, least = 0.6 }: { children: string; least?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const size = () => {
      el.style.fontSize = '1em';
      const ratio = el.clientWidth / el.scrollWidth;
      if (ratio < 1) el.style.fontSize = `${Math.max(least, ratio * 0.98)}em`;
    };
    size();
    window.addEventListener('resize', size);
    return () => window.removeEventListener('resize', size);
  }, [children, least]);
  return (
    <span ref={ref} className="tv-fit">
      {children}
    </span>
  );
}

/** The live bracket, a page at a time when it doesn't fit, with who plays now and next always on. */
export function TvLive({ night, stale }: { night: TvNight; stale?: boolean }) {
  const b = night.bracket!;
  const names = useMemo(() => new Map(night.players.map((p) => [p.id, p.name])), [night.players]);
  const name = (id: string | null) => (id ? (names.get(id) ?? 'Player') : '');
  const pages = useMemo(() => tvPages(b), [b]);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTurn((t) => t + 1), PAGE_MS);
    return () => clearInterval(timer);
  }, []);
  const at = turn % pages.length;
  const page = pages[at];
  const now = onTable(b);
  const next = upNext(b).slice(0, now.length > 2 ? 1 : now.length > 1 ? 2 : 3);
  return (
    <Shell stale={stale}>
      <div className="tv-live">
        <header className="tv-head">
          <BarLogo small />
          <div>
            {pages.length === 1 && page.side === 'winners' && BRAND.event ? (
              <div className="tv-title event-title">{BRAND.event}</div>
            ) : (
              <div className={`tv-title ${page.side}`}>{page.title}</div>
            )}
            {pages.length > 1 && (
              <div className="tv-dots">
                {pages.map((p, i) => (
                  <i key={p.key} className={i === at ? 'on' : ''} />
                ))}
              </div>
            )}
          </div>
        </header>
        <Page key={page.key} page={page} b={b} name={name} />
        <aside className={`tv-side ${now.length > 1 ? 'busy' : ''}`}>
          <h2 className="now">Playing now</h2>
          {now.length === 0 && <div className="tv-next">Waiting for the next game</div>}
          {now.slice(0, 4).map((m) => (
            <div key={m.id} className="tv-now">
              {night.tables > 1 && <small>Table {m.table}</small>}
              <div><Fit>{name(m.a.playerId)}</Fit></div>
              <em>against</em>
              <div><Fit>{name(m.b.playerId)}</Fit></div>
            </div>
          ))}
          {next.length > 0 && <h2 className="next">Up next</h2>}
          {next.map((m) => (
            <div key={m.id} className="tv-next">
              <div><Fit>{name(m.a.playerId)}</Fit></div>
              <div className="vs">
                <em>vs</em>
                <Fit>{name(m.b.playerId)}</Fit>
              </div>
            </div>
          ))}
          {now.length < 3 && (
            <div className="tv-foot">
              <QR url={joinUrl()} className="tv-qr" />
              <span>New here? Scan to sign up on Racsy!</span>
            </div>
          )}
        </aside>
      </div>
    </Shell>
  );
}

function Page({ page, b, name }: { page: TvPage; b: TvBracket; name: (id: string | null) => string }) {
  const rows = Math.max(...page.columns.map((c) => c.matches.length));
  return (
    <div className={`tv-page ${rows <= 2 ? 'r2' : rows <= 4 ? 'r4' : ''}`}>
      {page.columns.map((c, ci) => {
        const after = page.columns[ci + 1]?.matches.length ?? 0;
        const before = page.columns[ci - 1]?.matches;
        return (
          <div key={c.name} className="tv-col">
            <h3>{c.name}</h3>
            <div className="tv-cells">
              {c.matches.map((m, i) => {
                const line = m.bye || !after ? '' : after === c.matches.length ? 'across' : i % 2 ? 'up' : 'down';
                const fed = before && before.length > c.matches.length && before.slice(i * 2, i * 2 + 2).some((x) => !x.bye);
                return (
                  <div key={m.id} className={`tv-cell ${line} ${fed ? 'in' : ''}`}>
                    {!m.bye && <Game m={m} b={b} name={name} />}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Game({ m, b, name }: { m: TvMatch; b: TvBracket; name: (id: string | null) => string }) {
  const row = (s: TvMatch['a']) => {
    if (!s.playerId) return <div className="tv-row hint"><Fit least={0.75}>{slotHint(b, s, name)}</Fit></div>;
    const cls = m.winner ? (m.winner === s.playerId ? 'won' : 'lost') : '';
    return <div className={`tv-row ${cls}`}><Fit>{name(s.playerId)}</Fit></div>;
  };
  return (
    <div className={`tv-game ${isOnTable(m) ? 'now' : ''}`}>
      {row(m.a)}
      {row(m.b)}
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
  if (night.status === 'play' && night.bracket && hasStarted(night.bracket)) return <TvLive night={night} stale={stale} />;
  return <TvCheckIn night={night} stale={stale} />;
}
