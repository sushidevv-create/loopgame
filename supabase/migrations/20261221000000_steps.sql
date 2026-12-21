-- Step check: the phone's step count (since the walk started) on some GPS points, so the server can
-- tell walking from a slow bus or car. Null when the phone doesn't count steps (website, Android,
-- or the player turned the step check off). Like the rest of ride_points, never readable by clients.
-- Safe to run more than once.
alter table public.ride_points add column if not exists steps integer
  check (steps is null or (steps >= 0 and steps <= 1000000));
