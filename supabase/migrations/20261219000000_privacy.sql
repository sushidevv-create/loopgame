-- Privacy fixes from the security review (December 2026).
--
-- 1. Birth years stay private: players can read every profile column except birth_year.
-- 2. Nobody can follow a walk live: while you're walking, only you see the hexes you take.
--    Everyone else sees them when your walk ends (or 6 hours after it started, if the app
--    never said it ended). (Live map updates go through Realtime, which applies this policy
--    too, so they stop leaking walks in progress as well.)
-- 3. Onboarding can't be finished without a year of birth (the age check can't be skipped).
--
-- Safe to run once on the live database (also safe to re-run).

-- 1 -------------------------------------------------------------------------
revoke select on public.profiles from authenticated;
grant select (id, username, color, onboarded, created_at, is_private) on public.profiles to authenticated;

-- 2 -------------------------------------------------------------------------
-- Players with a walk running right now. It lives in the `private` schema, which the API
-- doesn't expose, so players can't call it to find out who is out walking; the hex policy
-- below can, because it runs inside the database.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.walkers_now()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select distinct r.user_id
  from public.rides r
  where r.status = 'active'
    and r.started_at > now() - interval '6 hours';
$$;
revoke all on function private.walkers_now() from public, anon;
grant execute on function private.walkers_now() to authenticated;

drop policy if exists "the map is visible to signed-in users" on public.hex_ownership;
drop policy if exists "the map is visible to signed-in users, except walks in progress" on public.hex_ownership;
create policy "the map is visible to signed-in users, except walks in progress"
  on public.hex_ownership for select to authenticated
  using (
    owner = (select auth.uid())
    or owner <> all (array(select private.walkers_now()))
  );


-- 3 -------------------------------------------------------------------------
create or replace function public.require_birth_year()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- Only for players (the API); the owner can still fix profiles by hand in the dashboard.
  if current_user = 'authenticated' and new.onboarded and not coalesce(old.onboarded, false) and new.birth_year is null then
    raise exception 'Enter the year you were born first.';
  end if;
  return new;
end;
$$;
revoke all on function public.require_birth_year() from public, anon, authenticated;

drop trigger if exists profiles_require_birth_year on public.profiles;
create trigger profiles_require_birth_year
  before update of onboarded on public.profiles
  for each row execute function public.require_birth_year();
