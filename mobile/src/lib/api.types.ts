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
export type Club = {
  id: string;
  name: string;
  code: string;
  role: 'owner' | 'member';
  members: number;
  is_public: boolean;
  /** Join requests waiting (owners only; 0 for members). */
  requests: number;
};
export type PublicClub = { id: string; name: string; members: number; requested: boolean };
export type JoinRequest = { user_id: string; username: string; color: string; created_at: string };
export type ClubMember = { user_id: string; username: string; color: string; role: 'owner' | 'member'; joined_at: string };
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

/** A ride as a feed card: yours, or a club-mate's (finished, with a privacy-trimmed trail). */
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

export type UploadPoint = { lat: number; lng: number; t: number; acc: number | null; mocked?: boolean };

export type RideFile = { name: string; text?: string; base64?: string };

export type FeedbackContext = { kind: 'bug' | 'idea'; screen?: string; platform?: string; appVersion?: string; userAgent?: string };
