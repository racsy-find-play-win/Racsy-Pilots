import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { BRANDS, resolveBrandId } from './src/brands';
import { forwardRedirects } from './src/forward';

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function manifest(b: { appName: string; appShortName: string; description: string; colors: Record<string, string> }, base = '/', startUrl = `${base}host`) {
  return JSON.stringify(
    {
      name: b.appName,
      short_name: b.appShortName,
      description: b.description,
      start_url: startUrl,
      scope: base,
      display: 'standalone',
      orientation: 'any',
      background_color: b.colors.bg,
      theme_color: b.colors.bg,
      icons: [
        { src: `${base}icon-192.png`, sizes: '192x192', type: 'image/png' },
        { src: `${base}icon-512.png`, sizes: '512x512', type: 'image/png' },
        { src: `${base}icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    null,
    2,
  );
}

/** The shared site's own name and Racsy R icons (brands/racsy/), for the bar list and link previews. */
const RACSY = { appName: 'Racsy!', appShortName: 'Racsy!', description: 'Live pool brackets, check-in and leaderboards.' };

/**
 * Racsy! Pilots: fills index.html with this bar's name and color, and serves its app icons and
 * home-screen manifest from brands/<id>/ (VITE_BRAND picks the bar; blank = charlies).
 */
function brandPlugin(brandId: string, shared: boolean, forwardTo?: string, siteUrl?: string): Plugin {
  const b = BRANDS[brandId];
  const pngs = (id: string) => readdirSync(resolve(__dirname, 'brands', id)).filter((f) => f.endsWith('.png'));
  // Old layout: this bar's icons and manifest at the site root.
  // Shared layout (one site for every bar): each listed bar's under /<id>/; the page picks its
  // bar's at start-up. The root keeps the default bar's so the bar list page has an icon.
  const assets = new Map<string, () => string | Buffer>();
  const add = (id: string, prefix: string) => {
    for (const f of pngs(id)) assets.set(`${prefix}${f}`, () => readFileSync(resolve(__dirname, 'brands', id, f)));
    assets.set(`${prefix}manifest.webmanifest`, () => manifest(BRANDS[id], `/${prefix}`));
  };
  if (shared) {
    // The site root (bar list, and what a pasted racsy.netlify.app link shows) is Racsy's own.
    for (const f of pngs('racsy')) assets.set(f, () => readFileSync(resolve(__dirname, 'brands', 'racsy', f)));
    assets.set('manifest.webmanifest', () => manifest({ ...RACSY, colors: b.colors }, '/', '/'));
    for (const id of Object.keys(BRANDS)) add(id, `${id}/`);
  } else {
    add(brandId, '');
  }
  // An old bar site after the move: send every page to the bar on the shared site (src/forward.ts).
  const redirects = shared ? null : forwardRedirects(forwardTo);
  if (redirects) assets.set('_redirects', () => redirects);
  // Link previews need a full address; Netlify sets URL at build time.
  const site = (siteUrl ?? '').replace(/\/+$/, '');
  const fill = (html: string, v: { name: string; short: string; description: string; theme: string; ogImage: string; card: string }) =>
    html
      .replace(/%BRAND_APP_NAME%/g, escapeHtml(v.name))
      .replace(/%BRAND_SHORT_NAME%/g, escapeHtml(v.short))
      .replace(/%BRAND_DESCRIPTION%/g, escapeHtml(v.description))
      .replace(/%BRAND_THEME%/g, escapeHtml(v.theme))
      .replace(/%OG_IMAGE%/g, escapeHtml(`${site}${v.ogImage}`))
      .replace(/%TWITTER_CARD%/g, v.card);
  // Shared site: the page served at /<bar>/ carries that bar's name and icon, so a pasted bar link
  // previews as the bar. Every other address gets the Racsy page, and the app sets the bar's icons.
  let template = '';
  return {
    name: 'racsy-brand',
    transformIndexHtml(html) {
      template = html;
      return shared
        ? fill(html, { ...RACSY, name: RACSY.appName, short: RACSY.appShortName, theme: b.colors.bg, ogImage: '/og-image.png', card: 'summary_large_image' })
        : fill(html, { name: b.appName, short: b.appShortName, description: b.description, theme: b.colors.bg, ogImage: '/icon-512.png', card: 'summary' });
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = (req.url ?? '').split('?')[0].replace(/^\//, '');
        const asset = assets.get(name);
        if (!asset) return next();
        res.setHeader('Content-Type', name.endsWith('.webmanifest') ? 'application/manifest+json' : 'image/png');
        return res.end(asset());
      });
    },
    generateBundle: {
      order: 'post',
      handler(_opts, bundle) {
      for (const [fileName, source] of assets) this.emitFile({ type: 'asset', fileName, source: source() });
      if (!shared) return;
      const page = bundle['index.html'];
      if (!page || page.type !== 'asset' || !template) return;
      const built = String(page.source);
      for (const id of Object.keys(BRANDS)) {
        const bar = BRANDS[id];
        const head = fill(template, { name: bar.appName, short: bar.appShortName, description: bar.description, theme: bar.colors.bg, ogImage: `/${id}/icon-512.png`, card: 'summary' })
          .replace('href="/favicon.png"', `href="/${id}/favicon.png"`)
          .replace('href="/apple-touch-icon.png"', `href="/${id}/apple-touch-icon.png"`)
          .replace('href="/manifest.webmanifest"', `href="/${id}/manifest.webmanifest"`);
        // Same built page (scripts and styles), with this bar's head tags.
        const meta = (h: string) => h.slice(h.indexOf('<meta charset'), h.indexOf('<link rel="apple-touch-icon"'));
        const icons = (h: string) => h.match(/<link rel="(icon|apple-touch-icon|manifest)"[^>]*>/g) ?? [];
        let html = built.replace(meta(built), meta(head));
        for (const [i, tag] of icons(built).entries()) html = html.replace(tag, icons(head)[i]);
        this.emitFile({ type: 'asset', fileName: `${id}/index.html`, source: html });
      }
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const brandId = resolveBrandId(process.env.VITE_BRAND ?? env.VITE_BRAND);
  const shared = (process.env.VITE_RACSY_SHARED ?? env.VITE_RACSY_SHARED ?? '').trim() === '1';
  return {
    plugins: [react(), tailwindcss(), brandPlugin(brandId, shared, process.env.RACSY_FORWARD_TO ?? env.RACSY_FORWARD_TO, process.env.URL ?? env.URL)],
    server: { host: true },
    test: {
      include: ['src/**/*.test.{ts,tsx}', 'netlify/**/*.test.ts', 'supabase/**/*.test.ts', 'server/**/*.test.ts'],
    },
  };
});
