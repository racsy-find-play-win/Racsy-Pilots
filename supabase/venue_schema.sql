-- Racsy Pilots: create one venue's own schema in the shared Supabase project.
-- Replace every __VENUE__ with the venue id (lowercase letters, numbers, _), e.g. buddies,
-- or run:  npm run venue-sql -- <id>  to print it filled in. Run it in the SQL editor.
-- Copies the table layout from the public schema (Charlie's, the reference) so every bar matches.
-- Afterwards: Settings → Data API → add __VENUE__ to Exposed schemas, and set the site's
-- VITE_SUPABASE_SCHEMA=__VENUE__ and VITE_BRAND=<brand id> in Netlify.

create schema if not exists __VENUE__;
grant usage on schema __VENUE__ to anon, authenticated, service_role;

create table __VENUE__.players (like public.players including all);
create table __VENUE__.tournaments (like public.tournaments including all);
create table __VENUE__.entrants (like public.entrants including all);
create table __VENUE__.tournament_events (like public.tournament_events including all);
create table __VENUE__.matches (like public.matches including all);
create table __VENUE__.seasons (like public.seasons including all);
create table __VENUE__.host_login_attempts (like public.host_login_attempts including all);
create table __VENUE__.checkin_attempts (like public.checkin_attempts including all);

alter table __VENUE__.tournaments add constraint tournaments_champion_id_fkey foreign key (champion_id) references __VENUE__.players(id) on delete set null;
alter table __VENUE__.entrants add constraint entrants_tournament_id_fkey foreign key (tournament_id) references __VENUE__.tournaments(id) on delete cascade;
alter table __VENUE__.entrants add constraint entrants_player_id_fkey foreign key (player_id) references __VENUE__.players(id) on delete restrict;
alter table __VENUE__.tournament_events add constraint tournament_events_tournament_id_fkey foreign key (tournament_id) references __VENUE__.tournaments(id) on delete cascade;
alter table __VENUE__.matches add constraint matches_tournament_id_fkey foreign key (tournament_id) references __VENUE__.tournaments(id) on delete cascade;
alter table __VENUE__.matches add constraint matches_winner_id_fkey foreign key (winner_id) references __VENUE__.players(id) on delete restrict;
alter table __VENUE__.matches add constraint matches_loser_id_fkey foreign key (loser_id) references __VENUE__.players(id) on delete restrict;

-- Everyone can read; only the Netlify functions (secret key) write.
alter table __VENUE__.players enable row level security;
alter table __VENUE__.tournaments enable row level security;
alter table __VENUE__.entrants enable row level security;
alter table __VENUE__.tournament_events enable row level security;
alter table __VENUE__.matches enable row level security;
alter table __VENUE__.seasons enable row level security;
alter table __VENUE__.host_login_attempts enable row level security;
alter table __VENUE__.checkin_attempts enable row level security;
create policy "public read players" on __VENUE__.players for select to anon, authenticated using (true);
create policy "public read tournaments" on __VENUE__.tournaments for select to anon, authenticated using (true);
create policy "public read entrants" on __VENUE__.entrants for select to anon, authenticated using (true);
create policy "public read events" on __VENUE__.tournament_events for select to anon, authenticated using (true);
create policy "public read matches" on __VENUE__.matches for select to anon, authenticated using (true);
create policy "public read seasons" on __VENUE__.seasons for select to anon, authenticated using (true);
grant select on __VENUE__.players, __VENUE__.tournaments, __VENUE__.entrants, __VENUE__.tournament_events, __VENUE__.matches, __VENUE__.seasons to anon, authenticated;
grant all on all tables in schema __VENUE__ to service_role;
grant usage, select on all sequences in schema __VENUE__ to service_role;

create or replace function __VENUE__.replace_matches(p_tournament uuid, p_rows jsonb)
 returns void language plpgsql security definer set search_path to '__VENUE__'
as $function$
begin
  delete from __VENUE__.matches where tournament_id = p_tournament;
  insert into __VENUE__.matches (tournament_id, match_id, bracket, round, winner_id, loser_id, kind, seq)
  select p_tournament, r.match_id, r.bracket, r.round, r.winner_id, r.loser_id, r.kind, r.seq
  from jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb))
    as r(match_id text, bracket text, round int, winner_id uuid, loser_id uuid, kind text, seq int);
end;
$function$;

create or replace function __VENUE__.write_events(p_tournament uuid, p_expected integer, p_from integer, p_events jsonb)
 returns integer language plpgsql security definer set search_path to '__VENUE__'
as $function$
declare
  current_count int;
begin
  perform 1 from __VENUE__.tournaments where id = p_tournament for update;
  if not found then
    raise exception 'Tournament not found' using errcode = 'P0002';
  end if;
  select count(*) into current_count from __VENUE__.tournament_events where tournament_id = p_tournament;
  if current_count <> p_expected then
    raise exception 'STALE: expected % events, found %', p_expected, current_count using errcode = 'P0001';
  end if;
  if p_from < 0 or p_from > current_count then
    raise exception 'Invalid event position %', p_from;
  end if;
  delete from __VENUE__.tournament_events where tournament_id = p_tournament and seq >= p_from;
  insert into __VENUE__.tournament_events (tournament_id, seq, event)
  select p_tournament, p_from + (t.ord - 1)::int, t.value
  from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) with ordinality as t(value, ord);
  return p_from + jsonb_array_length(coalesce(p_events, '[]'::jsonb));
end;
$function$;

-- Only the server (secret key) may call the write functions. Postgres lets everyone run new
-- functions by default, so take that away from the browser roles, as the public schema does.
revoke execute on function __VENUE__.write_events(uuid, integer, integer, jsonb) from public, anon, authenticated;
revoke execute on function __VENUE__.replace_matches(uuid, jsonb) from public, anon, authenticated;
grant execute on function __VENUE__.write_events(uuid, integer, integer, jsonb), __VENUE__.replace_matches(uuid, jsonb) to service_role;

-- Live updates for the TV and phones.
alter publication supabase_realtime add table __VENUE__.tournaments, __VENUE__.entrants, __VENUE__.tournament_events;

-- Player photos.
insert into storage.buckets (id, name, public) values ('__VENUE__-avatars', '__VENUE__-avatars', true) on conflict (id) do nothing;
