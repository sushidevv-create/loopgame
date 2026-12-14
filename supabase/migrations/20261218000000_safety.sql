-- Safety for the App Store: age check, block, report, delete account.
--
-- profiles.birth_year: set once through set_birth_year(); LOOP is for people 13 and older.
-- blocks: either side of a block stops seeing the other (feed, profile, search, follows).
--   Blocking also ends any follow between the two.
-- reports: what players report about each other. Nobody can read them from the app; the
--   owner reads them in the Supabase dashboard.
-- delete_my_account(): removes the signed-in player and everything of theirs.
--
-- Safe to run once on the live database (also safe to re-run).

alter table public.profiles add column if not exists birth_year smallint
  check (birth_year is null or birth_year between 1900 and 2100);

create table if not exists public.blocks (
  blocker uuid not null references public.profiles (id) on delete cascade,
  blocked uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index if not exists blocks_blocked_idx on public.blocks (blocked);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid references public.profiles (id) on delete set null,
  reported uuid references public.profiles (id) on delete set null,
  reported_name text,
  reason text not null check (reason in ('name', 'harassment', 'cheating', 'location', 'other')),
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists reports_created_idx on public.reports (created_at desc);

alter table public.blocks enable row level security;
alter table public.reports enable row level security;
revoke all on public.blocks, public.reports from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers

create or replace function public.is_blocked(p_a uuid, p_b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.blocks b
    where (b.blocker = p_a and b.blocked = p_b) or (b.blocker = p_b and b.blocked = p_a)
  );
$$;

-- Same as before, plus: nobody sees across a block.
create or replace function public.can_see_ride(p_owner uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    p_owner = auth.uid()
    or (
      not public.is_blocked(auth.uid(), p_owner)
      and (
        exists (select 1 from public.profiles p where p.id = p_owner and not p.is_private)
        or exists (select 1 from public.follows f where f.follower = auth.uid() and f.followee = p_owner and f.status = 'accepted')
      )
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- Age

create or replace function public.set_birth_year(p_year integer)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_year is null or p_year < 1900 or p_year > extract(year from now())::int then
    raise exception 'Enter the year you were born.';
  end if;
  if extract(year from now())::int - p_year < 13 then
    raise exception 'LOOP is for people 13 and older.';
  end if;
  update public.profiles set birth_year = p_year where id = auth.uid();
  -- Under 18s start private (everyone does today, but keep it true if that changes).
  if extract(year from now())::int - p_year < 18 then
    update public.profiles set is_private = true where id = auth.uid();
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles and search hide blocked players (both ways)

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
  where p.id = p_user and auth.uid() is not null and not public.is_blocked(auth.uid(), p.id);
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
    and not public.is_blocked(auth.uid(), p.id)
    and char_length(btrim(coalesce(p_search, ''))) >= 2
    and p.username ilike '%' || replace(replace(btrim(p_search), '%', ''), '_', '\_') || '%'
  order by (lower(p.username) = lower(btrim(p_search))) desc, char_length(p.username), p.username
  limit 20;
$$;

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
  if not exists (select 1 from public.profiles where id = p_user and onboarded) or public.is_blocked(uid, p_user) then
    raise exception 'Player not found.';
  end if;
  if (select count(*) from public.follows where follower = uid) >= 1000 then
    raise exception 'You can follow up to 1,000 players.';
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
  if owner is null or not exists (select 1 from public.profiles where id = owner and onboarded) or public.is_blocked(uid, owner) then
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
-- Block, report

create or replace function public.block_user(p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if p_user = uid then raise exception 'You can’t block yourself.'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'Player not found.'; end if;
  if (select count(*) from public.blocks where blocker = uid) >= 1000 then
    raise exception 'You can block up to 1,000 players.';
  end if;
  insert into public.blocks (blocker, blocked) values (uid, p_user) on conflict do nothing;
  delete from public.follows
  where (follower = uid and followee = p_user) or (follower = p_user and followee = uid);
end;
$$;

create or replace function public.unblock_user(p_user uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.blocks where blocker = auth.uid() and blocked = p_user;
$$;

create or replace function public.get_blocks()
returns table (id uuid, username text, color text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.username, p.color
  from public.blocks b
  join public.profiles p on p.id = b.blocked
  where b.blocker = auth.uid()
  order by b.created_at desc
  limit 1000;
$$;

create or replace function public.report_user(p_user uuid, p_reason text, p_note text default null, p_block boolean default false)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if p_user = uid then raise exception 'You can’t report yourself.'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'Player not found.'; end if;
  if (select count(*) from public.reports where reporter = uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You’ve sent a lot of reports today. Try again tomorrow.';
  end if;
  insert into public.reports (reporter, reported, reported_name, reason, note)
  values (uid, p_user, (select username from public.profiles where id = p_user), p_reason, nullif(btrim(coalesce(p_note, '')), ''));
  if p_block then perform public.block_user(p_user); end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Delete account: removes the sign-in, which removes the profile and everything that hangs off it.

create or replace function public.delete_my_account()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in'; end if;
  delete from auth.users where id = uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants

revoke all on function
  public.is_blocked(uuid, uuid),
  public.set_birth_year(integer),
  public.block_user(uuid),
  public.unblock_user(uuid),
  public.get_blocks(),
  public.report_user(uuid, text, text, boolean),
  public.delete_my_account()
from public, anon;

grant execute on function
  public.set_birth_year(integer),
  public.block_user(uuid),
  public.unblock_user(uuid),
  public.get_blocks(),
  public.report_user(uuid, text, text, boolean),
  public.delete_my_account()
to authenticated;
