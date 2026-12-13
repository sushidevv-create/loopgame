-- Some Supabase projects are created with "expose new tables automatically" on, which gives
-- anon and authenticated full rights on every table in public. Row level security still
-- blocks rows, but grants should match exactly what the app needs. Safe to run more than once.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select on public.profiles, public.rides, public.hex_ownership, public.points_ledger to authenticated;
grant update (username, color, onboarded) on public.profiles to authenticated;

-- Stop future tables, sequences and functions from being exposed automatically.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;
