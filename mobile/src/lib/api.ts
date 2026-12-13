import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type Hex = { h3: string; owner: string; color: string; boundary: [number, number][] };

export type LeaderRow = {
  rank: number;
  user_id: string;
  username: string;
  color: string;
  hexes: number;
  points: number;
  riders: number;
};

export type SeasonRow = {
  rank: number;
  user_id: string;
  username: string;
  color: string;
  points: number;
  days_in_top10: number;
};

export type MyToday = { rank: number | null; hexes: number; riders: number };
export type MyStats = { season_points: number; season_rank: number | null; season_distance_m: number; season_hexes: number };
export type Profile = { id: string; username: string; color: string; onboarded: boolean };
export type Club = { id: string; name: string; code: string; role: 'owner' | 'member'; members: number };
export type RideRow = {
  id: string;
  started_at: string;
  ended_at: string | null;
  distance_m: number;
  hexes_captured: number;
  loops_closed: number;
  source: 'live' | 'import';
  status: 'active' | 'finished';
};

export type CaptureEvent =
  | { type: 'captured'; hexes: number; stolen: { username: string; count: number }[] }
  | { type: 'too_big'; areaKm2: number }
  | { type: 'too_small' };

export type PointsResponse = {
  accepted: number;
  distanceM: number;
  hexesCaptured: number;
  loopsClosed: number;
  trailStart: { lat: number; lng: number } | null;
  openDistanceM: number;
  events: CaptureEvent[];
  warning: string | null;
};

export type ImportResponse = {
  rideId: string;
  distanceM: number;
  hexesCaptured: number;
  loopsClosed: number;
  events: CaptureEvent[];
};

export type UploadPoint = { lat: number; lng: number; t: number; acc: number | null; mocked?: boolean };

function unwrap<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

const num = (v: unknown) => (v == null ? 0 : Number(v));

// ---------------------------------------------------------------------------
// Reads (database functions)
// ---------------------------------------------------------------------------

export async function getHexes(b: { minLat: number; minLng: number; maxLat: number; maxLng: number }): Promise<Hex[]> {
  const rows = unwrap(
    await supabase.rpc('get_hexes', { min_lat: b.minLat, min_lng: b.minLng, max_lat: b.maxLat, max_lng: b.maxLng }),
  ) as Hex[] | null;
  return rows ?? [];
}

export async function getTodayLeaderboard(near?: { lat: number; lng: number }): Promise<LeaderRow[]> {
  const args = near ? { center_lat: near.lat, center_lng: near.lng, radius_km: 25 } : {};
  const rows = (unwrap(await supabase.rpc('get_today_leaderboard', args)) ?? []) as LeaderRow[];
  return rows.map((r) => ({ ...r, rank: num(r.rank), hexes: num(r.hexes), points: num(r.points), riders: num(r.riders) }));
}

export async function getSeasonLeaderboard(): Promise<SeasonRow[]> {
  const rows = (unwrap(await supabase.rpc('get_season_leaderboard')) ?? []) as SeasonRow[];
  return rows.map((r) => ({ ...r, rank: num(r.rank), points: num(r.points), days_in_top10: num(r.days_in_top10) }));
}

export async function getMyToday(): Promise<MyToday> {
  const rows = (unwrap(await supabase.rpc('get_my_today')) ?? []) as MyToday[];
  const r = rows[0];
  return { rank: r?.rank == null ? null : num(r.rank), hexes: num(r?.hexes), riders: num(r?.riders) };
}

export async function getMyStats(): Promise<MyStats> {
  const rows = (unwrap(await supabase.rpc('get_my_stats')) ?? []) as MyStats[];
  const r = rows[0];
  return {
    season_points: num(r?.season_points),
    season_rank: r?.season_rank == null ? null : num(r.season_rank),
    season_distance_m: num(r?.season_distance_m),
    season_hexes: num(r?.season_hexes),
  };
}

export async function getProfile(id: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('id, username, color, onboarded').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function updateProfile(id: string, patch: Partial<Pick<Profile, 'username' | 'color' | 'onboarded'>>) {
  const { error } = await supabase.from('profiles').update(patch).eq('id', id);
  if (error) {
    if (error.code === '23505') throw new Error('That name is taken.');
    if (error.code === '23514') throw new Error('Names are 3–20 letters, numbers, dots, dashes or underscores.');
    throw new Error(error.message);
  }
}

export async function getRecentRides(userId: string): Promise<RideRow[]> {
  const { data, error } = await supabase
    .from('rides')
    .select('id, started_at, ended_at, distance_m, hexes_captured, loops_closed, source, status')
    .eq('user_id', userId)
    .order('started_at', { ascending: false })
    .limit(10);
  if (error) throw new Error(error.message);
  return (data ?? []) as RideRow[];
}

// ---------------------------------------------------------------------------
// Clubs
// ---------------------------------------------------------------------------

export async function getMyClubs(): Promise<Club[]> {
  const rows = (unwrap(await supabase.rpc('get_my_clubs')) ?? []) as Club[];
  return rows.map((c) => ({ ...c, members: num(c.members) }));
}

export async function clubPreview(code: string): Promise<{ name: string; members: number } | null> {
  const rows = (unwrap(await supabase.rpc('club_preview', { p_code: code })) ?? []) as { name: string; members: number }[];
  return rows[0] ? { name: rows[0].name, members: num(rows[0].members) } : null;
}

export async function createClub(name: string): Promise<{ id: string; name: string; code: string }> {
  const { data, error } = await supabase.rpc('create_club', { p_name: name });
  if (error) {
    if (error.code === '23514') throw new Error('Club names are 3–40 characters.');
    throw new Error(error.message);
  }
  return (data as { id: string; name: string; code: string }[])[0];
}

export async function joinClub(code: string): Promise<{ id: string; name: string }> {
  const rows = unwrap(await supabase.rpc('join_club', { p_code: code })) as { id: string; name: string }[];
  return rows[0];
}

export async function leaveClub(clubId: string) {
  unwrap(await supabase.rpc('leave_club', { p_club: clubId }));
}

export async function getClubToday(clubId: string): Promise<LeaderRow[]> {
  const rows = (unwrap(await supabase.rpc('get_club_today', { p_club: clubId })) ?? []) as LeaderRow[];
  return rows.map((r) => ({ ...r, rank: num(r.rank), hexes: num(r.hexes), points: 0, riders: num(r.riders) }));
}

export async function getClubSeason(clubId: string): Promise<SeasonRow[]> {
  const rows = (unwrap(await supabase.rpc('get_club_season', { p_club: clubId })) ?? []) as SeasonRow[];
  return rows.map((r) => ({ ...r, rank: num(r.rank), points: num(r.points), days_in_top10: num(r.days_in_top10) }));
}

// ---------------------------------------------------------------------------
// Writes (the `ride` edge function)
// ---------------------------------------------------------------------------

async function rideCall<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('ride', { body });
  if (error) {
    let message = error.message || 'Network error';
    if (error instanceof FunctionsHttpError) {
      try {
        const payload = await error.context.json();
        if (payload?.error) message = payload.error;
      } catch {
        // response wasn't JSON; keep the generic message
      }
    }
    throw new Error(message);
  }
  return data as T;
}

export const startRide = () => rideCall<{ rideId: string }>({ action: 'start' });
export const sendPoints = (rideId: string, points: UploadPoint[]) =>
  rideCall<PointsResponse>({ action: 'points', rideId, points });
export const finishRide = (rideId: string) => rideCall<RideRow>({ action: 'finish', rideId });
export type RideFile = { name: string; text?: string; base64?: string };
export const importRide = (file: RideFile) => rideCall<ImportResponse>({ action: 'import', file });

export type FeedbackContext = { kind: 'bug' | 'idea'; screen?: string; platform?: string; appVersion?: string; userAgent?: string };
export const sendFeedback = (message: string, context: FeedbackContext) =>
  rideCall<{ ok: boolean; filed: boolean }>({ action: 'feedback', message, context });

/** One-line description of a capture event, for toasts and alerts. */
export function describeEvent(e: CaptureEvent): { title: string; detail: string } {
  if (e.type === 'captured') {
    const stolen = e.stolen.reduce((s, x) => s + x.count, 0);
    const from = e.stolen.length === 1 ? e.stolen[0].username : `${e.stolen.length} riders`;
    return {
      title: `Loop closed · +${e.hexes} hexes`,
      detail: stolen ? `${stolen} of them taken from ${from}` : 'All new territory',
    };
  }
  if (e.type === 'too_big') return { title: 'Loop too big', detail: `${e.areaKm2} km² — the limit is 3 km²` };
  return { title: 'Loop too small', detail: 'Ride a wider loop to capture hexes' };
}
