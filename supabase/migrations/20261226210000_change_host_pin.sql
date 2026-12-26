-- A host changes their own bar's PIN from the host pages. The server calls this only after checking
-- that the request comes from a signed-in host of that bar; the current PIN isn't asked for (fine
-- for the pilot). Returns the new PIN version, or null for an unknown bar.
create or replace function racsy.change_host_pin(p_slug text, p_new text)
returns int language plpgsql security definer set search_path = pg_catalog, racsy, extensions as $$
declare ver int;
begin
  if p_new is null or p_new !~ '^[0-9]{4,12}$' then raise exception 'Use a PIN of 4 to 12 digits'; end if;
  update racsy.venue_secrets s
    set host_pin_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)), pin_version = s.pin_version + 1, updated_at = now()
    from racsy.venues v
    where v.id = s.venue_id and v.slug = p_slug and v.active
    returning s.pin_version into ver;
  return ver;
end $$;
revoke execute on function racsy.change_host_pin(text, text) from public, anon, authenticated;
grant execute on function racsy.change_host_pin(text, text) to service_role;
