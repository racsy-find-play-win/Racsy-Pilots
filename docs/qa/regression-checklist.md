# QA regression checklist

Run on the test copy (`racsy-test`, Supabase "Racsy Test") for every pull request that changes app
behaviour. Mark each line pass, fail or not affected. Add a line for every bug found so it can't
come back unnoticed.

## Automated

- [ ] `npm ci` then `npm test` passes (engine, service, functions, SQL migrations)
- [ ] `npm run typecheck` passes
- [ ] `npm run build` passes

## Setup check

- [ ] `/.netlify/functions/health` (or the test copy's equivalent) shows every line ✅
- [ ] Each brand shows its own name, logo, colours, times and address (Charlie's, Buddies, Velvet Banjo)
- [ ] A wrong or missing brand or schema setting shows the setup error, never another bar's look or data

## Host

- [ ] Host login with the right PIN works; a wrong PIN is refused; lockout after 8 wrong tries
- [ ] Each venue's PIN only opens that venue
- [ ] Host PIN change: a short PIN or two different PINs change nothing; after a change this device stays signed in, other devices and the old PIN are refused, and other bars are untouched
- [ ] New tournament defaults to today's date
- [ ] Settings: pool tables, random draw, bracket reset, single vs double elimination
- [ ] Round 1 matchups: swapping two names works with random draw off

## New host screens (bars with `hostFlow: center`)

- [ ] Control center: one main button, and it follows the night through all five labels
- [ ] An older open night has to be finished or deleted before tonight opens
- [ ] Tap when paid moves a player to In; Make the bracket names anyone left out and draws only paid players
- [ ] With players not paid, the check-in button reads Mark All As Paid and Make Bracket and puts everyone in; Only the N paid players leaves the rest out; Not yet changes nothing
- [ ] Before the start, the full bracket says First on table 1, never playing now
- [ ] Review: swap two names, Shuffle again several times, Undo last change; the TV and phones show nothing new
- [ ] The bracket that starts is exactly the one reviewed
- [ ] Phone check-in is closed during the review and opens again after Back to check-in
- [ ] Tapping a winner asks first ("Yes, record it"); Cancel records nothing
- [ ] Live: Undo, Move up, Play now, no-show, late check-in, Change tables, Full screen
- [ ] On an iPad, Live and Up next scroll in their own window beside the bracket; the bracket and the last result with Undo stay put
- [ ] Bracket drags with one finger and pinches with two on an iPad, stays under the fingers, gives a little at the limits and springs back; a drag never opens a game
- [ ] On a Mac trackpad a pinch zooms the bracket at the same rate, and two fingers move it (Ctrl or Cmd + wheel zooms with a mouse)
- [ ] Bars without the switch still get the first dashboard, unchanged

## Check-in

- [ ] TV check-in board shows the QR code and the live list
- [ ] Returning player finds and taps their name
- [ ] New player is added; a near-duplicate name triggers "Is one of these you?"
- [ ] Check-in only works during registration; repeated tries are rate-limited
- [ ] Host can add and remove players from the iPad

## Tournament night

- [ ] Start Tournament draws the bracket, closes check-in, and the TV switches by itself
- [ ] Byes for 4 to 64 players, given to top seeds; a bye never counts as a match
- [ ] Tapping a winner updates iPad, TV and phones within seconds
- [ ] Play this next / Put on the table now; longest-waiting match plays next by default
- [ ] Undo, corrections from the Bracket tab, Undo start
- [ ] Withdrawal turns remaining matches into forfeits (not counted in stats)
- [ ] Late entry fills an open bye only when allowed, otherwise explains why
- [ ] Double elimination: losers bracket, grand final, bracket reset
- [ ] Champion screen appears and results save to history

## TV

- [ ] Bracket on the left 80%, side panel with On Table / Up Next and QR fixed on the right
- [ ] TV Zoom: in, out, arrows, Fit all; keyboard + / − / arrows / 0
- [ ] TV recovers after a Wi-Fi drop ("Reconnecting…" then catches up)

## Players and stats

- [ ] Player page: next opponent, matches until up, tonight's and all-time stats
- [ ] Picture: character, pool ball, photo upload; host can reset a picture
- [ ] Leaderboard all-time and by season; history by month
- [ ] All bars board lists every venue and its leaderboard

## Security

- [ ] The public (anon) key can only read: no insert, update, delete, and no write functions
- [ ] Every write goes through the server with a valid host session

## Payments (once built; test mode only)

- [ ] Player pays a buy-in with a test card; amount, host cut and Racsy fee are right
- [ ] Failed and cancelled payments leave the player unpaid and say so
- [ ] Refund path works
- [ ] No card details ever reach Racsy's own database or logs

## iPhone app (once built)

- [ ] Core flows above work in the app on a current iPhone
- [ ] Sign in, push notifications and account deletion (Apple requirements)
