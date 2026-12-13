-- Two games in one app: "bike" and "foot" (running and walking).
-- Each sport has its own map, leaderboards, season points and club boards.
-- Safe to run once on the live database (existing rows become "bike").

-- ---------------------------------------------------------------------------
-- Columns and keys
-- ---------------------------------------------------------------------------

alter table public.rides
  add column if not exists sport text not null default 'bike' check (sport in ('bike', 'foot'));

alter table public.hex_ownership
  add column if not exists sport text not null default 'bike' check (sport in ('bike', 'foot'));
alter table public.hex_ownership drop constraint if exists hex_ownership_pkey;
alter table public.hex_ownership add primary key (round_date, sport, h3);
drop index if exists public.hex_ownership_round_latlng_idx;
drop index if exists public.hex_ownership_round_owner_idx;
create index if not exists hex_ownership_round_sport_latlng_idx on public.hex_ownership (round_date, sport, lat, lng);
create index if not exists hex_ownership_round_sport_owner_idx on public.hex_ownership (round_date, sport, owner);

alter table public.points_ledger
  add column if not exists sport text not null default 'bike' check (sport in ('bike', 'foot'));
alter table public.points_ledger drop constraint if exists points_ledger_pkey;
alter table public.points_ledger add primary key (round_date, sport, user_id);

-- ---------------------------------------------------------------------------
-- Read functions: same as before, plus a sport (default 'bike').
-- The old versions are dropped so the app can't call an ambiguous one.
-- ---------------------------------------------------------------------------

drop function if exists public.get_hexes(double precision, double precision, double precision, double precision);
drop function if exists public.get_today_leaderboard(double precision, double precision, double precision, integer);
drop function if exists public.get_my_today();
drop function if exists public.get_season_leaderboard(integer);
drop function if exists public.get_my_stats();
drop function if exists public.get_club_today(uuid);
drop function if exists public.get_club_season(uuid);

create function public.get_hexes(
  min_lat double precision, min_lng double precision,
  max_lat double precision, max_lng double precision,
  p_sport text default 'bike'
)
returns table (h3 text, owner uuid, color text, boundary jsonb)
language sql stable
as $$
  select h.h3, h.owner, p.color, h.boundary
  from public.hex_ownership h
  join public.profiles p on p.id = h.owner
  where h.round_date = public.today_utc()
    and h.sport = p_sport
    and h.lat between min_lat and max_lat
    and h.lng between min_lng and max_lng
  limit 4000;
$$;

create function public.get_today_leaderboard(
  center_lat double precision default null,
  center_lng double precision default null,
  radius_km double precision default 25,
  lim integer default 50,
  p_sport text default 'bike'
)
returns table (rank bigint, user_id uuid, username text, color text, hexes bigint, points integer, riders bigint)
language sql stable
as $$
  with scope as (
    select h.owner, count(*) as hexes
    from public.hex_ownership h
    where h.round_date = public.today_utc()
      and h.sport = p_sport
      and (
        center_lat is null
        or (
          h.lat between center_lat - radius_km / 111.0 and center_lat + radius_km / 111.0
          and h.lng between center_lng - radius_km / (111.0 * cos(radians(center_lat)))
                        and center_lng + radius_km / (111.0 * cos(radians(center_lat)))
        )
      )
    group by h.owner
  ),
  ranked as (
    select owner, hexes,
           row_number() over (order by hexes desc, owner) as rank,
           count(*) over () as riders
    from scope
  )
  select r.rank, r.owner, p.username, p.color, r.hexes,
         case when center_lat is null
              then coalesce((array[100, 80, 65, 50, 40, 30, 25, 20, 15, 10])[r.rank::int], 0)
              else 0 end,
         r.riders
  from ranked r
  join public.profiles p on p.id = r.owner
  order by r.rank
  limit lim;
$$;

create function public.get_my_today(p_sport text default 'bike')
returns table (rank bigint, hexes bigint, riders bigint)
language sql stable
as $$
  with scope as (
    select owner, count(*) as hexes
    from public.hex_ownership
    where round_date = public.today_utc() and sport = p_sport
    group by owner
  ),
  ranked as (
    select owner, hexes, row_number() over (order by hexes desc, owner) as rank,
           count(*) over () as riders
    from scope
  )
  select rank, hexes, riders from ranked where owner = auth.uid()
  union all
  select null::bigint, 0::bigint, (select count(*) from scope)
  where not exists (select 1 from scope where owner = auth.uid());
$$;

create function public.get_season_leaderboard(lim integer default 50, p_sport text default 'bike')
returns table (rank bigint, user_id uuid, username text, color text, points bigint, days_in_top10 bigint)
language sql stable
as $$
  with s as (
    select user_id, sum(points) as pts, count(*) as days
    from public.points_ledger
    where round_date >= date_trunc('month', public.today_utc())::date and sport = p_sport
    group by user_id
  )
  select row_number() over (order by s.pts desc, s.user_id), s.user_id, p.username, p.color, s.pts, s.days
  from s
  join public.profiles p on p.id = s.user_id
  order by 1
  limit lim;
$$;

create function public.get_my_stats(p_sport text default 'bike')
returns table (season_points bigint, season_rank bigint, season_distance_m double precision, season_hexes bigint)
language sql stable
as $$
  with month_start as (select date_trunc('month', public.today_utc())::date as d),
  pts as (
    select user_id, sum(points) as pts
    from public.points_ledger, month_start
    where round_date >= month_start.d and sport = p_sport
    group by user_id
  ),
  ranked as (
    select user_id, pts, row_number() over (order by pts desc, user_id) as rank from pts
  ),
  mine as (
    select coalesce(sum(distance_m), 0) as dist, coalesce(sum(hexes_captured), 0) as hexes
    from public.rides, month_start
    where user_id = auth.uid() and started_at >= month_start.d and sport = p_sport
  )
  select coalesce((select pts from ranked where user_id = auth.uid()), 0)::bigint,
         (select rank from ranked where user_id = auth.uid()),
         (select dist from mine),
         (select hexes from mine)::bigint;
$$;

create function public.get_club_today(p_club uuid, p_sport text default 'bike')
returns table (rank bigint, user_id uuid, username text, color text, hexes bigint, riders bigint)
language sql stable security definer set search_path = ''
as $$
  with members as (
    select m.user_id
    from public.club_members m
    where m.club_id = p_club
      and exists (select 1 from public.club_members me where me.club_id = p_club and me.user_id = auth.uid())
  ),
  counts as (
    select mb.user_id,
           (select count(*) from public.hex_ownership h
             where h.round_date = public.today_utc() and h.sport = p_sport and h.owner = mb.user_id) as hexes
    from members mb
  )
  select row_number() over (order by c.hexes desc, p.username), c.user_id, p.username, p.color, c.hexes,
         count(*) over ()
  from counts c
  join public.profiles p on p.id = c.user_id
  order by 1;
$$;

create function public.get_club_season(p_club uuid, p_sport text default 'bike')
returns table (rank bigint, user_id uuid, username text, color text, points bigint, days_in_top10 bigint)
language sql stable security definer set search_path = ''
as $$
  with members as (
    select m.user_id
    from public.club_members m
    where m.club_id = p_club
      and exists (select 1 from public.club_members me where me.club_id = p_club and me.user_id = auth.uid())
  ),
  daily as (
    select h.round_date, h.owner, count(*) as hexes
    from public.hex_ownership h
    join members m on m.user_id = h.owner
    where h.round_date >= date_trunc('month', public.today_utc())::date
      and h.round_date < public.today_utc()
      and h.sport = p_sport
    group by h.round_date, h.owner
  ),
  ranked as (
    select owner, row_number() over (partition by round_date order by hexes desc, owner) as r
    from daily
  ),
  pts as (
    select owner,
           sum(coalesce((array[100, 80, 65, 50, 40, 30, 25, 20, 15, 10])[r::int], 0)) as points,
           count(*) filter (where r <= 10) as days
    from ranked
    group by owner
  )
  select row_number() over (order by coalesce(pts.points, 0) desc, p.username), m.user_id, p.username, p.color,
         coalesce(pts.points, 0)::bigint, coalesce(pts.days, 0)::bigint
  from members m
  join public.profiles p on p.id = m.user_id
  left join pts on pts.owner = m.user_id
  order by 1;
$$;

-- Closing a round: the top 10 of each sport get points. Same signature, so the daily job keeps working.
create or replace function public.close_round(d date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  insert into public.points_ledger (round_date, sport, user_id, rank, hexes, points)
  select d, sport, owner, rank, hexes, (array[100, 80, 65, 50, 40, 30, 25, 20, 15, 10])[rank::int]
  from (
    select sport, owner, count(*) as hexes,
           row_number() over (partition by sport order by count(*) desc, owner) as rank
    from public.hex_ownership
    where round_date = d
    group by sport, owner
  ) x
  where rank <= 10
  on conflict (round_date, sport, user_id) do nothing;
  get diagnostics n = row_count;

  update public.rides set status = 'finished', ended_at = now()
  where status = 'active' and started_at < now() - interval '6 hours';

  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Access: signed-in riders only (anonymous visitors still get just the invite preview)
-- ---------------------------------------------------------------------------

revoke execute on function
  public.get_hexes(double precision, double precision, double precision, double precision, text),
  public.get_today_leaderboard(double precision, double precision, double precision, integer, text),
  public.get_my_today(text),
  public.get_season_leaderboard(integer, text),
  public.get_my_stats(text),
  public.get_club_today(uuid, text),
  public.get_club_season(uuid, text)
from public, anon;
grant execute on function
  public.get_hexes(double precision, double precision, double precision, double precision, text),
  public.get_today_leaderboard(double precision, double precision, double precision, integer, text),
  public.get_my_today(text),
  public.get_season_leaderboard(integer, text),
  public.get_my_stats(text),
  public.get_club_today(uuid, text),
  public.get_club_season(uuid, text)
to authenticated, service_role;
revoke execute on function public.close_round(date) from public, anon, authenticated;
