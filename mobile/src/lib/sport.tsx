// Which game the rider is looking at: Bike or On foot. Remembered on this phone.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Sport } from './api.types';

const KEY = 'loop.sport';

export const SPORT_LABEL: Record<Sport, string> = { bike: 'Bike', foot: 'On foot' };
/** What you do in each game, for buttons and messages. */
export const SPORT_VERB: Record<Sport, { noun: string; start: string; finish: string }> = {
  bike: { noun: 'ride', start: 'Start ride', finish: 'Finish ride' },
  foot: { noun: 'run or walk', start: 'Start run / walk', finish: 'Finish' },
};
/** Fastest speed that counts (km/h), mirrors the server. */
export const SPORT_MAX_KMH: Record<Sport, number> = { bike: 60, foot: 20 };

const Ctx = createContext<{ sport: Sport; setSport: (s: Sport) => void }>({ sport: 'bike', setSport: () => {} });

export function SportProvider({ children }: { children: ReactNode }) {
  const [sport, set] = useState<Sport>('bike');
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => {
      if (v === 'bike' || v === 'foot') set(v);
    });
  }, []);
  const setSport = useCallback((s: Sport) => {
    set(s);
    AsyncStorage.setItem(KEY, s);
  }, []);
  return <Ctx.Provider value={{ sport, setSport }}>{children}</Ctx.Provider>;
}

export const useSport = () => useContext(Ctx);
export const isSport = (v: unknown): v is Sport => v === 'bike' || v === 'foot';
