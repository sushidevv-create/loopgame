-- Followers replace clubs.
--
-- profiles.is_private: private profiles (the default) approve each follower; public ones are
--   followed straight away and anyone signed in can see their rides.
-- follows: who follows whom. status 'pending' until a private rider accepts.
-- follow_codes: each rider's "follow me" invite code (/join/<code>). Kept in its own table so
--   nobody can read another rider's code and skip their approval.
--
-- Clubs are hidden, not deleted: their tables and functions stay, but nothing in the app uses them.
-- Riders who shared a club now follow each other, so nobody's feed or board goes empty.
-- Old club invite links keep working: they follow the club's creator.
--
-- Safe to run once on the live database (also safe to re-run).

alter table public.profiles add column if not exists is_private boolean not null default true;

create table if not exists public.follows (
  follower uuid not null references public.profiles (id) on delete cascade,
  followee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (follower, followee),
  check (follower <> followee)
);
create index if not exists follows_followee_idx on public.follows (followee, status);

create table if not exists public.follow_codes (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  code text not null unique default public.new_club_code()
);

alter table public.follows enable row level security;
alter table public.follow_codes enable row level security;
revoke all on public.follows, public.follow_codes from anon, authenticated;

-- Club-mates follow each other.
insert into public.follows (follower, followee, status)
select distinct a.user_id, b.user_id, 'accepted'
from public.club_members a
join public.club_members b on b.club_id = a.club_id and b.user_id <> a.user_id
on conflict (follower, followee) do update set status = 'accepted';

-- ---------------------------------------------------------------------------
-- Helpers

create or replace function public.follow_status(p_from uuid, p_to uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when p_from = p_to then 'self'
    else coalesce((select f.status from public.follows f where f.follower = p_from and f.followee = p_to), 'none')
  end;
$$;

-- You see a rider's rides if they're yours, their profile is public, or you follow them (accepted).
create or replace function public.can_see_ride(p_owner uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    p_owner = auth.uid()
    or exists (select 1 from public.profiles p where p.id = p_owner and not p.is_private)
    or exists (select 1 from public.follows f where f.follower = auth.uid() and f.followee = p_owner and f.status = 'accepted')
  );
$$;

-- ---------------------------------------------------------------------------
-- Feed: your rides plus rides of riders you follow (accepted).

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
  where (
      r.user_id = auth.uid()
      or exists (select 1 from public.follows f where f.follower = auth.uid() and f.followee = r.user_id and f.status = 'accepted')
    )
    and (r.user_id = auth.uid() or (r.status = 'finished' and not r.flagged))
    and r.started_at > now() - interval '30 days'
  order by r.started_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 50);
$$;

-- One rider's activities, for their profile page.
create or replace function public.get_rider_activities(p_user uuid, p_limit integer default 30)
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
  where r.user_id = p_user
    and public.can_see_ride(p_user)
    and (r.user_id = auth.uid() or (r.status = 'finished' and not r.flagged))
  order by r.started_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 50);
$$;

-- ---------------------------------------------------------------------------
-- Profiles

create or replace function public.get_rider(p_user uuid)
returns table (
  id uuid, username text, color text, is_private boolean,
  followers bigint, following bigint, activities bigint,
  my_status text, their_status text, can_see boolean
)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.username, p.color, p.is_private,
         (select count(*) from public.follows f where f.followee = p.id and f.status = 'accepted'),
         (select count(*) from public.follows f where f.follower = p.id and f.status = 'accepted'),
         (select count(*) from public.rides r where r.user_id = p.id and r.status = 'finished' and not r.flagged),
         public.follow_status(auth.uid(), p.id),
         public.follow_status(p.id, auth.uid()),
         public.can_see_ride(p.id)
  from public.profiles p
  where p.id = p_user and auth.uid() is not null;
$$;

create or replace function public.search_riders(p_search text)
returns table (id uuid, username text, color text, is_private boolean, my_status text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.username, p.color, p.is_private, public.follow_status(auth.uid(), p.id)
  from public.profiles p
  where auth.uid() is not null
    and p.onboarded
    and p.id <> auth.uid()
    and char_length(btrim(coalesce(p_search, ''))) >= 2
    and p.username ilike '%' || replace(replace(btrim(p_search), '%', ''), '_', '\_') || '%'
  order by (lower(p.username) = lower(btrim(p_search))) desc, char_length(p.username), p.username
  limit 20;
$$;

-- Followers or following of a rider. Visible for yourself, public riders, and riders you follow.
create or replace function public.get_follows(p_user uuid, p_kind text)
returns table (id uuid, username text, color text, my_status text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.username, p.color, public.follow_status(auth.uid(), p.id)
  from public.follows f
  join public.profiles p on p.id = case when p_kind = 'followers' then f.follower else f.followee end
  where f.status = 'accepted'
    and case when p_kind = 'followers' then f.followee = p_user else f.follower = p_user end
    and p_kind in ('followers', 'following')
    and public.can_see_ride(p_user)
  order by p.username
  limit 500;
$$;

create or replace function public.get_follow_requests()
returns table (id uuid, username text, color text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.username, p.color, f.created_at
  from public.follows f
  join public.profiles p on p.id = f.follower
  where f.followee = auth.uid() and f.status = 'pending'
  order by f.created_at desc
  limit 200;
$$;

-- ---------------------------------------------------------------------------
-- Actions

create or replace function public.follow_user(p_user uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  st text;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if p_user = uid then raise exception 'You can’t follow yourself.'; end if;
  if not exists (select 1 from public.profiles where id = p_user and onboarded) then
    raise exception 'Rider not found.';
  end if;
  if (select count(*) from public.follows where follower = uid) >= 1000 then
    raise exception 'You can follow up to 1,000 riders.';
  end if;
  if (select count(*) from public.follows where follower = uid and status = 'pending') >= 100 then
    raise exception 'You have 100 requests waiting. Cancel some first.';
  end if;
  select case when is_private then 'pending' else 'accepted' end into st from public.profiles where id = p_user;
  insert into public.follows (follower, followee, status) values (uid, p_user, st)
  on conflict (follower, followee) do nothing;
  return public.follow_status(uid, p_user);
end;
$$;

-- Unfollow, or cancel a request.
create or replace function public.unfollow_user(p_user uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.follows where follower = auth.uid() and followee = p_user;
$$;

create or replace function public.answer_follow_request(p_user uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_accept then
    update public.follows set status = 'accepted'
    where follower = p_user and followee = auth.uid() and status = 'pending';
  else
    delete from public.follows where follower = p_user and followee = auth.uid() and status = 'pending';
  end if;
end;
$$;

create or replace function public.remove_follower(p_user uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.follows where follower = p_user and followee = auth.uid();
$$;

-- Going public accepts everyone who was waiting.
create or replace function public.set_private(p_private boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  update public.profiles set is_private = p_private where id = auth.uid();
  if not p_private then
    update public.follows set status = 'accepted' where followee = auth.uid() and status = 'pending';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- "Follow me" invite links: /join/<code>

create or replace function public.get_my_follow_code()
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  c text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select code into c from public.follow_codes where user_id = auth.uid();
  if c is null then
    insert into public.follow_codes (user_id) values (auth.uid())
    on conflict (user_id) do nothing;
    select code into c from public.follow_codes where user_id = auth.uid();
  end if;
  return c;
end;
$$;

create or replace function public.reset_follow_code()
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  c text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into public.follow_codes (user_id) values (auth.uid())
  on conflict (user_id) do update set code = public.new_club_code()
  returning code into c;
  return c;
end;
$$;

-- Whose link is this? Also works for old club links (the club's creator). Open to signed-out visitors.
create or replace function public.follow_link_owner(p_code text)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select fc.user_id from public.follow_codes fc where fc.code = lower(btrim(p_code))),
    (select c.created_by from public.clubs c where c.code = lower(btrim(p_code)))
  );
$$;

create or replace function public.follow_preview(p_code text)
returns table (username text, color text, followers bigint)
language sql stable security definer set search_path = ''
as $$
  select p.username, p.color,
         (select count(*) from public.follows f where f.followee = p.id and f.status = 'accepted')
  from public.profiles p
  where p.id = public.follow_link_owner(p_code) and p.onboarded;
$$;

-- Opening someone's link follows them straight away: sharing the link is their approval.
create or replace function public.follow_by_code(p_code text)
returns table (id uuid, username text)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  owner uuid := public.follow_link_owner(p_code);
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if owner is null or not exists (select 1 from public.profiles where id = owner and onboarded) then
    raise exception 'That link doesn’t work any more. Ask for a new one.';
  end if;
  if owner <> uid then
    insert into public.follows (follower, followee, status) values (uid, owner, 'accepted')
    on conflict (follower, followee) do update set status = 'accepted';
  end if;
  return query select p.id, p.username from public.profiles p where p.id = owner;
end;
$$;

-- ---------------------------------------------------------------------------
-- Following leaderboards: you plus riders you follow (accepted).

create or replace function public.get_following_today(p_sport text default 'bike')
returns table (rank bigint, user_id uuid, username text, color text, hexes bigint, riders bigint)
language sql stable security definer set search_path = ''
as $$
  with members as (
    select auth.uid() as user_id where auth.uid() is not null
    union
    select f.followee from public.follows f where f.follower = auth.uid() and f.status = 'accepted'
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

create or replace function public.get_following_season(p_sport text default 'bike')
returns table (rank bigint, user_id uuid, username text, color text, points bigint, days_in_top10 bigint)
language sql stable security definer set search_path = ''
as $$
  with members as (
    select auth.uid() as user_id where auth.uid() is not null
    union
    select f.followee from public.follows f where f.follower = auth.uid() and f.status = 'accepted'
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

-- ---------------------------------------------------------------------------
-- Grants

revoke all on function
  public.follow_status(uuid, uuid),
  public.follow_link_owner(text),
  public.get_rider_activities(uuid, integer),
  public.get_rider(uuid),
  public.search_riders(text),
  public.get_follows(uuid, text),
  public.get_follow_requests(),
  public.follow_user(uuid),
  public.unfollow_user(uuid),
  public.answer_follow_request(uuid, boolean),
  public.remove_follower(uuid),
  public.set_private(boolean),
  public.get_my_follow_code(),
  public.reset_follow_code(),
  public.follow_preview(text),
  public.follow_by_code(text),
  public.get_following_today(text),
  public.get_following_season(text)
from public, anon;

grant execute on function
  public.get_rider_activities(uuid, integer),
  public.get_rider(uuid),
  public.search_riders(text),
  public.get_follows(uuid, text),
  public.get_follow_requests(),
  public.follow_user(uuid),
  public.unfollow_user(uuid),
  public.answer_follow_request(uuid, boolean),
  public.remove_follower(uuid),
  public.set_private(boolean),
  public.get_my_follow_code(),
  public.reset_follow_code(),
  public.follow_preview(text),
  public.follow_by_code(text),
  public.get_following_today(text),
  public.get_following_season(text)
to authenticated;

-- The welcome screen shows whose link it is before sign-in.
grant execute on function public.follow_preview(text) to anon;
