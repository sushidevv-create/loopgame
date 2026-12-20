import { FunctionsHttpError } from '@supabase/supabase-js';
import type {
  CaptureEvent,
  FeedbackContext,
  FeedItem,
  Hex,
  ImportResponse,
  FollowRequest,
  FollowStatus,
  LeaderRow,
  MyStats,
  MyToday,
  PointsResponse,
  Profile,
  Rider,
  RiderRow,
  RideFile,
  RideRow,
  SeasonRow,
  Sport,
  UploadPoint,
} from './api.types';
import { DEMO } from './demo/flag';
import { SPORTS } from './sport';
import { fromBase64 } from './base64';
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

/** Your rides and finished rides of riders you follow, newest first (last 30 days). */
/** Only games that are open in the app (see SPORTS) show in feeds. */
const openGames = (rows: FeedItem[]) => rows.filter((r) => SPORTS.includes(r.sport));

export async function getFeed(limit = 30): Promise<FeedItem[]> {
  if (DEMO) return openGames(await (await demo()).getFeed(limit));
  return openGames(((unwrap(await supabase.rpc('get_feed', { p_limit: limit })) ?? []) as FeedItem[]).map(toFeed));
}

/** One activity, if you can see that rider's rides. */
export async function getActivity(rideId: string): Promise<FeedItem | null> {
  if (DEMO) return (await demo()).getActivity(rideId);
  const rows = (unwrap(await supabase.rpc('get_activity', { p_ride: rideId })) ?? []) as FeedItem[];
  return rows[0] ? toFeed(rows[0]) : null;
}

// ---------------------------------------------------------------------------
// Followers
// ---------------------------------------------------------------------------

const toRider = (r: Rider): Rider => ({
  ...r,
  followers: num(r.followers),
  following: num(r.following),
  activities: num(r.activities),
  is_private: !!r.is_private,
  can_see: !!r.can_see,
});

export async function getRider(id: string): Promise<Rider | null> {
  if (DEMO) return (await demo()).getRider(id);
  const rows = (unwrap(await supabase.rpc('get_rider', { p_user: id })) ?? []) as Rider[];
  return rows[0] ? toRider(rows[0]) : null;
}

/** A rider's activities (yours, a public rider's, or someone you follow). */
export async function getRiderActivities(id: string): Promise<FeedItem[]> {
  if (DEMO) return openGames(await (await demo()).getRiderActivities(id));
  return openGames(((unwrap(await supabase.rpc('get_rider_activities', { p_user: id, p_limit: 30 })) ?? []) as FeedItem[]).map(toFeed));
}

export async function searchRiders(q: string): Promise<RiderRow[]> {
  if (DEMO) return (await demo()).searchRiders(q);
  if (q.trim().length < 2) return [];
  return (unwrap(await supabase.rpc('search_riders', { p_search: q.trim() })) ?? []) as RiderRow[];
}

export async function getFollows(id: string, kind: 'followers' | 'following'): Promise<RiderRow[]> {
  if (DEMO) return (await demo()).getFollows(id, kind);
  return (unwrap(await supabase.rpc('get_follows', { p_user: id, p_kind: kind })) ?? []) as RiderRow[];
}

export async function getFollowRequests(): Promise<FollowRequest[]> {
  if (DEMO) return (await demo()).getFollowRequests();
  return (unwrap(await supabase.rpc('get_follow_requests')) ?? []) as FollowRequest[];
}

/** Follow a rider. Private riders get a request ('pending'); public ones are followed straight away. */
export async function followRider(id: string): Promise<FollowStatus> {
  if (DEMO) return (await demo()).followRider(id);
  return unwrap(await supabase.rpc('follow_user', { p_user: id })) as FollowStatus;
}

/** Unfollow, or cancel a request. */
export async function unfollowRider(id: string) {
  if (DEMO) return (await demo()).unfollowRider(id);
  unwrap(await supabase.rpc('unfollow_user', { p_user: id }));
}

export async function answerFollowRequest(id: string, accept: boolean) {
  if (DEMO) return (await demo()).answerFollowRequest(id, accept);
  unwrap(await supabase.rpc('answer_follow_request', { p_user: id, p_accept: accept }));
}

export async function removeFollower(id: string) {
  if (DEMO) return (await demo()).removeFollower(id);
  unwrap(await supabase.rpc('remove_follower', { p_user: id }));
}

export async function setPrivate(isPrivate: boolean) {
  if (DEMO) return (await demo()).setPrivate(isPrivate);
  unwrap(await supabase.rpc('set_private', { p_private: isPrivate }));
}

/** Your "follow me" link code. */
export async function getMyFollowCode(): Promise<string> {
  if (DEMO) return (await demo()).getMyFollowCode();
  return unwrap(await supabase.rpc('get_my_follow_code')) as string;
}

export async function resetFollowCode(): Promise<string> {
  if (DEMO) return (await demo()).resetFollowCode();
  return unwrap(await supabase.rpc('reset_follow_code')) as string;
}

/** Whose link this is (works signed out). */
export async function followPreview(code: string): Promise<{ username: string; color: string; followers: number } | null> {
  if (DEMO) return (await demo()).followPreview(code);
  const rows = (unwrap(await supabase.rpc('follow_preview', { p_code: code })) ?? []) as { username: string; color: string; followers: number }[];
  return rows[0] ? { ...rows[0], followers: num(rows[0].followers) } : null;
}

export async function followByCode(code: string): Promise<{ id: string; username: string }> {
  if (DEMO) return (await demo()).followByCode(code);
  const rows = unwrap(await supabase.rpc('follow_by_code', { p_code: code })) as { id: string; username: string }[];
  return rows[0];
}

/** Today's board for you and the riders you follow. */
export async function getFollowingToday(sport: Sport): Promise<LeaderRow[]> {
  if (DEMO) return (await demo()).getFollowingToday(sport);
  const rows = (unwrap(await supabase.rpc('get_following_today', { p_sport: sport })) ?? []) as LeaderRow[];
  return rows.map((r) => ({ ...r, rank: num(r.rank), hexes: num(r.hexes), points: 0, riders: num(r.riders) }));
}

export async function getFollowingSeason(sport: Sport): Promise<SeasonRow[]> {
  if (DEMO) return (await demo()).getFollowingSeason(sport);
  const rows = (unwrap(await supabase.rpc('get_following_season', { p_sport: sport })) ?? []) as SeasonRow[];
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
    const from = e.stolen.length === 1 ? e.stolen[0].username : `${e.stolen.length} players`;
    if (e.hexes === 0) return { title: 'Loop closed', detail: 'Everything inside was already yours' };
    return {
      title: `Loop closed: +${e.hexes} hexes`,
      detail: stolen ? `${stolen} of them taken from ${from}` : 'All new territory',
    };
  }
  if (e.type === 'too_big') return { title: 'Loop too big', detail: `${e.areaKm2} km² — the limit is 3 km²` };
  return { title: 'Loop too small', detail: 'Walk a wider loop to capture hexes' };
}

// ---------------------------------------------------------------------------
// Safety: age, block, report, delete account
// ---------------------------------------------------------------------------

export type ReportReason = 'name' | 'harassment' | 'cheating' | 'location' | 'other';

/** Saves the year you were born. LOOP is for people 13 and older; the server refuses younger. */
export async function setBirthYear(year: number) {
  if (DEMO) return (await demo()).setBirthYear(year);
  unwrap(await supabase.rpc('set_birth_year', { p_year: year }));
}

/** Blocking ends any follow between you, and hides each of you from the other. */
export async function blockRider(id: string) {
  if (DEMO) return (await demo()).blockRider(id);
  unwrap(await supabase.rpc('block_user', { p_user: id }));
}

export async function unblockRider(id: string) {
  if (DEMO) return (await demo()).unblockRider(id);
  unwrap(await supabase.rpc('unblock_user', { p_user: id }));
}

export async function getBlocks(): Promise<{ id: string; username: string; color: string }[]> {
  if (DEMO) return (await demo()).getBlocks();
  return (unwrap(await supabase.rpc('get_blocks')) ?? []) as { id: string; username: string; color: string }[];
}

export async function reportRider(id: string, reason: ReportReason, note: string, alsoBlock: boolean) {
  if (DEMO) return (await demo()).reportRider(id, reason, note, alsoBlock);
  unwrap(await supabase.rpc('report_user', { p_user: id, p_reason: reason, p_note: note || null, p_block: alsoBlock }));
}

/** Deletes your account and everything in it, then signs you out. */
export async function deleteMyAccount() {
  if (DEMO) return (await demo()).deleteMyAccount();
  // The photo file isn't removed with the account by the database, so remove it first.
  await removeAvatar().catch(() => {});
  unwrap(await supabase.rpc('delete_my_account'));
  await supabase.auth.signOut({ scope: 'local' });
}

// ---------------------------------------------------------------------------
// Your settings: hiding the ends of walks, profile photo
// ---------------------------------------------------------------------------

export type MySettings = { hide_m: number; avatar_path: string | null };

export async function getMySettings(): Promise<MySettings> {
  if (DEMO) return (await demo()).getMySettings();
  const rows = unwrap(await supabase.rpc('get_my_settings')) as MySettings[] | null;
  return rows?.[0] ?? { hide_m: 200, avatar_path: null };
}

/** How much of the start and end of your walks other players can't see (0–5000 m). */
export async function setHideDistance(m: number) {
  if (DEMO) return (await demo()).setHideDistance(m);
  unwrap(await supabase.rpc('set_hide_distance', { p_m: Math.round(m) }));
}

/** Public address of a stored photo (or the photo itself in demo mode). */
export function avatarUrl(path: string): string {
  if (path.startsWith('data:')) return path;
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}

/** Uploads a 512 px JPEG (base64) as your photo and removes the previous one. */
export async function uploadAvatar(userId: string, base64: string): Promise<string> {
  if (DEMO) return (await demo()).uploadAvatar(base64);
  const before = (await getMySettings()).avatar_path;
  const path = `${userId}/p_${Date.now().toString(36)}.jpg`;
  const { error } = await supabase.storage.from('avatars').upload(path, fromBase64(base64), { contentType: 'image/jpeg', upsert: false });
  if (error) throw new Error(error.message);
  unwrap(await supabase.rpc('set_avatar', { p_path: path }));
  if (before && before !== path) await supabase.storage.from('avatars').remove([before]);
  return path;
}

export async function removeAvatar() {
  if (DEMO) return (await demo()).removeAvatar();
  const before = (await getMySettings()).avatar_path;
  unwrap(await supabase.rpc('set_avatar', { p_path: null }));
  if (before) await supabase.storage.from('avatars').remove([before]);
}

/** Photo paths for these players (missing or null: no photo). */
export async function getAvatars(ids: string[]): Promise<Record<string, string | null>> {
  if (!ids.length) return {};
  if (DEMO) return (await demo()).getAvatars(ids);
  const { data, error } = await supabase.from('profiles').select('id, avatar_path').in('id', ids);
  if (error) throw new Error(error.message);
  return Object.fromEntries((data ?? []).map((r: { id: string; avatar_path: string | null }) => [r.id, r.avatar_path]));
}
