-- Back to the original bright palette for new riders (readable on the dark map), after a short-lived
-- light redesign. Matches PALETTE in mobile/src/lib/theme.ts. Existing riders keep their colour. Safe to run more than once.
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

-- The column default too (used only if a profile is ever created another way).
alter table public.profiles alter column color set default '#C6F432';
