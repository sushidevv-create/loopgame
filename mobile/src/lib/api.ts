import { FunctionsHttpError } from '@supabase/supabase-js';
import type {
  CaptureEvent,
  Club,
  ClubMember,
  FeedbackContext,
  FeedItem,
  Hex,
  ImportResponse,
  JoinRequest,
  LeaderRow,
  MyStats,
  MyToday,
  PointsResponse,
  Profile,
  PublicClub,
  RideFile,
  RideRow,
  SeasonRow,
  Sport,
  UploadPoint,
} from './api.types';
import { DEMO } from './demo/flag';
import { supabase } from './supabase';

export * from './api.types';

/** Demo mode runs the game on the phone; loaded only when demo mode is on. */
const demo = () => import('./demo/backend');

function unwrap<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

const num = (v: unknown) => (v == null ? 0 : Number(v));

// ---------------------------------------------------------------------------
// Reads (database functions)
// ---------------------------------------------------------------------------

export async function getHexes(b: { minLat: number; minLng: number; maxLat: number; maxLng: number }, sport: Sport): Promise<Hex[]> {
  if (DEMO) return (await demo()).getHexes(b, sport);
  const rows = unwrap(
    await supabase.rpc('get_hexes', { min_lat: b.minLat, min_lng: b.minLng, max_lat: b.maxLat, max_lng: b.maxLng, p_sport: sport }),
  ) as Hex[] | null;
  return rows ?? [];
}

export async function getTodayLeaderboard(near: { lat: number; lng: number } | undefined, sport: Sport): Promise<LeaderRow[]> {
  if (DEMO) return (await demo()).getTodayLeaderboard(near, sport);
  const args = near ? { center_lat: near.lat, center_lng: near.lng, radius_km: 25, p_sport: sport } : { p_sport: sport };
  const rows = (unwrap(await supabase.rpc('get_today_leaderboard', args)) ?? []) as LeaderRow[];
  return rows.map((r) => ({ ...r, rank: num(r.rank), hexes: num(r.hexes), points: num(r.points), riders: num(r.riders) }));
}

export async function getSeasonLeaderboard(sport: Sport): Promise<SeasonRow[]> {
  if (DEMO) return (await demo()).getSeasonLeaderboard(sport);
  const rows = (unwrap(await supabase.rpc('get_season_leaderboard', { p_sport: sport })) ?? []) as SeasonRow[];
  return rows.map((r) => ({ ...r, rank: num(r.rank), points: num(r.points), days_in_top10: num(r.days_in_top10) }));
}

export async function getMyToday(sport: Sport): Promise<MyToday> {
  if (DEMO) return (await demo()).getMyToday(sport);
  const rows = (unwrap(await supabase.rpc('get_my_today', { p_sport: sport })) ?? []) as MyToday[];
  const r = rows[0];
  return { rank: r?.rank == null ? null : num(r.rank), hexes: num(r?.hexes), riders: num(r?.riders) };
}

export async function getMyStats(sport: Sport): Promise<MyStats> {
  if (DEMO) return (await demo()).getMyStats(sport);
  const rows = (unwrap(await supabase.rpc('get_my_stats', { p_sport: sport })) ?? []) as MyStats[];
  const r = rows[0];
  return {
    season_points: num(r?.season_points),
    season_rank: r?.season_rank == null ? null : num(r.season_rank),
    season_distance_m: num(r?.season_distance_m),
    season_hexes: num(r?.season_hexes),
  };
}

export async function getProfile(id: string): Promise<Profile | null> {
  if (DEMO) return (await demo()).getProfile(id);
  const { data, error } = await supabase.from('profiles').select('id, username, color, onboarded').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function updateProfile(id: string, patch: Partial<Pick<Profile, 'username' | 'color' | 'onboarded'>>) {
  if (DEMO) return (await demo()).updateProfile(id, patch);
  const { error } = await supabase.from('profiles').update(patch).eq('id', id);
  if (error) {
    if (error.code === '23505') throw new Error('That name is taken.');
    if (error.code === '23514') throw new Error('Names are 3–20 letters, numbers, dots, dashes or underscores.');
    throw new Error(error.message);
  }
}

export async function getRecentRides(userId: string): Promise<RideRow[]> {
  if (DEMO) return (await demo()).getRecentRides();
  const { data, error } = await supabase
    .from('rides')
    .select('id, started_at, ended_at, distance_m, hexes_captured, loops_closed, source, status, sport')
    .eq('user_id', userId)
    .order('started_at', { ascending: false })
    .limit(10);
  if (error) throw new Error(error.message);
  return (data ?? []) as RideRow[];
}

const toFeed = (r: FeedItem): FeedItem => ({
  ...r,
  distance_m: Number(r.distance_m),
  hexes_captured: Number(r.hexes_captured),
  loops_closed: Number(r.loops_closed),
  preview: Array.isArray(r.preview) ? r.preview : null,
  stolen: Array.isArray(r.stolen) ? r.stolen : [],
});

/** Your rides and your club-mates' finished rides, newest first (last 30 days). */
export async function getFeed(limit = 30): Promise<FeedItem[]> {
  if (DEMO) return (await demo()).getFeed(limit);
  return ((unwrap(await supabase.rpc('get_feed', { p_limit: limit })) ?? []) as FeedItem[]).map(toFeed);
}

/** One activity, if it's yours or a club-mate's. */
export async function getActivity(rideId: string): Promise<FeedItem | null> {
  if (DEMO) return (await demo()).getActivity(rideId);
  const rows = (unwrap(await supabase.rpc('get_activity', { p_ride: rideId })) ?? []) as FeedItem[];
  return rows[0] ? toFeed(rows[0]) : null;
}

// ---------------------------------------------------------------------------
// Clubs
// ---------------------------------------------------------------------------

export async function getMyClubs(): Promise<Club[]> {
  if (DEMO) return (await demo()).getMyClubs();
  const rows = (unwrap(await supabase.rpc('get_my_clubs')) ?? []) as Club[];
  return rows.map((c) => ({ ...c, members: num(c.members), requests: num(c.requests), is_public: !!c.is_public }));
}

export async function clubPreview(code: string): Promise<{ name: string; members: number } | null> {
  if (DEMO) return (await demo()).clubPreview(code);
  const rows = (unwrap(await supabase.rpc('club_preview', { p_code: code })) ?? []) as { name: string; members: number }[];
  return rows[0] ? { name: rows[0].name, members: num(rows[0].members) } : null;
}

export async function createClub(name: string): Promise<{ id: string; name: string; code: string }> {
  if (DEMO) return (await demo()).createClub(name);
  const { data, error } = await supabase.rpc('create_club', { p_name: name });
  if (error) {
    if (error.code === '23514') throw new Error('Club names are 3–40 characters.');
    throw new Error(error.message);
  }
  return (data as { id: string; name: string; code: string }[])[0];
}

export async function joinClub(code: string): Promise<{ id: string; name: string }> {
  if (DEMO) return (await demo()).joinClub(code);
  const rows = unwrap(await supabase.rpc('join_club', { p_code: code })) as { id: string; name: string }[];
  return rows[0];
}

export async function listPublicClubs(search?: string): Promise<PublicClub[]> {
  if (DEMO) return (await demo()).listPublicClubs(search);
  const rows = (unwrap(await supabase.rpc('list_public_clubs', { p_search: search?.trim() || null })) ?? []) as PublicClub[];
  return rows.map((r) => ({ ...r, members: Number(r.members) }));
}

export async function requestJoinClub(clubId: string) {
  if (DEMO) return (await demo()).requestJoinClub(clubId);
  unwrap(await supabase.rpc('request_join_club', { p_club: clubId }));
}

export async function cancelJoinRequest(clubId: string) {
  if (DEMO) return (await demo()).cancelJoinRequest(clubId);
  unwrap(await supabase.rpc('cancel_join_request', { p_club: clubId }));
}

export async function getJoinRequests(clubId: string): Promise<JoinRequest[]> {
  if (DEMO) return (await demo()).getJoinRequests(clubId);
  return (unwrap(await supabase.rpc('get_join_requests', { p_club: clubId })) ?? []) as JoinRequest[];
}

export async function answerJoinRequest(clubId: string, userId: string, accept: boolean) {
  if (DEMO) return (await demo()).answerJoinRequest(clubId, userId, accept);
  unwrap(await supabase.rpc('answer_join_request', { p_club: clubId, p_user: userId, p_accept: accept }));
}

export async function getClubMembers(clubId: string): Promise<ClubMember[]> {
  if (DEMO) return (await demo()).getClubMembers(clubId);
  return (unwrap(await supabase.rpc('get_club_members', { p_club: clubId })) ?? []) as ClubMember[];
}

export async function setClubPublic(clubId: string, isPublic: boolean) {
  if (DEMO) return (await demo()).setClubPublic(clubId, isPublic);
  unwrap(await supabase.rpc('set_club_public', { p_club: clubId, p_public: isPublic }));
}

export async function renameClub(clubId: string, name: string) {
  if (DEMO) return (await demo()).renameClub(clubId, name);
  const { error } = await supabase.rpc('rename_club', { p_club: clubId, p_name: name });
  if (error) throw new Error(error.code === '23514' ? 'Club names are 3–40 characters.' : error.message);
}

export async function resetClubCode(clubId: string): Promise<string> {
  if (DEMO) return (await demo()).resetClubCode(clubId);
  return unwrap(await supabase.rpc('reset_club_code', { p_club: clubId })) as string;
}

export async function removeClubMember(clubId: string, userId: string) {
  if (DEMO) return (await demo()).removeClubMember(clubId, userId);
  unwrap(await supabase.rpc('remove_club_member', { p_club: clubId, p_user: userId }));
}

export async function leaveClub(clubId: string) {
  if (DEMO) return (await demo()).leaveClub(clubId);
  unwrap(await supabase.rpc('leave_club', { p_club: clubId }));
}

export async function getClubToday(clubId: string, sport: Sport): Promise<LeaderRow[]> {
  if (DEMO) return (await demo()).getClubToday(clubId, sport);
  const rows = (unwrap(await supabase.rpc('get_club_today', { p_club: clubId, p_sport: sport })) ?? []) as LeaderRow[];
  return rows.map((r) => ({ ...r, rank: num(r.rank), hexes: num(r.hexes), points: 0, riders: num(r.riders) }));
}

export async function getClubSeason(clubId: string, sport: Sport): Promise<SeasonRow[]> {
  if (DEMO) return (await demo()).getClubSeason(clubId, sport);
  const rows = (unwrap(await supabase.rpc('get_club_season', { p_club: clubId, p_sport: sport })) ?? []) as SeasonRow[];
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

export const startRide = async (sport: Sport) =>
  DEMO ? (await demo()).startRide(sport) : rideCall<{ rideId: string }>({ action: 'start', sport });
export const sendPoints = async (rideId: string, points: UploadPoint[]) =>
  DEMO ? (await demo()).sendPoints(rideId, points) : rideCall<PointsResponse>({ action: 'points', rideId, points });
export const finishRide = async (rideId: string) => (DEMO ? (await demo()).finishRide(rideId) : rideCall<RideRow>({ action: 'finish', rideId }));
export const importRide = async (file: RideFile, sport: Sport) =>
  DEMO ? (await demo()).importRide(file, sport) : rideCall<ImportResponse>({ action: 'import', file, sport });
export const sendFeedback = async (message: string, context: FeedbackContext) =>
  DEMO ? (await demo()).sendFeedback(message, context) : rideCall<{ ok: boolean; filed: boolean }>({ action: 'feedback', message, context });

/** One-line description of a capture event, for toasts and alerts. */
export function describeEvent(e: CaptureEvent): { title: string; detail: string } {
  if (e.type === 'captured') {
    const stolen = e.stolen.reduce((s, x) => s + x.count, 0);
    const from = e.stolen.length === 1 ? e.stolen[0].username : `${e.stolen.length} riders`;
    if (e.hexes === 0) return { title: 'Loop closed', detail: 'Everything inside was already yours' };
    return {
      title: `Loop closed: +${e.hexes} hexes`,
      detail: stolen ? `${stolen} of them taken from ${from}` : 'All new territory',
    };
  }
  if (e.type === 'too_big') return { title: 'Loop too big', detail: `${e.areaKm2} km² — the limit is 3 km²` };
  return { title: 'Loop too small', detail: 'Ride a wider loop to capture hexes' };
}
