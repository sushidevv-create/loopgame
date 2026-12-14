-- Activity feed: club members see each other's finished rides as Strava-style cards.
--
-- rides.preview: a simplified trail ([[lat, lng], ...], at most 200 points) written by the ride
--   function when a ride finishes. The first and last 200 m are cut off so a card never shows
--   where a rider starts or ends (often their home). Raw GPS stays in ride_points, never readable.
-- rides.stolen: who this ride took hexagons from ([{username, count}], top 5).
--
-- Who sees what: your own rides, plus finished, unflagged rides of riders who share a club with you.
-- Safe to run once on the live database (also safe to re-run).

alter table public.rides add column if not exists preview jsonb;
alter table public.rides add column if not exists stolen jsonb not null default '[]'::jsonb;

-- Clients read rides only through these functions (and their own rows, as before).
create or replace function public.can_see_ride(p_owner uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    p_owner = auth.uid()
    or exists (
      select 1
      from public.club_members a
      join public.club_members b on b.club_id = a.club_id
      where a.user_id = auth.uid() and b.user_id = p_owner
    )
  );
$$;

create or replace function public.get_feed(p_limit integer default 30)
returns table (
  id uuid, user_id uuid, username text, color text, sport text,
  started_at timestamptz, ended_at timestamptz, distance_m double precision,
  hexes_captured integer, loops_closed integer, status text, source text,
  preview jsonb, stolen jsonb
)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.user_id, p.username, p.color, r.sport,
         r.started_at, r.ended_at, r.distance_m,
         r.hexes_captured, r.loops_closed, r.status, r.source,
         r.preview, r.stolen
  from public.rides r
  join public.profiles p on p.id = r.user_id
  where public.can_see_ride(r.user_id)
    and (r.user_id = auth.uid() or (r.status = 'finished' and not r.flagged))
    and r.started_at > now() - interval '30 days'
  order by r.started_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 50);
$$;

create or replace function public.get_activity(p_ride uuid)
returns table (
  id uuid, user_id uuid, username text, color text, sport text,
  started_at timestamptz, ended_at timestamptz, distance_m double precision,
  hexes_captured integer, loops_closed integer, status text, source text,
  preview jsonb, stolen jsonb
)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.user_id, p.username, p.color, r.sport,
         r.started_at, r.ended_at, r.distance_m,
         r.hexes_captured, r.loops_closed, r.status, r.source,
         r.preview, r.stolen
  from public.rides r
  join public.profiles p on p.id = r.user_id
  where r.id = p_ride
    and public.can_see_ride(r.user_id)
    and (r.user_id = auth.uid() or (r.status = 'finished' and not r.flagged));
$$;

revoke all on function public.can_see_ride(uuid), public.get_feed(integer), public.get_activity(uuid) from public, anon;
grant execute on function public.get_feed(integer), public.get_activity(uuid) to authenticated;
