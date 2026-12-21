// Shapes shared by the real backend (Supabase) and demo mode.

/** Two separate games in one app: cycling, and running/walking. Each has its own map and boards. */
export type Sport = 'bike' | 'foot';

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
/** How you stand with a rider: not following, waiting for approval, following, or it's you. */
export type FollowStatus = 'none' | 'pending' | 'accepted' | 'self';
/** A rider's profile as others see it. */
export type Rider = {
  id: string;
  username: string;
  color: string;
  is_private: boolean;
  followers: number;
  following: number;
  activities: number;
  /** You → them. */
  my_status: FollowStatus;
  /** Them → you. */
  their_status: FollowStatus;
  /** Whether you can see their rides. */
  can_see: boolean;
};
/** A rider in a list (search results, followers, following). */
export type RiderRow = { id: string; username: string; color: string; my_status: FollowStatus; is_private?: boolean };
export type FollowRequest = { id: string; username: string; color: string; created_at: string };
export type RideRow = {
  id: string;
  started_at: string;
  ended_at: string | null;
  distance_m: number;
  hexes_captured: number;
  loops_closed: number;
  source: 'live' | 'import';
  status: 'active' | 'finished';
  sport: Sport;
};

/** A ride as a feed card: yours, or from a rider you follow (finished, with a privacy-trimmed trail). */
export type FeedItem = RideRow & {
  user_id: string;
  username: string;
  color: string;
  /** Simplified trail [[lat, lng], ...] with the first and last 200 m removed; null if too short. */
  preview: [number, number][] | null;
  /** Who this ride took hexagons from. */
  stolen: { username: string; count: number }[];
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
  /** Until when (ms) nothing counts because the player moved at vehicle speed. Missing on older servers. */
  vehicleUntil?: number | null;
};

export type ImportResponse = {
  rideId: string;
  /** Which map the ride went to (the file's own activity type wins). */
  sport: Sport;
  distanceM: number;
  hexesCaptured: number;
  loopsClosed: number;
  events: CaptureEvent[];
};

/** `steps`: the phone's step count since the walk started (iPhone with the step check on), on some points. */
export type UploadPoint = { lat: number; lng: number; t: number; acc: number | null; steps?: number | null; mocked?: boolean };

export type RideFile = { name: string; text?: string; base64?: string };

export type FeedbackContext = { kind: 'bug' | 'idea'; screen?: string; platform?: string; appVersion?: string; userAgent?: string };
