// "Up to 1st in Following": your place on the Following board when a walk starts, kept on this phone,
// so the walk summary can say when you moved up. Same board, same round (UTC day) only.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getFollowingToday } from './api';
import type { Sport } from './api.types';
import { followingStanding } from './standing';

const key = (rideId: string) => `loop.rankBefore.${rideId}`;
const roundOf = (d = new Date()) => d.toISOString().slice(0, 10);

export async function rememberStandingBefore(rideId: string, sport: Sport, me: string | null) {
  try {
    const s = followingStanding(await getFollowingToday(sport), me);
    if (s) await AsyncStorage.setItem(key(rideId), JSON.stringify({ rank: s.rank, round: roundOf() }));
  } catch {
    // No snapshot: the summary just shows the current standing.
  }
}

/** Your rank before this walk, if it was taken in the current round. Read once. */
export async function takeStandingBefore(rideId: string): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(key(rideId));
    if (!raw) return null;
    await AsyncStorage.removeItem(key(rideId));
    const v = JSON.parse(raw) as { rank: number; round: string };
    return v.round === roundOf() ? v.rank : null;
  } catch {
    return null;
  }
}
