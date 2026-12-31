/**
 * Racsy! Pilots: one app, one profile per bar. A Netlify site picks its bar with VITE_BRAND
 * (blank = charlies) and its database schema with VITE_SUPABASE_SCHEMA. To add a venue: add a
 * profile here, its logos to public/assets, its icons to brands/<id>/, then create its schema
 * with supabase/venue_schema.sql.
 *
 * Plain data only: this file is read by the website, the Netlify functions and vite.config.ts.
 */
export type BracketFormat = 'double' | 'single';

export type BrandLogo =
  /** A wide logo image, optionally with a hashtag image to its right (Charlie's). */
  | { kind: 'wordmark'; src: string; alt: string; hashtag?: { src: string; alt: string } }
  /** A round badge image with the bar's name set in type beside it (BUDDIES). */
  | { kind: 'badge'; src: string; alt: string; wordmark: string };

export interface Brand {
  id: string;
  bar: string;
  city: string;
  event: string;
  /** Short label used in tournament names: "<eventShort> · Dec 4". */
  eventShort: string;
  address: string;
  schedule: string;
  /** What the half hour before the start is called ("Registration", "Practice"). */
  registrationLabel: string;
  registration: string;
  start: string;
  /** Day of the week the tournament runs (0 = Sunday ... 6 = Saturday). */
  weekday: number;
  weekdayName: string;
  details: string;
  hostedBy?: string;
  /** Prefix for saved browser data and host sessions. Never change it for a live bar. */
  storagePrefix: string;
  appName: string;
  appShortName: string;
  description: string;
  /** Format new tournaments start with. */
  defaultFormat: BracketFormat;
  /** Name of the second bracket in double elimination. */
  secondBracket: 'Losers' | 'Redemption' | 'Second chance';
  logo: BrandLogo;
  /** Line shown under the logo on the home page and TV (optional). */
  tagline?: string;
  /** Small label under the badge wordmark in the header (badge logos only). */
  headerSub?: string;
  /** Extra line on the home page when nothing is scheduled (optional). */
  homeNote?: string;
  /**
   * Which host screens this bar gets. 'center' is the one control center per bar; blank or
   * 'classic' is the first pilot's dashboard. Switched per bar in its venue row, never here:
   *   update racsy.venues set branding = branding || '{"hostFlow":"center"}' where slug = 'charlies';
   */
  hostFlow?: 'classic' | 'center';
  /**
   * What the bar's /tv page shows. 'app' follows the nights run from the Racsy app: a sign-up screen,
   * check-in, the live bracket, then the winner. Blank shows this site's own nights, as before.
   * Switched per bar in its venue row, like hostFlow.
   */
  tv?: 'app' | '';
  /**
   * A 16:9 picture (1920x1080) the bar's TV shows instead of the sign-up screen while no night is on,
   * from the first day up to, not including, the second: {"src":"/assets/x.png","from":"2027-01-13","until":"2027-01-20"}.
   * Only with tv 'app'. Check-in, the bracket and the winner still take the screen.
   */
  tvSlide?: { src: string; from: string; until: string } | null;
  /** "New Tournament" button label. */
  newTournamentLabel: string;
  footer: string;
  /** Theme colors (CSS custom properties without the leading --color-). */
  colors: Record<string, string>;
}

const charlies: Brand = {
  id: 'charlies',
  bar: "Charlie's",
  city: 'Denver',
  event: 'Big Stick Energy',
  eventShort: 'Big Stick Energy',
  address: '900 E. Colfax Ave, Denver, CO 80218 · 21+',
  schedule: 'Last Wednesday of every month',
  registrationLabel: 'Registration',
  registration: '6:30pm',
  start: '7:00pm',
  weekday: 3,
  weekdayName: 'Wednesday',
  details: '$5 buy-in · 1 vs 1 · 1st & 2nd place win cash & gift cards',
  hostedBy: 'MJ',
  storagePrefix: 'charlies-bse',
  appName: "Charlie's Big Stick Energy",
  appShortName: 'Big Stick Energy',
  description: "Live bracket, check-in, stats and leaderboard for Big Stick Energy, the pool tournament at Charlie's Denver.",
  defaultFormat: 'single',
  secondBracket: 'Losers',
  logo: {
    kind: 'wordmark',
    src: '/assets/charlies-logo.png',
    alt: "Charlie's Denver",
    hashtag: { src: '/assets/always-a-party.png', alt: '#AlwaysAParty' },
  },
  newTournamentLabel: 'New Tournament',
  footer: "Charlie's Denver · 900 E. Colfax Ave, Denver, CO 80218 · 21+",
  colors: {
    bg: '#070d1f',
    surface: '#0e1832',
    'surface-2': '#142244',
    'surface-3': '#1c2e5a',
    line: '#29407a',
    ink: '#f5f8ff',
    muted: '#a3b2d6',
    faint: '#6578a6',
    brand: '#2563eb',
    'brand-dark': '#1d3fb0',
    sky: '#5ab8ff',
    'primary-bg': '#2563eb',
    'primary-ink': '#ffffff',
  },
};

const buddies: Brand = {
  id: 'buddies',
  bar: 'BUDDIES',
  city: 'Denver',
  event: 'Thursday Pool',
  eventShort: 'Thursday Pool',
  address: '504 E Colfax Ave, Denver, CO 80203',
  schedule: 'Every Thursday',
  registrationLabel: 'Practice',
  registration: '6:30pm',
  start: '7:00pm',
  weekday: 4,
  weekdayName: 'Thursday',
  details: 'Double elimination',
  storagePrefix: 'buddies',
  appName: 'BUDDIES Thursday Pool',
  appShortName: 'BUDDIES Pool',
  description: 'Live bracket, stats and leaderboard for the BUDDIES Thursday pool tournament.',
  defaultFormat: 'double',
  secondBracket: 'Redemption',
  logo: { kind: 'badge', src: '/assets/buddies-badge.png', alt: 'BUDDIES', wordmark: 'BUDDIES' },
  tagline: 'Thursday Pool',
  headerSub: 'Thursday Pool',
  newTournamentLabel: 'New Thursday Tournament',
  footer: 'BUDDIES · 504 E Colfax Ave, Denver, CO 80203',
  colors: {
    bg: '#0b0f17',
    surface: '#131a26',
    'surface-2': '#1b2433',
    'surface-3': '#243045',
    line: '#2c3a50',
    ink: '#f4f7fb',
    muted: '#9aa8bd',
    faint: '#64748b',
    brand: '#22c55e',
    'brand-dark': '#15803d',
    sky: '#38bdf8',
    'primary-bg': '#22c55e',
    'primary-ink': '#000000',
  },
};

const velvetbanjo: Brand = {
  id: 'velvetbanjo',
  bar: 'Velvet Banjo',
  city: 'Denver',
  event: 'Sunday Pool Tournament',
  eventShort: 'Sunday Pool',
  address: '741 E Colfax Ave, Denver, CO 80203',
  schedule: 'Every Sunday',
  registrationLabel: 'Signups',
  registration: '4:00pm',
  start: '5:00pm',
  weekday: 0,
  weekdayName: 'Sunday',
  details: '$5 entry includes one draft beer · All entry fees return to players as winnings',
  storagePrefix: 'velvetbanjo',
  appName: 'Velvet Banjo Sunday Pool',
  appShortName: 'Velvet Banjo Pool',
  description: 'Live bracket, check-in, stats and leaderboard for the Sunday Pool Tournament at Velvet Banjo Denver.',
  defaultFormat: 'single',
  secondBracket: 'Losers',
  logo: { kind: 'badge', src: '/assets/velvetbanjo-badge.png', alt: 'Velvet Banjo', wordmark: 'VELVET BANJO' },
  tagline: 'Sunday Pool',
  headerSub: 'Sunday Pool',
  newTournamentLabel: 'New Sunday Tournament',
  footer: 'Velvet Banjo · 741 E Colfax Ave, Denver, CO 80203',
  colors: {
    bg: '#0f0c0a',
    surface: '#1a1512',
    'surface-2': '#241d18',
    'surface-3': '#30271f',
    line: '#43372c',
    ink: '#fbf4ea',
    muted: '#c9b8a3',
    faint: '#8a7866',
    brand: '#f6904e',
    'brand-dark': '#c4612a',
    sky: '#7cc4c4',
    'primary-bg': '#f6904e',
    'primary-ink': '#000000',
  },
};

export const BRANDS: Record<string, Brand> = { charlies, buddies, velvetbanjo };

/** Brand id from VITE_BRAND: blank = charlies; an unknown id stops the app instead of showing another bar. */
export function resolveBrandId(raw: string | undefined): string {
  const id = (raw ?? '').trim().replace(/^["']+|["']+$/g, '').trim().toLowerCase();
  if (!id) return 'charlies';
  if (!BRANDS[id]) throw new Error(`VITE_BRAND is "${raw}", which isn't a known bar. Use one of: ${Object.keys(BRANDS).join(', ')}.`);
  return id;
}

/** "Losers Bracket" / "Redemption Bracket" / "Second chance bracket". */
export const secondBracketTitle = (b: Brand) => (b.secondBracket === 'Second chance' ? 'Second chance bracket' : `${b.secondBracket} Bracket`);
