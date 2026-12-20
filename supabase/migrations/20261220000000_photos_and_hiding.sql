-- Profile photos, and hiding the start and end of walks (December 2026).
--
-- Photos: players upload a small JPEG (the app re-saves it at 512 px, which also drops any location
--   stored inside the photo) to the public `avatars` storage bucket, in a folder named after their
--   user id. profiles.avatar_path points at it; everyone signed in can read it, like the username.
-- Hiding: each player picks how much of the start and end of their walks to hide (0–5000 m,
--   200 m by default). When a walk ends, the `ride` function trims the shared walk shape by that much
--   and marks the player's hexes near the start and end as hidden: other players don't see them on
--   the map (they still belong to the player and can still be taken by walking there).
--
-- Safe to run once on the live database (also safe to re-run).

-- Profiles ------------------------------------------------------------------
alter table public.profiles add column if not exists hide_m integer not null default 200
  check (hide_m between 0 and 5000);
alter table public.profiles add column if not exists avatar_path text
  check (avatar_path is null or avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9_-]{1,40}\.jpg$');

-- Everyone signed in can see photos; the hiding distance stays private (it would say how far to look).
grant select (avatar_path) on public.profiles to authenticated;

create or replace function public.get_my_settings()
returns table (hide_m integer, avatar_path text)
language sql stable security definer set search_path = ''
as $$
  select p.hide_m, p.avatar_path from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.set_hide_distance(p_m integer)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_m is null or p_m < 0 or p_m > 5000 then raise exception 'Pick between 0 and 5 km.'; end if;
  update public.profiles set hide_m = p_m where id = auth.uid();
end;
$$;

-- Only a file in your own folder; null removes the photo.
create or replace function public.set_avatar(p_path text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_path is not null and split_part(p_path, '/', 1) <> auth.uid()::text then
    raise exception 'That photo isn’t yours.';
  end if;
  update public.profiles set avatar_path = p_path where id = auth.uid();
end;
$$;

revoke all on function public.get_my_settings(), public.set_hide_distance(integer), public.set_avatar(text) from public, anon;
grant execute on function public.get_my_settings(), public.set_hide_distance(integer), public.set_avatar(text) to authenticated;

-- Hexes -----------------------------------------------------------------------
alter table public.hex_ownership add column if not exists hidden boolean not null default false;

drop policy if exists "the map is visible to signed-in users" on public.hex_ownership;
drop policy if exists "the map is visible to signed-in users, except walks in progress" on public.hex_ownership;
drop policy if exists "the map is visible to signed-in users, except walks in progress and hidden ends" on public.hex_ownership;
create policy "the map is visible to signed-in users, except walks in progress and hidden ends"
  on public.hex_ownership for select to authenticated
  using (
    owner = (select auth.uid())
    or (not hidden and owner <> all (array(select private.walkers_now())))
  );

-- Photo storage (only on Supabase; the local test database has no storage schema) -------------
do $outer$
begin
  if to_regclass('storage.buckets') is null then return; end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatars', 'avatars', true, 1048576, array['image/jpeg'])
  on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg'];

  execute 'drop policy if exists "avatars: players add their own photo" on storage.objects';
  execute 'drop policy if exists "avatars: players see their own files" on storage.objects';
  execute 'drop policy if exists "avatars: players delete their own photo" on storage.objects';
  execute $p$create policy "avatars: players add their own photo" on storage.objects for insert to authenticated
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
  execute $p$create policy "avatars: players see their own files" on storage.objects for select to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
  execute $p$create policy "avatars: players delete their own photo" on storage.objects for delete to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
end
$outer$;
