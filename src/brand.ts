import { BRANDS, resolveBrandId, secondBracketTitle, type Brand } from './brands';

/**
 * This site's bar.
 *
 * Old layout (one Netlify site per bar): the website reads VITE_BRAND at build time; Netlify
 * functions read it at run time. Blank means Charlie's, which keeps the original site working.
 *
 * Shared layout (VITE_RACSY_SHARED=1, one site for every bar): the bar is the first part of the
 * address, e.g. /velvetbanjo/host. Its profile starts from src/brands.ts when the bar is listed
 * there, and the venue row in the database fills in the rest at start-up (applyBranding).
 */
const env = (import.meta as { env?: Record<string, string | undefined> }).env;
const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
const raw = env?.VITE_BRAND ?? proc?.env?.VITE_BRAND;

/** True on the one shared site, where the bar comes from the address. */
export const SHARED = (env?.VITE_RACSY_SHARED ?? '').trim() === '1';

function slugFromPath(): string | null {
  const first = (globalThis as { location?: { pathname?: string } }).location?.pathname?.split('/').filter(Boolean)[0];
  const slug = (first ?? '').toLowerCase();
  return /^[a-z0-9-]{2,40}$/.test(slug) ? slug : null;
}

/** Shared site: the bar's slug from the address ("velvetbanjo"), or null on the bar list page. */
export const VENUE_SLUG: string | null = SHARED ? slugFromPath() : null;

/**
 * Full web address of a page of this bar, for QR codes and links copied off the site
 * (React Router's links add the bar's slug by themselves; these don't).
 * siteUrl('/tv') -> https://racsy.example/velvetbanjo/tv on the shared site, /tv on an old one.
 */
export function siteUrl(path: string): string {
  const origin = (globalThis as { location?: { origin?: string } }).location?.origin ?? '';
  return `${origin}${VENUE_SLUG ? `/${VENUE_SLUG}` : ''}${path}`;
}

/** The address path of a page of this bar, as people type it: sitePath('/tv') -> /velvetbanjo/tv (or /tv on an old site). */
export function sitePath(path: string): string {
  return `${VENUE_SLUG ? `/${VENUE_SLUG}` : ''}${path}`;
}

/** A setup mistake in VITE_BRAND (the app shows it instead of running), or null. */
export let BRAND_PROBLEM: string | null = null;
let id = 'charlies';
if (VENUE_SLUG) {
  if (VENUE_SLUG in BRANDS) id = VENUE_SLUG;
} else if (!SHARED) {
  try {
    id = resolveBrandId(raw);
  } catch (e) {
    BRAND_PROBLEM = (e as Error).message;
  }
}

/** A copy, so the shared site can fill it in from the database without touching BRANDS. */
export const BRAND: Brand = structuredClone(BRANDS[id]);
// Local work without a database: VITE_HOST_FLOW=center npm run dev
if (env?.VITE_HOST_FLOW === 'center') BRAND.hostFlow = 'center';

/** "Losers Bracket" / "Redemption Bracket" */
export let SECOND_BRACKET = '';

/** True when this bar uses the new host screens (one control center). */
export const hostCenter = () => BRAND.hostFlow === 'center';

function derive() {
  // The new host screens use the Racsy app's wording.
  if (hostCenter()) BRAND.secondBracket = 'Second chance';
  SECOND_BRACKET = secondBracketTitle(BRAND);
}
derive();

/**
 * Shared site: lays the venue row's branding over the starting profile. Call it before the app
 * renders. Colors are merged one by one; the bar's id and photo folder always come from the row.
 */
export function applyBranding(branding: unknown, venue: { slug: string; name: string; storagePrefix: string }) {
  const b = (branding && typeof branding === 'object' ? branding : {}) as Partial<Brand>;
  if (!(venue.slug in BRANDS)) {
    Object.assign(BRAND, { bar: venue.name, appName: venue.name, appShortName: venue.name, event: '', eventShort: venue.name });
  }
  for (const [key, value] of Object.entries(b)) {
    if (value === undefined || value === null) continue;
    if (key === 'colors' && typeof value === 'object') Object.assign(BRAND.colors, value);
    else (BRAND as unknown as Record<string, unknown>)[key] = value;
  }
  BRAND.id = venue.slug;
  BRAND.storagePrefix = venue.storagePrefix;
  derive();
}
