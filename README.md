# Racsy! Pilots

One pool tournament app for every Racsy! pilot bar. Each bar has its own Netlify site, its own
look, and its own data, all from this one codebase and one Supabase project ("Racsy Pilots").

| Bar | Netlify site | `VITE_BRAND` | `VITE_SUPABASE_SCHEMA` |
|---|---|---|---|
| Charlie's (Big Stick Energy) | charlies-big-stick-energy | blank or `charlies` | blank (`public`) |
| BUDDIES (Thursday Pool) | buddies-thursday-pool | `buddies` | `buddies` |

## Adding a venue

Live bars: Charlie's (`charlies`, schema `public`), BUDDIES (`buddies`), Velvet Banjo (`velvetbanjo`).

1. **Brand:** add a profile to `src/brands.ts` (name, address, times, wording, colors, logo),
   its logo images to `public/assets/`, and its app icons to `brands/<id>/`
   (`favicon.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`).
2. **Database:** `npm run venue-sql -- <id>` prints the SQL. Run it in Supabase → Racsy Pilots →
   SQL editor, then add `<id>` under Integrations → Data API → Settings → Exposed schemas.
3. **Site:** create a Netlify site from this repo with the same Supabase settings as the others,
   plus `VITE_BRAND=<id>`, `VITE_SUPABASE_SCHEMA=<id>` and its own `HOST_PIN`.
4. **All bars:** add the venue to the cross-bar leaderboard:
   `insert into public.pilots_venues (schema_name, brand, name, sort) values ('<id>', '<brand id>', '<Bar name>', <n>);`
5. Check `https://<site>/.netlify/functions/health`: every line ✅.

Both settings fail safe: a value the app can't read shows a setup error instead of another
bar's look or data.

---

# 🎱 Charlie's · Big Stick Energy

The app for **Big Stick Energy**, the pool tournament at **Charlie's Denver** (900 E. Colfax Ave, Denver, CO 80218 · 21+).
Last Wednesday of every month · Registration 6:30pm · Tournament 7:00pm · $5 buy-in, 1 vs 1 · 1st & 2nd place win cash & gift cards · Hosted by MJ.

- **Players check themselves in** by scanning a QR code on the TV. Returning players tap their name; new players add theirs.
- **Host dashboard** on the bar's iPad: watch check-ins arrive, start the bracket, tap winners, choose which match plays next.
- **TV mode**: a live check-in board before the start, then the bracket on the left 80% of the screen and a fixed side panel with **On Table** / **Up Next** and a QR code players scan to see their stats. The bracket fits the screen and can be zoomed (see below); the side panel never moves.
- **Player pages** on phones: next opponent, matches until they're up, tonight's and all-time stats, and their picture (pixel character, pool ball, or photo).
- **Single or double elimination** (chosen per tournament, single by default) with byes, grand-final bracket reset, undo, corrections, withdrawals, late entries and "undo start".
- **Stats over time**: leaderboard (all-time and by season), titles, win %, streaks, month-by-month history.

It runs entirely in the cloud (Netlify + Supabase); nothing needs to stay running on anyone's computer. This app has its own database: no players or results are shared with any other bar.

---

## Contents

1. [How a tournament night works](#how-a-tournament-night-works)
2. [Setup guide](#setup-guide)
3. [Bracket rules](#bracket-rules)
4. [Privacy and security](#privacy-and-security)
5. [Troubleshooting](#troubleshooting)
6. [For developers](#for-developers)

---

## New host screens (one control center per bar)

Bars switched to the new host screens run the night from one page, in the same order as the Racsy app:

1. **Host control center** (`/<bar>/host`): one main button shows the next step (**Open check-in → Run check-in → Review the matches → Go to live tournament → Finish tournament**). Only one night can be open at a time.
2. **Check-in:** past players on the left, tonight's players on the right. **Tap when paid** puts a player in the bracket. Players who check in from their phones show up as not paid yet.
3. **Make the bracket** asks Double or Single and how many tables, then draws at random. Anyone not marked paid is left out (it names them first).
4. **Review the matches:** tap two names to swap them, or **Shuffle again** as often as you like. Nobody else sees the bracket until **Start tournament**.
5. **Live tournament:** tap the winner on the right or any game in the bracket, then confirm with **Yes, record it**. **Move up / Play now**, **Someone didn't show up**, **Add late check-in**, **Change tables** and **Undo** are on the same screen.

The bar's TV page (`/<bar>/tv`) follows the night by itself. A bar with its TV switched to the Racsy app shows a sign-up screen with a code between nights, then check-in, the live bracket and the winner of the night the host runs in the app. It is made for a plug-in stick: it retries by itself when the Wi-Fi drops, and loads the page afresh between nights.

**Host PIN** under **Your bar** changes that bar's PIN (on the first dashboard: **This device → Change host PIN**). It doesn't ask for the current PIN, so anyone holding a signed-in host device can change it. It keeps this device signed in and signs out every other host device at that bar. If a bar forgets its PIN, set a new one in the Supabase SQL editor: `select racsy.set_host_pin('charlies', '<PIN>');`

Each bar has its own switch in its venue row. Set it in the Supabase SQL editor; screens pick it up on the next page load:

```sql
-- new screens
update racsy.venues set branding = branding || '{"hostFlow":"center"}' where slug = 'charlies';
-- back to the first dashboard
update racsy.venues set branding = branding || '{"hostFlow":"classic"}' where slug = 'charlies';
-- TV follows the Racsy app ('' puts it back)
update racsy.venues set branding = branding || '{"tv":"app"}' where slug = 'charlies';
```

For a picture of the bar's own between nights, put a 1920x1080 file in `public/assets/` and set its dates (the last one is the first day it's gone):

```sql
update racsy.venues set branding = branding || '{"tvSlide":{"src":"/assets/<file>.png","from":"2027-01-13","until":"2027-01-20"}}' where slug = 'charlies';
```

The TV switch needs the app's `app_tv` function in the database (Racsy-App repo); without it the TV works as before. The host screens need the `paid` column (`supabase/migrations/20261226200000_entrants_paid.sql`) and the matching `racsy` server function. Run the migration before deploying the function. `npm run venue-branding` rewrites the whole branding value, so set the switch again after using it.

## How a tournament night works

1. On the iPad (home-screen icon): **Host** → enter the PIN → **＋ New Tournament** (it is dated today automatically; there is no date to pick).
2. **Check-in (from 6:30pm).** Tap **📺 TV Mode**. The TV shows **SCAN HERE TO CHECK-IN** with a QR code and a live list of everyone checked in. Players scan it with their phone camera: returning players search and tap their name; new players tap **New Player? +**. If a name looks like an existing player, the app asks "Is one of these you?" first. Names appear on the TV and the iPad within seconds. The host can still add or remove anyone from the iPad.
3. Check the settings (pool tables, random draw, bracket reset). Want to set the matchups yourself? Turn **Random draw** off and use the **Round 1 matchups** box: tap two names to swap them.
4. **7:00pm:** tap **🎱 Start Tournament**. The bracket is drawn, check-in closes, and the TV switches to the bracket by itself.
5. On **Matches**, tap the winner under **On Table**. Everything updates live. Tap a match under **Up Next** to **Play this next** or **Put on the table now**. By default the match that has waited longest plays next, so a winner rests while waiting matches are played.
6. Mistakes: tap **Undo** in the pop-up (or ↶ Undo). Fix an older result from the **Bracket** tab. Started too soon? **⚙︎ Settings → Undo start** goes back to registration with everyone still signed up.
7. When the final is decided, the champion screen appears and the results save to history.

**Players tab:** everyone's status, late entries, and **Withdraw** for anyone who left.
**Pictures:** players tap **Choose your picture** after checking in (or **Change picture** on their page). Photos are cropped and shrunk on the phone (about 10–20 KB). Characters and pool balls are drawn by the app. Pictures stay with the player every month; the host can remove one under **Host → Players → Reset picture**.

---

## Setup guide

You need three accounts: **GitHub** (holds this code), **Supabase** (the database) and **Netlify** (the website). Until Supabase is connected the site runs in **demo mode** (a blue banner; data saved in that one browser only; demo PIN `1234`).

### 1. Database (Supabase): a new project, not the Buddies one

1. **https://supabase.com** → **New project**. Name it `charlies-big-stick-energy`, generate a database password (save it), region **West US**. Wait for it to finish.
2. **Create the tables, one way (not both):**
   - **Automatic:** **Project Settings → Integrations → GitHub** → connect the `charliespoolapp` repository. Working directory `.`, turn on **Deploy to production**, production branch `main`. Supabase then applies [`supabase/migrations`](supabase/migrations) whenever `main` changes. (Already-pushed files may need one new push to `main` before the first run happens; ask the developer.)
   - **Manual:** **SQL Editor → New query**, paste each file in [`supabase/migrations`](supabase/migrations) in name order (oldest first) and **Run** each one.
3. Check **Table Editor**: you should see `players`, `tournaments`, `entrants`, `tournament_events`, `matches`, `seasons`, `host_login_attempts`, `checkin_attempts`.
4. Copy three values from **Project Settings → API Keys** (and **Data API** for the URL):
   - **Project URL**: exactly `https://xxxxxxxx.supabase.co` (no path after it). The ID is also in your dashboard address: `supabase.com/dashboard/project/xxxxxxxx`.
   - **Publishable key** (`sb_publishable_…`): safe to be public.
   - **Secret key** (`sb_secret_…`): keep private.

### 2. Website (Netlify)

1. **https://app.netlify.com** → **Add new project → Import an existing project → GitHub** → pick **charliespoolapp**.
2. Build settings fill themselves in from `netlify.toml`. **Leave Base directory blank.** Branch `main`, build command `npm run build`, publish directory `dist`, functions directory `netlify/functions`.
3. **Environment variables** (one key each, exact spelling, no quotes or spaces, **All scopes**, **same value for all deploy contexts**):

   | Key | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | the Project URL, `https://xxxxxxxx.supabase.co` |
   | `SUPABASE_URL` | the same Project URL again (the full address, not just the ID) |
   | `VITE_SUPABASE_ANON_KEY` | the publishable key |
   | `SUPABASE_SERVICE_ROLE_KEY` | the secret key |
   | `HOST_PIN` | a 6-digit PIN you choose, **digits only** (the PIN pad only types numbers). Leave "Contains secret values" **unticked** so you can read it back. |

4. **Deploy.** Then rename the site (e.g. `charlies-big-stick-energy` → `https://charlies-big-stick-energy.netlify.app`).
5. **After changing any variable: Deploys → Trigger deploy → Deploy site.** Settings only take effect after a new deploy.
6. Open **`https://YOUR-SITE.netlify.app/.netlify/functions/health`**. Every line should be ✅; any ❌ says exactly what to fix.

### 3. iPad and TV

- **iPad:** Safari → `https://YOUR-SITE.netlify.app/host` → Share → **Add to Home Screen**. Open it from the icon and enter the PIN (it stays signed in for 12 hours). Settings → Display → Auto-Lock → Never during the tournament.
- **TV, option A (AirPlay):** Control Center → **Screen Mirroring** → the TV, then tap **📺 TV Mode**.
- **TV, option B (smart TV browser or a laptop on the TV):** open **`https://YOUR-SITE.netlify.app/tv`** and bookmark it. It always shows the current tournament and switches by itself every month.
- **Zooming the TV bracket:** on the host page tap **🔍 TV Zoom** for zoom in/out, arrows and **Fit all** (works with option B). With AirPlay, pinch and drag the bracket on the iPad; double-tap fits it again. A keyboard or TV remote also works: **+** / **−** zoom, arrows move, **0** fits.

### Optional: demo data

On a computer with Node 22: clone the repo, `npm install`, copy `.env.example` to `.env`, fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, then `npm run seed` (20 fictional players and a few past tournaments). Delete those tournaments before going live.

---

## Bracket rules

- **Format:** pick **Single elimination** (default: one loss and you're out) or **Double elimination** in the tournament settings before you tap Start. To change it after starting, use **Undo start**.
- **Single elimination:** one bracket, rounds named Quarterfinals / Semifinals / Final; no third-place match.
- **Double elimination.** First loss → losers bracket; second loss → out. Everyone plays at least two matches.
- **4 to 64 players.** The bracket fills 4/8/16/32/64 spots; extra spots are **byes** (a bye is never a win, loss or match played). Byes go to the top seeds.
- **Losers-bracket crossover** keeps players who drop down from immediately replaying someone from their own section where possible.
- **Grand final:** winners-bracket champion vs losers-bracket champion; if the losers-bracket champ wins, a **reset** match decides it (setting, on by default).
- **Play order:** the match that has waited longest goes on the next free table; the host can override with **Play this next** / **Put on the table now**.
- **Corrections** recalculate everything after them; results that no longer make sense are listed and erased after you confirm.
- **Withdrawals** turn the player's remaining matches into forfeits (not counted in anyone's stats).
- **Late entry** fills an open bye spot only if that spot's player hasn't played their next match yet; otherwise the app explains why not.
- **Placements:** 1st, 2nd, then by the round you went out in (single: 3rd–4th, 5th–8th…; double: by losers round, 3rd, 4th, 5th–6th…).

---

## Privacy and security

- No phone numbers, emails or accounts: only display names, pictures and results.
- The public can only **read**. Every change goes through a Netlify Function that checks the host's signed session; the host PIN is checked on the server, with a limit on wrong guesses.
- Self check-in and picture changes are public but only work during registration (check-in) and are rate-limited per phone; the host can remove any picture.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Blank page or **Setup problem** screen | It names the setting to fix. Netlify → Environment variables, then **Trigger deploy**. |
| Blue "Demo mode" banner on the live site | `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` missing → add, redeploy. |
| "Setup problem: SUPABASE_URL …" | Use the full `https://xxxx.supabase.co` (a bare project ID also works); not a dashboard link. |
| "Wrong PIN" | Re-create `HOST_PIN` with digits only, all scopes, same value everywhere, secret box unticked; redeploy. After 8 wrong tries, wait 15 minutes. |
| Setup check shows a table ❌ or "permission denied" | Run the SQL files in Supabase → SQL Editor, in order (or check the GitHub integration's deploy log). |
| "Photo uploads aren't set up yet" | The photo bucket wasn't created; characters and balls still work. Re-run the SQL file. |
| Yellow "Reconnecting…" | Wi-Fi dropped. Nothing is lost; it catches up by itself. |

---

## Old bar sites after the move

The bars now run on the shared site (one site, every bar by path: `/charlies`, `/buddies`, `/velvetbanjo`).
Each old bar site has `RACSY_FORWARD_TO` set to its bar's page there (e.g. `https://racsy.netlify.app/velvetbanjo`).
The build then sends every page of the old site to the same page on the shared site, and visitors see a note
asking them to add the new page to their home screen and delete the old icon. To undo it, delete
`RACSY_FORWARD_TO` on that site and redeploy (it is a temporary 302 redirect, so browsers don't keep it).

---

## For developers

React 19 + Vite + TypeScript + Tailwind CSS 4 · Netlify (static site + Functions) · Supabase (Postgres + Realtime + Storage). Fonts are bundled (`@fontsource/yellowtail`, `bebas-neue`, `bowlby-one`).

```bash
npm install
npm run dev        # http://localhost:5173 (demo mode unless .env has Supabase keys)
npm test           # bracket engine, service layer, functions, SQL migration (PGlite)
npm run build
```

Bar-specific wording (names, times, address, day of week) lives in [`src/brand.ts`](src/brand.ts); colors and fonts in [`src/index.css`](src/index.css).

```
src/engine/        pure double-elimination engine + tests
src/shared/        service (all host/public actions), store interface, stats, avatars, seed
src/data/          SupabaseBackend (production) / DemoBackend (no config)
src/pages/         public pages, check-in, TV, player view, host/
netlify/functions/ api, host-login, checkin, avatar, health, keep-alive (daily)
supabase/          config.toml + migrations (setup + table permissions)
```
