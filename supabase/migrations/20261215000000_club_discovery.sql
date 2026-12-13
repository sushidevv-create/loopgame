-- Club discovery: owners can list a club publicly; riders browse public clubs and ask to join;
-- owners accept or decline requests, rename the club, reset the invite code and remove members.
-- Safe to run once on the live database (also safe to re-run: every statement is idempotent).

alter table public.clubs add column if not exists is_public boolean not null default false;

create table if not exists public.club_join_requests (
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (club_id, user_id)
);
create index if not exists club_join_requests_user_idx on public.club_join_requests (user_id);
alter table public.club_join_requests enable row level security;
-- No policies: only reachable through the functions below.
revoke all on public.club_join_requests from anon, authenticated;

-- Owner check used by the functions below.
create or replace function public.is_club_owner(p_club uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.club_members
    where club_id = p_club and user_id = auth.uid() and role = 'owner'
  );
$$;

-- get_my_clubs gains is_public and (for owners) the number of waiting requests.
drop function if exists public.get_my_clubs();
create function public.get_my_clubs()
returns table (id uuid, name text, code text, role text, members bigint, is_public boolean, requests bigint)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.name, c.code, m.role,
         (select count(*) from public.club_members x where x.club_id = c.id),
         c.is_public,
         case when m.role = 'owner'
              then (select count(*) from public.club_join_requests r where r.club_id = c.id)
              else 0 end
  from public.club_members m
  join public.clubs c on c.id = m.club_id
  where m.user_id = auth.uid()
  order by m.joined_at;
$$;

-- Public clubs I'm not in, biggest first, with whether I've already asked. Optional name search.
create or replace function public.list_public_clubs(p_search text default null)
returns table (id uuid, name text, members bigint, requested boolean)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.name,
         (select count(*) from public.club_members x where x.club_id = c.id) as members,
         exists (select 1 from public.club_join_requests r where r.club_id = c.id and r.user_id = auth.uid())
  from public.clubs c
  where c.is_public
    and auth.uid() is not null
    and not exists (select 1 from public.club_members m where m.club_id = c.id and m.user_id = auth.uid())
    and (p_search is null or btrim(p_search) = '' or c.name ilike '%' || btrim(p_search) || '%')
  order by members desc, c.name
  limit 50;
$$;

create or replace function public.request_join_club(p_club uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from public.clubs where id = p_club and is_public) then
    raise exception 'That club isn''t taking requests.';
  end if;
  if exists (select 1 from public.club_members where club_id = p_club and user_id = uid) then
    return;
  end if;
  if (select count(*) from public.club_join_requests where user_id = uid) >= 10 then
    raise exception 'You have 10 requests waiting. Wait for an answer, or cancel one.';
  end if;
  insert into public.club_join_requests (club_id, user_id) values (p_club, uid) on conflict do nothing;
end;
$$;

create or replace function public.cancel_join_request(p_club uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.club_join_requests where club_id = p_club and user_id = auth.uid();
$$;

-- Owners only: who is waiting to join.
create or replace function public.get_join_requests(p_club uuid)
returns table (user_id uuid, username text, color text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select r.user_id, p.username, p.color, r.created_at
  from public.club_join_requests r
  join public.profiles p on p.id = r.user_id
  where r.club_id = p_club and public.is_club_owner(p_club)
  order by r.created_at;
$$;

create or replace function public.answer_join_request(p_club uuid, p_user uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_club_owner(p_club) then raise exception 'Only the club owner can do that.'; end if;
  if not exists (select 1 from public.club_join_requests where club_id = p_club and user_id = p_user) then
    raise exception 'That request is no longer waiting.';
  end if;
  delete from public.club_join_requests where club_id = p_club and user_id = p_user;
  if p_accept then
    insert into public.club_members (club_id, user_id) values (p_club, p_user) on conflict do nothing;
  end if;
end;
$$;

-- Members of a club (members only), for the owner's "remove member" list.
create or replace function public.get_club_members(p_club uuid)
returns table (user_id uuid, username text, color text, role text, joined_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select m.user_id, p.username, p.color, m.role, m.joined_at
  from public.club_members m
  join public.profiles p on p.id = m.user_id
  where m.club_id = p_club
    and exists (select 1 from public.club_members me where me.club_id = p_club and me.user_id = auth.uid())
  order by m.role desc, m.joined_at;
$$;

create or replace function public.set_club_public(p_club uuid, p_public boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_club_owner(p_club) then raise exception 'Only the club owner can do that.'; end if;
  update public.clubs set is_public = p_public where id = p_club;
  -- Going private: waiting requests can't be answered from the list any more.
  if not p_public then delete from public.club_join_requests where club_id = p_club; end if;
end;
$$;

create or replace function public.rename_club(p_club uuid, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_club_owner(p_club) then raise exception 'Only the club owner can do that.'; end if;
  update public.clubs set name = btrim(p_name) where id = p_club;
end;
$$;

-- New invite code: old invite links stop working.
create or replace function public.reset_club_code(p_club uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  c text;
begin
  if not public.is_club_owner(p_club) then raise exception 'Only the club owner can do that.'; end if;
  update public.clubs set code = public.new_club_code() where id = p_club returning code into c;
  return c;
end;
$$;

create or replace function public.remove_club_member(p_club uuid, p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_club_owner(p_club) then raise exception 'Only the club owner can do that.'; end if;
  if p_user = auth.uid() then raise exception 'You can’t remove yourself. Leave the club instead.'; end if;
  delete from public.club_members where club_id = p_club and user_id = p_user and role <> 'owner';
end;
$$;

-- Joining with an invite code also clears a waiting request for that club.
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
  delete from public.club_join_requests where club_id = c.id and user_id = uid;
  return query select c.id, c.name;
end;
$$;

-- Grants: signed-in riders only; nothing for anonymous visitors.
revoke all on function
  public.is_club_owner(uuid),
  public.get_my_clubs(),
  public.list_public_clubs(text),
  public.request_join_club(uuid),
  public.cancel_join_request(uuid),
  public.get_join_requests(uuid),
  public.answer_join_request(uuid, uuid, boolean),
  public.get_club_members(uuid),
  public.set_club_public(uuid, boolean),
  public.rename_club(uuid, text),
  public.reset_club_code(uuid),
  public.remove_club_member(uuid, uuid),
  public.join_club(text)
from public, anon;

grant execute on function
  public.get_my_clubs(),
  public.list_public_clubs(text),
  public.request_join_club(uuid),
  public.cancel_join_request(uuid),
  public.get_join_requests(uuid),
  public.answer_join_request(uuid, uuid, boolean),
  public.get_club_members(uuid),
  public.set_club_public(uuid, boolean),
  public.rename_club(uuid, text),
  public.reset_club_code(uuid),
  public.remove_club_member(uuid, uuid),
  public.join_club(text)
to authenticated;
