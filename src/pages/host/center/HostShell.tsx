import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ConnectionPill, DemoBanner, Logo, MovedNote } from '../../../components/ui';
import { BRAND } from '../../../brand';
import { HostGate } from '../HostGate';

/** Frame for the new host screens: no player menu, just this bar's look and the screen itself. */
export function HostShell() {
  return (
    <div className="min-h-dvh flex flex-col" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <DemoBanner />
      <MovedNote />
      <main className="flex-1 mx-auto w-full max-w-7xl safe-x">
        <HostGate signedOutHeader={<HostHeader />} />
      </main>
    </div>
  );
}

/** The bar's logo, with the way back to the player site (and sign out, once signed in). */
export function HostHeader({ onSignOut }: { onSignOut?: () => void }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 border-b border-line">
      <Link to="/host" aria-label={`${BRAND.bar} host control center`}>
        <Logo />
      </Link>
      <div className="flex items-center gap-6">
        <ConnectionPill />
        <Link to="/" className="txt-btn">
          Player site
        </Link>
        {onSignOut && (
          <button className="txt-btn text-muted" onClick={onSignOut}>
            Sign out
          </button>
        )}
      </div>
    </header>
  );
}

/** Top line of every screen inside a night: the way back on the left, one action on the right. */
export function TopRow({ back, right }: { back: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 pt-3">
      {back}
      <ConnectionPill />
      <div className="flex items-center gap-5">{right}</div>
    </div>
  );
}

export function BackToCenter() {
  return (
    <Link to="/host" className="txt-btn">
      ‹ Control center
    </Link>
  );
}

/** The one main button of a screen, always in reach at the bottom. */
export function BottomBar({ note, children }: { note?: ReactNode; children: ReactNode }) {
  return (
    // On phones Netlify's badge spans the bottom of the screen, so the bar's button sits above it.
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 backdrop-blur safe-x pt-3 pb-[max(5.5rem,env(safe-area-inset-bottom))] md:pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto max-w-3xl flex flex-col items-stretch gap-2 text-center">
        {note && <span className="text-muted">{note}</span>}
        {children}
      </div>
    </div>
  );
}
