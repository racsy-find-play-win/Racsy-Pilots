/**
 * Old per-bar sites after the move to the shared site.
 *
 * Set RACSY_FORWARD_TO on an old bar's Netlify site to that bar's page on the shared site
 * (e.g. https://racsy.netlify.app/velvetbanjo) and the build writes a _redirects file that sends
 * every page there, keeping the rest of the address: /t/123 -> .../velvetbanjo/t/123?moved=1.
 * The shared site sees ?moved=1 and asks people to put the new link on their home screen.
 * It is a temporary redirect (302), so taking the setting off and redeploying undoes it.
 */
export function forwardRedirects(target: string | undefined): string | null {
  const raw = (target ?? '').trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`RACSY_FORWARD_TO must be a full https address, got "${raw}"`);
  }
  if (url.protocol !== 'https:' || url.search || url.hash || url.username || url.password) {
    throw new Error(`RACSY_FORWARD_TO must be a plain https address like https://racsy.netlify.app/velvetbanjo, got "${raw}"`);
  }
  const base = `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  return `# Written at build time from RACSY_FORWARD_TO (see src/forward.ts).\n/*  ${base}/:splat?moved=1  302!\n`;
}

const NOTE_KEY = 'racsy-moved-note';

/**
 * Shared site: notes that this visitor came from an old link (?moved=1) and takes the flag off the
 * address, so a page they save to the home screen is the clean new link.
 * Returns true while the note should show.
 */
export function takeMovedFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get('moved') === '1') {
      url.searchParams.delete('moved');
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
      if (window.localStorage.getItem(NOTE_KEY) !== 'done') window.localStorage.setItem(NOTE_KEY, 'show');
    }
    return window.localStorage.getItem(NOTE_KEY) === 'show';
  } catch {
    return false;
  }
}

export function dismissMovedNote() {
  try {
    window.localStorage.setItem(NOTE_KEY, 'done');
  } catch {
    /* private mode: the note just goes away for this visit */
  }
}
