// Which game the rider is looking at: Bike or On foot. Remembered on this phone.
// For now only On foot (walking and running) is open: see SPORTS. Bike stays in the code and the data.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Sport } from './api.types';

const KEY = 'loop.sport';

/** Games open in the app. Add 'bike' back to bring cycling back (server and data still support it). */
export const SPORTS: Sport[] = ['foot'];
export const DEFAULT_SPORT: Sport = SPORTS[0];
const open = (v: unknown): v is Sport => (v === 'bike' || v === 'foot') && SPORTS.includes(v);

export const SPORT_LABEL: Record<Sport, string> = { bike: 'Bike', foot: SPORTS.length === 1 ? 'Walk' : 'On foot' };
/** What you do in each game, for buttons and messages. */
export const SPORT_VERB: Record<Sport, { noun: string; start: string; finish: string }> = {
  bike: { noun: 'ride', start: 'Start ride', finish: 'Finish ride' },
  foot: { noun: 'walk', start: 'Start walk', finish: 'Finish walk' },
};
/** Fastest speed that counts (km/h), mirrors the server. */
export const SPORT_MAX_KMH: Record<Sport, number> = { bike: 60, foot: 20 };

const Ctx = createContext<{ sport: Sport; setSport: (s: Sport) => void }>({ sport: DEFAULT_SPORT, setSport: () => {} });

export function SportProvider({ children }: { children: ReactNode }) {
  const [sport, set] = useState<Sport>(DEFAULT_SPORT);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => {
      if (open(v)) set(v);
    });
  }, []);
  const setSport = useCallback((s: Sport) => {
    if (!open(s)) return;
    set(s);
    AsyncStorage.setItem(KEY, s);
  }, []);
  return <Ctx.Provider value={{ sport, setSport }}>{children}</Ctx.Provider>;
}

export const useSport = () => useContext(Ctx);
export const isSport = (v: unknown): v is Sport => open(v);
