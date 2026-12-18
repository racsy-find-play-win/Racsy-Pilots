import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { BRANDS, resolveBrandId, type Brand } from './src/brands';
import { forwardRedirects } from './src/forward';

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function manifest(b: Brand, base = '/') {
  return JSON.stringify(
    {
      name: b.appName,
      short_name: b.appShortName,
      description: b.description,
      start_url: `${base}host`,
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

/**
 * Racsy! Pilots: fills index.html with this bar's name and color, and serves its app icons and
 * home-screen manifest from brands/<id>/ (VITE_BRAND picks the bar; blank = charlies).
 */
function brandPlugin(brandId: string, shared: boolean, forwardTo?: string): Plugin {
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
  add(brandId, '');
  if (shared) for (const id of Object.keys(BRANDS)) add(id, `${id}/`);
  // An old bar site after the move: send every page to the bar on the shared site (src/forward.ts).
  const redirects = shared ? null : forwardRedirects(forwardTo);
  if (redirects) assets.set('_redirects', () => redirects);
  const title = shared ? 'Racsy!' : b.appName;
  return {
    name: 'racsy-brand',
    transformIndexHtml(html) {
      return html
        .replace(/%BRAND_APP_NAME%/g, escapeHtml(title))
        .replace(/%BRAND_SHORT_NAME%/g, escapeHtml(shared ? 'Racsy!' : b.appShortName))
        .replace(/%BRAND_DESCRIPTION%/g, escapeHtml(shared ? 'Live pool brackets, check-in and leaderboards.' : b.description))
        .replace(/%BRAND_THEME%/g, escapeHtml(b.colors.bg));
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
    generateBundle() {
      for (const [fileName, source] of assets) this.emitFile({ type: 'asset', fileName, source: source() });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const brandId = resolveBrandId(process.env.VITE_BRAND ?? env.VITE_BRAND);
  const shared = (process.env.VITE_RACSY_SHARED ?? env.VITE_RACSY_SHARED ?? '').trim() === '1';
  return {
    plugins: [react(), tailwindcss(), brandPlugin(brandId, shared, process.env.RACSY_FORWARD_TO ?? env.RACSY_FORWARD_TO)],
    server: { host: true },
    test: {
      include: ['src/**/*.test.ts', 'netlify/**/*.test.ts', 'supabase/**/*.test.ts'],
    },
  };
});
