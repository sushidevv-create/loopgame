-- LOOP v1 (points only) — database schema
-- Run once in the Supabase SQL editor (or `supabase db push`).

create extension if not exists pg_cron;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- One profile per signed-up user (created automatically by a trigger below).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
    check (char_length(username) between 3 and 20 and username ~ '^[A-Za-z0-9_.-]+$'),
  color text not null default '#C6F432' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  onboarded boolean not null default false,   -- true once the rider has picked a name and seen the intro
  created_at timestamptz not null default now()
);

-- One row per ride. Only the `ride` edge function writes here.
create table public.rides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'finished')),
  source text not null default 'live' check (source in ('live', 'import')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  distance_m double precision not null default 0,        -- shown to the rider
  banked_distance_m double precision not null default 0, -- distance of trails already closed or broken
  hexes_captured integer not null default 0,
  loops_closed integer not null default 0,
  last_point_t bigint,                                   -- ms epoch of the last accepted GPS point
  trail_from_seq bigint,                                 -- where the rider's open (unclosed) trail starts
  flagged boolean not null default false,
  flag_reason text
);
create index rides_user_started_idx on public.rides (user_id, started_at desc);

-- Raw GPS points. Never readable by clients.
create table public.ride_points (
  seq bigint generated always as identity primary key,
  ride_id uuid not null references public.rides (id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  t bigint not null,          -- ms epoch from the phone
  accuracy real               -- metres, null if unknown
);
create index ride_points_ride_seq_idx on public.ride_points (ride_id, seq);

-- Who owns each hexagon in each daily round. Rounds run 00:00–24:00 UTC.
create table public.hex_ownership (
  round_date date not null,
  h3 text not null,
  owner uuid not null references public.profiles (id) on delete cascade,
  lat double precision not null,   -- hexagon centre, for map bounding-box queries
  lng double precision not null,
  boundary jsonb not null,         -- [[lat,lng] x6], so the app needs no H3 library
  captured_at timestamptz not null default now(),
  primary key (round_date, h3)
);
create index hex_ownership_round_latlng_idx on public.hex_ownership (round_date, lat, lng);
create index hex_ownership_round_owner_idx on public.hex_ownership (round_date, owner);

-- Points awarded to the daily top 10 when a round closes.
create table public.points_ledger (
  round_date date not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  rank integer not null,
  hexes integer not null,
  points integer not null,
  created_at timestamptz not null default now(),
  primary key (round_date, user_id)
);

-- Clubs: a group of riders with its own leaderboard, joined through an invite link.
create or replace function public.new_club_code()
returns text language sql volatile
as $$
  -- 8 characters, no look-alikes (no 0/o, 1/l/i)
  select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', 1 + floor(random() * 31)::int, 1), '')
  from generate_series(1, 8)
$$;

create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 3 and 40),
  code text not null unique default public.new_club_code(),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.club_members (
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (club_id, user_id)
);
create index club_members_user_idx on public.club_members (user_id);

-- Rider feedback from the app. Written only by the `ride` server function, which can also
-- file it as a GitHub issue for the build loop. Never readable by clients.
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  message text not null check (char_length(message) between 3 and 2000),
  context jsonb not null default '{}'::jsonb,
  issue_url text,
  created_at timestamptz not null default now()
);
create index feedback_user_created_idx on public.feedback (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.rides enable row level security;
alter table public.ride_points enable row level security;
alter table public.hex_ownership enable row level security;
alter table public.points_ledger enable row level security;
alter table public.clubs enable row level security;
alter table public.club_members enable row level security;
alter table public.feedback enable row level security;
-- clubs, club_members, feedback: no policies → only reachable through functions below / the server.

create policy "profiles are visible to signed-in users"
  on public.profiles for select to authenticated using (true);
create policy "riders update their own profile"
  on public.profiles for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);

create policy "riders see their own rides"
  on public.rides for select to authenticated using (auth.uid() = user_id);

-- ride_points: no policies → only the service role (edge function) can touch it.

create policy "the map is visible to signed-in users"
  on public.hex_ownership for select to authenticated using (true);

create policy "points are visible to signed-in users"
  on public.points_ledger for select to authenticated using (true);

-- Live map updates
alter publication supabase_realtime add table public.hex_ownership;

-- ---------------------------------------------------------------------------
-- New user → profile with a random name and colour
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  palette text[] := array['#C6F432', '#FF8A4C', '#5AA9FF', '#A78BFA', '#F472B6', '#2DD4BF'];
begin
  insert into public.profiles (id, username, color)
  values (
    new.id,
    'rider_' || substr(replace(new.id::text, '-', ''), 1, 6),
    -- rotate through the palette so neighbours rarely share a colour
    palette[1 + ((select count(*) from public.profiles) % array_length(palette, 1))::int]
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Read functions used by the app
-- ---------------------------------------------------------------------------

create or replace function public.today_utc()
returns date language sql stable
as $$ select (now() at time zone 'utc')::date $$;

-- Hexagons inside the visible map area, for today's round.
create or replace function public.get_hexes(
  min_lat double precision, min_lng double precision,
  max_lat double precision, max_lng double precision
)
returns table (h3 text, owner uuid, color text, boundary jsonb)
language sql stable
as $$
  select h.h3, h.owner, p.color, h.boundary
  from public.hex_ownership h
  join public.profiles p on p.id = h.owner
  where h.round_date = public.today_utc()
    and h.lat between min_lat and max_lat
    and h.lng between min_lng and max_lng
  limit 4000;
$$;

-- Today's ranking. With a centre point, only hexagons within radius_km count ("Near me").
-- `points` = what the rider would get if the round ended now (global ranking only).
create or replace function public.get_today_leaderboard(
  center_lat double precision default null,
  center_lng double precision default null,
  radius_km double precision default 25,
  lim integer default 50
)
returns table (rank bigint, user_id uuid, username text, color text, hexes bigint, points integer, riders bigint)
language sql stable
as $$
  with scope as (
    select h.owner, count(*) as hexes
    from public.hex_ownership h
    where h.round_date = public.today_utc()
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

-- The signed-in rider's position today (global).
create or replace function public.get_my_today()
returns table (rank bigint, hexes bigint, riders bigint)
language sql stable
as $$
  with scope as (
    select owner, count(*) as hexes
    from public.hex_ownership
    where round_date = public.today_utc()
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

-- Season = calendar month (UTC).
create or replace function public.get_season_leaderboard(lim integer default 50)
returns table (rank bigint, user_id uuid, username text, color text, points bigint, days_in_top10 bigint)
language sql stable
as $$
  with s as (
    select user_id, sum(points) as pts, count(*) as days
    from public.points_ledger
    where round_date >= date_trunc('month', public.today_utc())::date
    group by user_id
  )
  select row_number() over (order by s.pts desc, s.user_id), s.user_id, p.username, p.color, s.pts, s.days
  from s
  join public.profiles p on p.id = s.user_id
  order by 1
  limit lim;
$$;

create or replace function public.get_my_stats()
returns table (season_points bigint, season_rank bigint, season_distance_m double precision, season_hexes bigint)
language sql stable
as $$
  with month_start as (select date_trunc('month', public.today_utc())::date as d),
  pts as (
    select user_id, sum(points) as pts
    from public.points_ledger, month_start
    where round_date >= month_start.d
    group by user_id
  ),
  ranked as (
    select user_id, pts, row_number() over (order by pts desc, user_id) as rank from pts
  ),
  mine as (
    select coalesce(sum(distance_m), 0) as dist, coalesce(sum(hexes_captured), 0) as hexes
    from public.rides, month_start
    where user_id = auth.uid() and started_at >= month_start.d
  )
  select coalesce((select pts from ranked where user_id = auth.uid()), 0)::bigint,
         (select rank from ranked where user_id = auth.uid()),
         (select dist from mine),
         (select hexes from mine)::bigint;
$$;

-- ---------------------------------------------------------------------------
-- Clubs
-- ---------------------------------------------------------------------------

-- Name and size of a club from its invite code. Works before sign-in (for the invite page).
create or replace function public.club_preview(p_code text)
returns table (name text, members bigint)
language sql stable security definer set search_path = ''
as $$
  select c.name, (select count(*) from public.club_members m where m.club_id = c.id)
  from public.clubs c
  where c.code = lower(btrim(p_code));
$$;

create or replace function public.create_club(p_name text)
returns table (id uuid, name text, code text)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  c public.clubs;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if (select count(*) from public.clubs where created_by = uid) >= 3 then
    raise exception 'You can create up to 3 clubs.';
  end if;
  insert into public.clubs (name, created_by) values (btrim(p_name), uid) returning * into c;
  insert into public.club_members (club_id, user_id, role) values (c.id, uid, 'owner');
  return query select c.id, c.name, c.code;
end;
$$;

create or replace function public.join_club(p_code text)
returns table (id uuid, name text)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  c public.clubs;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  select * into c from public.clubs where code = lower(btrim(p_code));
  if c.id is null then raise exception 'That invite link isn''t valid. Ask for a new one.'; end if;
  insert into public.club_members (club_id, user_id) values (c.id, uid) on conflict do nothing;
  return query select c.id, c.name;
end;
$$;

create or replace function public.leave_club(p_club uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.club_members where club_id = p_club and user_id = auth.uid();
$$;

create or replace function public.get_my_clubs()
returns table (id uuid, name text, code text, role text, members bigint)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.name, c.code, m.role,
         (select count(*) from public.club_members x where x.club_id = c.id)
  from public.club_members m
  join public.clubs c on c.id = m.club_id
  where m.user_id = auth.uid()
  order by m.joined_at;
$$;

-- Today's ranking inside a club: every member, by hexagons held. Members only.
create or replace function public.get_club_today(p_club uuid)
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
             where h.round_date = public.today_utc() and h.owner = mb.user_id) as hexes
    from members mb
  )
  select row_number() over (order by c.hexes desc, p.username), c.user_id, p.username, p.color, c.hexes,
         count(*) over ()
  from counts c
  join public.profiles p on p.id = c.user_id
  order by 1;
$$;

-- Club season (calendar month): each finished day, members are ranked inside the club
-- and the top 10 get 100, 80, 65 … 10 points. Members only.
create or replace function public.get_club_season(p_club uuid)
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

-- ---------------------------------------------------------------------------
-- Closing a round: award points to the top 10. Runs every day at 00:05 UTC.
-- ---------------------------------------------------------------------------

create or replace function public.close_round(d date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  insert into public.points_ledger (round_date, user_id, rank, hexes, points)
  select d, owner, rank, hexes, (array[100, 80, 65, 50, 40, 30, 25, 20, 15, 10])[rank::int]
  from (
    select owner, count(*) as hexes,
           row_number() over (order by count(*) desc, owner) as rank
    from public.hex_ownership
    where round_date = d
    group by owner
  ) x
  where rank <= 10
  on conflict (round_date, user_id) do nothing;
  get diagnostics n = row_count;

  -- Close rides left running past the end of the round.
  update public.rides set status = 'finished', ended_at = now()
  where status = 'active' and started_at < now() - interval '6 hours';

  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Data API access
-- New Supabase projects no longer expose tables and functions automatically, so
-- grant exactly what the app needs. Row level security above still limits rows.
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated, service_role;

-- Signed-in riders: read the map, leaderboards, profiles and their own rides;
-- edit only their own name, colour and onboarding flag.
grant select on public.profiles, public.rides, public.hex_ownership, public.points_ledger to authenticated;
grant update (username, color, onboarded) on public.profiles to authenticated;

-- The `ride` server function uses the service role for all writes.
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Functions: nothing for anonymous visitors except the club invite preview.
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.today_utc(),
  public.get_hexes(double precision, double precision, double precision, double precision),
  public.get_today_leaderboard(double precision, double precision, double precision, integer),
  public.get_my_today(),
  public.get_season_leaderboard(integer),
  public.get_my_stats(),
  public.club_preview(text),
  public.create_club(text),
  public.join_club(text),
  public.leave_club(uuid),
  public.get_my_clubs(),
  public.get_club_today(uuid),
  public.get_club_season(uuid)
to authenticated;
grant execute on function public.club_preview(text) to anon;
grant execute on all functions in schema public to service_role;
revoke execute on function public.close_round(date) from authenticated;

select cron.schedule(
  'close-daily-round',
  '5 0 * * *',
  $$ select public.close_round(((now() at time zone 'utc')::date - 1)) $$
);
