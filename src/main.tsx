import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CrashScreen, ErrorBoundary } from './components/CrashScreen';
import '@fontsource/yellowtail';
import '@fontsource/bebas-neue';
import '@fontsource/bowlby-one';
import './index.css';
import { BRAND, BRAND_PROBLEM, SHARED, VENUE_SLUG } from './brand';
import { BRANDS } from './brands';

/** This bar's colors (src/brands.ts or its venue row) over the defaults in index.css. */
function applyColors() {
  for (const [name, value] of Object.entries(BRAND.colors)) document.documentElement.style.setProperty(`--color-${name}`, value);
}

/** Shared site: the page title, theme color and home-screen icons for this bar. */
function applyHead(slug: string) {
  document.title = BRAND.appName;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BRAND.colors.bg);
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', BRAND.appShortName);
  document.querySelector('meta[name="description"]')?.setAttribute('content', BRAND.description);
  // Icons and manifests are built per listed bar into /<slug>/ (vite.config.ts).
  if (!(slug in BRANDS)) return;
  const links: [string, string][] = [
    ['link[rel="icon"]', `/${slug}/favicon.png`],
    ['link[rel="apple-touch-icon"]', `/${slug}/apple-touch-icon.png`],
    ['link[rel="manifest"]', `/${slug}/manifest.webmanifest`],
  ];
  for (const [selector, href] of links) document.querySelector(selector)?.setAttribute('href', href);
}

const root = createRoot(document.getElementById('root')!);
const crash = (title: string, e: unknown) =>
  root.render(<CrashScreen title={title} message={e instanceof Error ? e.message : String(e)} />);

async function start() {
  const data = await import('./data');
  if (SHARED && !VENUE_SLUG) {
    applyColors();
    const [{ BarList }, venues] = await Promise.all([import('./pages/BarList'), data.listVenues()]);
    root.render(
      <StrictMode>
        <BarList venues={venues} />
      </StrictMode>,
    );
    return;
  }
  if (SHARED && VENUE_SLUG && !data.configProblem && !(await data.loadVenue())) {
    // A mistyped address: the neutral bar list, with a note, instead of an error in one bar's colors.
    applyColors();
    const [{ BarList }, venues] = await Promise.all([import('./pages/BarList'), data.listVenues().catch(() => [])]);
    document.title = 'Racsy!';
    root.render(
      <StrictMode>
        <BarList venues={venues} missing={VENUE_SLUG} />
      </StrictMode>,
    );
    return;
  }
  applyColors();
  if (SHARED && VENUE_SLUG) applyHead(VENUE_SLUG);
  // Load the app dynamically so that even a crash while starting up shows a
  // readable message instead of a blank page.
  const { App } = await import('./App');
  const configProblem = BRAND_PROBLEM ?? data.configProblem;
  root.render(
    <StrictMode>
      {configProblem ? (
        <CrashScreen title="Setup problem" message={configProblem} setup />
      ) : (
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      )}
    </StrictMode>,
  );
}

start().catch((e: unknown) => crash("The app couldn't start", e));
